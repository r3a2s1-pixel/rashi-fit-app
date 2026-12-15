export const ACTIVE_TIMER_KEY = "rashi-fit:interval-session";
export const HISTORY_PREFIX = "rashi-fit:interval-complete:";

export interface Phase {
  name: string;
  kind: "warm" | "run" | "recovery" | "cool";
  pace: string;
  seconds: number;
}

export type RunPlan = {
  name: string;
  warm: number;
  run: number;
  recovery: number;
  rounds: number;
  cool: number;
  finalRecovery: boolean;
  legacyMinutes?: number;
};

type Totals = {
  elapsedMs: number;
  runMs: number;
  recoveryMs: number;
  pausedMs: number;
  skipped: number;
  roundsDone: number;
};

// Checkpoint only on a user action. Totals include previous attempts, but the
// current phase is calculated from the deadline every time the UI samples it.
type Checkpoint = Totals & {
  index: number;
  duration: number;
  creditedMs: number;
  pausedAt: number | null;
};

export interface TimerSession {
  id: string;
  minutes: number;
  remainingMs: number;
  deadline: number | null;
  // Both absent on original, minute-based timers.
  plan?: RunPlan;
  checkpoint?: Checkpoint;
}

export interface IntervalRecord {
  id: string;
  date: string;
  completedAt: number;
  durationSeconds: number;
  rounds: number;
  detail?: Totals & { plan: RunPlan; percent: number };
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

export function legacyPlan(minutes: number): RunPlan {
  const phases = makePhases(minutes);
  return {
    name: `${minutes} min intervals`, legacyMinutes: minutes,
    warm: phases[0].seconds, run: phases[1].seconds, recovery: phases[2].seconds,
    rounds: (phases.length - 2) / 2, cool: phases[phases.length - 1].seconds, finalRecovery: true
  };
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function validPlan(value: unknown): value is RunPlan {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const plan = value as RunPlan;
  if (typeof plan.name !== "string" || !plan.name.trim() || plan.name.length > 80 ||
      typeof plan.finalRecovery !== "boolean" || !integer(plan.rounds, 1, 99) ||
      !integer(plan.warm, 0, 3599) || !integer(plan.run, 1, 3599) ||
      !integer(plan.recovery, 0, 3599) || !integer(plan.cool, 0, 3599)) return false;
  if (plan.legacyMinutes === undefined) return true;
  if (!integer(plan.legacyMinutes, 1, 240)) return false;
  const original = legacyPlan(plan.legacyMinutes);
  return plan.warm === original.warm && plan.run === original.run && plan.recovery === original.recovery &&
    plan.rounds === original.rounds && plan.cool === original.cool && plan.finalRecovery;
}

export function planPhases(plan: RunPlan): Phase[] {
  if (!validPlan(plan)) throw new RangeError("Invalid interval plan.");
  if (plan.legacyMinutes !== undefined) return makePhases(plan.legacyMinutes);
  const phases: Phase[] = [];
  if (plan.warm) phases.push({ name: "Warm-up", kind: "warm", pace: "5–7 km/h", seconds: plan.warm });
  for (let round = 1; round <= plan.rounds; round++) {
    phases.push({ name: `Run ${round}`, kind: "run", pace: "8–10 km/h", seconds: plan.run });
    if (plan.recovery && (round < plan.rounds || plan.finalRecovery)) {
      phases.push({ name: `Recovery ${round}`, kind: "recovery", pace: "4–6 km/h", seconds: plan.recovery });
    }
  }
  if (plan.cool) phases.push({ name: "Cool-down", kind: "cool", pace: "4–5 km/h", seconds: plan.cool });
  return phases;
}

const prep: Phase = { name: "Get ready", kind: "warm", seconds: 5, pace: "" };

function initial(index: number, duration: number): Checkpoint {
  return { index, duration, pausedAt: null, elapsedMs: 0, runMs: 0, recoveryMs: 0,
    pausedMs: 0, creditedMs: 0, skipped: 0, roundsDone: 0 };
}

function lengthMs(phases: Phase[], from = 0) {
  let total = 0;
  for (let i = from; i < phases.length; i++) total += phases[i].seconds * 1000;
  return total;
}

export function startSession(plan: RunPlan, id: string, now: number): TimerSession {
  const total = lengthMs(planPhases(plan));
  const remainingMs = total + prep.seconds * 1000;
  return {
    id, plan: { ...plan }, minutes: Math.ceil(total / 60000),
    checkpoint: initial(-1, prep.seconds), remainingMs, deadline: now + remainingMs
  };
}

export function remainingMs(session: TimerSession, now: number) {
  const remaining = session.deadline === null ? session.remainingMs : session.deadline - now;
  const limit = session.plan ? session.remainingMs : session.minutes * 60000;
  return Math.max(0, Math.min(limit, remaining));
}

// Only mutate the working copy. A restart keeps actual time but receives no
// plan credit. Skipping only earns the fraction of the phase already timed.
function account(c: Checkpoint, phase: Phase | undefined, spent: number, restart = false) {
  if (!phase) return; // Preparation isn't exercise.
  c.elapsedMs += spent;
  if (phase.kind === "run") c.runMs += spent;
  if (phase.kind === "recovery") c.recoveryMs += spent;
  if (!restart) {
    c.creditedMs += Math.floor(spent * phase.seconds / c.duration);
    if (phase.kind === "run" && spent === c.duration * 1000) c.roundsDone++;
  }
}

function advance(c: Checkpoint, phases: Phase[]) {
  c.index++;
  c.duration = phases[c.index]?.seconds ?? 0;
}

// The deadline covers the current phase and every untouched phase after it.
// Subtracting that untouched tail gives the exact position, even after sleep.
function position(session: TimerSession, now: number) {
  const plan = session.plan ?? legacyPlan(session.minutes);
  const phases = planPhases(plan);
  const c = session.checkpoint ? { ...session.checkpoint } : initial(0, phases[0].seconds);
  const ms = remainingMs(session, now);
  let tail = lengthMs(phases, c.index + 1);
  while (c.index < phases.length && ms <= tail) {
    account(c, phases[c.index], c.duration * 1000);
    advance(c, phases);
    tail -= c.duration * 1000;
  }
  return { plan, phases, c, ms, phaseMs: ms - tail };
}

export function runSnapshot(session: TimerSession, now: number) {
  const { plan, phases, c, ms, phaseMs } = position(session, now);
  const totalMs = lengthMs(phases);
  const done = ms === 0;
  const index = Math.min(c.index, phases.length - 1);
  const preparing = index === -1;
  const phase = preparing ? prep : { ...phases[index], seconds: done ? phases[index].seconds : c.duration };
  account(c, phases[c.index], c.duration * 1000 - phaseMs);
  const { elapsedMs, runMs, recoveryMs, skipped, roundsDone, creditedMs } = c;
  const pausedMs = c.pausedMs + (c.pausedAt === null ? 0 : Math.max(0, now - c.pausedAt));
  let round = 0;
  for (let i = 0; i <= index; i++) if (phases[i].kind === "run") round++;
  return {
    plan, phase, next: phases[index + 1], index, round, playing: !done && session.deadline !== null,
    ms, phaseMs, secondsLeft: Math.ceil(phaseMs / 1000), elapsedMs, totalMs, pausedMs,
    skipped, roundsDone, runMs, recoveryMs, percent: Math.floor(100 * creditedMs / totalMs),
    preparing, done
  };
}

export type RunAction = "pause" | "resume" | "skip" | "restart" | "add" | "subtract" | "end";

export function changeRun(session: TimerSession, action: RunAction, now: number): TimerSession {
  const { c, phases, plan, phaseMs, ms } = position(session, now);
  if (!ms) return session;
  let playing = session.deadline !== null;
  let left = ms;
  const spent = c.duration * 1000 - phaseMs;
  switch (action) {
    case "pause":
      if (!playing) return session;
      playing = false;
      c.pausedAt = now;
      break;
    case "resume":
      if (playing) return session;
      playing = true;
      break;
    case "add":
    case "subtract": {
      const delta = action === "add" ? 10 : -10;
      if (c.index < 0 || c.duration + delta > 3599 || phaseMs + delta * 1000 < 1000) return session;
      c.duration += delta;
      left += delta * 1000;
      break;
    }
    case "restart":
      account(c, phases[c.index], spent, true);
      left += spent;
      break;
    case "skip":
      account(c, phases[c.index], spent);
      if (c.index >= 0) c.skipped++;
      left -= phaseMs;
      advance(c, phases);
      break;
    case "end":
      account(c, phases[c.index], spent);
      c.index = phases.length;
      c.duration = 0;
      left = 0;
      break;
  }
  if ((playing || left === 0) && c.pausedAt !== null) {
    c.pausedMs += Math.max(0, now - c.pausedAt);
    c.pausedAt = null;
  }
  return {
    ...session, plan, checkpoint: c, remainingMs: left,
    deadline: playing || left === 0 ? now + left : null
  };
}

export function phaseAt(phases: Phase[], elapsedSeconds: number) {
  let elapsed = elapsedSeconds;
  for (const [index, phase] of phases.entries()) {
    if (elapsed < phase.seconds) return { index, secondsLeft: phase.seconds - elapsed };
    elapsed -= phase.seconds;
  }
  return { index: phases.length - 1, secondsLeft: 0 };
}

function validCheckpoint(session: TimerSession, plan: RunPlan, c: Checkpoint) {
  const phases = planPhases(plan);
  const { index, duration, pausedAt } = c;
  const { minutes, deadline, remainingMs: left } = session;
  if (!integer(index, -1, phases.length) || minutes !== Math.ceil(lengthMs(phases) / 60000)) return false;
  if (deadline === null ? !integer(pausedAt, 0, 8.64e15) : pausedAt !== null) return false;
  const previous = phases.slice(0, Math.max(0, index));
  const runs = previous.filter(p => p.kind === "run").length;
  if (!integer(c.roundsDone, 0, runs) || !integer(c.skipped, 0, previous.length - c.roundsDone) ||
    !integer(c.creditedMs, c.roundsDone * plan.run * 1000, lengthMs(previous)) ||
    !integer(c.elapsedMs, 0, index === -1 ? 0 : 8.64e15) || !integer(c.runMs, c.roundsDone * 1000, c.elapsedMs) ||
    !integer(c.recoveryMs, 0, c.elapsedMs - c.runMs) || !integer(c.pausedMs, 0, 8.64e15)) return false;
  if (index === phases.length) return duration === 0 && left === 0 && deadline !== null;
  const tail = lengthMs(phases, index + 1);
  return integer(duration, 1, 3599) && (index === -1 ? duration === prep.seconds :
    (phases[index].seconds - duration) % 10 === 0) && integer(left, tail + 1, tail + duration * 1000);
}

export function readSession(value: string | null): TimerSession | null {
  if (!value) return null;
  try {
    const record = JSON.parse(value);
    if (!record || typeof record.id !== "string" || !record.id ||
      (record.deadline !== null && (!Number.isFinite(record.deadline) || record.deadline <= 0))) return null;
    if ("plan" in record || "checkpoint" in record) {
      return validPlan(record.plan) && record.checkpoint && integer(record.deadline ?? 0, 0, 8.64e15) &&
        validCheckpoint(record, record.plan, record.checkpoint) ? record : null;
    }
    if (!integer(record.minutes, 1, 240) || !Number.isFinite(record.remainingMs) ||
        record.remainingMs <= 0 || record.remainingMs > record.minutes * 60000) return null;
    return record;
  } catch {
    return null;
  }
}

export function makeRecord(session: TimerSession, completedAt: number): IntervalRecord {
  const end = new Date(completedAt);
  const date = [end.getFullYear(), String(end.getMonth() + 1).padStart(2, "0"), String(end.getDate()).padStart(2, "0")].join("-");
  if (session.plan) {
    const { plan, elapsedMs, runMs, recoveryMs, pausedMs, skipped, roundsDone, percent } = runSnapshot(session, completedAt);
    return {
      id: session.id, date, completedAt, durationSeconds: elapsedMs ? Math.max(1, Math.round(elapsedMs / 1000)) : 0,
      rounds: roundsDone, detail: { plan, elapsedMs, runMs, recoveryMs, pausedMs, skipped, roundsDone, percent }
    };
  }
  return { id: session.id, date, completedAt, durationSeconds: session.minutes * 60, rounds: makePhases(session.minutes).filter(p => p.kind === "run").length };
}

export function formatClock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
