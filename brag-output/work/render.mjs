// node render.mjs stills 0.3 1.5 ...   -> work/stills/t-<t>.png
// node render.mjs full                 -> work/frames/f0000.png ... (600 frames)
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const [mode, ...args] = process.argv.slice(2);
const FPS = 30, DUR = 20;
const HTML = process.env.VID || "video.html", W = +(process.env.W || 1920), H = +(process.env.H || 1080), SUF = process.env.SUF || "";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(path.join(here, HTML)).href);
await page.evaluate(() => window.ready);

async function shot(t, file) {
  await page.evaluate((t) => window.render(t), t);
  await page.screenshot({ path: file, type: "png" });
}

if (mode === "stills") {
  mkdirSync(path.join(here, "stills" + SUF), { recursive: true });
  for (const t of args.map(Number)) await shot(t, path.join(here, "stills" + SUF, `t-${t.toFixed(2)}.png`));
} else {
  mkdirSync(path.join(here, "frames" + SUF), { recursive: true });
  for (let f = 0; f < FPS * DUR; f++) {
    await shot(f / FPS, path.join(here, "frames" + SUF, `f${String(f).padStart(4, "0")}.png`));
    if (f % 60 === 0) console.log("frame", f);
  }
}
await browser.close();
