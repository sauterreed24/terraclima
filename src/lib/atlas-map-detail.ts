import { decodeHydroLine } from "./atlas-map-hydrography";
import type { CountriesTopo } from "./atlas-map-topology";

/**
 * Close-up map data (Natural Earth 1:10m, public domain; built by
 * `scripts/generate-map-detail.ts`): a finer land outline, province and
 * Mexican state lines, state names and reference cities. Loaded after the
 * first map is on screen; without it the map keeps its coarser outline.
 */
export interface MapReferencePoint {
  name: string;
  lon: number;
  lat: number;
}
export interface AtlasMapDetail {
  coast: CountriesTopo;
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

let cached: AtlasMapDetail | null = null;
let pending: Promise<AtlasMapDetail> | null = null;

export function getCachedAtlasMapDetail(): AtlasMapDetail | null {
  return cached;
}

export function loadAtlasMapDetail(): Promise<AtlasMapDetail> {
  if (cached) return Promise.resolve(cached);
  pending ??= Promise.all([
    import("../data/geo/na-coast.json"),
    import("../data/geo/na-reference.json"),
  ]).then(([coastMod, refMod]) => {
    const coast = coastMod.default as unknown as CountriesTopo;
    const ref = refMod.default as unknown as RawReference;
    if (ref.encoding !== "delta-thousandths") throw new Error(`map reference: unsupported encoding ${ref.encoding}`);
    cached = {
      coast,
      // The shared decoder works in hundredths; this file is ten times finer.
      lines: { type: "MultiLineString", coordinates: ref.lines.map(l => decodeHydroLine(l).map(([x, y]) => [x! / 10, y! / 10] as [number, number])) },
      states: ref.states.map(([name, lon, lat]) => ({ name, lon, lat })),
      cities: ref.cities.map(([name, lon, lat, people]) => ({ name, lon, lat, people })),
    };
    return cached;
  }).catch((err: unknown) => {
    pending = null;
    throw err;
  });
  return pending;
}
