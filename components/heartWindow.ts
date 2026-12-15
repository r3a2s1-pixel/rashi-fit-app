import { runSnapshot, type TimerSession } from "./intervalTimer.ts";

// The native recorder keeps using this window when iOS has suspended the UI.
// Every timer edit supplies a fresh anchor in active workout time.
export function heartWindow(run: TimerSession, now: number) {
  const frame = runSnapshot(run, now);
  return {
    id: run.id,
    startMs: now + (frame.preparing ? frame.phaseMs : 0),
    endMs: frame.done ? -1 : run.deadline ?? 0,
    offsetMs: frame.elapsedMs
  };
}

export function liveBpm(reading: {state: string; at?: number; bpm?: number}, now: number) {
  const {state, at, bpm} = reading;
  return state === "connected" && typeof at === "number" && now >= at - 500 && now - at < 8000 &&
    typeof bpm === "number" && Number.isInteger(bpm) && bpm >= 1 && bpm <= 300 ? bpm : null;
}
