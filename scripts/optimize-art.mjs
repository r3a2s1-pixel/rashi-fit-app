// Run from the project root with Node 22.18+ and the project's dependencies installed.
// Keep original artwork, intrinsic size and aspect ratio for zoomed demonstrations.
import { mkdir, stat } from "node:fs/promises";
import { dirname } from "node:path";
import sharp from "sharp";
import { workoutData } from "../data/workoutData.ts";
import { art } from "../data/art.ts";

let before = 0;
let after = 0;
const exercises = workoutData.flatMap(day => [...day.warmups, ...day.stretches]);

for (const { id, image } of exercises) {
  const source = "public" + image.split("?")[0];
  if (!source.startsWith("public/images/") || !source.endsWith(".png")) {
    throw new Error(`Expected a PNG in public/images for ${id}`);
  }
  const output = source.replace("/images/", "/art/").replace(/\.png$/, ".webp");
  const { width, height } = await sharp(source).metadata();
  const bounds = art[id];
  if (!bounds || bounds.ratio !== width / height || bounds.x < 0 || bounds.y < 0 ||
      bounds.w <= 0 || bounds.h <= 0 || bounds.x + bounds.w > 1 || bounds.y + bounds.h > 1) {
    throw new Error(`Check the demonstration bounds for ${id} in data/art.ts`);
  }

  // Simple, flat diagrams compress better without lossy colour subsampling.
  const diagram = ["w1-2", "s5-2", "s5-3"].includes(id);
  await mkdir(dirname(output), { recursive: true });
  const result = await sharp(source).webp({
    quality: 91, effort: 5, smartSubsample: true, lossless: diagram,
  }).toFile(output);
  if (["s1-2", "w1-6", "s3-3"].includes(id)) {
    const preview = output.replace("/art/", "/thumbnails/");
    await mkdir(dirname(preview), { recursive: true });
    await sharp(source).resize(180, 150, { fit: "contain", background: "#edf4fc" })
      .webp({ quality: 88 }).toFile(preview);
  }
  before += (await stat(source)).size;
  after += result.size;
}

const saved = ((1 - after / before) * 100).toFixed(1);
console.log(`${exercises.length} illustrations, ${before} → ${after} bytes (${saved}% saved).`);
