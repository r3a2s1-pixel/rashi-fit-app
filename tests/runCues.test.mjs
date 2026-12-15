import assert from "node:assert/strict";
import { test } from "node:test";
import { startSession, changeRun, runSnapshot } from "../components/intervalTimer.ts";
import { coachMode, runCue } from "../components/runCues.ts";

const plan = { name: "Intervals", warm: 10, run: 60, recovery: 15, rounds: 2, cool: 10, finalRecovery: false };
const start = Date.UTC(2026, 1, 1);
const session = startSession(plan, "run", start);
function frame(offset, run = session) {
  const at = start + offset;
  return { at, id: run.id, state: runSnapshot(run, at) };
}

function during(run) {
  const cues = [];
  let previous = null;
  for (let t = 0; t <= run.remainingMs + 500; t += 200) {
    const current = frame(t, run);
    const cue = runCue(previous, current);
    if (cue) cues.push([t / 1000, cue.tone, cue.text]);
    previous = current;
  }
  return cues;
}

test("running audio respects old mute settings until an independent choice is made", () => {
  assert.equal(coachMode(null, "off"), "silent");
  assert.equal(coachMode("invalid", "off"), "silent");
  assert.equal(coachMode(null, null), "beep");
  for (const mode of ["beep", "voice", "both", "silent"]) {
    assert.equal(coachMode(mode, "off"), mode);
    assert.equal(coachMode(mode, "on"), mode);
  }
});

test("one cue per threshold or transition, including prep, final round and natural finish", () => {
  const cues = during(session);
  assert.deepEqual(cues.map(([at, tone]) => [at, tone]), [
    [0, "start"], [5, "start"], [12, "count"], [15, "run"], [45, "notice"],
    [72, "count"], [75, "slow"], [87, "count"], [90, "run"], [120, "notice"],
    [147, "count"], [150, "slow"], [157, "count"], [160, "finish"],
  ]);
  assert.match(cues[0][2], /5 seconds/);
  assert.match(cues[3][2], /Round 1 of 2/);
  assert.match(cues[4][2], /30 seconds/);
  assert.match(cues[5][2], /Three, two, one/);
  assert.match(cues[6][2], /Recovery/);
  assert.match(cues[8][2], /Final round/);
  assert.match(cues[11][2], /cool down/);
  assert.match(cues.at(-1)[2], /Well done, Rashi/);
});

test("halfway has breathing room and yields to 30 seconds or an interval change", () => {
  const single = { ...plan, warm: 0, cool: 0, rounds: 1 };
  const run = startSession({ ...single, run: 120 }, "single", start);
  assert.match(runCue(frame(64900, run), frame(65050, run)).text, /Halfway/);
  const tied = during(startSession(single, "tie", start));
  assert.deepEqual(tied.filter(([, tone]) => tone === "notice"), [[35, "notice", "30 seconds remaining."]]);
  const short = startSession({ ...single, run: 7, rounds: 2, recovery: 0 }, "short", start);
  assert.deepEqual(during(short).map(([, tone]) => tone), ["start", "run", "run", "finish"]);
});

test("restoring, delayed ticks, a clock jump or a repeated frame cannot queue missed cues", () => {
  assert.equal(runCue(null, frame(15200)), null);
  assert.equal(runCue(null, frame(160000)), null);
  assert.equal(runCue(frame(14900), frame(17000)), null);
  assert.equal(runCue(frame(15000), frame(160000)), null);
  assert.equal(runCue(frame(16000), frame(14000)), null);
  assert.equal(runCue(frame(45000), frame(45000)), null);
});

test("pause, resume, adjustments and early termination produce no false cues", () => {
  const paused = changeRun(session, "pause", start + 45000);
  const resumed = changeRun(paused, "resume", start + 47000);
  assert.equal(runCue(frame(44900), frame(45000, paused)), null);
  assert.equal(runCue(frame(46900, paused), frame(47000, resumed)), null);
  const adjusted = changeRun(session, "subtract", start + 35000);
  assert.equal(runCue(frame(34900), frame(35000, adjusted)), null);
  for (const action of ["skip", "end"]) {
    const early = changeRun(session, action, start + 159990);
    assert.equal(runCue(frame(159900), frame(159990, early)), null);
  }
  const skipped = changeRun(session, "skip", start + 36000);
  assert.match(runCue(frame(35900), frame(36000, skipped)).text, /Recovery/);
});

test("halfway moves with a lengthened interval and delayed ticks stay silent", () => {
  const single = startSession({ ...plan, warm: 0, cool: 0, rounds: 1, run: 120 }, "single", start);
  const adjusted = changeRun(single, "add", start + 20000);
  assert.equal(runCue(frame(64900, adjusted), frame(65000, adjusted)), null);
  assert.equal(runCue(frame(65000, adjusted), frame(71000, adjusted)), null);
  assert.match(runCue(frame(69900, adjusted), frame(70000, adjusted)).text, /Halfway/);
});
