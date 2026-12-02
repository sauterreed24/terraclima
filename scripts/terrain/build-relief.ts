/**
 * Build the atlas map's shaded-relief image pyramid from real elevation data.
 *
 *   npm run terrain:build                 # download (cached), resample, render
 *   npm run terrain:build -- --render     # re-render from cached grids only
 *   npm run terrain:build -- --regrid     # rebuild the grids from cached tiles
 *
 * Pipeline
 *   1. Download Mapzen / AWS terrarium tiles (z7–z8 for land, z6 for the sea
 *      floor) into `.cache/terrain` — curl, ≤ 8 at a time, retry with backoff.
 *   2. Resample elevation into the map's own Albers space: every output pixel
 *      is inverse-projected to lon/lat and bilinearly sampled from the DEM.
 *      Coarser levels are 2×2 means of the finest, so they are generalised,
 *      not aliased. Grids are cached; `check-accuracy.ts` audits them.
 *   3. Render hypsometric tint × multi-directional hillshade (`shade.ts`) and
 *      write WebP files plus `manifest.json` to `src/data/terrain`.
 *
 * Where the images go, and why. They are committed under `src/data/terrain`
 * and reach the app through `import.meta.glob` (src/lib/atlas-map-relief-assets.ts),
 * so Vite fingerprints each one into `dist/assets`, prefixes the deploy base
 * path (`/terraclima/` on GitHub Pages), and the build's `asset-manifest.json`
 * lists them — which is what lets the service worker cache them for offline
 * use and prune ones a later regeneration no longer ships. Putting them in
 * `public/` would have needed a second, hand-rolled versioning and pruning
 * scheme. CI never needs the network: it only reads the committed files.
 *
 * Deterministic from the cache: no randomness, no timestamps, sorted output.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { geoPath } from "d3-geo";
import sharp from "sharp";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { ATLAS_ALBERS, atlasUnitProjection } from "../../src/lib/atlas-map-projection";
import {
  RELIEF_EARTH_RADIUS_M,
  reliefLevelPpu,
  reliefTileFile,
  type ReliefLevel,
  type ReliefManifest,
} from "../../src/lib/atlas-map-relief";
import {
  ATTRIBUTION,
  BASE_PPU,
  BELOW_SEA_LEVEL_LAND,
  CACHE_DIR,
  FOCUS_DILATE_L0,
  GRID_MARGIN_L0,
  GUTTER,
  LAND_FINEST,
  LAND_REGION_L0,
  OCEAN_FEATHER,
  OCEAN_FINEST,
  OCEAN_FRAME,
  ORIGIN,
  OUT_DIR,
  ROOT,
  TILE_SIZE,
  WEBP_QUALITY,
} from "./config";
import { DemStore, fetchTiles } from "./dem";
import {
  demTilesForGrid,
  downsampleGrid,
  fillGridFromDem,
  readGrid,
  writeGrid,
  type ElevationGrid,
  type ZoomForLatitude,
} from "./grid";
import { landStyle, oceanStyle, shadeRegion } from "./shade";

const args = new Set(process.argv.slice(2));
const RENDER_ONLY = args.has("--render");
const REGRID = args.has("--regrid");

const unit = atlasUnitProjection();
const gridPath = (name: string, level: number) => join(CACHE_DIR, "grids", `${name}-L${level}`);

// ── Focus-country mask (level-0 pixels of the global grid) ──────────────────

const MASK_W = Math.round((OCEAN_FRAME[2] - ORIGIN[0]) * BASE_PPU) + 8;
const MASK_H = Math.round((Math.max(OCEAN_FRAME[3], ORIGIN[1] + LAND_REGION_L0[3] / BASE_PPU) - ORIGIN[1]) * BASE_PPU) + 8;

/** The same outline the map clips its land to (world-atlas 110m, three focus countries), rasterised and grown. */
async function focusMask(): Promise<Uint8Array> {
  const topo = JSON.parse(readFileSync(join(ROOT, "node_modules/world-atlas/countries-110m.json"), "utf8")) as Topology<{
    countries: GeometryCollection<{ name: string }>;
  }>;
  const fc = feature(topo, topo.objects.countries);
  const focus = fc.features.filter(f => ["United States of America", "Canada", "Mexico"].includes(f.properties.name));
  if (focus.length !== 3) throw new Error(`expected 3 focus countries, found ${focus.length}`);
  const projection = atlasUnitProjection().scale(BASE_PPU).translate([-ORIGIN[0] * BASE_PPU, -ORIGIN[1] * BASE_PPU]);
  const path = geoPath(projection);
  const d = focus.map(f => path(f) ?? "").join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${MASK_W}" height="${MASK_H}"><rect width="100%" height="100%" fill="#000"/><path d="${d}" fill="#fff" stroke="#fff" stroke-width="1"/></svg>`;
  const raw = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer();
  if (raw.length !== MASK_W * MASK_H) throw new Error("focus mask: unexpected raster size");
  // Grow by FOCUS_DILATE_L0 pixels (separable square max filter).
  const pass = (src: Uint8Array, stride: number, count: number, lines: number, lineStride: number) => {
    const out = new Uint8Array(src.length);
    for (let l = 0; l < lines; l += 1) {
      for (let i = 0; i < count; i += 1) {
        let hit = 0;
        for (let k = Math.max(0, i - FOCUS_DILATE_L0); k <= Math.min(count - 1, i + FOCUS_DILATE_L0) && !hit; k += 1) {
          if (src[l * lineStride + k * stride]! > 0) hit = 1;
        }
        out[l * lineStride + i * stride] = hit;
      }
    }
    return out;
  };
  const horizontal = pass(raw, 1, MASK_W, MASK_H, MASK_W);
  return pass(horizontal, MASK_W, MASK_H, MASK_W, 1);
}

function maskBounds(mask: Uint8Array): [number, number, number, number] {
  let x0 = MASK_W, y0 = MASK_H, x1 = 0, y1 = 0;
  for (let y = 0; y < MASK_H; y += 1) {
    for (let x = 0; x < MASK_W; x += 1) {
      if (!mask[y * MASK_W + x]) continue;
      if (x < x0) x0 = x;
      if (x + 1 > x1) x1 = x + 1;
      if (y < y0) y0 = y;
      if (y + 1 > y1) y1 = y + 1;
    }
  }
  return [x0, y0, x1, y1];
}

function maskTouches(mask: Uint8Array, x0: number, y0: number, x1: number, y1: number): boolean {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(MASK_H, Math.ceil(y1)); y += 1) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(MASK_W, Math.ceil(x1)); x += 1) {
      if (mask[y * MASK_W + x]) return true;
    }
  }
  return false;
}

// ── Grids ───────────────────────────────────────────────────────────────────

/** z8 (≈ 430 m at 45° N) for most of the continent; z7 in the far north, where Mercator pixels shrink below the 500 m output. */
const landZooms: ZoomForLatitude = lat => (lat > 58 ? [7] : lat > 56 ? [7, 8] : lat > 54 ? [8, 7] : [8]);
const oceanZooms: ZoomForLatitude = () => [6];

function pyramid(finest: ElevationGrid): ElevationGrid[] {
  const levels: ElevationGrid[] = [];
  let grid = finest;
  levels[grid.level] = grid;
  while (grid.level > 0) {
    grid = downsampleGrid(grid);
    levels[grid.level] = grid;
  }
  return levels;
}

async function buildGrid(
  name: string,
  spec: Omit<ElevationGrid, "data" | "valid">,
  zooms: ZoomForLatitude,
  opts: { include?: (px: number, py: number) => boolean; trackValid?: boolean },
): Promise<ElevationGrid> {
  if (!REGRID) {
    const cached = readGrid(gridPath(name, spec.level));
    if (cached && cached.width === spec.width && cached.height === spec.height && cached.x0 === spec.x0 && cached.y0 === spec.y0) {
      console.log(`${name}: using cached level-${spec.level} grid`);
      return cached;
    }
  }
  if (RENDER_ONLY) throw new Error(`${name}: no cached grid; run without --render first`);
  console.log(`${name}: listing DEM tiles…`);
  const tiles = demTilesForGrid(spec, unit, zooms, opts.include);
  console.log(`${name}: ${tiles.length} DEM tiles`);
  const got = await fetchTiles(CACHE_DIR, tiles, 8);
  console.log(`${name}: downloaded ${got.fetched}, already cached ${got.cached}`);
  const dem = new DemStore();
  await dem.load(CACHE_DIR, tiles);
  console.log(`${name}: resampling ${spec.width}×${spec.height}…`);
  const grid = fillGridFromDem(spec, unit, dem, zooms, opts);
  for (const g of pyramid(grid)) writeGrid(gridPath(name, g.level), g);
  return grid;
}

/** Flatten the sea to 0 m in the land layer, keeping named below-sea-level basins. */
function flattenSea(grid: ElevationGrid): void {
  const boxes = BELOW_SEA_LEVEL_LAND.map(([w, s, e, n]) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let t = 0; t <= 10; t += 1) {
      for (const ll of [[w + ((e - w) * t) / 10, s], [w + ((e - w) * t) / 10, n], [w, s + ((n - s) * t) / 10], [e, s + ((n - s) * t) / 10]] as Array<[number, number]>) {
        const p = unit(ll)!;
        const px = (p[0] - grid.origin[0]) * grid.ppu - grid.x0;
        const py = (p[1] - grid.origin[1]) * grid.ppu - grid.y0;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
    }
    return [Math.floor(x0), Math.floor(y0), Math.ceil(x1), Math.ceil(y1)] as const;
  });
  const { data, width, height } = grid;
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (data[row + x]! >= 0) continue;
      if (boxes.some(b => x >= b[0] && x < b[2] && y >= b[1] && y < b[3])) continue;
      data[row + x] = 0;
    }
  }
}

// ── Rendering ───────────────────────────────────────────────────────────────

const pending: Array<Promise<void>> = [];
const written: Array<{ file: string; bytes: number }> = [];
async function drain(limit: number): Promise<void> {
  while (pending.length > limit) await pending.shift();
}

function emit(file: string, pixels: Buffer, width: number, height: number, channels: 3 | 4, quality: number): void {
  const out = join(OUT_DIR, file);
  pending.push(
    sharp(pixels, { raw: { width, height, channels } })
      .webp({ quality, alphaQuality: 90, effort: 6, smartSubsample: true })
      .toFile(out)
      .then(info => {
        written.push({ file, bytes: info.size });
      }),
  );
}

function anyInRect(grid: ElevationGrid, x0: number, y0: number, w: number, h: number, test: (v: number) => boolean, src?: Float32Array): boolean {
  const data = src ?? grid.data;
  for (let y = y0 - grid.y0; y < y0 - grid.y0 + h; y += 1) {
    for (let x = x0 - grid.x0; x < x0 - grid.x0 + w; x += 1) {
      if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) continue;
      if (test(data[y * grid.width + x]!)) return true;
    }
  }
  return false;
}

async function renderLand(levels: ElevationGrid[], mask: Uint8Array, bounds: [number, number, number, number]): Promise<ReliefManifest["land"]> {
  // Overview: one image over the focus countries' bounding box.
  const [bx0, by0, bx1, by1] = bounds;
  const l0 = levels[0]!;
  const ow = bx1 - bx0;
  const oh = by1 - by0;
  emit("land-overview.webp", shadeRegion(l0, unit, landStyle(0), bx0, by0, ow, oh), ow, oh, 3, WEBP_QUALITY.landOverview);
  const overview = {
    file: "land-overview.webp",
    bounds: [ORIGIN[0] + bx0 / BASE_PPU, ORIGIN[1] + by0 / BASE_PPU, ORIGIN[0] + bx1 / BASE_PPU, ORIGIN[1] + by1 / BASE_PPU] as [number, number, number, number],
    width: ow,
    height: oh,
  };

  const out: ReliefLevel[] = [];
  const size = TILE_SIZE + 2 * GUTTER;
  for (let level = 1; level <= LAND_FINEST; level += 1) {
    const grid = levels[level]!;
    const scale = 2 ** level;
    const tiles: Array<[number, number]> = [];
    const c0 = Math.floor((LAND_REGION_L0[0] * scale) / TILE_SIZE);
    const c1 = Math.ceil((LAND_REGION_L0[2] * scale) / TILE_SIZE);
    const r0 = Math.floor((LAND_REGION_L0[1] * scale) / TILE_SIZE);
    const r1 = Math.ceil((LAND_REGION_L0[3] * scale) / TILE_SIZE);
    for (let row = r0; row < r1; row += 1) {
      for (let col = c0; col < c1; col += 1) {
        const px = col * TILE_SIZE - GUTTER;
        const py = row * TILE_SIZE - GUTTER;
        if (!maskTouches(mask, px / scale, py / scale, (px + size) / scale, (py + size) / scale)) continue;
        if (!anyInRect(grid, px, py, size, size, v => v > 0.5)) continue;
        emit(reliefTileFile("land", level, col, row), shadeRegion(grid, unit, landStyle(level), px, py, size, size), size, size, 3, WEBP_QUALITY.land);
        tiles.push([col, row]);
        await drain(6);
      }
    }
    console.log(`land level ${level}: ${tiles.length} tiles`);
    const ppu = reliefLevelPpu(BASE_PPU, level);
    out.push({ level, ppu, metersPerPixel: Math.round(RELIEF_EARTH_RADIUS_M / ppu), tiles });
  }
  return { overview, levels: out };
}

async function renderOcean(levels: ElevationGrid[]): Promise<ReliefManifest["ocean"]> {
  const l0 = levels[0]!;
  const fx0 = Math.round((OCEAN_FRAME[0] - ORIGIN[0]) * BASE_PPU);
  const fy0 = Math.round((OCEAN_FRAME[1] - ORIGIN[1]) * BASE_PPU);
  const fx1 = Math.round((OCEAN_FRAME[2] - ORIGIN[0]) * BASE_PPU);
  const fy1 = Math.round((OCEAN_FRAME[3] - ORIGIN[1]) * BASE_PPU);
  const ow = fx1 - fx0;
  const oh = fy1 - fy0;
  const rgb = shadeRegion(l0, unit, oceanStyle(0), fx0, fy0, ow, oh);

  // Alpha: fade out toward the frame edge and toward the edge of the data
  // (beyond the pole, or past 85° N where Mercator tiles end), so the layer
  // melts into the map's plain ocean instead of ending in a line.
  const valid = l0.valid!;
  const RADIUS = 6;
  const blurred = new Float32Array(ow * oh);
  const tmp = new Float32Array(l0.width * l0.height);
  for (let y = 0; y < l0.height; y += 1) {
    for (let x = 0; x < l0.width; x += 1) {
      let sum = 0;
      for (let k = -RADIUS; k <= RADIUS; k += 1) {
        const xx = x + k;
        sum += xx < 0 || xx >= l0.width ? 0 : valid[y * l0.width + xx]!;
      }
      tmp[y * l0.width + x] = sum / (2 * RADIUS + 1);
    }
  }
  for (let y = 0; y < oh; y += 1) {
    for (let x = 0; x < ow; x += 1) {
      const gx = fx0 - l0.x0 + x;
      let sum = 0;
      for (let k = -RADIUS; k <= RADIUS; k += 1) {
        const yy = fy0 - l0.y0 + y + k;
        sum += yy < 0 || yy >= l0.height ? 0 : tmp[yy * l0.width + gx]!;
      }
      blurred[y * ow + x] = sum / (2 * RADIUS + 1);
    }
  }
  const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const feather = OCEAN_FEATHER * BASE_PPU;
  const rgba = Buffer.alloc(ow * oh * 4);
  for (let y = 0; y < oh; y += 1) {
    for (let x = 0; x < ow; x += 1) {
      const edge = Math.min(x + 0.5, y + 0.5, ow - x - 0.5, oh - y - 0.5) / feather;
      const a = smooth(edge) * smooth(2 * blurred[y * ow + x]! - 1);
      const o = (y * ow + x) * 4;
      rgba[o] = rgb[(y * ow + x) * 3]!;
      rgba[o + 1] = rgb[(y * ow + x) * 3 + 1]!;
      rgba[o + 2] = rgb[(y * ow + x) * 3 + 2]!;
      rgba[o + 3] = Math.round(a * 255);
    }
  }
  emit("ocean-overview.webp", rgba, ow, oh, 4, WEBP_QUALITY.oceanOverview);
  const overview = { file: "ocean-overview.webp", bounds: [...OCEAN_FRAME] as [number, number, number, number], width: ow, height: oh };

  const out: ReliefLevel[] = [];
  const size = TILE_SIZE + 2 * GUTTER;
  for (let level = 1; level <= OCEAN_FINEST; level += 1) {
    const grid = levels[level]!;
    const scale = 2 ** level;
    const tiles: Array<[number, number]> = [];
    // Only tiles wholly inside the opaque part of the overview: a finer tile is
    // opaque, so it must never cover the feathered rim.
    const inner = [fx0 + feather, fy0 + feather, fx1 - feather, fy1 - feather].map(v => v * scale) as [number, number, number, number];
    const guard = (RADIUS + 2) * scale;
    for (let row = Math.ceil(inner[1] / TILE_SIZE); (row + 1) * TILE_SIZE <= inner[3]; row += 1) {
      for (let col = Math.ceil(inner[0] / TILE_SIZE); (col + 1) * TILE_SIZE <= inner[2]; col += 1) {
        const px = col * TILE_SIZE - GUTTER;
        const py = row * TILE_SIZE - GUTTER;
        if (px - grid.x0 < 1 || py - grid.y0 < 1) continue;
        if (anyInRect(grid, px - guard, py - guard, size + 2 * guard, size + 2 * guard, v => v < 1, grid.valid)) continue;
        if (!anyInRect(grid, px, py, size, size, v => v < -1)) continue;
        emit(reliefTileFile("ocean", level, col, row), shadeRegion(grid, unit, oceanStyle(level), px, py, size, size), size, size, 3, WEBP_QUALITY.ocean);
        tiles.push([col, row]);
        await drain(6);
      }
    }
    console.log(`ocean level ${level}: ${tiles.length} tiles`);
    const ppu = reliefLevelPpu(BASE_PPU, level);
    out.push({ level, ppu, metersPerPixel: Math.round(RELIEF_EARTH_RADIUS_M / ppu), tiles });
  }
  return { overview, levels: out };
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const started = Date.now();
  const mask = await focusMask();
  const bounds = maskBounds(mask);
  console.log(`focus outline (grown) spans level-0 pixels ${bounds.join(", ")}`);
  if (bounds[0] < LAND_REGION_L0[0] || bounds[1] < LAND_REGION_L0[1] || bounds[2] > LAND_REGION_L0[2] || bounds[3] > LAND_REGION_L0[3]) {
    throw new Error("the focus countries no longer fit LAND_REGION_L0; widen it in config.ts");
  }

  // Land: finest grid over the land region, only where a level-1 tile is needed.
  const landScale = 2 ** LAND_FINEST;
  const l1Span = TILE_SIZE / 2; // level-1 tile in level-0 pixels
  const neededL1 = new Set<string>();
  for (let row = 0; row * l1Span < MASK_H; row += 1) {
    for (let col = 0; col * l1Span < MASK_W; col += 1) {
      if (maskTouches(mask, col * l1Span - 1, row * l1Span - 1, (col + 1) * l1Span + 1, (row + 1) * l1Span + 1)) neededL1.add(`${col}_${row}`);
    }
  }
  const reach = 48;
  const inNeeded = (px: number, py: number) => neededL1.has(`${Math.floor(px / landScale / l1Span)}_${Math.floor(py / landScale / l1Span)}`);
  const include = (px: number, py: number) =>
    inNeeded(px - reach, py - reach) || inNeeded(px + reach, py - reach) || inNeeded(px - reach, py + reach) || inNeeded(px + reach, py + reach);
  const landFinest = await buildGrid(
    "land",
    {
      level: LAND_FINEST,
      ppu: reliefLevelPpu(BASE_PPU, LAND_FINEST),
      origin: ORIGIN,
      x0: (LAND_REGION_L0[0] - GRID_MARGIN_L0) * landScale,
      y0: (LAND_REGION_L0[1] - GRID_MARGIN_L0) * landScale,
      width: (LAND_REGION_L0[2] - LAND_REGION_L0[0] + 2 * GRID_MARGIN_L0) * landScale,
      height: (LAND_REGION_L0[3] - LAND_REGION_L0[1] + 2 * GRID_MARGIN_L0) * landScale,
    },
    landZooms,
    { include },
  );

  // Sea floor: level-2 grid over the whole ocean frame.
  const oceanScale = 2 ** OCEAN_FINEST;
  const of0 = [Math.round((OCEAN_FRAME[0] - ORIGIN[0]) * BASE_PPU), Math.round((OCEAN_FRAME[1] - ORIGIN[1]) * BASE_PPU)];
  const of1 = [Math.round((OCEAN_FRAME[2] - ORIGIN[0]) * BASE_PPU), Math.round((OCEAN_FRAME[3] - ORIGIN[1]) * BASE_PPU)];
  const oceanFinest = await buildGrid(
    "ocean",
    {
      level: OCEAN_FINEST,
      ppu: reliefLevelPpu(BASE_PPU, OCEAN_FINEST),
      origin: ORIGIN,
      x0: (of0[0]! - GRID_MARGIN_L0) * oceanScale,
      y0: (of0[1]! - GRID_MARGIN_L0) * oceanScale,
      width: (of1[0]! - of0[0]! + 2 * GRID_MARGIN_L0) * oceanScale,
      height: (of1[1]! - of0[1]! + 2 * GRID_MARGIN_L0) * oceanScale,
    },
    oceanZooms,
    { trackValid: true },
  );
  if (args.has("--grids")) return;

  mkdirSync(OUT_DIR, { recursive: true });
  for (const name of readdirSync(OUT_DIR)) {
    if (name.endsWith(".webp")) rmSync(join(OUT_DIR, name));
  }

  flattenSea(landFinest);
  const land = await renderLand(pyramid(landFinest), mask, bounds);
  const ocean = await renderOcean(pyramid(oceanFinest));
  await drain(0);

  const manifest: ReliefManifest = {
    version: 1,
    source: "Mapzen / AWS Terrain Tiles (terrarium), resampled into the atlas Albers projection by scripts/terrain/build-relief.ts",
    attribution: ATTRIBUTION,
    projection: { rotate: ATLAS_ALBERS.rotate, center: ATLAS_ALBERS.center, parallels: ATLAS_ALBERS.parallels },
    origin: ORIGIN,
    basePpu: BASE_PPU,
    tileSize: TILE_SIZE,
    gutter: GUTTER,
    land,
    ocean,
  };
  writeFileSync(join(OUT_DIR, "manifest.json"), `${JSON.stringify(manifest)}\n`);

  const group = (prefix: string) => {
    const rows = written.filter(w => w.file.startsWith(prefix));
    return `${rows.length} files, ${(rows.reduce((s, w) => s + w.bytes, 0) / 1e6).toFixed(2)} MB`;
  };
  console.log(`land overview: ${statSync(join(OUT_DIR, "land-overview.webp")).size} B; ocean overview: ${statSync(join(OUT_DIR, "ocean-overview.webp")).size} B`);
  for (let level = 1; level <= LAND_FINEST; level += 1) console.log(`land level ${level}: ${group(`land-${level}-`)}`);
  for (let level = 1; level <= OCEAN_FINEST; level += 1) console.log(`ocean level ${level}: ${group(`ocean-${level}-`)}`);
  console.log(`total: ${written.length} files, ${(written.reduce((s, w) => s + w.bytes, 0) / 1e6).toFixed(2)} MB in ${Math.round((Date.now() - started) / 1000)} s`);
  if (!existsSync(join(OUT_DIR, "manifest.json"))) throw new Error("manifest was not written");
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
