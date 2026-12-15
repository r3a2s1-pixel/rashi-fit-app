import { workoutData, type Exercise, type WorkoutDay } from "../data/workoutData.ts";
import { blockLabel, exercisesFor, type Block, type GymSession } from "./gymSession.ts";
import { makePhases, phaseAt, remainingMs, type TimerSession } from "./intervalTimer.ts";
export const blocks: Block[] = ["warmup", "stretch"];
export const routines = workoutData.flatMap(day => blocks.map(block => {
  const name = blockLabel(day, block);
  const title = day.dayNumber === 7 ? block === "warmup" ? name : "Recovery stretch" : day.title + " " + name.toLowerCase();
  return {
    day,
    block,
    title,
    name,
    list: exercisesFor(day, block),
    path: "routine/" + day.dayNumber + "/" + block
  };
}));
export type Routine = typeof routines[number];
export const findRoutine = (s: Pick<GymSession, "day" | "block">) => routines.find(r => r.day.dayNumber === s.day && r.block === s.block)!;
export const forDay = (day: WorkoutDay) => routines.filter(r => r.day === day);
export const forMove = (id: string) => routines.find(r => r.list.some(x => x.id === id));
export const draftOf = (records: GymSession[], r: Routine) => records.find(s => !s.finished && s.day === r.day.dayNumber && s.block === r.block);
export const firstPending = (r: Routine, s?: GymSession) => r.list.find(x => x.id === s?.current) ?? r.list.find(x => !s?.marks[x.id]) ?? r.list[0];
export const countDone = (s: GymSession) => Object.values(s.marks).filter(m => m === "completed").length;
export const firstMovePath = (r: Routine, s?: GymSession) => "move/" + firstPending(r, s).id;
export const validMinutes = (m: number) => Number.isInteger(m) && m >= 1 && m <= 240;
export const artSrc = (x: Exercise) => x.image.split("?")[0].replace("/images/", "/art/").replace(".png", ".webp")
  + (["s1-2", "s3-3", "w1-6"].includes(x.id) ? "?v=2" : "");
// Match the original written prescription when another routine contains a
// clearer depiction of the same move. Retain every original asset offline.

const alternateArt: Record<string, string> = {
  "s2-5": "s7-3",
  "w2-3": "w1-4",
  "w4-6": "w2-5",
  "s6-1": "s2-1",
};

export function illustration(x: Exercise) {
  const alt = alternateArt[x.id];
  return forMove(alt)?.list.find(item => item.id === alt) ?? x;
}
export const thumbSrc = (x: Exercise) => artSrc(x).replace("/art/", "/thumbnails/");

export function favoriteTitle(path: string) {
  const [kind, id] = path.split("/");
  if (kind === "move") return forMove(id)?.list.find(x => x.id === id)?.name;
  if (kind === "intervals" && validMinutes(Number(id))) return id + " min intervals";
  return routines.find(r => r.path === path)?.title;
}

// Explicit seconds per side or direction, mirroring the original timer defaults.
// A user's adjustment is scoped to the active exercise, never the prescription.
const durations: Record<string, number> = {
  "w1-1": 300,
  "w1-5": 20,
  "w2-1": 300,
  "w2-2": 20,
  "w3-1": 300,
  "w4-1": 300,
  "w4-2": 20,
  "w5-1": 180,
  "w5-2": 20,
  "w5-3": 20,
  "w6-1": 180,
  "w6-2": 20,
  "w7-1": 900,
  "w7-2": 300,
  "s7-4": 60
};
const sides = new Set("s1-2 s1-4 s2-2 s2-4 s3-1 s3-2 s3-3 s3-4 s3-5 s4-1 s4-2 s4-4 s5-1 s5-2 s5-3 s5-4 s6-2".split(" "));

export function dose(id: string) {
  const type = id === "w2-2" || id === "w4-2" ? "direction" : sides.has(id) ? "side" : "single";
  return {
    type,
    parts: type === "single" ? 1 : 2,
    seconds: durations[id] ?? (id.startsWith("s") ? 30 : 0)
  };
}
export type Hold = {
  sessionId: string;
  id: string;
  seconds: number;
  left: number;
  end: number | null;
};

export function holdState(h: Hold, now: number) {
  const {
    type,
    parts
  } = dose(h.id);
  const total = h.seconds * parts * 1000;
  const ms = Math.max(0, Math.min(total, h.end === null ? h.left : h.end - now));
  const second = parts === 2 && ms <= h.seconds * 1000;
  const label = !ms ? "Timer finished" : type === "direction" ? second ? "Reverse" : "Forward" : type === "side" ? second ? "Side 2" : "Side 1" : "";
  return {
    ms,
    second,
    label,
    playing: h.end !== null && ms > 0,
    secondsLeft: Math.ceil(ms / 1000) - (parts === 2 && !second ? h.seconds : 0)
  };
}

export function createHold(id: string, sessionId: string, seconds: number, now: number): Hold {
  const left = seconds * dose(id).parts * 1000;
  return {
    id,
    sessionId,
    seconds,
    left,
    end: now + left
  };
}

export function readHold(raw: unknown, s: GymSession, id: string): Hold | undefined {
  if (!raw || typeof raw !== "object") return;
  const h = raw as Hold;
  if (!dose(id).seconds || h.id !== id || h.sessionId !== s.id || s.finished || !Number.isInteger(h.seconds) || h.seconds < 1 || h.seconds > 7200 || !Number.isFinite(h.left) || h.left < 0 || h.left > h.seconds * dose(id).parts * 1000 || !(h.end === null || Number.isFinite(h.end) && h.end > 0)) return;
  return h;
}

export function runState(run: TimerSession, now: number) {
  const phases = makePhases(run.minutes);
  const ms = remainingMs(run, now);
  const pos = phaseAt(phases, run.minutes * 60 - Math.ceil(ms / 1000));
  return {
    ...pos,
    ms,
    phase: phases[pos.index],
    next: phases[pos.index + 1],
    playing: run.deadline !== null && ms > 0
  };
}

export function pauseRun(run: TimerSession, now: number) {
  const remaining = remainingMs(run, now);
  return remaining > 0 ? {
    ...run,
    remainingMs: remaining,
    deadline: null
  } : run;
}

export function idAt(now: number) {
  return globalThis.crypto?.randomUUID?.() ?? now + "-" + Math.random().toString(36).slice(2);
}
export const localDate = (stamp: number) => new Date(stamp).toLocaleDateString("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric"
});
export const localTime = (stamp: number) => new Date(stamp).toLocaleTimeString("en-US", {
  hour: "numeric",
  minute: "2-digit"
});
