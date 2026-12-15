"use client";

import { Download } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { artSrc, routines, thumbSrc } from "./workout";
import styles from "./Offline.module.css";

// These names also identify the two caches in public/sw.js.
const SHELL = "rashfit-shell-v1";
const MEDIA = "rashfit-media-v1";
const exercises = routines.flatMap(routine => routine.list);
const images = exercises.flatMap(move => [artSrc(move), thumbSrc(move)]);

type Status = "checking" | "unsupported" | "unavailable" | "ready" | "saving" | "partial" | "saved";
type Snapshot = { status: Status; saved: number };
const initial: Snapshot = { status: "checking", saved: 0 };
let snapshot = initial;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function report(status: Status, saved = 0) {
  snapshot = { status, saved };
  listeners.forEach(listener => listener());
}

async function cachedPaths(name: string) {
  const cache = await caches.open(name);
  return new Set((await cache.keys()).map(key => {
    const url = new URL(key.url);
    return url.pathname + url.search;
  }));
}

async function shellReady() {
  const saved = await cachedPaths(SHELL);
  const assets = document.querySelectorAll('script[src^="/_next/static/"], link[rel="stylesheet"][href^="/_next/static/"]');
  // The document alone is only a loading screen. Check the current build too.
  return saved.has("/") && Array.from(assets).every(asset =>
    saved.has(asset.getAttribute("src") || asset.getAttribute("href") || "")
  );
}

async function download(cache: Cache, path: string) {
  const response = await fetch(path, { headers: { "X-RashFit-Download": "1" } });
  if (!response.ok || response.redirected || !response.headers.get("content-type")?.startsWith("image/webp")) {
    throw new Error("Image unavailable.");
  }
  await cache.put(path, response);
}

async function pendingImages(refresh = false) {
  const saved = await cachedPaths(MEDIA);
  if (refresh && navigator.onLine) {
    // Upgrade only illustrations previously saved on this device. An old
    // thumbnail must never satisfy the check for its new revision.
    const cache = await caches.open(MEDIA);
    for (const path of images) {
      if (!path.includes("?") || saved.has(path) || !saved.has(path.split("?")[0])) continue;
      try {
        await download(cache, path);
        saved.add(path);
      } catch { break; }
    }
  }
  return images.filter(path => !saved.has(path));
}

async function checkOffline(refresh = false, finished = false) {
  try {
    const pending = await pendingImages(refresh);
    const shell = await shellReady();
    if (!finished && snapshot.status === "saving") return;
    report(shell ? (pending.length ? "ready" : "saved") : "unavailable", images.length - pending.length);
  } catch {
    report("unavailable");
  }
}

function serviceWorkers() {
  // Some private browsing policies expose a getter that throws on access.
  try { return navigator.serviceWorker; }
  catch { return null; }
}

async function setup() {
  const workers = serviceWorkers();
  if (process.env.NODE_ENV !== "production" || !window.isSecureContext || !workers || !("caches" in window)) {
    report("unsupported");
    return;
  }
  let hasWorker = false;
  try {
    hasWorker = !!workers.controller;
    if (hasWorker) await checkOffline();
    const registration = await workers.register("/sw.js", { scope: "/", updateViaCache: "none" });
    const worker = registration.installing ?? registration.waiting;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "activated" || worker.state === "redundant") void checkOffline(true);
    });
    if (registration.active && !worker) await checkOffline(true);
  } catch {
    // A previously installed worker can still open the app during an outage.
    if (!hasWorker) report("unavailable");
  }
}

export function OfflineRegistration() {
  useEffect(() => {
    void setup();
    function onMessage(event: MessageEvent) {
      if (event.data === "shell-checked") void checkOffline();
    }
    const workers = serviceWorkers();
    workers?.addEventListener("message", onMessage);
    window.addEventListener("online", setup);
    return () => {
      workers?.removeEventListener("message", onMessage);
      window.removeEventListener("online", setup);
    };
  }, []);
  return null;
}

// Keep the download running when the user switches screens. Only fetch a
// pair at a time and preserve completed files across interrupted attempts.
async function saveImages() {
  if (snapshot.status === "saving") return;
  report("saving", snapshot.saved);
  try {
    const cache = await caches.open(MEDIA);
    const pending = await pendingImages();
    let saved = images.length - pending.length;
    for (let i = 0; i < pending.length; i += 2) {
      await Promise.all(pending.slice(i, i + 2).map(path => download(cache, path)));
      saved = Math.min(images.length, saved + 2);
      report("saving", saved);
    }
    await checkOffline(false, true);
  } catch {
    report("partial", snapshot.saved);
  }
}

async function retryShell() {
  await setup();
  if (snapshot.status === "unavailable") serviceWorkers()?.controller?.postMessage("repair-shell");
}

export function Offline() {
  if (process.env.NEXT_PUBLIC_RASHFIT_IOS === "1") {
    return <div className={styles.offline}>
      <p role="status">Offline ready · All {exercises.length} exercises and illustrations are included.</p>
    </div>;
  }
  return <WebOffline />;
}

function WebOffline() {
  const { status, saved } = useSyncExternalStore(subscribe, () => snapshot, () => initial);
  useEffect(() => {
    if (snapshot.status === "ready" || snapshot.status === "saved") void checkOffline();
  }, []);

  const messages = {
    checking: "Preparing offline workouts…",
    unsupported: "Offline workouts require a secure connection and browser storage.",
    unavailable: "Offline storage unavailable. Reconnect or check your browser settings.",
    ready: "Timers and routines work offline. Save the illustrations before leaving Wi-Fi (about 8 MB).",
    saving: `Saving illustrations · ${Math.floor(saved / images.length * 100)}%`,
    partial: "Download paused. Check your connection and available space, then retry.",
    saved: `Offline ready · All ${exercises.length} exercises and illustrations saved.`,
  };

  return (
    <div className={styles.offline}>
      <p role={status === "saving" ? undefined : "status"}>{messages[status]}</p>
      {(status === "ready" || status === "partial" || status === "unavailable") && (
        <button type="button" onClick={status === "unavailable" ? retryShell : saveImages}>
          <Download size={18} aria-hidden />
          {status === "ready" ? "Save all illustrations" : "Retry"}
        </button>
      )}
      {status === "saving" && (
        <progress max={images.length} value={saved} aria-label="Illustrations saved" />
      )}
      <p className={styles.install}>Back up your history first. In Safari, tap Share → Add to Home Screen. Keep “Open as Web App” on if shown. Check history and offline status again in the installed app. It may use separate storage.</p>
    </div>
  );
}
