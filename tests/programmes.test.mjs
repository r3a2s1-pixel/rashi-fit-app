import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { defaults, saveProgramme, deleteProgramme, programme, library, matchingProgramme, lastPlan, rememberPlan } from "../components/programmes.ts";
import { startSession, makeRecord } from "../components/intervalTimer.ts";

const store = new Map();
const local = {
  get length() { return store.size; },
  key: n => [...store.keys()][n],
  getItem: k => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
  removeItem: k => store.delete(k),
};
beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, "localStorage", { value: local, configurable: true });
});

test("editing or deleting a programme cannot change its duplicate or history", () => {
  const first = { ...defaults, name: "Hills" };
  assert.ok(saveProgramme("p-first", first));
  const original = startSession(first, "sample", 100);
  const record = makeRecord(original, original.deadline);
  const copy = { ...first, name: "Hills copy" };
  assert.ok(saveProgramme("p-second", copy));
  assert.equal(matchingProgramme(first).id, "p-first");
  assert.equal(library().length, 2);
  assert.ok(saveProgramme("p-first", { ...first, name: "Tempo", run: 45 }));
  assert.equal(matchingProgramme(first), undefined);
  assert.equal(programme("p-first").plan.run, 45);
  assert.ok(deleteProgramme("p-first"));
  assert.deepEqual(library(), [{ id: "p-second", plan: copy }]);
  assert.deepEqual(record.detail.plan, first);
});

test("malformed drafts and unrelated storage are isolated", () => {
  store.set("rashi-fit:programme:p-bad", "{");
  store.set("rashi-fit:run-builder", "{}");
  store.set("rashi-fit:interval-complete:sample", "unchanged");
  assert.deepEqual(lastPlan(), defaults);
  assert.equal(saveProgramme("p-invalid", { ...defaults, run: 0 }), false);
  assert.equal(deleteProgramme("../sample"), false);
  assert.deepEqual(library(), []);
  const recent = { ...defaults, recovery: 0 };
  rememberPlan(recent);
  assert.deepEqual(lastPlan(), recent);
  assert.equal(store.get("rashi-fit:interval-complete:sample"), "unchanged");
});

test("a blocked store cannot report a successful programme save", () => {
  Object.defineProperty(globalThis, "localStorage", { get() { throw new Error("blocked"); }, configurable: true });
  assert.equal(saveProgramme("p-first", defaults), false);
  assert.equal(deleteProgramme("p-first"), false);
  assert.deepEqual(library(), []);
  assert.deepEqual(lastPlan(), defaults);
});

