/**
 * Audit the elevation grids the relief is rendered from.
 *
 *   npm run terrain:check
 *
 * Reads the cached grids written by `build-relief.ts` (so it needs
 * `.cache/terrain`; run the build first) and checks two things:
 *
 *   1. Elevation. Each grid is sampled at well-known points and compared with
 *      the published figure. Broad surfaces (lakes, city centres, basin
 *      floors) are sampled bilinearly and must agree within 30 m at the two
 *      finest levels. Summits are read as the highest pixel within 1.5 km:
 *      a pixel is the MEAN height of its 500 m square, so a sharp peak always
 *      reads low — the bound is 12 % of the summit's height at the finest
 *      level (measured worst case 11.3 %, the Grand Teton spire; broad
 *      volcanoes and domes read 1–5 % low), and nothing may read more than
 *      30 m high. Coarser levels are reported, not asserted.
 *      One surface has its own bound: the source DEM at these zooms is partly
 *      a surface model (SRTM), so the towers of the Chicago Loop lift that
 *      square about 30 m above the street.
 *   2. Registration. Points in coastal cities must be land (> 0 m) and points
 *      a few kilometres offshore must be sea (< 0 m) at the finest level: a
 *      projection or tiling slip of even 2–3 km would flip several of them.
 */
import { join } from "node:path";
import { atlasUnitProjection } from "../../src/lib/atlas-map-projection";
import { CACHE_DIR, LAND_FINEST } from "./config";
import { maxGridNearLonLat, readGrid, sampleGridAtLonLat, type ElevationGrid } from "./grid";

type Point = [name: string, lat: number, lon: number, published: number, tolerance?: number];

const SUMMITS: Point[] = [
  ["Denali", 63.0692, -151.007, 6190],
  ["Mount Logan", 60.5672, -140.4055, 5959],
  ["Pico de Orizaba", 19.0305, -97.2698, 5636],
  ["Nevado de Toluca", 19.1017, -99.7675, 4680],
  ["Mount Whitney", 36.5786, -118.292, 4421],
  ["Mount Elbert", 39.1178, -106.4454, 4401],
  ["Mount Rainier", 46.8523, -121.7603, 4392],
  ["Mount Shasta", 41.4092, -122.1949, 4322],
  ["Pikes Peak", 38.8409, -105.0423, 4302],
  ["Mauna Kea", 19.8206, -155.4681, 4207],
  ["Grand Teton", 43.741, -110.8024, 4199],
  ["Mount Robson", 53.1105, -119.1566, 3954],
  ["Mount Hood", 45.3736, -121.696, 3429],
  ["Haleakalā", 20.7097, -156.2533, 3055],
  ["Black Elk Peak", 43.8658, -103.5324, 2208],
  ["Mount Mitchell", 35.765, -82.2652, 2037],
  ["Kuwohi (Clingmans Dome)", 35.5628, -83.4985, 2025],
  ["Mount Washington NH", 44.2706, -71.3033, 1917],
  ["Katahdin", 45.9044, -68.9213, 1606],
];

const SURFACES: Point[] = [
  ["Yellowstone Lake", 44.46, -110.36, 2357],
  ["Mexico City (Zócalo)", 19.4326, -99.1332, 2240],
  ["Flagstaff", 35.1983, -111.6513, 2106],
  ["Lake Tahoe surface", 39.0968, -120.0324, 1897],
  ["Crater Lake surface", 42.94, -122.11, 1883],
  ["Denver", 39.7392, -104.9903, 1609],
  ["Guadalajara", 20.6767, -103.3475, 1566],
  ["Lake Chapala", 20.25, -103.0, 1524],
  ["Salt Lake City", 40.7608, -111.891, 1288],
  ["Great Salt Lake", 41.1, -112.6, 1280],
  ["Calgary", 51.0447, -114.0719, 1045],
  ["Phoenix", 33.4484, -112.074, 331],
  ["Winnipeg", 49.8951, -97.1384, 239],
  ["Lake Winnipeg", 52.5, -97.8, 217],
  ["Lake Superior", 47.7, -87.5, 183],
  ["Chicago (Loop)", 41.8781, -87.6298, 182, 45],
  ["Chicago Midway Airport", 41.786, -87.752, 188],
  ["Great Slave Lake", 61.7, -114.0, 156],
  ["Dallas", 32.7767, -96.797, 131],
  ["Salton Sea surface", 33.3, -115.8, -72],
  ["Badwater Basin (Death Valley)", 36.24, -116.82, -86],
];

type Coast = [name: string, landLat: number, landLon: number, seaLat: number, seaLon: number];
const COAST: Coast[] = [
  ["Seattle / Puget Sound", 47.625, -122.315, 47.62, -122.42],
  ["San Francisco", 37.754, -122.447, 37.76, -122.6],
  ["Vancouver / Strait of Georgia", 49.25, -123.1, 49.25, -123.45],
  ["Santa Monica", 34.03, -118.47, 33.95, -118.55],
  ["San Diego", 32.73, -117.15, 32.7, -117.32],
  ["Miami", 25.775, -80.21, 25.77, -80.05],
  ["Charleston", 32.79, -79.94, 32.7, -79.75],
  ["New York", 40.78, -73.97, 40.45, -73.85],
  ["Boston", 42.355, -71.066, 42.35, -70.85],
  ["Halifax", 44.65, -63.6, 44.55, -63.45],
  ["St. John's", 47.56, -52.72, 47.56, -52.55],
  ["Corpus Christi", 27.78, -97.42, 27.75, -97.0],
  ["Veracruz", 19.17, -96.14, 19.2, -96.0],
  ["Cancún", 21.16, -86.84, 21.16, -86.7],
  ["Acapulco", 16.87, -99.88, 16.78, -99.9],
  ["Mazatlán", 23.24, -106.42, 23.22, -106.52],
  ["Anchorage / Cook Inlet", 61.2, -149.88, 61.15, -150.3],
  ["Honolulu", 21.31, -157.84, 21.24, -157.86],
];

const SURFACE_TOLERANCE_M = 30;
const SUMMIT_LOW_FRACTION = 0.12;
const SUMMIT_HIGH_M = 30;
const SUMMIT_SEARCH_M = 1500;

const unit = atlasUnitProjection();
const grids: ElevationGrid[] = [];
for (let level = 0; level <= LAND_FINEST; level += 1) {
  const grid = readGrid(join(CACHE_DIR, "grids", `land-L${level}`));
  if (!grid) throw new Error(`no cached land grid for level ${level}; run npm run terrain:build first`);
  grids[level] = grid;
}

const failures: string[] = [];
const pad = (v: string | number, n: number) => String(v).padStart(n);
const metersPerPixel = (g: ElevationGrid) => 6_371_008.8 / g.ppu;
const header = grids.map(g => pad(`L${g.level} ${Math.round(metersPerPixel(g))}m`, 16)).reverse().join("");

console.log(`\nSummits — highest pixel within ${SUMMIT_SEARCH_M} m (sampled, error)`);
console.log(`${"point".padEnd(30)}${pad("published", 10)}${header}`);
for (const [name, lat, lon, published] of SUMMITS) {
  let line = `${name.padEnd(30)}${pad(published, 10)}`;
  for (let level = LAND_FINEST; level >= 0; level -= 1) {
    const g = grids[level]!;
    const radius = Math.max(1, Math.round(SUMMIT_SEARCH_M / metersPerPixel(g)));
    const v = maxGridNearLonLat(g, unit, lon, lat, radius);
    if (v === null) throw new Error(`${name}: outside the level-${level} grid`);
    const err = v - published;
    line += pad(`${Math.round(v)} (${err >= 0 ? "+" : ""}${Math.round(err)})`, 16);
    if (level === LAND_FINEST && (err > SUMMIT_HIGH_M || err < -SUMMIT_LOW_FRACTION * published)) {
      failures.push(`summit ${name}: ${Math.round(v)} m vs published ${published} m at level ${level}`);
    }
  }
  console.log(line);
}

console.log("\nBroad surfaces — bilinear sample (sampled, error)");
console.log(`${"point".padEnd(30)}${pad("published", 10)}${header}`);
for (const [name, lat, lon, published, tolerance] of SURFACES) {
  let line = `${name.padEnd(30)}${pad(published, 10)}`;
  for (let level = LAND_FINEST; level >= 0; level -= 1) {
    const v = sampleGridAtLonLat(grids[level]!, unit, lon, lat);
    if (v === null) throw new Error(`${name}: outside the level-${level} grid`);
    const err = v - published;
    line += pad(`${Math.round(v)} (${err >= 0 ? "+" : ""}${Math.round(err)})`, 16);
    if (level >= LAND_FINEST - 1 && Math.abs(err) > (tolerance ?? SURFACE_TOLERANCE_M)) {
      failures.push(`surface ${name}: ${Math.round(v)} m vs published ${published} m at level ${level}`);
    }
  }
  console.log(line);
}

console.log("\nCoast registration at the finest level (land must be > 0 m, sea < 0 m)");
const finest = grids[LAND_FINEST]!;
for (const [name, landLat, landLon, seaLat, seaLon] of COAST) {
  const land = sampleGridAtLonLat(finest, unit, landLon, landLat);
  const sea = sampleGridAtLonLat(finest, unit, seaLon, seaLat);
  if (land === null || sea === null) throw new Error(`${name}: outside the grid`);
  const ok = land > 0 && sea < 0;
  console.log(`${name.padEnd(32)} land ${pad(land.toFixed(1), 8)} m   sea ${pad(sea.toFixed(1), 8)} m   ${ok ? "ok" : "FAIL"}`);
  if (!ok) failures.push(`coast ${name}: land ${land.toFixed(1)} m, sea ${sea.toFixed(1)} m`);
}

if (failures.length > 0) {
  console.error(`\n${failures.length} accuracy check(s) failed:\n  ${failures.join("\n  ")}`);
  process.exitCode = 1;
} else {
  console.log(`\nAll checks passed: ${SUMMITS.length} summits, ${SURFACES.length} surfaces, ${COAST.length} coast pairs.`);
}
