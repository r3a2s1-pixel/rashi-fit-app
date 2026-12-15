import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changeRun, legacyPlan, makePhases, makeRecord, planPhases, readSession, remainingMs,
  runSnapshot, startSession, validPlan,
} from "../components/intervalTimer.ts";
import { backupHistory, readRuns, restoreHistory, saveRun } from "../components/history.ts";

const start = Date.UTC(2026, 5, 1, 10);
const plan = { name: "Short efforts", warm: 0, run: 12, recovery: 3, rounds: 2, cool: 0, finalRecovery: false };
const launch = (options = {}) => startSession({ ...plan, ...options }, "short", start);
const snapshot = (session, ms) => runSnapshot(session, start + ms);
const control = (session, action, ms) => changeRun(session, action, start + ms);
function reload(session) {
  const restored = readSession(JSON.stringify(session));
  assert.deepEqual(restored, session);
  return restored;
}

test("all original plans keep exact phases and the five-second countdown is additional", () => {
  for (let minutes = 1; minutes <= 240; minutes++) {
    const original = legacyPlan(minutes);
    assert.deepEqual(planPhases(original), makePhases(minutes));
    const timer = startSession(original, "classic", start);
    assert.equal(timer.deadline, start + 5000 + minutes * 60000);
    assert.equal(runSnapshot(timer, timer.deadline).percent, 100);
  }
});

test("custom plans validate durations and rounds, omit empty phases and support final recovery", () => {
  for (const patch of [
    { name: "" }, { name: "   " }, { warm: -1 }, { run: 0 }, { run: "15" }, { cool: 3600 },
    { recovery: 1.5 }, { rounds: 0 }, { rounds: 100 }, { rounds: 2.5 }, { finalRecovery: 1 },
    { legacyMinutes: 0 }, { legacyMinutes: 15 }, { warm: NaN },
  ]) {
    assert.equal(validPlan({ ...plan, ...patch }), false);
    assert.throws(() => launch(patch), RangeError);
  }
  assert.deepEqual(planPhases(plan).map(p => p.kind), ["run", "recovery", "run"]);
  assert.deepEqual(planPhases({ ...plan, warm: 1, cool: 1, finalRecovery: true }).map(p => p.kind),
    ["warm", "run", "recovery", "run", "recovery", "cool"]);
  const timer = reload(launch({ rounds: 99, run: 3599, recovery: 0, finalRecovery: true }));
  const done = runSnapshot(timer, timer.deadline);
  assert.equal(done.elapsedMs, 99 * 3599000);
  assert.equal(done.roundsDone, 99);
  assert.equal(done.recoveryMs, 0);
});

test("prep can pause, restart or skip without adding any workout time", () => {
  const timer = launch();
  assert.equal(snapshot(timer, 0).preparing, true);
  assert.equal(snapshot(timer, 4999).phaseMs, 1);
  assert.equal(snapshot(timer, 5000).index, 0);
  assert.equal(snapshot(timer, 5000).elapsedMs, 0);
  assert.equal(snapshot(timer, 5000).totalMs, 27000);
  const paused = reload(control(timer, "pause", 3001));
  assert.equal(snapshot(paused, 10000).phaseMs, 1999);
  const restarted = reload(control(paused, "restart", 10000));
  assert.equal(snapshot(restarted, 10000).phaseMs, 5000);
  const ready = reload(control(restarted, "skip", 11000));
  assert.equal(snapshot(ready, 11000).playing, false);
  const resumed = reload(control(ready, "resume", 12000));
  const done = snapshot(resumed, 39000);
  assert.equal(done.done, true);
  assert.equal(done.elapsedMs, 27000);
  assert.equal(done.skipped, 0);
  assert.equal(done.pausedMs, 8999);
});

test("suspension and reload cross any number of exact phase boundaries with no drift", () => {
  const timer = reload(launch({ warm: 3, cool: 4 }));
  assert.equal(snapshot(timer, 7999).phase.kind, "warm");
  assert.equal(snapshot(timer, 8000).round, 1);
  assert.equal(snapshot(timer, 19999).secondsLeft, 1);
  assert.equal(snapshot(timer, 20000).phase.kind, "recovery");
  const paused = reload(control(timer, "pause", 22999));
  const later = 86400000;
  assert.equal(remainingMs(paused, start + later), 16001);
  const resumed = reload(control(paused, "resume", later));
  assert.equal(snapshot(resumed, later).phaseMs, 1);
  assert.equal(snapshot(resumed, later + 1).round, 2);
  assert.equal(snapshot(resumed, later + 12001).phase.kind, "cool");
  const done = snapshot(resumed, later * 2);
  assert.equal(done.runMs, 24000);
  assert.equal(done.recoveryMs, 3000);
  assert.equal(done.elapsedMs, 34000);
  assert.equal(done.pausedMs, later - 22999);
  assert.equal(done.roundsDone, 2);
  assert.equal(done.percent, 100);
  for (const action of ["pause", "resume", "restart", "skip", "add", "subtract", "end"]) {
    assert.equal(control(resumed, action, later * 2), resumed);
  }
});

test("ten-second changes affect only this phase, preserve milliseconds and obey limits", () => {
  const timer = launch();
  const longer = reload(control(timer, "add", 5011));
  assert.equal(longer.deadline, timer.deadline + 10000);
  assert.equal(snapshot(longer, 5011).phaseMs, 21989);
  assert.equal(snapshot(longer, 5011).phase.seconds, 22);
  assert.equal(snapshot(longer, 27000).phase.seconds, 3);
  assert.equal(snapshot(longer, 30000).phase.seconds, 12);
  assert.equal(snapshot(longer, 42000).runMs, 34000);
  const shorter = reload(control(control(timer, "pause", 6000), "subtract", 7000));
  assert.equal(snapshot(shorter, 8000).phaseMs, 1000);
  const done = snapshot(control(shorter, "resume", 8000), 24000);
  assert.equal(done.runMs, 14000);
  assert.equal(done.percent, 100);
  assert.equal(control(timer, "subtract", 6001), timer);
  const max = launch({ run: 3599 });
  assert.equal(control(max, "add", 5000), max);
  assert.equal(control(timer, "add", 4999), timer);
});

test("restarting counts prior time once, skipping earns partial credit, and end freezes a paused summary", () => {
  const first = reload(control(launch(), "restart", 8123));
  assert.equal(snapshot(first, 8123).phaseMs, 12000);
  assert.equal(snapshot(first, 8123).percent, 0);
  const next = reload(control(first, "skip", 14123));
  const state = snapshot(next, 14123);
  assert.equal(state.runMs, 9123);
  assert.equal(state.phase.kind, "recovery");
  assert.equal(state.roundsDone, 0);
  assert.equal(state.percent, 22);
  const paused = reload(control(next, "pause", 14623));
  const ended = reload(control(paused, "end", 15823));
  const record = makeRecord(ended, ended.deadline);
  assert.equal(snapshot(ended, 99999).done, true);
  assert.deepEqual(record.detail, {
    plan, runMs: 9123, recoveryMs: 500, elapsedMs: 9623, pausedMs: 1200, skipped: 1, roundsDone: 0, percent: 24,
  });
  assert.equal(record.durationSeconds, 10);
  const skipped = reload(control(launch(), "skip", 20000));
  assert.equal(snapshot(skipped, 25000).roundsDone, 1);
  assert.equal(snapshot(skipped, 25000).percent, 55);
});

test("malformed checkpoints never restore as classic or active timers", () => {
  const timer = launch();
  for (const patch of [
    { plan: undefined }, { checkpoint: undefined }, { minutes: 20 }, { remainingMs: 1000 },
    { plan: { ...plan, rounds: 999 } }, { remainingMs: 32001 }, { deadline: null },
    ...[{ index: 4 }, { duration: 0 }, { elapsedMs: -1 }, { elapsedMs: 1 }, { creditedMs: 1 }, { roundsDone: 1 },
      { pausedAt: start }, { recoveryMs: 3000 }, { skipped: -1 }].map(x => ({ checkpoint: { ...timer.checkpoint, ...x } })),
  ]) assert.equal(readSession(JSON.stringify({ ...timer, ...patch })), null);
});

test("short, partial and many-round history round trips without admitting invalid legacy records", () => {
  const data = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    get length() { return data.size; },
    key: i => [...data.keys()][i],
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  } });
  const timer = launch({ run: 1, rounds: 9, recovery: 0 });
  const record = makeRecord(timer, timer.deadline);
  const partial = { ...makeRecord(control(launch(), "end", 5100), start + 5100), id: "partial" };
  assert.equal(saveRun(record), true);
  assert.equal(saveRun(partial), true);
  const file = JSON.parse(backupHistory());
  data.clear();
  file.runs[0].detail.plan.extra = "discard me";
  const extra = [
    { detail: undefined }, { detail: null }, { detail: undefined, durationSeconds: 60 },
    { detail: undefined, rounds: 1 }, { durationSeconds: 8 }, { rounds: 8 },
    ...[{ skipped: 1 }, { pausedMs: -1 }, { runMs: 10000 }, { percent: 101 },
      { plan: { ...plan, run: 3600 } }].map(x => ({ detail: { ...record.detail, ...x } })),
  ];
  file.runs.push(...extra.map((patch, i) => ({ ...record, id: "bad-" + i, ...patch })));
  assert.deepEqual(restoreHistory(JSON.stringify(file)), { added: 2, skipped: extra.length });
  assert.deepEqual(readRuns(), [record, partial]);
});

test("a restored classic timer gains controls at its existing position without preparation", () => {
  const old = { id: "old", minutes: 1, deadline: null, remainingMs: 53999 };
  const timer = reload(control(reload(old), "resume", 30000));
  const state = snapshot(timer, 30000);
  assert.equal(state.phase.kind, "run");
  assert.equal(state.preparing, false);
  assert.equal(state.elapsedMs, 6001);
  assert.equal(state.runMs, 1);
  const completed = makeRecord(timer, timer.deadline);
  assert.equal(completed.durationSeconds, 60);
  assert.equal(completed.detail.percent, 100);
  assert.deepEqual(completed.detail.plan, legacyPlan(1));
});
