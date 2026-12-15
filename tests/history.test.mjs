import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { workoutData } from "../data/workoutData.ts";
import {
  discardSession, exercisesFor, markExercise, newSession, readGymResume, readSessions, saveSession,
} from "../components/gymSession.ts";
import { backupHistory, readRuns, restoreHistory, saveRun } from "../components/history.ts";
import { ACTIVE_TIMER_KEY, HISTORY_PREFIX, makeRecord } from "../components/intervalTimer.ts";

class Storage {
  data = new Map();
  quota = Infinity;
  get length() { return this.data.size; }
  key(index) { return Array.from(this.data.keys())[index] ?? null; }
  getItem(key) { return this.data.get(key) ?? null; }
  removeItem(key) { this.data.delete(key); }
  setItem(key, value) {
    if (this.length >= this.quota) throw new Error("Quota exceeded");
    this.data.set(key, String(value));
  }
}

beforeEach(() => {
  for (const name of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(globalThis, name, { configurable: true, value: new Storage() });
  }
});

const gymKey = "rashi-fit:gym:1:";
const back = workoutData[0];
const exampleRun = makeRecord({ id: "run-1", minutes: 15 }, Date.UTC(2026, 3, 25, 12));
const draft = { ...newSession(back, "warmup"), current: "w1-1" };

test("preview creates no history and all 14 blocks advance, wrap and finish at the last unmarked move", () => {
  let totals = 0;
  for (const day of workoutData) {
    for (const block of ["warmup", "stretch"]) {
      let session = newSession(day, block);
      const moves = exercisesFor(day, block);
      assert.equal(readSessions().length, 0);
      assert.equal(markExercise(session, moves, "unknown", "completed"), session);
      for (let i = 0; i < moves.length; i++) {
        const j = (moves.length - 1 + i) % moves.length;
        session = markExercise(session, moves, moves[j].id, i === 0 ? "skipped" : "completed");
        totals++;
        if (i + 1 < moves.length) {
          assert.equal(session.current, moves[(j + 1) % moves.length].id);
          assert.equal(session.finished, null);
        }
      }
      assert.equal(session.current, null);
      assert.ok(session.finished);
      assert.equal(Object.keys(session.marks).length, moves.length);
      assert.equal(session.marks[moves.at(-1).id], "skipped");
      assert.ok(saveSession(session));
      assert.equal(readGymResume(), null);
      assert.deepEqual(readSessions(), [session]);
      localStorage.removeItem(gymKey + session.id);
    }
  }
  assert.equal(totals, 74);
});

test("original storage keys retain progress, next exercise and date-sorted run history", () => {
  const progress = markExercise(draft, back.warmups, "w1-1", "completed");
  const laterRun = makeRecord({ id: "run-2", minutes: 10 }, exampleRun.completedAt + 60000);
  localStorage.setItem(gymKey + progress.id, JSON.stringify(progress));
  localStorage.setItem(HISTORY_PREFIX + exampleRun.id, JSON.stringify(exampleRun));
  localStorage.setItem(HISTORY_PREFIX + laterRun.id, JSON.stringify(laterRun));
  localStorage.setItem(gymKey + "bad", "broken");
  localStorage.setItem(HISTORY_PREFIX + "bad", "broken");
  localStorage.setItem(gymKey + "wrong-id", JSON.stringify(draft));
  assert.equal(readGymResume().completed, 1);
  assert.equal(readSessions()[0].current, "w1-2");
  assert.deepEqual(readSessions(), [progress]);
  assert.deepEqual(readRuns(), [laterRun, exampleRun]);
  assert.equal(localStorage.getItem(gymKey + "bad"), "broken");
});

test("marking and undoing the last move updates one record, without losing earlier marks", () => {
  let progress = newSession(workoutData[5], "stretch");
  const moves = exercisesFor(workoutData[5], "stretch");
  progress = markExercise(progress, moves, moves[0].id, "skipped");
  const completed = markExercise(progress, moves, moves[1].id, "completed");
  assert.ok(saveSession(completed));
  assert.ok(saveSession(progress));
  assert.deepEqual(readSessions(), [progress]);
  assert.equal(readSessions()[0].current, moves[1].id);
  assert.equal(readSessions()[0].marks[moves[0].id], "skipped");
});

test("discard removes only that unfinished session and its old hold timers", () => {
  const other = newSession(back, "warmup");
  saveSession(draft);
  saveSession(other);
  const hold = (record, id) => "rashi-fit:hold:" + record.id + ":" + id;
  sessionStorage.setItem(hold(draft, "w1-1"), "test");
  sessionStorage.setItem(hold(draft, "w1-2"), "test");
  sessionStorage.setItem(hold(other, "w1-1"), "other");
  assert.ok(discardSession(draft));
  assert.deepEqual(readSessions(), [other]);
  assert.equal(sessionStorage.length, 1);
  assert.equal(sessionStorage.getItem(hold(other, "w1-1")), "other");
  localStorage.removeItem(gymKey + other.id);
  assert.deepEqual(readSessions(), []);
});

test("stale tabs cannot discard more recent or completed progress", () => {
  const recent = { ...draft, updated: draft.updated + 100 };
  saveSession(recent);
  assert.equal(discardSession(draft), false);
  const done = back.warmups.reduce((item, move) => markExercise(item, back.warmups, move.id, "completed"), draft);
  saveSession(done);
  assert.equal(discardSession(done), false);
  assert.equal(discardSession(recent), false);
  assert.deepEqual(readSessions(), [done]);
});

test("replaying a run completion cannot replace the original finish time", () => {
  assert.ok(saveRun(exampleRun));
  assert.ok(saveRun({ ...exampleRun, completedAt: Date.now() }));
  assert.deepEqual(readRuns(), [exampleRun]);
});

test("backup and merge preserve existing records, skip duplicates and exclude active timers", () => {
  saveSession(draft);
  saveRun(exampleRun);
  localStorage.setItem(ACTIVE_TIMER_KEY, "live timer");
  const file = backupHistory();
  assert.equal(file.includes("live timer"), false);
  localStorage.removeItem(gymKey + draft.id);
  localStorage.removeItem(HISTORY_PREFIX + exampleRun.id);
  assert.deepEqual(restoreHistory(file), { added: 2, skipped: 0 });
  assert.deepEqual(readSessions(), [draft]);
  assert.deepEqual(readRuns(), [exampleRun]);
  const advanced = markExercise(draft, back.warmups, "w1-1", "completed");
  saveSession(advanced);
  assert.deepEqual(restoreHistory(file), { added: 0, skipped: 2 });
  assert.deepEqual(readSessions(), [advanced]);
  assert.equal(localStorage.getItem(ACTIVE_TIMER_KEY), "live timer");
});

test("restore rejects unsupported files, filters invalid records and never overwrites an unreadable key", () => {
  for (const file of ["", "null", "{}", '{"app":"RashFit","version":2,"gym":[],"runs":[]}']) {
    assert.throws(() => restoreHistory(file), /valid RashFit/);
  }
  localStorage.setItem(gymKey + "old", "damaged");
  const data = JSON.parse(backupHistory());
  data.gym = [
    null,
    { ...draft, id: "old" },
    { ...draft, current: "s7-1" },
    { ...draft, day: 0 },
    { ...draft, id: "bad/path" },
    { ...draft, marks: { "w1-1": "maybe" } },
    { ...draft, marks: { "s1-1": "completed" } },
    { ...draft, extra: "discard me" },
    draft,
  ];
  data.runs = [
    { ...exampleRun, completedAt: -1 },
    { ...exampleRun, durationSeconds: 0 },
    { ...exampleRun, rounds: 20 },
    { ...exampleRun, date: "2026-02-30" },
    exampleRun,
  ];
  assert.deepEqual(restoreHistory(JSON.stringify(data)), { added: 2, skipped: 12 });
  assert.deepEqual(readSessions(), [draft]);
  assert.deepEqual(readRuns(), [exampleRun]);
  assert.equal(localStorage.getItem(gymKey + "old"), "damaged");
  assert.equal(localStorage.getItem(gymKey + draft.id).includes("discard me"), false);
});

test("interrupted restore reports progress, and a retry restores only missing records", () => {
  const data = JSON.parse(backupHistory());
  const file = JSON.stringify({ ...data, gym: [draft], runs: [exampleRun] });
  localStorage.quota = 1;
  assert.throws(() => restoreHistory(file), /Restored 1/);
  assert.deepEqual(readSessions(), [draft]);
  assert.deepEqual(readRuns(), []);
  localStorage.quota = Infinity;
  assert.deepEqual(restoreHistory(file), { added: 1, skipped: 1 });
});

test("blocked storage retains work in memory for this visit and exposes it in backups", () => {
  const db = localStorage;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("Denied"); } });
  assert.equal(saveSession(draft), false);
  assert.equal(saveRun(exampleRun), false);
  assert.deepEqual(readSessions(), [draft]);
  assert.deepEqual(readRuns(), [exampleRun]);
  assert.deepEqual(JSON.parse(backupHistory()).gym, [draft]);
  const temporary = newSession(back, "stretch");
  assert.equal(saveSession(temporary), false);
  assert.ok(discardSession(temporary));
  assert.deepEqual(readSessions(), [draft]);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: db });
  assert.ok(saveSession(draft));
  assert.ok(saveRun(exampleRun));
  assert.equal(db.length, 2);
});

test("an updated session remains usable and exportable when storage fills during a workout", () => {
  saveSession(draft);
  const progress = markExercise(draft, back.warmups, draft.current, "completed");
  localStorage.quota = 1;
  assert.equal(saveSession(progress), false);
  assert.deepEqual(readSessions(), [progress]);
  assert.deepEqual(JSON.parse(backupHistory()).gym, [progress]);
  localStorage.quota = Infinity;
  assert.ok(saveSession(progress));
  assert.deepEqual(readSessions(), [progress]);
});

test("a corrupt run key is never overwritten and a replacement remains exportable", () => {
  const key = HISTORY_PREFIX + exampleRun.id;
  localStorage.setItem(key, "{}");
  assert.equal(saveRun(exampleRun), false);
  assert.equal(localStorage.getItem(key), "{}");
  assert.deepEqual(JSON.parse(backupHistory()).runs, [exampleRun]);
  localStorage.removeItem(key);
  assert.ok(saveRun(exampleRun));
});

test("incomplete gym imports cannot masquerade as completed workouts", () => {
  const done = back.warmups.reduce((s, x) => markExercise(s, back.warmups, x.id, "completed"), draft);
  const file = JSON.stringify({ ...JSON.parse(backupHistory()), gym: [
    { ...draft, id: "partial", current: null, finished: draft.updated, marks: { "w1-1": "completed" } },
    { ...done, id: "still-running", current: "w1-1" },
    { ...done, id: "no-remaining", finished: null },
    done,
  ] });
  assert.deepEqual(restoreHistory(file), { added: 1, skipped: 3 });
  assert.deepEqual(readSessions(), [done]);
});
