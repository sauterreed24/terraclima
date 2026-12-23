/**
 * Reviewed station corrections for the Daymet grid
 * (data/climate-v2/stations/station-bias.json).
 *
 * The 1 km grid smooths over the local effects this atlas is about: cold-air
 * pools, fog coasts, lake shores and rain shadows. Where a representative
 * GHCN-Daily station sits beside a place, the mean station-minus-grid
 * difference for each calendar month (over every day both reported) is added
 * to the grid's daily Tmax/Tmin, and its precipitation is scaled by the
 * station/grid ratio, before the normals are aggregated. Everything derived
 * from daily values (frost days, GDD, heat days, dry spells) then follows.
 */

import type { ClimateStationRef, ClimateValidation } from "../../../src/lib/climate-v2/contracts";
import { daymetYdayToMonthIndex } from "./calendar";
import type { DaymetDailyRow } from "./daymet-parse";

type StationRef = Omit<ClimateStationRef, "monthCompletenessMin"> & { name: string };

/** One stretch of years with its own twelve precipitation ratios (station ÷ grid). */
export interface PrecipPeriod {
  fromYear: number;
  toYear: number;
  monthlyRatio: number[];
  /** Gauge years behind the thinnest calendar month. */
  gaugeYears: number;
  /** Gauge and grid annual totals over the same days, mm. */
  gaugeMm?: number;
  gridMm?: number;
  /** Years after the gauge closed, held at the corrected mean of the period before. */
  basis?: "held-at-gauge-level";
}

/** One stretch of years with its own monthly temperature differences (station minus grid). */
export interface TempPeriod {
  fromYear: number;
  toYear: number;
  tmaxDeltaC: number[];
  tminDeltaC: number[];
  pairedDaysMin: number;
}

export interface StationCorrection {
  station: StationRef;
  reason: string;
  /** Station minus grid, °C, Jan..Dec. */
  tmaxDeltaC?: number[];
  tminDeltaC?: number[];
  /** Station total ÷ grid total over the same days; scales every month. */
  precipRatio?: number;
  /**
   * Apply precipRatio only from this year on: for a grid that tracked its
   * station until the station stopped feeding it, then drifted.
   */
  precipFromYear?: number;
  /**
   * The nearest long-record gauge in the same valley, for a place with none
   * of its own: allowed out to 30 km, precipitation only.
   */
  regionalStandIn?: boolean;
  /**
   * The nearest long-record station on the same stretch of coast, for a
   * fog-belt place with no station of its own within 15 km: a 1 km grid
   * cannot resolve the marine layer, so its summer afternoons run warm.
   * Allowed out to 30 km and within 50 m of elevation, for temperature (and
   * precipitation if given). Recorded as a reviewed exception, not validated
   * (Mendocino against Fort Bragg 5 N, round 18).
   */
  coastalStandIn?: boolean;
  /**
   * For a grid that breaks part-way through the record: its own twelve ratios
   * or differences before and after the break. Fitted by period-bias.py from
   * the reviewed plan in grid-breaks.json; replaces the whole-record fields.
   */
  precipPeriods?: PrecipPeriod[];
  tempPeriods?: TempPeriod[];
  /**
   * How many stations within 40 km gave the size of the temperature step at the break, where the
   * place's own station makes a step of its own. That station still gives the level.
   */
  tempStepStations?: { tmax?: number; tmin?: number };
  /** The rain gauge, where it is not the temperature station. */
  precipStation?: StationRef;
  /**
   * Gauges within 30 km that show the grid's change at the break. Then only
   * that change is repaired and the place keeps the grid's own level.
   */
  driftGauges?: Array<{ stationId: string; name: string; distanceKm: number; elevationDeltaM: number; gaugeYears: number[]; annualRatio: number[] }>;
  /** Rainfall stays doubtful whatever was corrected; caps the confidence. */
  precipDoubt?: { level: "moderate" | "low"; note: string };
  /** The same for temperatures: a break that no station could repair, or a level that stays uncertain. */
  tempDoubt?: { level: "moderate" | "low"; note: string };
}

export interface StationCorrectionFile {
  version: number;
  notes: string[];
  period: string;
  corrections: Record<string, StationCorrection>;
}

function assertMonthly(values: number[] | undefined, label: string): void {
  if (values === undefined) return;
  if (values.length !== 12 || values.some(v => !Number.isFinite(v) || Math.abs(v) > 8)) {
    throw new Error(`${label}: expected 12 finite monthly deltas within ±8°C`);
  }
}

/** Validated allows a precipitation bias of at most 30 % (docs/CLIMATE-DATA-V2.md, "Validation"). */
const MAX_VALIDATED_PRECIP_BIAS = 0.3;
/** Fewer gauge years than this behind any month of a period is a thin record. */
const THIN_GAUGE_YEARS = 8;

const biasTooLarge = (ratio: number) => Math.abs(1 / ratio - 1) > MAX_VALIDATED_PRECIP_BIAS;

/** Why a corrected place cannot be called validated on its rainfall, or undefined. */
export function precipExceptionReason(c: StationCorrection): string | undefined {
  if (c.precipDoubt) return "precipitation-doubtful";
  if (c.driftGauges) return "precipitation-drift-only";
  if (c.precipRatio !== undefined && biasTooLarge(c.precipRatio)) return "large-precipitation-correction";
  for (const p of c.precipPeriods ?? []) {
    if (p.basis || p.gaugeYears < THIN_GAUGE_YEARS) return "short-gauge-record";
    if (p.gaugeMm !== undefined && p.gridMm !== undefined && biasTooLarge(p.gaugeMm / p.gridMm)) return "large-precipitation-correction";
  }
  return undefined;
}

function assertPeriods(placeId: string, periods: Array<{ fromYear: number; toYear: number }>): void {
  periods.forEach((p, i) => {
    const next = periods[i + 1];
    if (!Number.isInteger(p.fromYear) || !Number.isInteger(p.toYear) || p.toYear < p.fromYear || (next && next.fromYear <= p.toYear)) {
      throw new Error(`${placeId}: correction periods must be whole years, in order and not overlapping`);
    }
  });
}

export function validateStationCorrection(placeId: string, c: StationCorrection): void {
  if (c.precipPeriods && c.precipRatio !== undefined) throw new Error(`${placeId}: give precipPeriods or precipRatio, not both`);
  if (c.tempPeriods && c.tmaxDeltaC) throw new Error(`${placeId}: give tempPeriods or tmaxDeltaC, not both`);
  assertPeriods(placeId, c.precipPeriods ?? []);
  assertPeriods(placeId, c.tempPeriods ?? []);
  for (const p of c.precipPeriods ?? []) {
    if (p.monthlyRatio.length !== 12 || p.monthlyRatio.some(v => !Number.isFinite(v) || v < 0.1 || v > 12)) {
      throw new Error(`${placeId}: monthlyRatio needs 12 ratios within 0.1–12`);
    }
  }
  for (const p of c.tempPeriods ?? []) {
    // A break in the grid can exceed the ±8 °C of a whole-record difference (Creel nights and afternoons).
    if ([p.tmaxDeltaC, p.tminDeltaC].some(d => d.length !== 12 || d.some(v => !Number.isFinite(v) || Math.abs(v) > 10))) {
      throw new Error(`${placeId}: tempPeriods need 12 finite monthly deltas within ±10°C`);
    }
  }
  if (c.precipStation && !(c.precipStation.distanceKm <= (c.driftGauges ? 30 : 15))) {
    throw new Error(`${placeId}: rain gauge ${c.precipStation.distanceKm} km away`);
  }
  for (const g of c.driftGauges ?? []) if (!(g.distanceKm <= 30)) throw new Error(`${placeId}: drift gauge ${g.name} beyond 30 km`);
  assertMonthly(c.tmaxDeltaC, `${placeId} tmaxDeltaC`);
  assertMonthly(c.tminDeltaC, `${placeId} tminDeltaC`);
  if ((c.tmaxDeltaC === undefined) !== (c.tminDeltaC === undefined)) {
    throw new Error(`${placeId}: tmaxDeltaC and tminDeltaC must be given together`);
  }
  if (c.regionalStandIn && (c.tmaxDeltaC !== undefined || c.precipRatio === undefined)) {
    throw new Error(`${placeId}: a regional stand-in corrects precipitation only`);
  }
  const driftOnly = c.driftGauges && !c.tmaxDeltaC && !c.tempPeriods;
  const maxKm = c.regionalStandIn || c.coastalStandIn || driftOnly ? 30 : 15;
  if (!(c.station.distanceKm <= maxKm)) {
    throw new Error(`${placeId}: station ${c.station.distanceKm} km away; at most ${maxKm} km`);
  }
  if (c.coastalStandIn && c.regionalStandIn) {
    throw new Error(`${placeId}: a correction is either a regional or a coastal stand-in, not both`);
  }
  if (c.coastalStandIn && c.tmaxDeltaC === undefined) {
    throw new Error(`${placeId}: a coastal stand-in corrects temperature`);
  }
  if (c.coastalStandIn && Math.abs(c.station.elevationDeltaM ?? Infinity) > 50) {
    throw new Error(`${placeId}: a coastal stand-in must sit within 50 m of the place's elevation`);
  }
  if (c.precipRatio !== undefined && !(c.precipRatio >= 0.3 && c.precipRatio <= 3)) {
    throw new Error(`${placeId}: precipRatio ${c.precipRatio} outside 0.3–3`);
  }
  if (c.precipFromYear !== undefined && (c.precipRatio === undefined || !Number.isInteger(c.precipFromYear))) {
    throw new Error(`${placeId}: precipFromYear needs a precipRatio and a whole year`);
  }
  if (!c.tmaxDeltaC && c.precipRatio === undefined && !c.precipPeriods && !c.tempPeriods) {
    throw new Error(`${placeId}: correction changes nothing`);
  }
}

/** Daily rows with the station correction applied (input is not mutated). */
export function applyStationCorrection(rows: DaymetDailyRow[], c: StationCorrection): DaymetDailyRow[] {
  return rows.map(row => {
    const m = daymetYdayToMonthIndex(row.year, row.yday);
    const inPeriod = (p: { fromYear: number; toYear: number }) => row.year >= p.fromYear && row.year <= p.toYear;
    const temp = c.tempPeriods?.find(inPeriod) ?? c;
    let tmax = row.tmax + (temp.tmaxDeltaC?.[m] ?? 0);
    let tmin = row.tmin + (temp.tminDeltaC?.[m] ?? 0);
    if (tmin > tmax) {
      // Opposite-signed deltas on a near-isothermal day: keep the day's mean.
      const mid = (tmax + tmin) / 2;
      tmax = mid;
      tmin = mid;
    }
    const scalePrecip = c.precipFromYear === undefined || row.year >= c.precipFromYear;
    const ratio = c.precipPeriods ? (c.precipPeriods.find(inPeriod)?.monthlyRatio[m] ?? 1) : scalePrecip ? (c.precipRatio ?? 1) : 1;
    return { ...row, tmax, tmin, prcp: row.prcp * ratio };
  });
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export const networkLabel = (s: { network: string }) => (s.network === "SMN" ? "SMN station" : s.network === "GSOD" ? "NOAA airport station" : "GHCN-Daily");
const years = (p: { fromYear: number; toYear: number }) => `${p.fromYear}–${p.toYear}`;

/** Years left out of a place's temperature figures because the grid is wrong in them. */
export interface GridFault {
  years: number[];
  reason: string;
}

export const gridFaultNote = (f: GridFault) =>
  `${f.years.join(" and ")} ${f.years.length > 1 ? "are" : "is"} left out of every temperature figure: ${f.reason}`;

const stepNote = (s: NonNullable<StationCorrection["tempStepStations"]>) =>
  `; the size of the change at the break comes from the median of ` +
  [s.tmax && `${s.tmax} stations (afternoons)`, s.tmin && `${s.tmin} stations (nights)`].filter(Boolean).join(" and ") +
  ` within 40 km`;

/** Validation receipt for a corrected place. */
export function stationValidation(c: StationCorrection, gridFault?: GridFault): ClimateValidation {
  const parts: string[] = [];
  const temps = c.tempPeriods
    ? c.tempPeriods.flatMap(p => [...p.tmaxDeltaC, ...p.tminDeltaC])
    : [...(c.tmaxDeltaC ?? []), ...(c.tminDeltaC ?? [])];
  if (temps.length) parts.push(c.tempPeriods && c.tempPeriods.length > 1 ? `temperature (${c.tempPeriods.map(years).join(" and ")} separately)` : "temperature");
  if (c.precipRatio !== undefined) parts.push(c.precipFromYear === undefined ? "precipitation" : `precipitation from ${c.precipFromYear}`);
  if (c.precipPeriods && !c.precipStation) parts.push(`precipitation month by month (${c.precipPeriods.map(years).join(", ")})`);
  const standIn = c.regionalStandIn ? "regional-stand-in" : c.coastalStandIn ? "coastal-stand-in" : undefined;
  // A stand-in is a neighbour's gauge, not the place's own record, so it does not earn "validated"
  // (and with it high data confidence). Neither does rainfall that needed a large correction, rests
  // on few gauge years or stays doubtful.
  const exceptionReason = standIn ?? (c.tempDoubt ? (temps.length ? "temperature-doubtful" : "grid-break-uncorrected") : precipExceptionReason(c));
  const doubts = [c.precipDoubt, c.tempDoubt].filter(d => d !== undefined);
  const rain = c.precipStation;
  return {
    status: doubts.some(d => d.level === "low") ? "grid-only" : exceptionReason ? "reviewed-exception" : "validated",
    ...(exceptionReason ? { exceptionReason } : {}),
    stations: [c.station, ...(rain ? [rain] : [])].map(s => ({ ...s, monthCompletenessMin: 0.8 })),
    bias: {
      ...(temps.length ? { annualTempMaeC: round1(temps.reduce((a, v) => a + Math.abs(v), 0) / temps.length) } : {}),
      ...(c.precipRatio !== undefined && c.precipFromYear === undefined ? { annualPrecipBiasPct: round1((1 / c.precipRatio - 1) * 100) } : {}),
    },
    notes:
      `Daymet ${parts.join(" and ")} corrected to ${networkLabel(c.station)} ${c.station.stationId} (${c.station.name}, ` +
      `${c.station.distanceKm} km, ${c.station.usableYears} overlapping years)` +
      (rain && c.precipPeriods
        ? `; precipitation month by month (${c.precipPeriods.map(years).join(", ")}) to ${networkLabel(rain)} ${rain.stationId} (${rain.name}, ${rain.distanceKm} km)`
        : "") +
      (c.driftGauges ? `; only the grid's change at the break is repaired, from ${c.driftGauges.length} gauge${c.driftGauges.length > 1 ? "s" : ""} within 30 km` : "") +
      (c.tempStepStations ? stepNote(c.tempStepStations) : "") +
      `: ${[c.reason, ...doubts.map(d => d.note), ...(gridFault ? [gridFaultNote(gridFault)] : [])].join(" ")}`,
  };
}
