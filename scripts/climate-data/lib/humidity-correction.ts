/**
 * Reviewed humidity corrections for the Daymet grid
 * (data/climate-v2/stations/humidity-bias.json).
 *
 * Daymet derives vapour pressure from the daily minimum temperature with an
 * aridity correction, which runs far too dry wherever moist air persists
 * through a rainless season (fog coasts, the tropical coasts' dry season, the
 * Mexican highlands' dry winter, the subarctic's early summer). Where a
 * representative ISD station reports hourly dew points, the grid's daily
 * vapour pressure is scaled by the station/grid ratio for that calendar month
 * (scripts/climate-data/station-humidity.ts) before relative humidity is
 * derived; temperatures and precipitation are untouched.
 */

import { daymetYdayToMonthIndex } from "./calendar";
import type { DaymetDailyRow } from "./daymet-parse";

export interface HumidityCorrection {
  station: {
    network: "ISD";
    stationId: string;
    name: string;
    lat: number;
    lon: number;
    elevationM: number;
    distanceKm: number;
    elevationDeltaM: number;
    usableYears: number;
  };
  /** Station ÷ grid mean vapour pressure, Jan..Dec. */
  vpRatio: number[];
  /**
   * Separate ratios for stretches of years, for a grid whose nights (from which
   * Daymet derives vapour pressure) jump part-way through; vpRatio covers any
   * other year.
   */
  periods?: Array<{ fromYear: number; toYear: number; vpRatio: number[] }>;
  /** Months filled by interpolation from their neighbours (1-based). */
  interpolatedMonths?: number[];
  /**
   * A reviewed stand-in beyond 40 km (up to 140 km) or beyond 300 m of height
   * (up to 750 m) sharing the place's air mass and setting, used where no
   * station is in range.
   */
  regional?: boolean;
}

export interface HumidityCorrectionFile {
  version: number;
  notes: string[];
  period: string;
  corrections: Record<string, HumidityCorrection>;
}

export function validateHumidityCorrection(placeId: string, c: HumidityCorrection): void {
  for (const ratios of [c.vpRatio, ...(c.periods ?? []).map(p => p.vpRatio)]) {
    if (ratios.length !== 12 || ratios.some(v => !Number.isFinite(v) || v < 0.4 || v > 5)) {
      throw new Error(`${placeId}: vpRatio needs 12 monthly ratios within 0.4–5`);
    }
  }
  for (const p of c.periods ?? []) {
    if (!(p.fromYear <= p.toYear)) throw new Error(`${placeId}: humidity period ends before it starts`);
  }
}

/** Daily rows with vapour pressure scaled by the month's ratio (input is not mutated). */
export function applyHumidityCorrection(rows: DaymetDailyRow[], c: HumidityCorrection): DaymetDailyRow[] {
  return rows.map(row => {
    const ratios = c.periods?.find(p => row.year >= p.fromYear && row.year <= p.toYear)?.vpRatio ?? c.vpRatio;
    return { ...row, vp: row.vp * ratios[daymetYdayToMonthIndex(row.year, row.yday)]! };
  });
}

export function humidityCorrectionNote(c: HumidityCorrection): string {
  const kind = c.regional ? "regional ISD station" : "ISD";
  return `vapour pressure scaled month by month to ${kind} ${c.station.stationId} (${c.station.name}, ${c.station.distanceKm} km) hourly dew points`;
}
