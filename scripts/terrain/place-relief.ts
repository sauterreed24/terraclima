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
const LOWEST_LAND_M = -90;

interface Anchor { id: string; climateAnchor: { lat: number; lon: number } }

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

async function measure(a: Anchor) {
  const { lat, lon } = a.climateAnchor;
  const kmPerDegLat = 111.32;
  const kmPerDegLon = 111.32 * Math.cos((lat * Math.PI) / 180);
  const out: Record<string, number> = { anchorGroundM: Math.round(await elevationAt(lat, lon)) };
  const rMax = RADII_KM[RADII_KM.length - 1]!;
  const stats = RADII_KM.map(() => ({ min: Infinity, max: -Infinity }));
  const steps = Math.ceil((rMax * 1000) / STEP_M);
  for (let i = -steps; i <= steps; i++) {
    for (let j = -steps; j <= steps; j++) {
      const dy = (i * STEP_M) / 1000, dx = (j * STEP_M) / 1000;
      const r = Math.hypot(dx, dy);
      if (r > rMax) continue;
      const e = await elevationAt(lat + dy / kmPerDegLat, lon + dx / kmPerDegLon);
      // No dry land in North America lies below Badwater (−86 m); deeper readings are source artifacts.
      if (e < LOWEST_LAND_M) continue;
      RADII_KM.forEach((R, k) => {
        if (r <= R) { stats[k]!.min = Math.min(stats[k]!.min, e); stats[k]!.max = Math.max(stats[k]!.max, e); }
      });
    }
  }
  RADII_KM.forEach((R, k) => {
    // Open water reads as sea level or below in the source; floor the low point at 0 m near coasts
    // only where the anchor itself is above sea level (Death Valley and the Salton Trough keep theirs).
    const low = out.anchorGroundM! > 0 ? Math.max(0, stats[k]!.min) : stats[k]!.min;
    out[`min${R}kmM`] = Math.round(low);
    out[`max${R}kmM`] = Math.round(stats[k]!.max);
    out[`relief${R}kmM`] = Math.round(stats[k]!.max - low);
  });
  return [a.id, out] as const;
}

/** Cross-sections through the place: west→east and south→north, every 500 m out to 30 km each side. */
const SECTION_HALF_KM = 30;
const SECTION_STEP_KM = 0.5;
async function sections(a: Anchor) {
  const { lat, lon } = a.climateAnchor;
  const kmPerDegLat = 111.32;
  const kmPerDegLon = 111.32 * Math.cos((lat * Math.PI) / 180);
  const we: number[] = [], sn: number[] = [];
  // The source carries sea-floor depth. Where the place itself is above sea level, anything
  // below 0 m is read as sea level (the sea, or rarely a dry basin, which then reads 0 m);
  // below-sea-level places (Death Valley) keep their floor. Below Badwater is an artifact.
  const floor = (await elevationAt(lat, lon)) > 0 ? 0 : LOWEST_LAND_M;
  for (let k = -SECTION_HALF_KM; k <= SECTION_HALF_KM + 1e-9; k += SECTION_STEP_KM) {
    const ew = await elevationAt(lat, lon + k / kmPerDegLon);
    const ns = await elevationAt(lat + k / kmPerDegLat, lon);
    we.push(Math.round(Math.max(floor, ew)));
    sn.push(Math.round(Math.max(floor, ns)));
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
