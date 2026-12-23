import { decodeHydroLine } from "./atlas-map-hydrography";
import type { CountriesTopo } from "./atlas-map-topology";

/**
 * Close-up map data (Natural Earth 1:10m, public domain; built by
 * `scripts/generate-map-detail.ts`), in two files that load on their own:
 * province and Mexican state lines, state names and reference cities come
 * after the first map is on screen; the finer land outline, four times the
 * size, comes when the map is close enough to show it.
 */
export interface MapReferencePoint {
  name: string;
  lon: number;
  lat: number;
}
export interface AtlasMapDetail {
  lines: { type: "MultiLineString"; coordinates: [number, number][][] };
  states: MapReferencePoint[];
  /** Largest first; `people` in thousands. */
  cities: (MapReferencePoint & { people: number })[];
}

interface RawReference {
  encoding: string;
  lines: number[][];
  states: [string, number, number][];
  cities: [string, number, number, number][];
}

/** Loads once and keeps the result; a failed load may be tried again. */
function once<T>(load: () => Promise<T>): { get: () => T | null; load: () => Promise<T> } {
  let cached: T | null = null;
  let pending: Promise<T> | null = null;
  return {
    get: () => cached,
    load: () => {
      if (cached) return Promise.resolve(cached);
      pending ??= load().then(value => (cached = value)).catch((err: unknown) => {
        pending = null;
        throw err;
      });
      return pending;
    },
  };
}

const reference = once(async (): Promise<AtlasMapDetail> => {
  const ref = (await import("../data/geo/na-reference.json")).default as unknown as RawReference;
  if (ref.encoding !== "delta-thousandths") throw new Error(`map reference: unsupported encoding ${ref.encoding}`);
  return {
    // The shared decoder works in hundredths; this file is ten times finer.
    lines: { type: "MultiLineString", coordinates: ref.lines.map(l => decodeHydroLine(l).map(([x, y]) => [x! / 10, y! / 10] as [number, number])) },
    states: ref.states.map(([name, lon, lat]) => ({ name, lon, lat })),
    cities: ref.cities.map(([name, lon, lat, people]) => ({ name, lon, lat, people })),
  };
});

const coast = once(async () => (await import("../data/geo/na-coast.json")).default as unknown as CountriesTopo);

export const getCachedAtlasMapDetail = reference.get;
export const loadAtlasMapDetail = reference.load;
export const getCachedFineCoast = coast.get;
export const loadFineCoast = coast.load;
