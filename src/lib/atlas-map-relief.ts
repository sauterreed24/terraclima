/**
 * Shaded-relief pyramid for the atlas map: pure layout math shared by the map
 * (which places the images) and `scripts/terrain/build-relief.ts` (which
 * renders them). No DOM, no Vite-only syntax, so the build script can import it.
 *
 * Layout. Everything lives in "atlas units" (the unit Albers projection of
 * `atlas-map-projection.ts`). A global pixel grid starts at `origin`; level
 * `L` has `basePpu · 2^L` pixels per unit and is cut into square tiles of
 * `tileSize` pixels. Each tile image carries a `gutter`-pixel apron of real
 * neighbouring terrain on every side, and is drawn that much larger, so
 * adjacent tiles overlap instead of leaving hairline seams when the browser
 * resamples them under the pan/zoom transform.
 *
 * Two layers share the grid:
 *   - `land`: hypsometric tint + hillshade, opaque. The map clips it to the
 *     vector coastline, so the raster never has to agree with the coast.
 *   - `ocean`: bathymetry tint, drawn under the land.
 * Each layer has one overview image (level 0) that loads right after the
 * borders, then tile levels fetched for the visible area only.
 */

export type ReliefLayerKind = "land" | "ocean";

/** `[x0, y0, x1, y1]` in atlas units (y grows southward, as on screen). */
export type ReliefBounds = [number, number, number, number];

export interface ReliefOverview {
  file: string;
  bounds: ReliefBounds;
  width: number;
  height: number;
}

export interface ReliefLevel {
  level: number;
  /** Image pixels per atlas unit. */
  ppu: number;
  /** Ground size of one pixel on the standard parallels. */
  metersPerPixel: number;
  /** `[col, row]` of every tile that exists at this level. */
  tiles: Array<[number, number]>;
}

export interface ReliefLayerManifest {
  overview: ReliefOverview;
  /** Tile levels above the overview, coarse → fine. */
  levels: ReliefLevel[];
}

export interface ReliefManifest {
  version: number;
  source: string;
  attribution: string;
  projection: { rotate: [number, number]; center: [number, number]; parallels: [number, number] };
  origin: [number, number];
  /** Pixels per atlas unit at level 0 (the overview). */
  basePpu: number;
  tileSize: number;
  gutter: number;
  land: ReliefLayerManifest;
  ocean: ReliefLayerManifest;
}

/** Mean Earth radius: one atlas unit on the ground. */
export const RELIEF_EARTH_RADIUS_M = 6_371_008.8;

export function reliefLevelPpu(basePpu: number, level: number): number {
  return basePpu * 2 ** level;
}

export function reliefTileFile(kind: ReliefLayerKind, level: number, col: number, row: number): string {
  return `${kind}-${level}-${col}-${row}.webp`;
}

/** Where a tile image is drawn, apron included. */
export function reliefTileBounds(
  grid: Pick<ReliefManifest, "origin" | "tileSize" | "gutter">,
  ppu: number,
  col: number,
  row: number,
): ReliefBounds {
  const { origin, tileSize, gutter } = grid;
  return [
    origin[0] + (col * tileSize - gutter) / ppu,
    origin[1] + (row * tileSize - gutter) / ppu,
    origin[0] + ((col + 1) * tileSize + gutter) / ppu,
    origin[1] + ((row + 1) * tileSize + gutter) / ppu,
  ];
}

export interface ReliefTier {
  /** Finest level this device may load (0 = overview only). */
  maxLevel: number;
  /** How many image pixels to aim for per CSS pixel. */
  pixelRatio: number;
}

/**
 * How much relief a device gets.
 *   - Data saver: the overview only — never spend a metered connection on
 *     decoration.
 *   - Touch or low-power: up to level 2 (2 km per pixel) at one image pixel
 *     per CSS pixel. A phone-width map reaches that level's native sharpness
 *     only near full zoom, and the SVG keeps at most a dozen small images.
 *   - Everything else: the whole pyramid, sharpened for high-density screens
 *     (capped at 2×).
 */
export function reliefTierFor(opts: {
  rich: boolean;
  coarsePointer: boolean;
  saveData: boolean;
  devicePixelRatio: number;
  finestLevel: number;
}): ReliefTier {
  if (opts.saveData) return { maxLevel: 0, pixelRatio: 1 };
  if (!opts.rich || opts.coarsePointer) return { maxLevel: Math.min(2, opts.finestLevel), pixelRatio: 1 };
  const dpr = Number.isFinite(opts.devicePixelRatio) ? opts.devicePixelRatio : 1;
  return { maxLevel: opts.finestLevel, pixelRatio: Math.max(1, Math.min(2, dpr)) };
}

/**
 * Accept this much upscaling before stepping to the next level: a level is
 * used until one of its pixels would cover more than 1.3 target pixels.
 */
export const RELIEF_UPSCALE_TOLERANCE = 1.3;

/**
 * Pick the pyramid level for a settled view. `screenUnitPx` is CSS pixels per
 * atlas unit on screen (map width × scale-per-width × zoom).
 */
export function pickReliefLevel(
  layer: ReliefLayerManifest,
  basePpu: number,
  screenUnitPx: number,
  tier: ReliefTier,
): number {
  if (!(screenUnitPx > 0)) return 0;
  const needed = (screenUnitPx * tier.pixelRatio) / RELIEF_UPSCALE_TOLERANCE;
  if (needed <= basePpu) return 0;
  let pick = 0;
  for (const lvl of layer.levels) {
    if (lvl.level > tier.maxLevel) break;
    pick = lvl.level;
    if (lvl.ppu >= needed) break;
  }
  return pick;
}

export interface ReliefTileRef {
  key: string;
  level: number;
  file: string;
  bounds: ReliefBounds;
}

const tileIndexCache = new WeakMap<ReliefLevel, Set<string>>();
function tileIndex(level: ReliefLevel): Set<string> {
  let set = tileIndexCache.get(level);
  if (!set) {
    set = new Set(level.tiles.map(([c, r]) => `${c}_${r}`));
    tileIndexCache.set(level, set);
  }
  return set;
}

/** Hard cap on images mounted for one level (a guard, not a normal limit). */
export const RELIEF_MAX_TILES = 80;

/**
 * Tiles of `level` that intersect a rectangle given in atlas units, ordered
 * from the rectangle's centre outwards so the middle of the view loads first.
 */
export function reliefTilesInBounds(
  manifest: ReliefManifest,
  kind: ReliefLayerKind,
  level: number,
  rect: ReliefBounds,
): ReliefTileRef[] {
  const lvl = manifest[kind].levels.find(l => l.level === level);
  if (!lvl) return [];
  const { origin, tileSize } = manifest;
  const span = tileSize / lvl.ppu;
  const c0 = Math.floor((rect[0] - origin[0]) / span);
  const c1 = Math.floor((rect[2] - origin[0]) / span);
  const r0 = Math.floor((rect[1] - origin[1]) / span);
  const r1 = Math.floor((rect[3] - origin[1]) / span);
  if (!Number.isFinite(c0 + c1 + r0 + r1) || (c1 - c0 + 1) * (r1 - r0 + 1) > 4096) return [];
  const have = tileIndex(lvl);
  const midC = (c0 + c1) / 2;
  const midR = (r0 + r1) / 2;
  const out: Array<ReliefTileRef & { d: number }> = [];
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) {
      if (!have.has(`${c}_${r}`)) continue;
      out.push({
        key: `${kind}-${level}-${c}-${r}`,
        level,
        file: reliefTileFile(kind, level, c, r),
        bounds: reliefTileBounds(manifest, lvl.ppu, c, r),
        d: (c - midC) ** 2 + (r - midR) ** 2,
      });
    }
  }
  out.sort((a, b) => a.d - b.d);
  return out.slice(0, RELIEF_MAX_TILES).map(({ key, level: l, file, bounds }) => ({ key, level: l, file, bounds }));
}

export interface ReliefViewport {
  /** SVG size in CSS pixels. */
  width: number;
  height: number;
  /** Pan/zoom transform: screen = svg · k + (x, y). */
  k: number;
  x: number;
  y: number;
  /** Projection scale ÷ width (`ATLAS_SCALE_PER_WIDTH`). */
  scalePerWidth: number;
}

/**
 * The visible part of the map in atlas units, grown by `margin` (a fraction
 * of the viewport) so tiles just off-screen are ready before a pan reaches them.
 */
export function reliefVisibleBounds(view: ReliefViewport, margin = 0.25): ReliefBounds | null {
  const { width, height, k, x, y, scalePerWidth } = view;
  if (!(width > 0) || !(height > 0) || !(k > 0) || !Number.isFinite(x + y)) return null;
  const s = width * scalePerWidth;
  const mx = (width * margin) / k;
  const my = (height * margin) / k;
  const toUx = (sx: number) => (sx - width / 2) / s;
  const toUy = (sy: number) => (sy - height / 2) / s;
  return [
    toUx(-x / k - mx),
    toUy(-y / k - my),
    toUx((width - x) / k + mx),
    toUy((height - y) / k + my),
  ];
}

/** Level and tiles one layer should show for a settled view. Level 0 → no tiles (overview only). */
export function reliefTilesForView(
  manifest: ReliefManifest,
  kind: ReliefLayerKind,
  view: ReliefViewport,
  tier: ReliefTier,
): { level: number; tiles: ReliefTileRef[] } {
  const level = pickReliefLevel(manifest[kind], manifest.basePpu, view.width * view.scalePerWidth * view.k, tier);
  if (level === 0) return { level, tiles: [] };
  const rect = reliefVisibleBounds(view);
  if (!rect) return { level: 0, tiles: [] };
  return { level, tiles: reliefTilesInBounds(manifest, kind, level, rect) };
}

/** Atlas-unit bounds → SVG `<image>` geometry for a map of the given size. */
export function reliefImageRect(
  bounds: ReliefBounds,
  width: number,
  height: number,
  scalePerWidth: number,
): { x: number; y: number; width: number; height: number } {
  const s = width * scalePerWidth;
  return {
    x: width / 2 + bounds[0] * s,
    y: height / 2 + bounds[1] * s,
    width: (bounds[2] - bounds[0]) * s,
    height: (bounds[3] - bounds[1]) * s,
  };
}

/** Shape check for the generated manifest, so a bad regeneration fails loudly. */
export function assertReliefManifest(value: unknown): asserts value is ReliefManifest {
  const m = value as Partial<ReliefManifest> | null;
  if (!m || typeof m !== "object") throw new Error("relief manifest: not an object");
  if (!(Number(m.basePpu) > 0) || !(Number(m.tileSize) > 0) || !(Number(m.gutter) >= 0)) {
    throw new Error("relief manifest: bad grid");
  }
  if (!Array.isArray(m.origin) || m.origin.length !== 2) throw new Error("relief manifest: bad origin");
  for (const kind of ["land", "ocean"] as const) {
    const layer = m[kind];
    if (!layer || typeof layer.overview?.file !== "string" || !Array.isArray(layer.overview.bounds)) {
      throw new Error(`relief manifest: ${kind} overview missing`);
    }
    if (!Array.isArray(layer.levels)) throw new Error(`relief manifest: ${kind} levels missing`);
    let prev = 0;
    for (const lvl of layer.levels) {
      if (!(lvl.level > prev) || !(lvl.ppu > 0) || !Array.isArray(lvl.tiles)) {
        throw new Error(`relief manifest: ${kind} level ${String(lvl.level)} malformed`);
      }
      prev = lvl.level;
    }
  }
}
