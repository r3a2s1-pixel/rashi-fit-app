import { storage } from "./storage.ts";
import { draftKey, isProgrammeKey } from "./programmes.ts";
import { validPlan } from "./intervalTimer.ts";
import { coachMode } from "./runCues.ts";

export const prefKey = "rashi-fit:preferences:1";
export const alertKey = "rashi-fit:interval-alerts";
export const coachKey = "rashi-fit:run-coach";

// Only the settings understood by this release can cross devices. Never
// import a clock, hold, storage journal or arbitrary key from a JSON file.
export function readSetting(input: unknown) {
  if (!input || typeof input !== "object") return;
  const { key, value } = input as { key?: unknown; value?: unknown };
  if (typeof key !== "string" || typeof value !== "string") return;
  if (key === alertKey && (value === "on" || value === "off")) return { key, value };
  if (key === coachKey && coachMode(value, null) === value) return { key, value };
  if (key !== prefKey && key !== draftKey && !isProgrammeKey(key)) return;
  let data;
  try { data = JSON.parse(value); } catch { return; }
  if (key === prefKey) {
    if (typeof data?.auto !== "boolean" || !Array.isArray(data.favorites)) return;
    // loadPrefs also resolves each route against the installed workouts and library.
    const favorites = data.favorites.filter((path: unknown) => typeof path === "string" &&
      /^(move\/[ws]\d+-\d+|routine\/[1-7]\/(warmup|stretch)|intervals\/(\d{1,3}|p-[a-zA-Z0-9_-]+))$/.test(path));
    return { key, value: JSON.stringify({ auto: data.auto, favorites: [...new Set(favorites)] }) };
  }
  if (!validPlan(data)) return;
  const { name, warm, run, recovery, rounds, cool, finalRecovery, legacyMinutes } = data;
  return { key, value: JSON.stringify({ name, warm, run, recovery, rounds, cool, finalRecovery, legacyMinutes }) };
}

export function backupSettings() {
  const settings = [];
  try {
    const store = storage();
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key?.startsWith("rashi-fit:")) continue;
      const entry = readSetting({ key, value: store.getItem(key) });
      if (entry) settings.push(entry);
    }
  } catch { /* History still includes records from this visit when storage is blocked. */ }
  return settings;
}
