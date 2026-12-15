// RashFit is a single document with hash navigation. Cache only this document
// and its static files. Never cache outside links, API calls or backup files.
const SHELL = "rashfit-shell-v1";
const MEDIA = "rashfit-media-v1";
const mediaPath = /^\/(art|thumbnails)\/[\w-]+\/[\w-]+\.webp$/;
const chunkPath = /^\/_next\/static\/[\w./~-]+\.(js|css|woff2)$/;
const icons = ["/today.webp", "/mark.svg", "/mark-192.png", "/apple-icon.png", "/icon.png", "/favicon.ico", "/manifest.webmanifest"];

function buildAssets(html) {
  // The Next build hashes change on every release. Discover the exact assets
  // from the returned HTML, including the runtime loaded with rel=preload.
  const files = new Set();
  for (const [, path] of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)) {
    if (chunkPath.test(new URL(path, location.origin).pathname)) files.add(path);
  }
  return files;
}

async function saveShell(response) {
  if (!response.ok || response.redirected || !response.headers.get("content-type")?.includes("text/html")) {
    throw new Error("Could not load RashFit.");
  }
  const html = await response.clone().text();
  const files = buildAssets(html);
  if (!files.size || !html.includes("/manifest.webmanifest")) throw new Error("Incomplete app shell.");

  const cache = await caches.open(SHELL);
  const previous = await cache.match("/", { ignoreVary: true });
  await Promise.all([...files].map(async path => {
    if (await cache.match(path)) return;
    const asset = await fetch(path);
    if (!asset.ok || asset.redirected || asset.headers.get("content-type")?.includes("text/html")) {
      throw new Error("Could not save an app file.");
    }
    await cache.put(path, asset);
  }));
  // A failed update leaves the previous working document and chunks intact.
  await cache.put("/", response);
  // The fallback page can still be loading when a slow update finishes.
  if (previous) for (const path of buildAssets(await previous.text())) files.add(path);
  const stale = (await cache.keys()).filter(key => {
    const url = new URL(key.url);
    return chunkPath.test(url.pathname) && !files.has(url.pathname + url.search);
  });
  await Promise.all(stale.map(key => cache.delete(key)));
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    await saveShell(await fetch("/", { cache: "no-cache" }));
    const cache = await caches.open(SHELL);
    await Promise.allSettled(icons.map(path => cache.add(path)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (/^rashfit-(shell|media)-v\d+$/.test(key) && key !== SHELL && key !== MEDIA) {
        await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});

// Retry can repair a partially evicted shell without reloading a live timer.
self.addEventListener("message", event => {
  if (event.data !== "repair-shell") return;
  event.waitUntil((async () => {
    try {
      await saveShell(await fetch("/", { cache: "no-cache" }));
    } catch { /* Settings checks actual cache contents before reporting ready. */ }
    event.source?.postMessage("shell-checked");
  })());
});

async function staticFile(request, name) {
  const cache = await caches.open(name).catch(() => null);
  const cached = await cache?.match(request, { ignoreVary: true, ignoreSearch: name === SHELL }).catch(() => null);
  if (cached) return cached;
  const response = await fetch(request);
  const type = response.headers.get("content-type") || "";
  const valid = name === MEDIA ? type.startsWith("image/webp") : !type.includes("text/html");
  if (cache && response.ok && !response.redirected && valid) {
    // Storage failure must not block an online workout.
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

// On flaky gym Wi-Fi a navigation can hang long after the signal is lost.
// Let a late response update the next launch without blocking this one.
async function openWorkout(network) {
  let timer;
  try {
    const timeout = new Promise(resolve => { timer = setTimeout(resolve, 2500); });
    const response = await Promise.race([network.catch(() => null), timeout]);
    if (response) return response;
    const saved = await caches.match("/", { cacheName: SHELL, ignoreVary: true }).catch(() => null);
    return saved || network.catch(() => Response.error());
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    const network = fetch(request).then(response => {
      if (response.status >= 500) throw new Error("Server unavailable.");
      return response;
    });
    if (!url.search) event.waitUntil(network.then(response => saveShell(response.clone())).catch(() => {}));
    event.respondWith(openWorkout(network));
  } else if (mediaPath.test(url.pathname) && (!url.search || /^\?v=\d+$/.test(url.search))) {
    // Explicit downloads in Settings write directly to Cache Storage.
    if (!request.headers.has("X-RashFit-Download")) event.respondWith(staticFile(request, MEDIA));
  } else if (chunkPath.test(url.pathname) || icons.includes(url.pathname)) {
    event.respondWith(staticFile(request, SHELL));
  }
});
