import { workoutData, type Exercise, type WorkoutDay } from "../data/workoutData";

export type Block = "warmup" | "stretch";
export type Mark = "completed" | "skipped";
export type GymSession = {
  id: string;
  day: number;
  block: Block;
  started: number;
  updated: number;
  finished: number | null;
  current: string | null;
  marks: Record<string, Mark>;
};

const prefix = "rashi-fit:gym:1:";
const memory = new Map<string, GymSession>();
export const blockLabel = (day: WorkoutDay, block: Block) =>
  block === "stretch" ? "Stretch" : day.warmups[0]?.type === "recovery" ? "Active recovery" : "Warmup";
export const exercisesFor = (day: WorkoutDay, block: Block) =>
  block === "warmup" ? day.warmups : day.stretches;

function parseSession(raw: string | null): GymSession | null {
  if (!raw) return null;
  try {
    const item = JSON.parse(raw);
    if (!item || typeof item.id !== "string" || !workoutData.some(d => d.dayNumber === item.day)
      || !["warmup", "stretch"].includes(item.block) || !Number.isFinite(item.started)
      || !Number.isFinite(item.updated) || !(item.finished === null || Number.isFinite(item.finished))
      || !item.marks || typeof item.marks !== "object" || Array.isArray(item.marks)
      || !Object.values(item.marks).every(m => m === "completed" || m === "skipped")) return null;
    return item;
  } catch { return null; }
}

export function readSessions(): GymSession[] {
  const sessions = new Map(memory);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const item = parseSession(localStorage.getItem(key));
      if (item && item.updated >= (sessions.get(item.id)?.updated ?? 0)) sessions.set(item.id, item);
    }
  } catch { /* The current visit can still use its in-memory sessions. */ }
  return [...sessions.values()].sort((a, b) => b.updated - a.updated);
}

export function saveSession(item: GymSession): boolean {
  memory.set(item.id, item);
  try {
    localStorage.setItem(prefix + item.id, JSON.stringify(item));
    return true;
  } catch { return false; }
}

export function newSession(day: WorkoutDay, block: Block): GymSession {
  const now = Date.now();
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random().toString(36).slice(2)}`,
    day: day.dayNumber, block, started: now, updated: now, finished: null, current: null, marks: {},
  };
}

export function markExercise(session: GymSession, exercises: Exercise[], id: string, mark: Mark): GymSession {
  const marks = { ...session.marks, [id]: mark };
  const index = exercises.findIndex(ex => ex.id === id);
  const ordered = [...exercises.slice(index + 1), ...exercises.slice(0, index + 1)];
  const next = ordered.find(ex => !marks[ex.id]);
  const now = Date.now();
  return { ...session, marks, current: next?.id ?? null, finished: next ? null : session.finished ?? now, updated: now };
}

export function readGymResume() {
  const session = readSessions().find(s => !s.finished);
  if (!session) return null;
  const day = workoutData.find(d => d.dayNumber === session.day)!;
  const list = exercisesFor(day, session.block);
  return {
    label: `${day.title} · ${blockLabel(day, session.block)}`,
    completed: list.filter(ex => session.marks[ex.id] === "completed").length,
    total: list.length,
  };
}
