/**
 * Local relief around every place, measured from elevation data.
 *
 *   TERRACLIMA_HTTP=curl npx tsx scripts/terrain/place-relief.ts
 *
 * For each climate anchor (atlas places and staged drafts) the ground is
 * sampled every ~120 m within 10 km, from Mapzen/AWS Terrain Tiles
 * ("terrarium" PNGs, zoom 11: about 60–75 m per pixel in the lower 48). The
 * result is the highest and lowest ground within 5 and 10 km and the ground
 * height at the anchor itself. It replaces the old "relief" figure, which was
 * the place's own elevation divided by a radius and said nothing about terrain.
 *
 * Tiles are cached in .cache/terrain-relief (git-ignored). Output:
 * src/data/generated/terrain/place-relief.json.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { fetchBytes, mapPool, sleep } from "../climate-data/lib/http";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CACHE = `${ROOT}.cache/terrain-relief/`;
const OUT_DIR = `${ROOT}src/data/generated/terrain/`;
const Z = 11;
const RADII_KM = [5, 10] as const;
const STEP_M = 120;
const TILE = 256;
/** Badwater Basin, the lowest dry land in North America; anything deeper is a source artifact. */
const LOWEST_LAND_M = -86;

interface Anchor { id: string; climateAnchor: { lat: number; lon: number; elevationM: number } }

/**
 * The lowest ground a place's figures may show. The source carries sea-floor depth, so around a
 * place that is itself above sea level everything below 0 m reads as sea level (the sea, or rarely
 * a dry basin, which then reads 0 m). Only places below sea level (Death Valley) keep their floor,
 * down to Badwater. Decided from the place's own elevation, not from one pixel (a coastal anchor's
 * pixel can read 0 m or below).
 */
const floorFor = (a: Anchor) => (a.climateAnchor.elevationM < -5 ? LOWEST_LAND_M : 0);

/** Median of the readings that are not NaN; NaN when fewer than `min` remain. */
function median(values: number[], min: number): number {
  const v = values.filter(x => !Number.isNaN(x)).sort((x, y) => x - y);
  if (v.length < min) return NaN;
  return v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
}

const anchors: Anchor[] = [
  ...(JSON.parse(readFileSync(`${ROOT}data/climate-v2/anchors.json`, "utf8")) as { anchors: Anchor[] }).anchors,
  ...(existsSync(`${ROOT}data/corpus/drafts/anchors.json`)
    ? (JSON.parse(readFileSync(`${ROOT}data/corpus/drafts/anchors.json`, "utf8")) as { anchors: Anchor[] }).anchors
    : []),
];

const tileCache = new Map<string, Promise<Uint8Array>>();
async function tile(x: number, y: number): Promise<Uint8Array> {
  const key = `${x}-${y}`;
  let p = tileCache.get(key);
  if (!p) {
    p = (async () => {
      const path = `${CACHE}${Z}-${key}.png`;
      if (!existsSync(path)) {
        for (let attempt = 0; ; attempt++) {
          const res = await fetchBytes(`https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${Z}/${x}/${y}.png`);
          if (res.status === 200) { writeFileSync(path, res.bytes); break; }
          if (attempt >= 4) throw new Error(`tile ${Z}/${x}/${y}: HTTP ${res.status}`);
          await sleep(1000 * 2 ** attempt);
        }
      }
      const { data, info } = await sharp(readFileSync(path)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      if (info.width !== TILE || info.height !== TILE || info.channels !== 3) throw new Error(`tile ${key}: unexpected format`);
      return new Uint8Array(data);
    })();
    tileCache.set(key, p);
  }
  return p;
}

const n = 2 ** Z;
function pixelOf(lat: number, lon: number) {
  const xf = ((lon + 180) / 360) * n;
  const yf = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  return { tx: Math.floor(xf), ty: Math.floor(yf), px: Math.min(TILE - 1, Math.floor((xf % 1) * TILE)), py: Math.min(TILE - 1, Math.floor((yf % 1) * TILE)) };
}
async function elevationAt(lat: number, lon: number): Promise<number> {
  const { tx, ty, px, py } = pixelOf(lat, lon);
  const d = await tile(tx, ty);
  const i = (py * TILE + px) * 3;
  return d[i]! * 256 + d[i + 1]! + d[i + 2]! / 256 - 32768;
}

/**
 * Ground height at a point offset from the anchor: the median of five readings (the point and
 * 120 m either way), so a one-pixel spike in the source does not count. The same reading is the
 * centre of both cross-sections and the place's own ground in the relief figures.
 */
async function groundAt(a: Anchor, dyKm: number, dxKm: number): Promise<number> {
  const { lat, lon } = a.climateAnchor;
  const kmPerDegLat = 111.32;
  const kmPerDegLon = 111.32 * Math.cos((lat * Math.PI) / 180);
  const floor = floorFor(a);
  const d = STEP_M / 1000;
  const vals: number[] = [];
  for (const [y, x] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]] as const) {
    const e = await elevationAt(lat + (dyKm + y) / kmPerDegLat, lon + (dxKm + x) / kmPerDegLon);
    vals.push(e < LOWEST_LAND_M ? NaN : Math.max(floor, e));
  }
  const m = median(vals, 3);
  return Math.round(Number.isNaN(m) ? floor : m);
}

async function measure(a: Anchor) {
  const { lat, lon } = a.climateAnchor;
  const kmPerDegLat = 111.32;
  const kmPerDegLon = 111.32 * Math.cos((lat * Math.PI) / 180);
  const floor = floorFor(a);
  const here = await groundAt(a, 0, 0);
  const out: Record<string, number> = { lat, lon, anchorGroundM: here };
  const rMax = RADII_KM[RADII_KM.length - 1]!;
  const steps = Math.ceil((rMax * 1000) / STEP_M);
  const size = 2 * steps + 1;
  // Read the grid one cell wider than the circle so the filter has neighbours at its edge.
  const raw = new Float64Array(size * size).fill(NaN);
  for (let i = -steps; i <= steps; i++) {
    for (let j = -steps; j <= steps; j++) {
      const dy = (i * STEP_M) / 1000, dx = (j * STEP_M) / 1000;
      if (Math.hypot(dx, dy) > rMax + (STEP_M * 1.5) / 1000) continue;
      const e = await elevationAt(lat + dy / kmPerDegLat, lon + dx / kmPerDegLon);
      raw[(i + steps) * size + (j + steps)] = e < LOWEST_LAND_M ? NaN : Math.max(floor, e);
    }
  }
  // 3×3 median: a reading counts only when most of its 120 m neighbourhood agrees, which drops
  // single-pixel spikes in the source (Key West read 67 m from two samples; its high point is ~5.5 m)
  // while keeping any hill wider than a few hundred metres.
  // The place's own ground always counts: on a summit (Mount Washington) the 3×3 filter shaves the
  // top, which would put the place above the "highest ground" around it.
  const stats = RADII_KM.map(() => ({ min: here, max: here }));
  for (let i = -steps; i <= steps; i++) {
    for (let j = -steps; j <= steps; j++) {
      const r = Math.hypot((i * STEP_M) / 1000, (j * STEP_M) / 1000);
      if (r > rMax) continue;
      const near: number[] = [];
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const ii = i + steps + di, jj = j + steps + dj;
        if (ii >= 0 && jj >= 0 && ii < size && jj < size) near.push(raw[ii * size + jj]!);
      }
      const e = median(near, 5);
      if (Number.isNaN(e)) continue;
      RADII_KM.forEach((R, k) => {
        if (r <= R) { stats[k]!.min = Math.min(stats[k]!.min, e); stats[k]!.max = Math.max(stats[k]!.max, e); }
      });
    }
  }
  RADII_KM.forEach((R, k) => {
    out[`min${R}kmM`] = Math.round(stats[k]!.min);
    out[`max${R}kmM`] = Math.round(stats[k]!.max);
    out[`relief${R}kmM`] = Math.round(stats[k]!.max) - Math.round(stats[k]!.min);
  });
  return [a.id, out] as const;
}

/** Cross-sections through the place: west→east and south→north, every 500 m out to 30 km each side. */
const SECTION_HALF_KM = 30;
const SECTION_STEP_KM = 0.5;
async function sections(a: Anchor) {
  const we: number[] = [], sn: number[] = [];
  for (let k = -SECTION_HALF_KM; k <= SECTION_HALF_KM + 1e-9; k += SECTION_STEP_KM) {
    we.push(await groundAt(a, 0, k));
    sn.push(await groundAt(a, k, 0));
  }
  return [a.id, { we, sn }] as const;
}

async function main() {
  mkdirSync(CACHE, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });
  const rows = await mapPool(anchors, 4, measure);
  const byId = Object.fromEntries([...rows].sort((a, b) => a[0].localeCompare(b[0])));
  writeFileSync(`${OUT_DIR}place-relief.json`, `${JSON.stringify({
    source: "Mapzen / AWS Terrain Tiles (terrarium, zoom 11; USGS 3DEP, SRTM, GMTED2010, ETOPO1 and others)",
    method: `Highest and lowest ground sampled every ${STEP_M} m within ${RADII_KM.join(" and ")} km of the place's climate anchor; water bodies read as their surface or as sea level.`,
    byId,
  })}\n`);
  // Cross-sections, loaded lazily with a profile (src/lib/place-terrain-sections.ts).
  const sectionRows = await mapPool(anchors, 4, sections);
  writeFileSync(`${OUT_DIR}place-sections.json`, `${JSON.stringify({
    halfKm: SECTION_HALF_KM,
    stepKm: SECTION_STEP_KM,
    byId: Object.fromEntries([...sectionRows].sort((a, b) => a[0].localeCompare(b[0]))),
  })}\n`);
  // Compact table the app reads: [relief within 10 km, lowest, highest] in metres.
  writeFileSync(`${OUT_DIR}place-relief-compact.json`, `${JSON.stringify(Object.fromEntries(
    Object.entries(byId).map(([id, r]) => [id, [r.relief10kmM, r.min10kmM, r.max10kmM]]),
  ))}\n`);
  console.log(`place-relief: ${rows.length} places, ${tileCache.size} tiles → src/data/generated/terrain/place-relief.json`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
