export const ACTIVE_TIMER_KEY = "rashi-fit:interval-session";
export const HISTORY_PREFIX = "rashi-fit:interval-complete:";

export interface Phase {
  name: string;
  kind: "warm" | "run" | "recovery" | "cool";
  pace: string;
  seconds: number;
}

export interface TimerSession {
  id: string;
  minutes: number;
  remainingMs: number;
  // A paused session has no deadline and keeps its remaining milliseconds.
  deadline: number | null;
}

export interface IntervalRecord {
  id: string;
  date: string;
  completedAt: number;
  durationSeconds: number;
  rounds: number;
}

export function makePhases(minutes: number): Phase[] {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
    throw new RangeError("Choose a whole number from 1 to 240 minutes.");
  }
  const total = minutes * 60;
  const warm = Math.round(total / 10);
  const middle = total - 2 * warm;
  const rounds = Math.max(1, Math.min(4, Math.floor(middle / 300)));
  const phases: Phase[] = [{ name: "Warm-up", kind: "warm", pace: "5–7 km/h", seconds: warm }];
  for (let index = 0; index < rounds; index++) {
    // Distribute indivisible seconds across rounds without dropping any time.
    const block = Math.floor(((index + 1) * middle) / rounds) - Math.floor((index * middle) / rounds);
    const run = Math.min(240, Math.round(block * 0.8));
    phases.push(
      { name: `Run ${index + 1}`, kind: "run", pace: "8–10 km/h", seconds: run },
      { name: `Recovery ${index + 1}`, kind: "recovery", pace: "4–6 km/h", seconds: block - run },
    );
  }
  phases.push({ name: "Cool-down", kind: "cool", pace: "4–5 km/h", seconds: warm });
  return phases;
}

export function remainingMs(session: TimerSession, now: number) {
  const remaining = session.deadline === null ? session.remainingMs : session.deadline - now;
  return Math.max(0, Math.min(session.minutes * 60000, remaining));
}

export function phaseAt(phases: Phase[], elapsedSeconds: number) {
  let elapsed = elapsedSeconds;
  for (const [index, phase] of phases.entries()) {
    if (elapsed < phase.seconds) return { index, secondsLeft: phase.seconds - elapsed };
    elapsed -= phase.seconds;
  }
  return { index: phases.length - 1, secondsLeft: 0 };
}

export function readSession(value: string | null): TimerSession | null {
  if (!value) return null;
  try {
    const record = JSON.parse(value);
    if (!record || typeof record.id !== "string" || !record.id ||
      !Number.isInteger(record.minutes) || record.minutes < 1 || record.minutes > 240 ||
      !Number.isFinite(record.remainingMs) || record.remainingMs <= 0 || record.remainingMs > record.minutes * 60000 ||
      (record.deadline !== null && (!Number.isFinite(record.deadline) || record.deadline <= 0))) return null;
    return record;
  } catch {
    return null;
  }
}

export function makeRecord(session: TimerSession, completedAt: number): IntervalRecord {
  const end = new Date(completedAt);
  const date = [end.getFullYear(), String(end.getMonth() + 1).padStart(2, "0"), String(end.getDate()).padStart(2, "0")].join("-");
  return { id: session.id, date, completedAt, durationSeconds: session.minutes * 60, rounds: makePhases(session.minutes).filter(p => p.kind === "run").length };
}

export function formatClock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
