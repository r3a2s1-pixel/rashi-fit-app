import { storage } from "./storage.ts";
import { backupSettings, readSetting } from "./backupSettings.ts";
import { workoutData } from "../data/workoutData.ts";
import type { GymSession } from "./gymSession.ts";
import { HISTORY_PREFIX, planPhases, validPlan, type IntervalRecord } from "./intervalTimer.ts";

// Keep the original key spaces. Only failed writes need a tab-local fallback.
// Mirroring successful writes here would resurrect records discarded in another tab.
const GYM_PREFIX = "rashi-fit:gym:1:";
const pendingGym = new Map<string, GymSession>();
const pendingRuns = new Map<string, IntervalRecord>();

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]+$/.test(value);
}

function timestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
}

function gymRecord(value: unknown): GymSession | null {
  if (!value || typeof value !== "object") return null;
  const { id, day, block, started, updated, finished, current, marks } = value as Partial<GymSession>;
  const plan = workoutData.find(item => item.dayNumber === day);
  if (!plan || !validId(id) || (block !== "warmup" && block !== "stretch") ||
    !timestamp(started) || !timestamp(updated) || !(finished === null || timestamp(finished)) ||
    !marks || typeof marks !== "object" || Array.isArray(marks)) return null;

  const items = block === "warmup" ? plan.warmups : plan.stretches;
  const ids = new Set(items.map(item => item.id));
  if (!(current === null || (typeof current === "string" && ids.has(current))) ||
    !Object.entries(marks).every(([key, mark]) => ids.has(key) && (mark === "completed" || mark === "skipped"))) {
    return null;
  }
  return { id, day: plan.dayNumber, block, started, updated, finished, current, marks: { ...marks } };
}

function runRecord(value: unknown): IntervalRecord | null {
  if (!value || typeof value !== "object") return null;
  const { id, date, completedAt, durationSeconds, rounds, detail } = value as Partial<IntervalRecord>;
  if (!validId(id) || !timestamp(completedAt) || typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date ||
    typeof durationSeconds !== "number" || typeof rounds !== "number" || !Number.isInteger(rounds)) return null;
  if (detail === undefined) {
    if (durationSeconds % 60 !== 0 || durationSeconds < 60 || durationSeconds > 14400 ||
      rounds < 1 || rounds > 4) return null;
    return { id, date, completedAt, durationSeconds, rounds };
  }
  if (!detail || typeof detail !== "object") return null;
  const { plan, elapsedMs, runMs, recoveryMs, pausedMs, skipped, roundsDone, percent } = detail;
  if (!validPlan(plan) || !timestamp(elapsedMs) || !elapsedMs || !timestamp(runMs) || !timestamp(recoveryMs) ||
    !timestamp(pausedMs) || runMs + recoveryMs > elapsedMs ||
    durationSeconds !== Math.max(1, Math.round(elapsedMs / 1000)) ||
    rounds !== roundsDone || rounds < 0 || rounds > plan.rounds || runMs < rounds * 1000 ||
    !Number.isInteger(skipped) || skipped < 0 || skipped + rounds > planPhases(plan).length ||
    !Number.isInteger(percent) || percent < 0 || percent > 100 ||
    (percent === 100 && (rounds !== plan.rounds || skipped !== 0))) return null;
  const { name, warm, run, recovery, cool, finalRecovery, legacyMinutes } = plan;
  const savedPlan = { name, warm, run, recovery, rounds: plan.rounds, cool, finalRecovery,
    ...(legacyMinutes === undefined ? {} : { legacyMinutes }) };
  return {
    id, date, completedAt, durationSeconds, rounds,
    detail: { plan: savedPlan, elapsedMs, runMs, recoveryMs, pausedMs, skipped, roundsDone, percent }
  };
}

type Entry = GymSession | IntervalRecord;

function load<T extends Entry>(prefix: string, parse: (value: unknown) => T | null, pending: Map<string, T>) {
  const records = new Map(pending);
  try {
    for (let i = 0; i < storage().length; i++) {
      const key = storage().key(i);
      if (!key?.startsWith(prefix)) continue;
      const raw = storage().getItem(key);
      if (!raw) continue;
      try {
        const item = parse(JSON.parse(raw));
        if (!item || key !== prefix + item.id) continue;
        const unsaved = pending.get(item.id);
        if (unsaved && "updated" in item && "updated" in unsaved && unsaved.updated >= item.updated) continue;
        records.set(item.id, item);
      } catch { /* One corrupt entry should not hide the rest of the history. */ }
    }
  } catch { /* Browser storage is disabled. The current visit still works. */ }
  return [...records.values()];
}

export function readSessions(): GymSession[] {
  return load(GYM_PREFIX, gymRecord, pendingGym).sort((a, b) => b.updated - a.updated);
}

export function readRuns(): IntervalRecord[] {
  return load(HISTORY_PREFIX, runRecord, pendingRuns).sort((a, b) => b.completedAt - a.completedAt);
}

function persist<T extends Entry>(prefix: string, item: T | null, pending: Map<string, T>): boolean {
  if (!item) return false;
  try {
    const key = prefix + item.id;
    // Interval completions are immutable. Replaying an expired timer is idempotent.
    const existing = prefix === HISTORY_PREFIX ? storage().getItem(key) : null;
    if (existing === null) storage().setItem(key, JSON.stringify(item));
    else if (runRecord(JSON.parse(existing))?.id !== item.id) {
      pending.set(item.id, item);
      return false;
    }
    pending.delete(item.id);
    return true;
  } catch {
    pending.set(item.id, item);
    return false;
  }
}

export function saveSession(item: GymSession): boolean {
  return persist(GYM_PREFIX, gymRecord(item), pendingGym);
}

export function saveRun(record: IntervalRecord): boolean {
  return persist(HISTORY_PREFIX, runRecord(record), pendingRuns);
}

export function discardSession(session: GymSession): boolean {
  if (session.finished !== null) return false;
  const key = GYM_PREFIX + session.id;
  const pending = pendingGym.get(session.id);
  if (pending && (pending.finished !== null || pending.updated > session.updated)) return false;
  let raw: string | null = null;
  try { raw = storage().getItem(key); }
  catch { if (!pending) return false; } // This visit may only have in-memory progress.
  if (raw !== null) {
    try {
      // A second tab may have already finished this session.
      const stored = gymRecord(JSON.parse(raw));
      if (!stored || stored.id !== session.id || stored.finished !== null || stored.updated > session.updated) return false;
      storage().removeItem(key);
    } catch { return false; }
  }
  pendingGym.delete(session.id);
  try {
    const prefix = "rashi-fit:hold:" + session.id + ":";
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const hold = sessionStorage.key(i);
      if (hold?.startsWith(prefix)) sessionStorage.removeItem(hold);
    }
  } catch { /* Session storage is optional. */ }
  return true;
}

export function backupHistory(): string {
  // The original version 1 reader ignores this optional settings array.
  return JSON.stringify({ app: "RashFit", version: 1, exportedAt: Date.now(),
    gym: readSessions(), runs: readRuns(), settings: backupSettings() });
}

export function restoreHistory(raw: string): { added: number; skipped: number } {
  const invalid = new Error("Choose a valid RashFit history backup.");
  let data;
  try { data = JSON.parse(raw); } catch { throw invalid; }
  if (data?.app !== "RashFit" || data.version !== 1 || !Array.isArray(data.gym) || !Array.isArray(data.runs)) {
    throw invalid;
  }

  // Never overwrite an existing key, even if its value is unreadable or newer.
  let added = 0;
  let skipped = 0;
  function add(prefix: string, item: Entry | null, pending: ReadonlyMap<string, Entry>) {
    if (!item || pending.has(item.id) || storage().getItem(prefix + item.id) !== null) {
      skipped++;
      return;
    }
    storage().setItem(prefix + item.id, JSON.stringify(item));
    added++;
  }

  try {
    for (const item of data.gym) {
      const record = gymRecord(item);
      if (record) {
        const plan = workoutData.find(day => day.dayNumber === record.day)!;
        const length = (record.block === "warmup" ? plan.warmups : plan.stretches).length;
        const allMarked = Object.keys(record.marks).length === length;
        // Only imports are subject to the stronger check. Never rewrite legacy records.
        if (record.finished === null ? allMarked : !record.finished || !allMarked || record.current !== null) {
          skipped++;
          continue;
        }
      }
      add(GYM_PREFIX, record, pendingGym);
    }
    for (const item of data.runs) add(HISTORY_PREFIX, runRecord(item), pendingRuns);
    if (Array.isArray(data.settings)) {
      for (const item of data.settings) {
        const entry = readSetting(item);
        if (!entry || storage().getItem(entry.key) !== null) {
          skipped++;
          continue;
        }
        storage().setItem(entry.key, entry.value);
        added++;
      }
    }
  } catch {
    throw new Error(`Restored ${added} before storage became unavailable. Check free space and retry the same file.`);
  }
  return { added, skipped };
}
