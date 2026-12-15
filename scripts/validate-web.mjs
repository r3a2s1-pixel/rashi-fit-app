import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { routines, artSrc, thumbSrc } from "../components/workout.ts";

const root = resolve(process.argv[2] ?? "out");
const html = readFileSync(join(root, "index.html"), "utf8");
assert.match(html, /<html[^>]+data-ios="true"/);
assert(!existsSync(join(root, "sw.js")), "Worker in native bundle");
assert(!existsSync(join(root, "images")), "Unoptimized originals in native bundle");
const paths = new Set(["/mark.svg", "/today.webp", "/icon.png", "/apple-icon.png"]);
const exercises = routines.flatMap(routine => routine.list);
for (const exercise of exercises) {
  for (const url of [artSrc(exercise), thumbSrc(exercise)]) paths.add(url.split("?")[0]);
}
for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (url.startsWith("data:")) continue;
  assert(/^\/(?!\/)/.test(url), "Non-local shell resource " + url);
  paths.add(decodeURIComponent(url.split("?")[0]));
}
for (const ext of ["css", "js"]) assert([...paths].some(p => p.startsWith("/_next/static/") && p.endsWith("." + ext)));
for (const path of paths) {
  const file = join(root, path);
  assert(file.startsWith(root + sep) && statSync(file).size > 0, "Invalid bundle file " + path);
  if (path.endsWith(".webp")) {
    const data = readFileSync(file);
    assert.equal(data.toString("ascii", 8, 12), "WEBP");
    assert(data.equals(readFileSync(join("public", path))), "Changed artwork " + path);
  }
}
let bytes = 0;
for (const name of readdirSync(root, { recursive: true })) {
  const file = join(root, name);
  assert(!/\.env|\.(pem|key|mobileprovision|p12|p8)$/i.test(name));
  if (name.endsWith(".css")) assert(!/url\(\s*["']?(?:https?:)?\/\//i.test(readFileSync(file, "utf8")));
  const stat = statSync(file);
  if (stat.isFile()) bytes += stat.size;
}
console.log(`${relative(".", root)} • ${exercises.length} exercises • ${paths.size} required resources • ${bytes} bytes`);
