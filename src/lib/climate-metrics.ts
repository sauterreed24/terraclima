// ============================================================
// Terraclima — Shared climate metric primitives
// ============================================================
// Pure helpers used by scoring, climate-analog, geospatial analysis,
// corpus-stats, and detail components. Lives outside scoring.ts
// to break the previous scoring → geospatial-analysis →
// atlas-corpus-stats → scoring import cycle (see atlas-corpus-stats
// header for the prior workaround). All functions are deterministic
// and assume metric inputs (°C / mm / m) per the schema.
// ============================================================

import type { Place, RiskLevel } from "../types";

export const RISK_VALUE: Record<RiskLevel, number> = {
  "very-low": 0,
  "low": 1,
  "moderate": 2,
  "elevated": 3,
  "high": 4,
  "very-high": 5,
};

const RISK_KEYS = [
  "wildfire",
  "flood",
  "drought",
  "extremeHeat",
  "extremeCold",
  "smoke",
  "storm",
  "landslide",
  "coastal",
] as const;

/** Mean of all nine risk axes on the 0..5 RISK_VALUE scale. */
export function avgRisk(p: Place): number {
  const r = p.risks;
  let sum = 0;
  for (const k of RISK_KEYS) sum += RISK_VALUE[r[k].level];
  return sum / RISK_KEYS.length;
}

/** Mean Jun–Aug daily high (°C). */
export function meanSummerHigh(p: Place): number {
  return (p.climate.tempHighC[5] + p.climate.tempHighC[6] + p.climate.tempHighC[7]) / 3;
}

/** Mean Dec–Feb daily low (°C). */
export function meanJanLow(p: Place): number {
  return (p.climate.tempLowC[11] + p.climate.tempLowC[0] + p.climate.tempLowC[1]) / 3;
}

/** Summer diurnal swing (°C); falls back to July high − low. */
/** Dew point (°C) from air temperature and relative humidity (Magnus). */
export function dewPointC(tempC: number, relativeHumidityPct: number): number {
  const rh = Math.min(100, Math.max(1, relativeHumidityPct));
  const gamma = Math.log(rh / 100) + (17.625 * tempC) / (243.04 + tempC);
  return (243.04 * gamma) / (17.625 - gamma);
}

/** July/August afternoons at or below 24°C: the fog-coast and high-latitude summer. */
export function coolSummer(p: Place): boolean {
  return Math.max(p.climate.tempHighC[6] ?? 0, p.climate.tempHighC[7] ?? 0) <= 24;
}

export function summerDiurnalC(p: Place): number {
  if (p.climate.diurnalSummerC != null) return p.climate.diurnalSummerC;
  return p.climate.tempHighC[6] - p.climate.tempLowC[6];
}

export function meanAnnualHumidityPct(p: Place): number | null {
  const humidity = p.climate.humidity;
  if (!humidity) return null;
  return humidity.reduce((sum, value) => sum + value, 0) / humidity.length;
}

export function meanSummerHumidityPct(p: Place): number | null {
  const humidity = p.climate.humidity;
  if (!humidity) return null;
  return (humidity[5] + humidity[6] + humidity[7]) / 3;
}

/** Mean annual solar resource (MJ/m²/day). Prefer V2 solarEnergy; legacy sunshinePct as fallback. */
export function meanAnnualSolarMjM2Day(p: Place): number | null {
  const solar = p.climate.solarEnergyMjM2Day;
  if (solar) return solar.reduce((sum, value) => sum + value, 0) / solar.length;
  return null;
}

/** Mean Dec–Feb solar resource (MJ/m²/day). */
export function meanWinterSolarMjM2Day(p: Place): number | null {
  const solar = p.climate.solarEnergyMjM2Day;
  if (!solar) return null;
  return (solar[11] + solar[0] + solar[1]) / 3;
}

const MID_MONTH_DAY_OF_YEAR = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349] as const;

/** Daily top-of-atmosphere radiation on a horizontal surface, MJ/m²/day (FAO-56 eq. 21). */
export function extraterrestrialRadiationMjM2Day(latDeg: number, dayOfYear: number): number {
  const phi = (latDeg * Math.PI) / 180;
  const inverseDistance = 1 + 0.033 * Math.cos((2 * Math.PI * dayOfYear) / 365);
  const declination = 0.409 * Math.sin((2 * Math.PI * dayOfYear) / 365 - 1.39);
  const x = -Math.tan(phi) * Math.tan(declination);
  const sunsetAngle = x >= 1 ? 0 : x <= -1 ? Math.PI : Math.acos(x);
  return (
    ((24 * 60) / Math.PI) * 0.082 * inverseDistance *
    (sunsetAngle * Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.sin(sunsetAngle))
  );
}

/**
 * Share of possible sunshine (%) estimated for one month from the solar
 * resource. It works from the clearness index (surface over top-of-atmosphere
 * radiation), which removes day length, so a short bright northern day is not
 * scored as gloom. The line is a least-squares fit to the 1,542 place-months
 * that carry both Daymet solar and station sunshine: mean error 8.7 points,
 * against 15.2 for the raw-energy mapping it replaces (which tracked latitude
 * at r = −0.97 in winter). Null in polar night, where "possible" is zero.
 */
export function estimatedSunshinePct(p: Place, monthIndex: number): number | null {
  const solar = p.climate.solarEnergyMjM2Day?.[monthIndex];
  if (solar == null) return null;
  const top = extraterrestrialRadiationMjM2Day(p.lat, MID_MONTH_DAY_OF_YEAR[monthIndex]!);
  if (top < 2) return null;
  return Math.max(0, Math.min(100, -9.4 + 136 * (solar / top)));
}

function meanEstimatedSunshinePct(p: Place, months: readonly number[]): number | null {
  const values = months.map(m => estimatedSunshinePct(p, m)).filter((v): v is number => v != null);
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}

const ALL_MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const WINTER_MONTHS = [11, 0, 1] as const;

/**
 * Annual share of possible sunshine (%) for scoring. Estimated from the solar
 * resource when present, so restoring authored sunshinePct for display cannot
 * shift rankings or livability scores.
 */
export function meanAnnualSunshinePct(p: Place): number | null {
  if (p.climate.solarEnergyMjM2Day?.length === 12) {
    const estimate = meanEstimatedSunshinePct(p, ALL_MONTHS);
    if (estimate != null) return estimate;
  }
  const sunshine = p.climate.sunshinePct;
  if (sunshine) return sunshine.reduce((sum, value) => sum + value, 0) / sunshine.length;
  return null;
}

/**
 * Mean Dec–Feb share of possible sunshine (%). Station sunshine where the
 * place has it; otherwise the clearness-based estimate, which is fitted to
 * those stations so the two sit on one scale.
 */
export function meanWinterSunshinePct(p: Place): number | null {
  const observed = observedWinterSunshinePct(p);
  if (observed != null) return observed;
  if (p.climate.solarEnergyMjM2Day?.length === 12) return meanEstimatedSunshinePct(p, WINTER_MONTHS);
  return null;
}

/** Whether the winter sunshine figure is station-measured or estimated from solar energy. */
export function winterSunshineIsMeasured(p: Place): boolean {
  return observedWinterSunshinePct(p) != null;
}

/**
 * Mean Dec–Feb sunshine as a share of possible, from authored station
 * sunshine only.
 */
export function observedWinterSunshinePct(p: Place): number | null {
  const sun = p.climate.sunshinePct;
  if (!sun || sun.length !== 12) return null;
  return (sun[11] + sun[0] + sun[1]) / 3;
}

/**
 * Monthly sunshine % for scoring/ranking. When Daymet solar energy is present,
 * authored sunshine is ignored so restoring it for sunshine-% display cannot
 * shift livability, live-fit, or place-feel scores.
 */
export function scoringSunshinePct(p: Place): Place["climate"]["sunshinePct"] {
  if (p.climate.solarEnergyMjM2Day?.length === 12) return undefined;
  return p.climate.sunshinePct;
}

export const SEASONAL_USABILITY = {
  dayComfortC: [16, 28] as const,
  sleepComfortC: [4, 19] as const,
  dayPerDegC: 4.2,
  sleepPerDegC: 3.0,
  monthlyPrecipSoftMm: 110,
  monthlyPrecipHardMm: 240,
  monthlySnowSoftCm: 3,
  monthlySnowHardCm: 32,
  pleasantMonthScore: 70,
  usableMonthScore: 55,
} as const;

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function bandScore(value: number, lo: number, hi: number, perUnit: number): number {
  if (value >= lo && value <= hi) return 100;
  if (value < lo) return clamp100(100 - (lo - value) * perUnit);
  return clamp100(100 - (value - hi) * perUnit);
}

function monthlyPrecipEase(p: Place, monthIndex: number): number {
  const precip = p.climate.precipMm[monthIndex];
  const snow = p.climate.snowCm?.[monthIndex] ?? 0;
  const precipRange = SEASONAL_USABILITY.monthlyPrecipHardMm - SEASONAL_USABILITY.monthlyPrecipSoftMm;
  const snowRange = SEASONAL_USABILITY.monthlySnowHardCm - SEASONAL_USABILITY.monthlySnowSoftCm;
  const rainEase = precip <= SEASONAL_USABILITY.monthlyPrecipSoftMm
    ? 100
    : 100 - ((precip - SEASONAL_USABILITY.monthlyPrecipSoftMm) / precipRange) * 100;
  const snowEase = snow <= SEASONAL_USABILITY.monthlySnowSoftCm
    ? 100
    : 100 - ((snow - SEASONAL_USABILITY.monthlySnowSoftCm) / snowRange) * 100;
  return clamp100(Math.min(rainEase, snowEase));
}

/** Per-month lived-comfort utility score, 0..100. */
export function monthlyUsabilityScore(p: Place, monthIndex: number): number {
  const day = bandScore(
    p.climate.tempHighC[monthIndex],
    SEASONAL_USABILITY.dayComfortC[0],
    SEASONAL_USABILITY.dayComfortC[1],
    SEASONAL_USABILITY.dayPerDegC,
  );
  const sleep = bandScore(
    p.climate.tempLowC[monthIndex],
    SEASONAL_USABILITY.sleepComfortC[0],
    SEASONAL_USABILITY.sleepComfortC[1],
    SEASONAL_USABILITY.sleepPerDegC,
  );
  const precip = monthlyPrecipEase(p, monthIndex);
  return clamp100(day * 0.54 + sleep * 0.34 + precip * 0.12);
}

export function monthlyUsabilityScores(p: Place): number[] {
  return p.climate.tempHighC.map((_, index) => monthlyUsabilityScore(p, index));
}

/** A month averaging hotter than this (about 90°F) is hot, whatever its nights and rain are like. */
export const HOT_MONTH_HIGH_C = 32;

/** A month averaging cooler than this (about 55°F) is cold by day, however dry it is. */
export const COLD_MONTH_HIGH_C = 13;

/** The score line for a month, with the ceiling on heat. The scores count these. */
function clearsComfortLine(p: Place, monthIndex: number): boolean {
  return p.climate.tempHighC[monthIndex]! <= HOT_MONTH_HIGH_C
    && monthlyUsabilityScore(p, monthIndex) >= SEASONAL_USABILITY.pleasantMonthScore;
}

/**
 * The one test for calling a month easy, comfortable or pleasant. The score
 * averages day, night and rain, so cool nights alone could carry a 39°C month
 * past the line, and dry weather a month of 8°C afternoons and freezing nights;
 * the ceiling and the floor on the day's high stop both.
 */
export function isEasyMonth(p: Place, monthIndex: number): boolean {
  return p.climate.tempHighC[monthIndex]! >= COLD_MONTH_HIGH_C && clearsComfortLine(p, monthIndex);
}

/** How many months of the year pass `isEasyMonth`. */
export function annualComfortMonthCount(p: Place): number {
  return p.climate.tempHighC.filter((_, i) => isEasyMonth(p, i)).length;
}

/**
 * How good a month is for a visit, 0..100: highs of 18–28°C, nights of
 * 13–19°C for sleep, and little rain or snow. The "Best this month" ranking
 * and the outdoor-comfort window both read it, so a place cannot rank high
 * for a month its own card leaves out.
 */
export function visitMonthScore(p: Place, monthIndex: number): number {
  const high = p.climate.tempHighC[monthIndex]!;
  const low = p.climate.tempLowC[monthIndex]!;
  const precip = p.climate.precipMm[monthIndex]!;
  const snow = p.climate.snowCm?.[monthIndex] ?? 0;
  const day = Math.max(0, 45 - Math.max(0, 18 - high, high - 28) * 3.5);
  const night = Math.max(0, 18 - Math.max(0, 13 - low, low - 19) * 2.5);
  const rain = Math.max(0, 22 - Math.max(0, precip - 55) * 0.16);
  return Math.min(100, day + night + rain + Math.max(0, 15 - snow * 0.5));
}

export function annualUsableMonthCount(p: Place): number {
  return monthlyUsabilityScores(p).filter(score => score >= SEASONAL_USABILITY.usableMonthScore).length;
}

/**
 * Year-round livability runway. Rewards both the number of pleasant months
 * and a tolerable shoulder around them, rather than letting one perfect season
 * erase a brutal rest of year.
 */
export function seasonalUsabilityScore(p: Place): number {
  const monthly = monthlyUsabilityScores(p);
  const mean = monthly.reduce((sum, value) => sum + value, 0) / monthly.length;
  // Without the floor on cool days: the monthly scores in the mean already
  // mark those down, and a second penalty would only reorder the rankings.
  const pleasant = monthly.filter((_, i) => clearsComfortLine(p, i)).length;
  const usable = monthly.filter(score => score >= SEASONAL_USABILITY.usableMonthScore).length;
  return clamp100(mean * 0.50 + (pleasant / 12) * 35 + (usable / 12) * 15);
}

/**
 * Annual precipitation (mm) for a place. Uses authored value when present,
 * otherwise sums monthlies. Components and scoring should call this rather
 * than re-implementing the `??`-chain.
 */
export function getAnnualPrecipMm(p: Place): number {
  if (p.climate.annualPrecipMm != null) return p.climate.annualPrecipMm;
  let s = 0;
  for (const v of p.climate.precipMm) s += v;
  return s;
}
