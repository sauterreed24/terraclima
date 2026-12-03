/**
 * Elevation source for the atlas relief: Mapzen / AWS Terrain Tiles in
 * "terrarium" encoding (elevation_m = R·256 + G + B/256 − 32768), Web-Mercator
 * XYZ tiles of 256 px, land and sea floor in one grid.
 *
 * Tiles are fetched with `curl` (Node's own `fetch` does not get through every
 * proxy this runs behind), cached under `.cache/terrain/tiles`, and decoded
 * into Float32 metres. Everything after the cache is deterministic.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";

const run = promisify(execFile);

export const TERRARIUM_URL = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium";
export const DEM_TILE = 256;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

export function demTileKey(z: number, x: number, y: number): number {
  return z * 1_000_000 + y * 1000 + x;
}

export function demTilePath(cacheDir: string, z: number, x: number, y: number): string {
  return join(cacheDir, "tiles", String(z), String(x), `${y}.png`);
}

function isPng(path: string): boolean {
  if (!existsSync(path) || statSync(path).size < 64) return false;
  return readFileSync(path).subarray(0, 4).equals(PNG_MAGIC);
}

async function fetchTile(cacheDir: string, z: number, x: number, y: number): Promise<void> {
  const out = demTilePath(cacheDir, z, x, y);
  if (isPng(out)) return;
  mkdirSync(dirname(out), { recursive: true });
  const tmp = `${out}.part`;
  const url = `${TERRARIUM_URL}/${z}/${x}/${y}.png`;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 600 * 2 ** attempt));
    try {
      await run("curl", ["-sS", "--fail", "--max-time", "60", "-o", tmp, url]);
      if (!isPng(tmp)) throw new Error("not a PNG");
      renameSync(tmp, out);
      return;
    } catch (err) {
      lastError = err;
      rmSync(tmp, { force: true });
    }
  }
  throw new Error(`terrain tile ${z}/${x}/${y} could not be downloaded: ${String(lastError)}`);
}

/** Download every missing tile, at most `concurrency` at a time. */
export async function fetchTiles(
  cacheDir: string,
  tiles: Array<[number, number, number]>,
  concurrency = 8,
): Promise<{ fetched: number; cached: number }> {
  const missing = tiles.filter(([z, x, y]) => !isPng(demTilePath(cacheDir, z, x, y)));
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < missing.length) {
      const [z, x, y] = missing[next++]!;
      await fetchTile(cacheDir, z, x, y);
      done += 1;
      if (done % 250 === 0) console.log(`  downloaded ${done} / ${missing.length}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, 8) }, worker));
  return { fetched: missing.length, cached: tiles.length - missing.length };
}

async function decodeTile(path: string): Promise<Float32Array> {
  const { data, info } = await sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== DEM_TILE || info.height !== DEM_TILE || info.channels !== 3) {
    throw new Error(`unexpected terrain tile shape in ${path}: ${info.width}×${info.height}×${info.channels}`);
  }
  const out = new Float32Array(DEM_TILE * DEM_TILE);
  for (let i = 0, p = 0; i < out.length; i += 1, p += 3) {
    out[i] = data[p]! * 256 + data[p + 1]! + data[p + 2]! / 256 - 32768;
  }
  return out;
}

/** Decoded tiles, sampled bilinearly in normalised Web-Mercator coordinates. */
export class DemStore {
  private readonly tiles = new Map<number, Float32Array>();
  private lastKey = -1;
  private lastTile: Float32Array | null = null;

  async load(cacheDir: string, list: Array<[number, number, number]>): Promise<void> {
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const [z, x, y] = list[next++]!;
        const key = demTileKey(z, x, y);
        if (!this.tiles.has(key)) this.tiles.set(key, await decodeTile(demTilePath(cacheDir, z, x, y)));
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }

  get size(): number {
    return this.tiles.size;
  }

  private pixel(z: number, px: number, py: number): number {
    const span = DEM_TILE * 2 ** z;
    const wx = ((px % span) + span) % span;
    const wy = py < 0 ? 0 : py >= span ? span - 1 : py;
    const tx = wx >> 8;
    const ty = wy >> 8;
    const key = demTileKey(z, tx, ty);
    let tile = this.lastTile;
    if (key !== this.lastKey || !tile) {
      const found = this.tiles.get(key);
      if (!found) throw new Error(`terrain tile ${z}/${tx}/${ty} was not loaded`);
      tile = found;
      this.lastKey = key;
      this.lastTile = found;
    }
    return tile[(wy & 255) * DEM_TILE + (wx & 255)]!;
  }

  /** `mx`, `my`: Web-Mercator position as fractions of the world (0…1). */
  sample(z: number, mx: number, my: number): number {
    const span = DEM_TILE * 2 ** z;
    const fx = mx * span - 0.5;
    const fy = my * span - 0.5;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const ax = fx - ix;
    const ay = fy - iy;
    const a = this.pixel(z, ix, iy);
    const b = this.pixel(z, ix + 1, iy);
    const c = this.pixel(z, ix, iy + 1);
    const d = this.pixel(z, ix + 1, iy + 1);
    return (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay;
  }
}

/** Tiles a bilinear sample at this position can touch. */
export function demTilesAround(z: number, mx: number, my: number, into: Set<number>, list: Array<[number, number, number]>): void {
  const n = 2 ** z;
  const span = DEM_TILE * n;
  const fx = mx * span - 0.5;
  const fy = my * span - 0.5;
  for (const dy of [-1, 2]) {
    for (const dx of [-1, 2]) {
      const px = Math.floor(fx) + dx;
      const py = Math.max(0, Math.min(span - 1, Math.floor(fy) + dy));
      const tx = (((px % span) + span) % span) >> 8;
      const ty = py >> 8;
      const key = demTileKey(z, tx, ty);
      if (!into.has(key)) {
        into.add(key);
        list.push([z, tx, ty]);
      }
    }
  }
}

/** Longitude/latitude → normalised Web-Mercator, with longitude left unwrapped. */
export function lonLatToMercator(lon: number, lat: number): [number, number] {
  const phi = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2];
}
