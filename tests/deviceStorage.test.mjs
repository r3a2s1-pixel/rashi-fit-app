import { test } from "node:test";
import assert from "node:assert/strict";
import { openDeviceStore } from "../components/storage.ts";
import { backupHistory, restoreHistory } from "../components/history.ts";
import { legacyPlan, ACTIVE_TIMER_KEY, readSession, runSnapshot, startSession } from "../components/intervalTimer.ts";
import { saveProgramme, programme, rememberPlan, lastPlan } from "../components/programmes.ts";
import { prefKey, coachKey, alertKey } from "../components/backupSettings.ts";

function cache() {
  const values = new Map();
  return {
    get length() { return values.size; },
    getItem: k => values.get(k) ?? null,
    key: i => Array.from(values.keys())[i] ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: k => values.delete(k),
  };
}

function preferences() {
  const data = new Map();
  return {
    data,
    keys: async () => ({ keys: Array.from(data.keys()) }),
    get: async ({ key }) => ({ value: data.get(key) ?? null }),
    set: async ({ key, value }) => { data.set(key, value); },
    remove: async ({ key }) => { data.delete(key); },
  };
}

test("local-only settings migrate by key, unrelated values stay isolated and cache eviction recovers timers", async () => {
  const local = cache();
  const native = preferences();
  local.setItem(alertKey, "off");
  local.setItem("other-app", "ignore");
  native.data.set("other-preference", "ignore");
  const store = await openDeviceStore(native, local, assert.fail);
  assert.equal(store.length, 1);
  assert.equal(store.key(0), alertKey);
  const run = startSession(legacyPlan(20), "id-1", 2000);
  store.setItem(ACTIVE_TIMER_KEY, JSON.stringify(run));
  await store.flush();
  assert.equal(native.data.get(alertKey), "off");
  assert.equal(native.data.has("other-app"), false);
  assert.equal(local.getItem("other-preference"), null);
  const newCache = cache();
  const next = await openDeviceStore(native, newCache, assert.fail);
  const restored = readSession(next.getItem(ACTIVE_TIMER_KEY));
  assert.deepEqual(runSnapshot(restored, 700_000), runSnapshot(run, 700_000));
  assert.equal(newCache.getItem(ACTIVE_TIMER_KEY), JSON.stringify(run));
});

test("a suspended write cannot clobber the last edit or resurrect a deleted item", async () => {
  const native = preferences();
  const local = cache();
  const store = await openDeviceStore(native, local, assert.fail);
  const sent = Promise.withResolvers();
  const release = Promise.withResolvers();
  const set = native.set;
  native.set = async edit => {
    sent.resolve();
    await release.promise;
    await set(edit);
  };
  store.setItem(coachKey, "voice");
  await sent.promise;
  store.setItem(coachKey, "both");
  store.setItem(alertKey, "on");
  store.removeItem(alertKey);
  release.resolve();
  await store.flush();
  assert.deepEqual(Array.from(native.data), [[coachKey, "both"]]);
  assert.equal(local.length, 1);
  assert.equal(local.getItem(coachKey), "both");
});

test("unacknowledged edits and deletions replay on relaunch after a bridge failure", async () => {
  const native = preferences();
  native.data.set(ACTIVE_TIMER_KEY, "discarded");
  const local = cache();
  let warned = false;
  const block = async () => { throw new Error("interrupted"); };
  const first = await openDeviceStore({ ...native, set: block, remove: block }, local, () => { warned = true; });
  first.removeItem(ACTIVE_TIMER_KEY);
  first.setItem(coachKey, "silent");
  await first.flush();
  assert.equal(warned, true);
  assert.equal(native.data.get(ACTIVE_TIMER_KEY), "discarded");
  const next = await openDeviceStore(native, local, assert.fail);
  assert.equal(next.getItem(ACTIVE_TIMER_KEY), null);
  assert.equal(next.getItem(coachKey), "silent");
  await next.flush();
  assert.equal(native.data.has(ACTIVE_TIMER_KEY), false);
  assert.equal(local.getItem(ACTIVE_TIMER_KEY), null);
  assert.equal(local.length, 1);
  assert.equal(native.data.get(coachKey), "silent");
});

test("an ambiguous migration alerts the user and leaves both conflicting copies intact", async () => {
  const native = preferences();
  const local = cache();
  local.setItem(coachKey, "silent");
  native.data.set(coachKey, "beep");
  let warned = false;
  const store = await openDeviceStore(native, local, () => { warned = true; });
  await store.flush();
  assert.equal(warned, true);
  assert.equal(store.getItem(coachKey), "beep");
  assert.equal(local.getItem(coachKey), "silent");
  assert.equal(native.data.get(coachKey), "beep");
});

test("a native read failure never triggers an empty overwrite", async () => {
  const native = preferences();
  native.data.set(coachKey, "both");
  native.get = async () => { throw new Error("unavailable"); };
  const local = cache();
  local.setItem(coachKey, "beep");
  await assert.rejects(openDeviceStore(native, local, assert.fail), /unavailable/);
  assert.equal(native.data.get(coachKey), "both");
  assert.equal(local.getItem(coachKey), "beep");
});

test("v1 transfers programmes, builder, favorites, auto-advance and sound without replacing local settings", () => {
  const browser = cache();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: browser });
  const plan = legacyPlan(12);
  const prefs = { auto: true, favorites: ["intervals/p-test", "move/w1-1", "routine/1/stretch"] };
  saveProgramme("p-test", plan);
  rememberPlan(plan);
  browser.setItem(prefKey, JSON.stringify(prefs));
  browser.setItem(alertKey, "off");
  browser.setItem(coachKey, "both");
  browser.setItem("rashi-fit:holds:1", "live-hold");
  browser.setItem(ACTIVE_TIMER_KEY, "live-run");
  browser.setItem("rashi-fit:unknown", "other-data");
  const file = backupHistory();
  assert.doesNotMatch(file, /live-hold|live-run|other-data/);
  const device = cache();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: device });
  device.setItem(coachKey, "silent");
  assert.deepEqual(restoreHistory(file), { added: 4, skipped: 1 });
  assert.deepEqual(programme("p-test").plan, plan);
  assert.deepEqual(lastPlan(), plan);
  assert.deepEqual(JSON.parse(device.getItem(prefKey)), prefs);
  assert.equal(device.getItem(alertKey), "off");
  assert.equal(device.getItem(coachKey), "silent");
  assert.deepEqual(restoreHistory(file), { added: 0, skipped: 5 });
  const v1 = { app: "RashFit", version: 1, gym: [], runs: [] };
  assert.deepEqual(restoreHistory(JSON.stringify(v1)), { added: 0, skipped: 0 });
});

test("malformed import settings cannot inject arbitrary keys, clocks or invalid plans", () => {
  const local = cache();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: local });
  const settings = [
    { key: ACTIVE_TIMER_KEY, value: "sneak" },
    { key: "rashi-fit:holds:1", value: "sneak" },
    { key: "rashi-fit:programme:p-x", value: "{}" },
    { key: "rashi-fit:programme:p-x/path", value: JSON.stringify(legacyPlan(3)) },
    { key: alertKey, value: "yes" },
    { key: coachKey, value: "arbitrary" },
    { key: prefKey, value: "bad" },
    { key: "unknown", value: "data" },
  ];
  const file = JSON.stringify({ app: "RashFit", version: 1, gym: [], runs: [], settings });
  assert.deepEqual(restoreHistory(file), { added: 0, skipped: settings.length });
  assert.equal(local.length, 0);
});
