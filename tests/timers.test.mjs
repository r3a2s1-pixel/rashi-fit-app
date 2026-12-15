import assert from "node:assert/strict";
import { test } from "node:test";
import { workoutData } from "../data/workoutData.ts";
import { markExercise, newSession } from "../components/gymSession.ts";
import {
  ACTIVE_TIMER_KEY, HISTORY_PREFIX, formatClock, makePhases, makeRecord, phaseAt, readSession, remainingMs,
} from "../components/intervalTimer.ts";
import {
  countDone, createHold, dose, draftOf, favoriteTitle, findRoutine, firstMovePath, firstPending, forDay,
  forMove, holdState, pauseRun, readHold, routines, runState, validMinutes,
} from "../components/workout.ts";

const start = Date.UTC(2026, 5, 1, 10);
const runFor = minutes => ({
  id: "interval-01", minutes, deadline: start + minutes * 60000, remainingMs: minutes * 60000,
});

// These baseline prescriptions and the conversion below come from 27d0dc9.
// Test both the original labels and how the old gym timer interpreted them.
const prescriptions = [
  ["5 min|10 reps|10 each side|15 reps|20-30 sec|2 sets", "30 sec|30 sec each side|30 sec|30 sec each side|30 sec"],
  ["5 min|20 sec fwd/back|15 reps|12 reps|10 reps|10 reps|2 sets", "30 sec|30 sec each side|30 sec|30 sec each side|30 sec"],
  ["5 min|12 each leg|12 each leg|10 each side|15 reps|10 each leg|15 reps|10 each side",
    "30 sec each leg|30 sec each leg|30 sec each leg|30 sec each leg|30 sec each leg"],
  ["5 min|20 sec each way|15 reps|12 reps|10 reps|10 reps|2 sets", "30 sec each side|30 sec each side|30 sec|30 sec each side|30 sec"],
  ["3-5 min|20 sec|20 sec|15 reps|15 reps|12 reps|1-2 sets", "30 sec each side|30 sec each side|30 sec each side|30 sec each side"],
  ["3-5 min|20 sec|15 reps|12 reps|15 reps|1-2 sets", "30 sec|30 sec each side"],
  ["15-20 min|5-10 min", "30 sec|30 sec|30 sec|60 sec|30 sec"],
];

function legacyDose(target) {
  const match = target.match(/^(\d+)(?:[-–]\d+)?\s*(sec|min)\b/i);
  if (!match) return { seconds: 0, parts: 1, type: "single" };
  const seconds = Number(match[1]) * (match[2].toLowerCase() === "min" ? 60 : 1);
  const direction = /each way|fwd\/back/i.test(target);
  const split = direction || /each side|each leg/i.test(target);
  return { seconds, parts: split ? 2 : 1, type: direction ? "direction" : split ? "side" : "single" };
}

test("all 74 prescriptions retain their IDs, order, labels, timing and side or direction changes", () => {
  assert.equal(workoutData.length, 7);
  assert.equal(routines.length, 14);
  const ids = new Set();
  let timed = 0;
  let split = 0;
  for (const [dayIndex, day] of workoutData.entries()) {
    assert.equal(day.dayNumber, dayIndex + 1);
    const blocks = forDay(day);
    assert.deepEqual(blocks.map(r => r.block), ["warmup", "stretch"]);
    for (const [blockIndex, routine] of blocks.entries()) {
      const targets = prescriptions[dayIndex][blockIndex].split("|");
      assert.deepEqual(routine.list.map(move => move.reps_or_time), targets);
      for (const [i, move] of routine.list.entries()) {
        const expected = legacyDose(targets[i]);
        assert.equal(move.id, (blockIndex ? "s" : "w") + day.dayNumber + "-" + (i + 1));
        assert.deepEqual(dose(move.id), expected, move.id);
        assert.equal(forMove(move.id), routine);
        ids.add(move.id);
        if (expected.seconds) timed++;
        if (expected.parts === 2) split++;
      }
    }
  }
  assert.equal(ids.size, 74);
  assert.equal(timed, 45);
  assert.equal(split, 19);
});

test("every timed exercise counts the last millisecond and switches exactly at its boundary", () => {
  for (const r of routines) {
    const session = newSession(r.day, r.block);
    for (const { id } of r.list) {
      const { seconds, parts, type } = dose(id);
      if (!seconds) continue;
      const hold = createHold(id, session.id, seconds, start);
      assert.equal(hold.end - start, seconds * parts * 1000);
      assert.deepEqual(readHold(JSON.parse(JSON.stringify(hold)), session, id), hold);
      assert.equal(holdState(hold, start).secondsLeft, seconds);
      assert.equal(holdState(hold, start - 2000).ms, hold.left);
      if (parts === 2) {
        const shift = start + seconds * 1000;
        const before = holdState(hold, shift - 1);
        const after = holdState(hold, shift);
        assert.equal(before.label, type === "side" ? "Side 1" : "Forward");
        assert.equal(before.secondsLeft, 1);
        assert.equal(after.label, type === "side" ? "Side 2" : "Reverse");
        assert.equal(after.secondsLeft, seconds);
        assert.ok(after.playing);
      }
      assert.equal(holdState(hold, hold.end - 1).secondsLeft, 1);
      assert.equal(holdState(hold, hold.end).secondsLeft, 0);
      const expired = holdState(hold, hold.end + 3600000);
      assert.equal(expired.label, "Timer finished");
      assert.equal(expired.ms, 0);
      assert.equal(expired.playing, false);
    }
  }
});

test("adjusted holds pause and restore on the correct side without changing the prescribed time", () => {
  const session = newSession(workoutData[0], "stretch");
  const hold = createHold("s1-2", session.id, 17, start);
  const paused = { ...hold, left: holdState(hold, start + 17999).ms, end: null };
  const restored = readHold(JSON.parse(JSON.stringify(paused)), session, hold.id);
  const later = start + 900000;
  assert.deepEqual(holdState(restored, later), { ms: 16001, label: "Side 2", second: true, playing: false, secondsLeft: 17 });
  const resumed = { ...restored, end: later + restored.left };
  assert.equal(holdState(resumed, later + 1).secondsLeft, 16);
  assert.equal(holdState(resumed, later + 16001).playing, false);
  const restart = createHold(hold.id, session.id, hold.seconds, later);
  assert.equal(holdState(restart, later).label, "Side 1");
  assert.equal(dose(hold.id).seconds, 30);
});

test("corrupt, mismatched, non-timed and completed gym clocks cannot be restored", () => {
  const session = newSession(workoutData[0], "warmup");
  const hold = createHold("w1-1", session.id, 300, start);
  for (const patch of [
    { id: "w1-2" }, { sessionId: "other" }, { seconds: 0 }, { seconds: 1.5 }, { seconds: 7201 },
    { left: NaN }, { left: -1 }, { left: 300001 }, { end: 0 }, { end: "123" }, { end: Infinity },
  ]) assert.equal(readHold({ ...hold, ...patch }, session, hold.id), undefined);
  for (const raw of [null, {}, [], "malformed"]) assert.equal(readHold(raw, session, hold.id), undefined);
  assert.equal(readHold({ ...hold, id: "w1-2" }, session, "w1-2"), undefined);
  assert.equal(readHold(hold, { ...session, finished: start }, hold.id), undefined);
});

test("the resume path prioritizes the exact selected exercise then the first pending one in that block", () => {
  for (const r of routines) {
    const session = newSession(r.day, r.block);
    const [first, second] = r.list;
    const last = r.list.at(-1);
    assert.equal(firstPending(r), first);
    assert.equal(findRoutine(session), r);
    assert.equal(firstMovePath(r, { ...session, current: last.id }), "move/" + last.id);
    const selected = markExercise(session, r.list, first.id, "skipped");
    assert.equal(firstPending(r, { ...selected, current: "unknown" }), second);
    assert.equal(countDone(selected), 0);
    const done = markExercise(selected, r.list, second.id, "completed");
    assert.equal(countDone(done), 1);
    const other = newSession(r.day, r.block === "stretch" ? "warmup" : "stretch");
    assert.equal(draftOf([other, { ...session, finished: start }, selected], r), selected);
    assert.equal(favoriteTitle("move/" + first.id), first.name);
    assert.equal(favoriteTitle(r.path), r.title);
  }
  assert.equal(favoriteTitle("move/missing"), undefined);
  assert.equal(favoriteTitle("intervals/241"), undefined);
  assert.equal(favoriteTitle("intervals/15"), "15 min intervals");
});

test("all 240 interval plans retain round thresholds, paces, totals and the original effort allocation", () => {
  for (let minutes = 1; minutes <= 240; minutes++) {
    assert.ok(validMinutes(minutes));
    const phases = makePhases(minutes);
    const rounds = minutes < 13 ? 1 : minutes < 19 ? 2 : minutes < 25 ? 3 : 4;
    const blockSeconds = 48 * minutes / rounds;
    const effort = Math.min(240, Math.round(blockSeconds * 0.8));
    const expected = [["warm", 6 * minutes, "5–7 km/h"]];
    for (let i = 0; i < rounds; i++) {
      expected.push(["run", effort, "8–10 km/h"], ["recovery", blockSeconds - effort, "4–6 km/h"]);
    }
    expected.push(["cool", 6 * minutes, "4–5 km/h"]);
    assert.deepEqual(phases.map(p => [p.kind, p.seconds, p.pace]), expected, minutes + " min");
    assert.equal(phases.reduce((sum, p) => sum + p.seconds, 0), minutes * 60);
    assert.equal(makeRecord(runFor(minutes), start).rounds, rounds);
  }
});

test("all interval transitions show the correct current and next phase up to the final millisecond", () => {
  for (let minutes = 1; minutes <= 240; minutes++) {
    const run = runFor(minutes);
    const phases = makePhases(minutes);
    let elapsed = 0;
    for (const [index, phase] of phases.entries()) {
      assert.deepEqual(phaseAt(phases, elapsed), { index, secondsLeft: phase.seconds });
      const atStart = runState(run, start + elapsed * 1000);
      assert.deepEqual(atStart.phase, phase);
      assert.deepEqual(atStart.next, phases[index + 1]);
      elapsed += phase.seconds;
      const atEnd = runState(run, start + elapsed * 1000 - 1);
      assert.equal(atEnd.index, index);
      assert.equal(atEnd.secondsLeft, 1);
      assert.ok(atEnd.playing);
    }
    assert.equal(runState(run, run.deadline).playing, false);
    assert.deepEqual(phaseAt(phases, elapsed + 3), { index: phases.length - 1, secondsLeft: 0 });
  }
});

test("an interval pause preserves fractional seconds across backgrounding, reload and resume", () => {
  const run = runFor(15);
  const paused = pauseRun(run, start + 90001);
  const restored = readSession(JSON.stringify(paused));
  assert.equal(restored.deadline, null);
  assert.equal(restored.remainingMs, 809999);
  assert.equal(remainingMs(run, start - 500), 900000);
  const later = start + 86400000;
  assert.equal(runState(restored, later).phase.kind, "run");
  assert.equal(runState(restored, later).playing, false);
  assert.equal(remainingMs(restored, later), 809999);
  const resumed = { ...restored, deadline: later + restored.remainingMs };
  assert.equal(runState(resumed, later + 239998).phase.kind, "run");
  assert.equal(runState(resumed, later + 239999).phase.kind, "recovery");
});

test("expired timers restore as ended even after long suspension and cannot become paused again", () => {
  const run = readSession(JSON.stringify(runFor(1)));
  const later = run.deadline + 86400000;
  const state = runState(run, later);
  assert.equal(state.phase.kind, "cool");
  assert.equal(state.secondsLeft, 0);
  assert.equal(state.playing, false);
  assert.equal(pauseRun(run, later), run);
  assert.equal(remainingMs(run, later), 0);
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(61), "1:01");
  assert.equal(formatClock(240 * 60), "240:00");
});

test("invalid durations, corrupt deadlines and impossible paused times never start an interval", () => {
  for (const minutes of [-1, 0, 1.5, 241, Infinity, NaN, "15", null]) {
    assert.equal(validMinutes(minutes), false);
    assert.throws(() => makePhases(minutes), RangeError);
    assert.equal(readSession(JSON.stringify({ ...runFor(15), minutes })), null);
  }
  for (const raw of [null, "", "{", "{}", "null", "[]"]) assert.equal(readSession(raw), null);
  for (const patch of [
    { id: "" }, { remainingMs: 0 }, { remainingMs: -1 }, { remainingMs: 900001 },
    { deadline: "123" }, { deadline: 0 }, { deadline: -1 }, { deadline: undefined },
  ]) assert.equal(readSession(JSON.stringify({ ...runFor(15), ...patch })), null);
});

test("legacy gym, active interval and completion schemas and storage keys are unchanged", () => {
  assert.equal(ACTIVE_TIMER_KEY, "rashi-fit:interval-session");
  assert.equal(HISTORY_PREFIX, "rashi-fit:interval-complete:");
  assert.deepEqual(Object.keys(newSession(workoutData[0], "warmup")).sort(),
    ["block", "current", "day", "finished", "id", "marks", "started", "updated"]);
  const original = runFor(15);
  assert.deepEqual(readSession(JSON.stringify(original)), original);
  const completedAt = new Date(2026, 0, 7, 23, 59).getTime();
  assert.deepEqual(makeRecord(original, completedAt),
    { id: original.id, date: "2026-01-07", completedAt, durationSeconds: 900, rounds: 2 });
});
