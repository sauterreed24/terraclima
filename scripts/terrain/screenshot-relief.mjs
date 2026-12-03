/**
 * Screenshots of the atlas map's shaded relief, for judging palette and
 * exaggeration by eye after `npm run terrain:build`.
 *
 *   npm run build && npm run preview &
 *   node scripts/terrain/screenshot-relief.mjs [out-dir] [--only=name,name]
 *
 * Local preview only; every other request is aborted. Uses the Chromium that
 * ships with the environment (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to override).
 */
import { chromium } from "playwright-core";
import { geoAlbers } from "d3-geo";
import { accessSync, constants, mkdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.TC_BASE_URL ?? "http://localhost:4173";
const OUT = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "relief-shots";
const ONLY = process.argv.find(a => a.startsWith("--only="))?.slice(7).split(",");

/** name, lon, lat, zoom. */
const REGIONS = [
  ["pacific-northwest", -121.8, 47.2, 5],
  ["colorado-rockies", -106.3, 39.2, 7],
  ["southern-appalachians", -82.9, 35.7, 7],
  ["central-mexico", -99.0, 19.4, 6],
  ["hawaii", -156.6, 20.6, 9],
  ["driftless-ozarks", -91.5, 40.5, 4.5],
  ["sierra-max-zoom", -119.2, 37.6, 14],
];

const SHOTS = [
  { name: "desktop-1440", width: 1440, height: 900, scale: 2, regions: true },
  { name: "laptop-1366", width: 1366, height: 768, scale: 2, regions: false },
  { name: "phone-390", width: 390, height: 664, scale: 2, regions: false, touch: true },
];

function chromePath() {
  for (const candidate of [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
  ]) {
    if (!candidate) continue;
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // try the next one
    }
  }
  return undefined;
}

async function mapState(page) {
  return page.evaluate(() => {
    const svg = document.querySelector("svg.atlas-svg");
    const rect = svg.getBoundingClientRect();
    const group = svg.querySelector("g[style*='will-change']");
    const m = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)\s*scale\(([-\d.e]+)\)/.exec(group?.getAttribute("transform") ?? "");
    return {
      left: rect.left, top: rect.top, width: rect.width, height: rect.height,
      x: m ? Number(m[1]) : 0, y: m ? Number(m[2]) : 0, k: m ? Number(m[3]) : 1,
    };
  });
}

async function reliefSettled(page) {
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll("g.map-relief image")];
    return images.length >= 2 && images.every(el => el.style.opacity === "1" || el.style.opacity === "0" && el.complete === false);
  }, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1400);
}

/** Wheel-zoom about a fixed anchor chosen so that (lon, lat) lands in the middle of the map. */
async function zoomTo(page, lon, lat, targetK) {
  for (let pass = 0; pass < 12; pass += 1) {
    const s = await mapState(page);
    const projection = geoAlbers().rotate([100, 0]).center([0, 48]).parallels([29, 55]).scale(s.width * 0.95).translate([s.width / 2, s.height / 2]);
    const [px, py] = projection([lon, lat]);
    const tx = px * s.k + s.x;
    const ty = py * s.k + s.y;
    const cx = s.width / 2;
    const cy = s.height / 2;
    const f = Math.min(targetK / s.k, 2);
    if (f < 1.02 && Math.hypot(tx - cx, ty - cy) < 12) return;
    let ax = tx;
    let ay = ty;
    if (f > 1.05) {
      ax = (tx * f - cx) / (f - 1);
      ay = (ty * f - cy) / (f - 1);
    }
    ax = Math.max(s.width * 0.2, Math.min(s.width * 0.8, ax));
    ay = Math.max(s.height * 0.25, Math.min(s.height * 0.75, ay));
    await page.mouse.move(s.left + ax, s.top + ay);
    let remaining = Math.log2(Math.max(f, 1.0001)) * 360;
    while (remaining > 1) {
      const step = Math.min(120, remaining);
      await page.mouse.wheel(0, -step);
      remaining -= step;
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(350);
  }
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
for (const shot of SHOTS) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: shot.scale,
    hasTouch: Boolean(shot.touch),
    isMobile: Boolean(shot.touch),
  });
  await context.route("**/*", route => {
    const url = route.request().url();
    return url.startsWith(BASE) || url.startsWith("data:") || url.startsWith("blob:") ? route.continue() : route.abort();
  });
  // The full relief tier needs a "capable" device (more than 4 cores, see
  // src/lib/device-profile.ts); CI-sized machines would otherwise be shot on
  // the low-power tier. Pass --low-power to see that tier instead.
  if (!shot.touch && !process.argv.includes("--low-power")) {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
      Object.defineProperty(navigator, "deviceMemory", { get: () => 8 });
    });
  }
  const page = await context.newPage();
  page.on("pageerror", err => console.error(`[${shot.name}] page error: ${String(err)}`));
  await page.goto(`${BASE}/?r=most-comfortable`, { waitUntil: "load" });
  await page.waitForSelector("svg.atlas-svg");
  await page.locator("svg.atlas-svg").scrollIntoViewIfNeeded();
  await reliefSettled(page);
  const clip = async () => {
    const s = await mapState(page);
    return { x: Math.max(0, s.left), y: Math.max(0, s.top), width: Math.min(s.width, shot.width - Math.max(0, s.left)), height: Math.min(s.height, shot.height - Math.max(0, s.top)) };
  };
  if (!ONLY || ONLY.includes("continent")) {
    await page.screenshot({ path: join(OUT, `${shot.name}-continent.png`), clip: await clip() });
    console.log(`${shot.name}-continent`, JSON.stringify(await mapState(page)));
  }
  if (shot.regions) {
    for (const [name, lon, lat, k] of REGIONS) {
      if (ONLY && !ONLY.includes(name)) continue;
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector("svg.atlas-svg");
      await reliefSettled(page);
      await zoomTo(page, lon, lat, k);
      await page.mouse.move(4, 4);
      await reliefSettled(page);
      const s = await mapState(page);
      const level = await page.evaluate(() => document.querySelector("g.map-relief[data-relief='land']")?.getAttribute("data-relief-level"));
      console.log(`${shot.name}-${name}`, `k=${s.k.toFixed(2)} level=${level}`);
      await page.screenshot({ path: join(OUT, `${shot.name}-${name}.png`), clip: await clip() });
    }
  }
  await context.close();
}
await browser.close();
