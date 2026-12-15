import { storage } from "./storage.ts";
import { validPlan, type RunPlan } from "./intervalTimer.ts";

export const defaults: RunPlan = { name: "Custom intervals", warm: 300, run: 120, recovery: 90, rounds: 5, cool: 300, finalRecovery: false };
export type Programme = { id: string; plan: RunPlan };
const prefix = "rashi-fit:programme:";
export const draftKey = "rashi-fit:run-builder";
const isId = (id: string) => /^p-[a-zA-Z0-9_-]+$/.test(id);
export const isProgrammeKey = (key: string) => key.startsWith(prefix) && isId(key.slice(prefix.length));

export function programme(id: string): Programme | undefined {
  if (!isId(id)) return;
  try {
    const plan = JSON.parse(storage().getItem(prefix + id) || "null");
    if (validPlan(plan)) return { id, plan };
  } catch { /* A single damaged programme should not block the library. */ }
}

export function library() {
  const entries: Programme[] = [];
  try {
    for (let i = 0; i < storage().length; i++) {
      const key = storage().key(i);
      if (!key?.startsWith(prefix)) continue;
      const row = programme(key.slice(prefix.length));
      if (row) entries.push(row);
    }
  } catch { /* Storage may be unavailable in private browsing. */ }
  return entries.sort((a, b) => a.plan.name.localeCompare(b.plan.name));
}

export function matchingProgramme(plan: RunPlan) {
  return library().find(row => {
    const a = row.plan;
    return a.name === plan.name && a.legacyMinutes === plan.legacyMinutes &&
      a.warm === plan.warm && a.run === plan.run && a.recovery === plan.recovery &&
      a.rounds === plan.rounds && a.cool === plan.cool && a.finalRecovery === plan.finalRecovery;
  });
}

export function saveProgramme(id: string, plan: RunPlan) {
  if (!isId(id) || !validPlan(plan)) return false;
  try {
    storage().setItem(prefix + id, JSON.stringify(plan));
    return true;
  } catch { return false; }
}

export function deleteProgramme(id: string) {
  if (!isId(id)) return false;
  try { storage().removeItem(prefix + id); return true; }
  catch { return false; }
}

// The builder draft is separate from immutable snapshots in run history.
export function rememberPlan(plan: RunPlan) {
  try { storage().setItem(draftKey, JSON.stringify(plan)); }
  catch { /* The next session can still start with the defaults. */ }
}

export function lastPlan(): RunPlan {
  try {
    const saved = JSON.parse(storage().getItem(draftKey) || "null");
    if (validPlan(saved)) return saved;
  } catch { /* Use defaults. */ }
  return defaults;
}
