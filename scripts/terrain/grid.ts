/**
 * Elevation grids in the atlas map's own projected space.
 *
 * A grid is a rectangle of the global relief pixel grid (see
 * `src/lib/atlas-map-relief.ts`) at one pyramid level: sample (i, j) is the
 * mean elevation of the pixel whose corner is `origin + (x0 + i, y0 + j) / ppu`
 * atlas units. The finest grid is resampled from the DEM by inverse-projecting
 * pixel centres; each coarser grid is the 2×2 mean of the one below, so every
 * level is properly generalised rather than point-sampled.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { GeoProjection } from "d3-geo";
import { DemStore, demTilesAround, lonLatToMercator } from "./dem";

export interface ElevationGrid {
  level: number;
  ppu: number;
  /** Atlas-unit position of global pixel (0, 0). */
  origin: [number, number];
  /** Global pixel coordinates of the first sample. */
  x0: number;
  y0: number;
  width: number;
  height: number;
  data: Float32Array;
  /** 1 where the projection is defined and the DEM has data, else 0 (optional). */
  valid?: Float32Array;
}

const LATTICE = 8;
const CENTRAL_MERIDIAN = -100;

interface Lattice {
  cols: number;
  rows: number;
  /** Unwrapped normalised Mercator x / y per node; NaN where the projection is undefined. */
  mx: Float64Array;
  my: Float64Array;
  lat: Float32Array;
}

/**
 * Inverse-project a lattice of pixel positions (every 8th pixel). Positions in
 * between are interpolated in Mercator space, which is smooth enough at this
 * spacing that the error is a few metres on the ground.
 */
function buildLattice(spec: Omit<ElevationGrid, "data" | "valid">, unit: GeoProjection): Lattice {
  const cols = Math.ceil(spec.width / LATTICE) + 1;
  const rows = Math.ceil(spec.height / LATTICE) + 1;
  const mx = new Float64Array(cols * rows);
  const my = new Float64Array(cols * rows);
  const lat = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const ux = spec.origin[0] + (spec.x0 + c * LATTICE) / spec.ppu;
      const uy = spec.origin[1] + (spec.y0 + r * LATTICE) / spec.ppu;
      const k = r * cols + c;
      const ll = unit.invert?.([ux, uy]);
      const back = ll ? unit(ll) : null;
      // Outside the cone (beyond the pole, or past the seam opposite the
      // central meridian) the inverse returns a point that does not project back.
      if (!ll || !back || Math.hypot(back[0] - ux, back[1] - uy) > 1e-6 || ll[1] > 85.05 || ll[1] < -80) {
        mx[k] = Number.NaN;
        my[k] = Number.NaN;
        lat[k] = Number.NaN;
        continue;
      }
      // Unwrap longitude around the central meridian so the lattice is
      // continuous across the antimeridian (western Aleutians).
      let rel = ll[0] - CENTRAL_MERIDIAN;
      if (rel > 180) rel -= 360;
      if (rel < -180) rel += 360;
      const m = lonLatToMercator(CENTRAL_MERIDIAN + rel, ll[1]);
      mx[k] = m[0];
      my[k] = m[1];
      lat[k] = ll[1];
    }
  }
  return { cols, rows, mx, my, lat };
}

export type ZoomForLatitude = (lat: number) => number[];

/** DEM tiles needed to fill a grid. `zoomsFor` lists the zooms usable at a latitude (first = preferred). */
export function demTilesForGrid(
  spec: Omit<ElevationGrid, "data" | "valid">,
  unit: GeoProjection,
  zoomsFor: ZoomForLatitude,
  include?: (px: number, py: number) => boolean,
): Array<[number, number, number]> {
  const lattice = buildLattice(spec, unit);
  const seen = new Set<number>();
  const list: Array<[number, number, number]> = [];
  for (let r = 0; r < lattice.rows; r += 1) {
    for (let c = 0; c < lattice.cols; c += 1) {
      const k = r * lattice.cols + c;
      if (Number.isNaN(lattice.mx[k]!)) continue;
      // A node serves the four cells around it; `fillGridFromDem` decides per
      // cell from the cell's top-left node, so keep a node if any of those is in.
      const nx = spec.x0 + c * LATTICE;
      const ny = spec.y0 + r * LATTICE;
      if (include && !include(nx, ny) && !include(nx - LATTICE, ny) && !include(nx, ny - LATTICE) && !include(nx - LATTICE, ny - LATTICE)) continue;
      for (const z of zoomsFor(lattice.lat[k]!)) demTilesAround(z, lattice.mx[k]!, lattice.my[k]!, seen, list);
    }
  }
  return list;
}

/** Fill a grid from the DEM. Cells outside `include` (and undefined cells) stay 0. */
export function fillGridFromDem(
  spec: Omit<ElevationGrid, "data" | "valid">,
  unit: GeoProjection,
  dem: DemStore,
  zoomsFor: ZoomForLatitude,
  opts: { include?: (px: number, py: number) => boolean; trackValid?: boolean } = {},
): ElevationGrid {
  const lattice = buildLattice(spec, unit);
  const data = new Float32Array(spec.width * spec.height);
  const valid = opts.trackValid ? new Float32Array(spec.width * spec.height) : undefined;
  const { cols, mx, my, lat } = lattice;
  for (let r = 0; r + 1 < lattice.rows; r += 1) {
    for (let c = 0; c + 1 < cols; c += 1) {
      const k = r * cols + c;
      const m00x = mx[k]!, m10x = mx[k + 1]!, m01x = mx[k + cols]!, m11x = mx[k + cols + 1]!;
      if (Number.isNaN(m00x + m10x + m01x + m11x)) continue;
      const bx = c * LATTICE;
      const by = r * LATTICE;
      if (opts.include && !opts.include(spec.x0 + bx, spec.y0 + by)) continue;
      const m00y = my[k]!, m10y = my[k + 1]!, m01y = my[k + cols]!, m11y = my[k + cols + 1]!;
      const z = zoomsFor(lat[k]!)[0]!;
      for (let j = 0; j < LATTICE; j += 1) {
        const y = by + j;
        if (y >= spec.height) break;
        const fy = (j + 0.5) / LATTICE;
        for (let i = 0; i < LATTICE; i += 1) {
          const x = bx + i;
          if (x >= spec.width) break;
          const fx = (i + 0.5) / LATTICE;
          const sx = (m00x * (1 - fx) + m10x * fx) * (1 - fy) + (m01x * (1 - fx) + m11x * fx) * fy;
          const sy = (m00y * (1 - fx) + m10y * fx) * (1 - fy) + (m01y * (1 - fx) + m11y * fx) * fy;
          data[y * spec.width + x] = dem.sample(z, sx, sy);
          if (valid) valid[y * spec.width + x] = 1;
        }
      }
    }
  }
  return { ...spec, data, valid };
}

/** 2×2 mean → the next coarser level. Requires even origin and size. */
export function downsampleGrid(grid: ElevationGrid): ElevationGrid {
  if (grid.x0 % 2 !== 0 || grid.y0 % 2 !== 0 || grid.width % 2 !== 0 || grid.height % 2 !== 0) {
    throw new Error(`grid at level ${grid.level} is not aligned for downsampling`);
  }
  const width = grid.width / 2;
  const height = grid.height / 2;
  const half = (src: Float32Array) => {
    const out = new Float32Array(width * height);
    for (let y = 0; y < height; y += 1) {
      const a = 2 * y * grid.width;
      const b = a + grid.width;
      for (let x = 0; x < width; x += 1) {
        out[y * width + x] = (src[a + 2 * x]! + src[a + 2 * x + 1]! + src[b + 2 * x]! + src[b + 2 * x + 1]!) / 4;
      }
    }
    return out;
  };
  return {
    level: grid.level - 1,
    ppu: grid.ppu / 2,
    origin: grid.origin,
    x0: grid.x0 / 2,
    y0: grid.y0 / 2,
    width,
    height,
    data: half(grid.data),
    valid: grid.valid ? half(grid.valid) : undefined,
  };
}

/** Bilinear elevation at a longitude/latitude; null outside the grid. */
export function sampleGridAtLonLat(grid: ElevationGrid, unit: GeoProjection, lon: number, lat: number): number | null {
  const p = unit([lon, lat]);
  if (!p) return null;
  const fx = (p[0] - grid.origin[0]) * grid.ppu - grid.x0 - 0.5;
  const fy = (p[1] - grid.origin[1]) * grid.ppu - grid.y0 - 0.5;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  if (ix < 0 || iy < 0 || ix + 1 >= grid.width || iy + 1 >= grid.height) return null;
  const ax = fx - ix;
  const ay = fy - iy;
  const at = (x: number, y: number) => grid.data[y * grid.width + x]!;
  return (at(ix, iy) * (1 - ax) + at(ix + 1, iy) * ax) * (1 - ay) + (at(ix, iy + 1) * (1 - ax) + at(ix + 1, iy + 1) * ax) * ay;
}

/** Highest sample within `radiusPx` pixels of a longitude/latitude (summits rarely sit on a pixel centre). */
export function maxGridNearLonLat(grid: ElevationGrid, unit: GeoProjection, lon: number, lat: number, radiusPx: number): number | null {
  const p = unit([lon, lat]);
  if (!p) return null;
  const cx = Math.floor((p[0] - grid.origin[0]) * grid.ppu - grid.x0);
  const cy = Math.floor((p[1] - grid.origin[1]) * grid.ppu - grid.y0);
  let best: number | null = null;
  for (let y = cy - radiusPx; y <= cy + radiusPx; y += 1) {
    for (let x = cx - radiusPx; x <= cx + radiusPx; x += 1) {
      if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) continue;
      const v = grid.data[y * grid.width + x]!;
      if (best === null || v > best) best = v;
    }
  }
  return best;
}

export function writeGrid(path: string, grid: ElevationGrid): void {
  mkdirSync(dirname(path), { recursive: true });
  const { data, valid, ...meta } = grid;
  writeFileSync(`${path}.f32`, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  if (valid) writeFileSync(`${path}.valid.f32`, Buffer.from(valid.buffer, valid.byteOffset, valid.byteLength));
  writeFileSync(`${path}.json`, `${JSON.stringify(meta)}\n`);
}

function readFloats(path: string): Float32Array {
  const buf = readFileSync(path);
  // Copy into an aligned buffer: a pooled Buffer's offset need not be a multiple of 4.
  const out = new Float32Array(buf.byteLength / 4);
  new Uint8Array(out.buffer).set(buf);
  return out;
}

export function readGrid(path: string): ElevationGrid | null {
  if (!existsSync(`${path}.json`) || !existsSync(`${path}.f32`)) return null;
  const meta = JSON.parse(readFileSync(`${path}.json`, "utf8")) as Omit<ElevationGrid, "data" | "valid">;
  const data = readFloats(`${path}.f32`);
  if (data.length !== meta.width * meta.height) return null;
  const valid = existsSync(`${path}.valid.f32`) ? readFloats(`${path}.valid.f32`) : undefined;
  return { ...meta, data, valid };
}
