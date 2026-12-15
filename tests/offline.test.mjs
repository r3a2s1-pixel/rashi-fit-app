import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { artSrc, routines, thumbSrc } from "../components/workout.ts";

const origin = "https://rashfit.example";
const worker = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const page = '<link rel="manifest" href="/manifest.webmanifest"><link href="/_next/static/chunks/base.css" rel="stylesheet"><script src="/_next/static/chunks/main~index.js"></script>';

// Run the real service worker listeners against a small browser/cache fixture.
function installFixture() {
  const events = {};
  const storage = new Map();
  const server = { connected: true, html: page, slow: false, mediaType: "image/webp" };
  const key = input => new URL(input.url ?? input, origin).href;
  const caches = {
    async open(name) {
      if (!storage.has(name)) storage.set(name, new Map());
      const cache = storage.get(name);
      return {
        async put(input, response) { cache.set(key(input), response.clone()); },
        async match(input) { return cache.get(key(input))?.clone(); },
        async add(input) { await this.put(input, await fetch(input)); },
        async keys() { return [...cache.keys()].map(url => ({ url })); },
        async delete(input) { return cache.delete(key(input)); },
      };
    },
    async match(input, options) { return (await this.open(options.cacheName)).match(input); },
  };
  async function fetch(input) {
    if (!server.connected) throw new Error("Offline");
    const { pathname: path, search } = new URL(key(input));
    if (path === "/" && server.slow) await new Promise(resolve => setTimeout(resolve, 20));
    if (path === "/") return new Response(server.html, { headers: { "content-type": "text/html" } });
    if (path.endsWith("/missing.js")) return new Response(null, { status: 404 });
    if (path.endsWith(".webp")) return new Response(path + search, { headers: { "content-type": server.mediaType } });
    return new Response(path);
  }
  runInNewContext(worker, {
    self: { addEventListener: (name, listener) => { events[name] = listener; }, skipWaiting() {} },
    caches, fetch, URL, Response, location: { origin },
    setTimeout: (fn, delay) => setTimeout(fn, server.slow ? 1 : delay), clearTimeout,
  });
  async function dispatch(path, mode = "cors") {
    let result;
    const tasks = [];
    events[path ? "fetch" : "install"]({
      request: { url: key(path ?? "/"), method: "GET", mode, headers: new Headers() },
      respondWith(response) { result = response; },
      waitUntil(task) { tasks.push(task); },
    });
    await Promise.all(tasks);
    return result;
  }
  return { server, dispatch, events, caches };
}

test("first install saves the page, hashed runtime, style, brand and hero for offline launches", async () => {
  const { server, dispatch } = installFixture();
  await dispatch();
  server.connected = false;
  assert.equal(await (await dispatch("/", "navigate")).text(), page);
  for (const path of ["/_next/static/chunks/base.css", "/_next/static/chunks/main~index.js", "/today.webp", "/mark.svg"]) {
    assert.equal(await (await dispatch(path)).text(), path);
  }
  for (const path of ["/?_rsc=1", "/backup.json", "https://external.example/mark.svg"]) {
    assert.equal(await dispatch(path), undefined);
  }
});

test("incomplete updates retain the last working offline shell and visited illustrations", async () => {
  const { server, dispatch } = installFixture();
  await dispatch();
  const path = artSrc(routines[0].list[0]);
  await dispatch(path);
  server.html = page.replace("main~index.js", "missing.js");
  await dispatch("/", "navigate");
  server.connected = false;
  assert.equal(await (await dispatch("/", "navigate")).text(), page);
  assert.equal(await (await dispatch(path)).text(), path);
});

test("all exercise download paths exist and are handled by the offline cache", async () => {
  const { server, dispatch } = installFixture();
  const paths = routines.flatMap(r => r.list.flatMap(move => [artSrc(move), thumbSrc(move)]));
  assert.equal(new Set(paths).size, 148);
  for (const path of paths) {
    assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), path);
    assert.ok(await dispatch(path), path);
  }
  server.connected = false;
  for (const path of paths) {
    assert.equal(await (await dispatch(path)).text(), path);
  }
});

test("a cached illustration cannot satisfy a new revision or a non-image response", async () => {
  const { server, dispatch } = installFixture();
  const path = "/art/back/lat-stretch-bench-pole.webp";
  const revised = path + "?v=2";
  await dispatch(path);
  server.mediaType = "text/html";
  await dispatch(revised);
  server.connected = false;
  await assert.rejects(dispatch(revised), /Offline/);
  assert.equal(await (await dispatch(path)).text(), path);
  server.connected = true;
  server.mediaType = "image/webp";
  await dispatch(revised);
  server.connected = false;
  assert.equal(await (await dispatch(revised)).text(), revised);
});

test("a stalled connection opens the cached page, then refreshes the next launch", async () => {
  const { server, dispatch } = installFixture();
  await dispatch();
  server.html = page.replace("main~index.js", "new-build.js");
  server.slow = true;
  assert.equal(await (await dispatch("/", "navigate")).text(), page);
  server.connected = false;
  const oldRuntime = "/_next/static/chunks/main~index.js";
  assert.equal(await (await dispatch(oldRuntime)).text(), oldRuntime);
  assert.equal(await (await dispatch("/", "navigate")).text(), server.html);
});

test("an evicted runtime can be repaired without reloading a workout", async () => {
  const { server, dispatch, events, caches } = installFixture();
  await dispatch();
  const path = "/_next/static/chunks/main~index.js";
  const cache = await caches.open("rashfit-shell-v1");
  assert.ok(await cache.delete(path));
  let repair, message;
  events.message({
    data: "repair-shell",
    source: { postMessage(value) { message = value; } },
    waitUntil(task) { repair = task; },
  });
  await repair;
  assert.equal(message, "shell-checked");
  server.connected = false;
  assert.equal(await (await dispatch(path)).text(), path);
});
