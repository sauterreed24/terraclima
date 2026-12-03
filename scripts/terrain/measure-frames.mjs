/**
 * Frame times of the atlas map during a scripted drag + wheel-zoom, under 4×
 * CPU throttle (Chrome DevTools Protocol), at a laptop viewport.
 *
 *   npm run build && npm run preview &
 *   node scripts/terrain/measure-frames.mjs            # TC_BASE_URL to compare another build
 *
 * Prints the median and 95th-percentile interval between animation frames.
 */
import { chromium } from "playwright-core";

const BASE = process.env.TC_BASE_URL ?? "http://localhost:4173";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome",
});
const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
await context.addInitScript(() => {
  // Measure the full relief tier even on a small CI machine.
  Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
  Object.defineProperty(navigator, "deviceMemory", { get: () => 8 });
});
await context.route("**/*", route => (route.request().url().startsWith(BASE) ? route.continue() : route.abort()));
const page = await context.newPage();
await page.goto(`${BASE}/?r=most-comfortable`, { waitUntil: "load" });
await page.waitForSelector("svg.atlas-svg");
await page.waitForTimeout(2500);
const box = await page.locator("svg.atlas-svg").boundingBox();
const cx = box.x + box.width * 0.5;
const cy = box.y + box.height * 0.5;

const cdp = await context.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.TC_CPU_RATE ?? 4) });
await page.evaluate(() => {
  window.__frames = [];
  let last = performance.now();
  const tick = now => {
    window.__frames.push(now - last);
    last = now;
    window.__raf = requestAnimationFrame(tick);
  };
  window.__raf = requestAnimationFrame(tick);
});

const drag = async (dx, dy) => {
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 30; i += 1) {
    await page.mouse.move(cx + (dx * i) / 30, cy + (dy * i) / 30);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(250);
};
const wheel = async (delta, steps) => {
  await page.mouse.move(cx, cy);
  for (let i = 0; i < steps; i += 1) {
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(32);
  }
  await page.waitForTimeout(400);
};

await wheel(-60, 18); // zoom in ×8
await drag(-260, 90);
await drag(220, -140);
await wheel(-60, 8); // further in
await drag(-180, -120);
await wheel(60, 20); // back out
await drag(240, 60);

const frames = await page.evaluate(() => {
  cancelAnimationFrame(window.__raf);
  return window.__frames.slice(2);
});
frames.sort((a, b) => a - b);
const pick = q => frames[Math.min(frames.length - 1, Math.floor(frames.length * q))];
const level = await page.evaluate(() => document.querySelector("g.map-relief[data-relief='land']")?.getAttribute("data-relief-level") ?? "none");
console.log(`${BASE}: ${frames.length} frames, median ${pick(0.5).toFixed(1)} ms, p95 ${pick(0.95).toFixed(1)} ms, max ${frames[frames.length - 1].toFixed(1)} ms (relief level at end: ${level})`);
await browser.close();
