import type { PreferencesPlugin } from "@capacitor/preferences";

type DeviceStore = Pick<PreferencesPlugin, "get" | "set" | "keys" | "remove">;
type Store = Pick<Storage, "key" | "length" | "getItem" | "setItem" | "removeItem">;
const prefix = "rashi-fit:";
const journal = "rashfit-pending-v1:";

// Keep the existing synchronous API for the workout engine. Preferences is
// the durable store. WKWebView storage holds the cache and unacknowledged edits.
export async function openDeviceStore(device: DeviceStore, cache: Store | undefined, warn: () => void) {
  const values = new Map<string, string>();
  const { keys } = await device.keys();
  await Promise.all(keys.filter(key => key.startsWith(prefix)).map(async key => {
    const { value } = await device.get({ key });
    if (value !== null) values.set(key, value);
  }));

  const pending = new Map<string, string | null>();
  let queue = Promise.resolve();
  let index: string[] | undefined;

  function cacheValue(key: string, value: string | null) {
    if (value === null) cache?.removeItem(key);
    else cache?.setItem(key, value);
  }

  function enqueue(key: string, value: string | null) {
    pending.set(key, value);
    queue = queue.then(async () => {
      if (pending.get(key) !== value) return; // A later edit replaced this one.
      if (value === null) await device.remove({ key });
      else await device.set({ key, value });
      if (pending.get(key) !== value) return;
      cacheValue(key, value);
      cache?.removeItem(journal + key);
      pending.delete(key);
    }).catch(warn);
  }

  function write(key: string, value: string | null) {
    if (!key.startsWith(prefix)) throw new Error("Invalid workout storage key.");
    // Store the edit before crossing the asynchronous bridge. A null journal
    // entry prevents a discarded draft or deleted programme from reappearing.
    try { cache?.setItem(journal + key, JSON.stringify(value)); }
    catch { warn(); }
    if (value === null) values.delete(key);
    else values.set(key, value);
    index = undefined;
    enqueue(key, value);
  }

  if (cache) {
    try {
      const localKeys = Array.from({ length: cache.length }, (_, i) => cache.key(i) ?? "");
      for (const key of localKeys) {
        if (!key.startsWith(journal + prefix)) continue;
        try {
          const value: unknown = JSON.parse(cache.getItem(key) ?? "");
          if (value === null || typeof value === "string") write(key.slice(journal.length), value);
          else warn();
        } catch { warn(); }
      }
      for (const key of localKeys) {
        if (!key.startsWith(prefix) || pending.has(key)) continue;
        const value = cache.getItem(key);
        if (value === null) continue;
        if (!values.has(key)) write(key, value); // Upgrade an older local-only install.
        else if (values.get(key) !== value) warn(); // Keep both copies on an unexplained conflict.
      }
      for (const [key, value] of values) {
        if (!pending.has(key) && cache.getItem(key) === null) cacheValue(key, value);
      }
    } catch { warn(); }
  }

  return {
    get length() { return values.size; },
    key(i: number) { return (index ??= Array.from(values.keys()))[i] ?? null; },
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) { write(key, value); },
    removeItem(key: string) { write(key, null); },
    async flush() {
      await queue;
      // Retry transient errors once. An interrupted retry remains journaled.
      for (const [key, value] of pending) enqueue(key, value);
      await queue;
    },
  };
}

let deviceStore: Awaited<ReturnType<typeof openDeviceStore>> | undefined;
let preparation: Promise<void> | undefined;
let failed = false;
export const storageFailed = () => failed;
export const storage = (): Store => deviceStore ?? localStorage;
export const storageWarning = "rashfit:storage-warning";

function warn() {
  failed = true;
  window.dispatchEvent(new Event(storageWarning));
}

async function initialize() {
  if (process.env.NEXT_PUBLIC_RASHFIT_IOS !== "1") return;
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.getPlatform() !== "ios") return;
  const { Preferences } = await import("@capacitor/preferences");
  let cache: Store | undefined;
  try { cache = window.localStorage; } catch { warn(); }
  deviceStore = await openDeviceStore(Preferences, cache, warn);
}

// Called once before mounting training hooks. A failed preferences read must
// never lead to a blank screen or copying an empty cache over native data.
export function prepareStorage(): Promise<void> {
  return preparation ??= initialize().catch(warn);
}

export async function flushStorage() {
  await deviceStore?.flush();
}
