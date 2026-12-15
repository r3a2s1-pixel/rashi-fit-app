import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
execFileSync(process.execPath, [require.resolve("next/dist/bin/next"), "build", "--webpack"], {
  env: { ...process.env, NEXT_PUBLIC_RASHFIT_IOS: "1", NEXT_TELEMETRY_DISABLED: "1" },
  stdio: "inherit",
});
// Next copies all of public/. Original PNG masters are for offline art tooling
// only. Keep all display assets, including the full-size optimized WebP set.
for (const path of ["out/images", "out/sw.js", "out/file.svg", "out/globe.svg",
  "out/next.svg", "out/vercel.svg", "out/window.svg"]) {
  rmSync(path, { recursive: true, force: true });
}
await import("./validate-web.mjs");
