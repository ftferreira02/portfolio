// Retakes the two stills of the match (public/padel/court.webp and court-wide.webp).
// Start the site first, then: node scripts/padel-stills.mjs http://localhost:3000 <output folder>
// Saves PNGs; convert them with any tool, e.g. Pillow at WebP quality 82.
import { chromium } from "playwright";
const [, , origin = "http://localhost:3000", out = "."] = process.argv;
const browser = await chromium.launch({ args: ["--use-angle=gl-egl", "--enable-gpu", "--ignore-gpu-blocklist"] });
async function open(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(`${origin}/padel`);
  await page.waitForSelector('.padel-match[data-ready="true"]');
  await page.waitForTimeout(2500); // the sand is painted when the browser is idle
  return page;
}
const opening = await open(1440, 901);
await opening.locator(".view").screenshot({ path: `${out}/court.png` });
const rally = await open(1624, 1194);
for (let i = 0; i < 2; i++) { await rally.locator('[data-match="next"]').click(); await rally.waitForTimeout(500); }
await rally.addStyleTag({ content: ".view > :not(canvas), .shot-choice { visibility: hidden !important; }" });
await rally.locator(".view").screenshot({ path: `${out}/court-wide.png` });
await browser.close();
