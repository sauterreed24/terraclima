// ============================================================
// Terrain cross-sections through a place, loaded with its profile.
// ============================================================
// West→east and south→north lines of ground height, every 500 m out to 30 km
// each side, sampled from elevation tiles by scripts/terrain/place-relief.ts.
// One small file per place group (≈10 KB gzip), never on first load.
// ============================================================

import { PLACE_GROUP_BY_ID, TERRAIN_SECTION_LOADERS, type PlaceGroup } from "../data/generated/corpus/groups";
import { fmtElev as fmtElevRaw, type DistUnit } from "./units";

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

/**
 * Lowest and highest ground along a line, with signed distance from the place (negative = west / south).
 * On a tie (open sea reads 0 m along much of a coastal line) the point nearest the place is named.
 */
export function sectionExtremes(values: readonly number[], halfKm: number, stepKm: number): SectionExtremes {
  const mid = Math.round(halfKm / stepKm);
  const nearer = (i: number, j: number) => Math.abs(i - mid) < Math.abs(j - mid);
  let lo = 0, hi = 0;
  values.forEach((v, i) => {
    if (v < values[lo]! || (v === values[lo] && nearer(i, lo))) lo = i;
    if (v > values[hi]! || (v === values[hi] && nearer(i, hi))) hi = i;
  });
  const km = (i: number) => Math.round((i * stepKm - halfKm) * 10) / 10;
  return {
    low: { m: values[lo]!, km: km(lo) },
    high: { m: values[hi]!, km: km(hi) },
    here: values[mid]!,
  };
}

/** Elevation with a true minus sign (below-sea-level ground, as in Death Valley). */
export const fmtSectionElev = (m: number, dist: DistUnit) => fmtElevRaw(m, dist).replace(/^-/, "−");

/** A distance along a section, rounded in the reader's units. */
export function fmtSectionDistance(km: number, dist: DistUnit): string {
  const v = Math.abs(km);
  return dist === "imperial" ? `${Math.round(v * 0.621371)} mi` : `${Math.round(v)} km`;
}

/**
 * The shared vertical scale for both lines. At least 150 m tall, so a coastal town with 4 m of
 * ground variation draws as the flat line it is, not as mountains.
 */
export function sectionScale(values: readonly number[]): { lo: number; hi: number } {
  const lo = Math.min(...values);
  return { lo, hi: Math.max(Math.max(...values), lo + 150) };
}

/** One caption sentence: highest and lowest ground along a line and where they lie. */
export function describeSection(
  name: string,
  values: readonly number[],
  s: Pick<TerrainSection, "halfKm" | "stepKm">,
  dist: DistUnit,
  neg: string,
  pos: string,
): string {
  const e = sectionExtremes(values, s.halfKm, s.stepKm);
  const where = (km: number) => {
    const d = fmtSectionDistance(km, dist);
    return d.startsWith("0 ") ? "at the place" : `${d} ${km < 0 ? neg : pos}`;
  };
  return `${name}: highest ground ${fmtSectionElev(e.high.m, dist)} (${where(e.high.km)}), lowest ${fmtSectionElev(e.low.m, dist)} (${where(e.low.km)}).`;
}
