import { workoutData, type Exercise, type WorkoutDay } from "../data/workoutData.ts";
import { readSessions } from "./history.ts";

export { discardSession, readSessions, saveSession } from "./history.ts";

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

export const blockLabel = (day: WorkoutDay, block: Block) =>
  block === "stretch" ? "Stretch" : day.warmups[0]?.type === "recovery" ? "Active recovery" : "Warmup";
export const exercisesFor = (day: WorkoutDay, block: Block) =>
  block === "warmup" ? day.warmups : day.stretches;

export function newSession(day: WorkoutDay, block: Block): GymSession {
  const now = Date.now();
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random().toString(36).slice(2)}`,
    day: day.dayNumber, block, started: now, updated: now, finished: null, current: null, marks: {},
  };
}

export function markExercise(session: GymSession, exercises: Exercise[], id: string, mark: Mark): GymSession {
  const index = exercises.findIndex(ex => ex.id === id);
  if (index < 0) return session;
  const marks = { ...session.marks, [id]: mark };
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
