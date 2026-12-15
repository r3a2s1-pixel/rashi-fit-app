import test from "node:test";
import assert from "node:assert/strict";
import { changeRun, legacyPlan, startSession, runSnapshot } from "../components/intervalTimer.ts";
import { heartWindow, liveBpm } from "../components/heartWindow.ts";

const t = 1_800_000_000_000;
const start = () => startSession(legacyPlan(15), "run-abc", t);

test("Heart rate excludes prep and the deadline, including after a reload", () => {
  const run = start();
  assert.deepEqual(heartWindow(run,t), {id:run.id,startMs:t+5000,endMs:t+905000,offsetMs:0});
  assert.equal(heartWindow(run,t+3100).startMs, t+5000);
  assert.equal(heartWindow(run,t+125100).offsetMs,120100);
  assert.equal(heartWindow(run,t+905000).endMs,-1);
  assert.equal(heartWindow(run,t+3600000).endMs,-1);
});

test("Pause while getting ready, then resume and skip into the workout", () => {
  let run = changeRun(start(),"pause",t+3000);
  assert.equal(heartWindow(run,t+5000).endMs,0);
  run = changeRun(run,"resume",t+9000);
  assert.equal(heartWindow(run,t+9000).startMs,t+11000);
  run = changeRun(run,"skip",t+9010);
  assert.equal(heartWindow(run,t+9010).startMs,t+9010);
  assert.equal(heartWindow(run,t+9010).offsetMs,0);
});

test("Pause excludes inactive time and all edits preserve actual activity offsets", () => {
  let run = changeRun(start(),"pause",t+13200);
  assert.equal(heartWindow(run,t+72000).endMs,0);
  run = changeRun(run,"resume",t+91300);
  assert.equal(heartWindow(run,t+91300).offsetMs,8200);
  for (const [i,action] of ["restart","add","subtract","skip","restart"].entries()) {
    const now = t+92000+i*1000;
    run = changeRun(run,action,now);
    const window = heartWindow(run,now);
    assert.equal(window.offsetMs,8900+i*1000);
    assert.equal(window.endMs,run.deadline);
    assert.equal(window.offsetMs+1000,runSnapshot(run,now+1000).elapsedMs);
  }
  assert.equal(heartWindow(changeRun(run,"end",t+98000),t+98000).endMs,-1);
});

test("Only fresh, connected, valid heart rates are visible", () => {
  const reading = {state:"connected",bpm:138,at:t};
  assert.equal(liveBpm(reading,t+7999),138);
  assert.equal(liveBpm(reading,t+8000),null);
  assert.equal(liveBpm(reading,t-1000),null);
  for (const bpm of [undefined, 0, -1, 301, NaN, 78.1]) assert.equal(liveBpm({...reading,bpm},t),null);
  for (const state of ["idle","off","reconnecting","error"]) assert.equal(liveBpm({...reading,state},t),null);
});
