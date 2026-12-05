// ============================================================
// Terrain cross-sections through a place, loaded with its profile.
// ============================================================
// West→east and south→north lines of ground height, every 500 m out to 30 km
// each side, sampled from elevation tiles by scripts/terrain/place-relief.ts.
// One small file per place group (≈10 KB gzip), never on first load.
// ============================================================

import { PLACE_GROUP_BY_ID, TERRAIN_SECTION_LOADERS, type PlaceGroup } from "../data/generated/corpus/groups";

export interface TerrainSection {
  /** Ground height (m), west to east, centred on the place. */
  we: number[];
  /** Ground height (m), south to north, centred on the place. */
  sn: number[];
  halfKm: number;
  stepKm: number;
}

interface SectionFile { halfKm: number; stepKm: number; byId: Record<string, { we: number[]; sn: number[] }> }

const loads = new Map<PlaceGroup, Promise<SectionFile | null>>();

/** The place's cross-sections, or null when there are none or the file failed (a later call retries). */
export function loadTerrainSection(placeId: string): Promise<TerrainSection | null> {
  const group = PLACE_GROUP_BY_ID[placeId];
  const loader = group ? TERRAIN_SECTION_LOADERS[group] : undefined;
  if (!group || !loader) return Promise.resolve(null);
  let load = loads.get(group);
  if (!load) {
    load = (loader() as Promise<SectionFile>).then(
      file => file,
      () => {
        loads.delete(group);
        return null;
      },
    );
    loads.set(group, load);
  }
  return load.then(file => {
    const row = file?.byId[placeId];
    return row && file ? { ...row, halfKm: file.halfKm, stepKm: file.stepKm } : null;
  });
}

export interface SectionExtremes {
  low: { m: number; km: number };
  high: { m: number; km: number };
  here: number;
}

/** Lowest and highest ground along a line, with signed distance from the place (negative = west / south). */
export function sectionExtremes(values: readonly number[], halfKm: number, stepKm: number): SectionExtremes {
  let lo = 0, hi = 0;
  values.forEach((v, i) => {
    if (v < values[lo]!) lo = i;
    if (v > values[hi]!) hi = i;
  });
  const km = (i: number) => Math.round((i * stepKm - halfKm) * 10) / 10;
  return {
    low: { m: values[lo]!, km: km(lo) },
    high: { m: values[hi]!, km: km(hi) },
    here: values[Math.round(halfKm / stepKm)]!,
  };
}
