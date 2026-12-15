// Rasterize the approved vector mark with the web icon's scale and background.
// No generated art, masking or corner treatment. iOS supplies the icon mask.
import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const assets = "ios/App/App/Assets.xcassets";
const svg = await readFile("public/mark.svg");
const mark = (size) => sharp(svg, { density: 72 * size / 32 }).resize(size, size).png();
await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#081321" } })
  .composite([{ input: await mark(752).toBuffer(), left: 136, top: 136 }])
  .png().toBuffer().then(buffer => sharp(buffer).removeAlpha().png()
    .toFile(join(assets, "AppIcon.appiconset/AppIcon-512@2x.png")));

const splash = join(assets, "Splash.imageset");
const { images } = JSON.parse(await readFile(join(splash, "Contents.json"), "utf8"));
for (const { filename, scale } of images) {
  await mark(96 * parseInt(scale, 10)).toFile(join(splash, filename));
}
