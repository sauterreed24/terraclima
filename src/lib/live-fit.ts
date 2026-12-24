import { overallConfidence } from "./climate-data-basis";
import type { Place, RiskLevel } from "../types";
import {
  annualComfortMonthCount,
  avgRisk,
  coolSummer,
  dewPointC,
  meanAnnualHumidityPct,
  meanSummerHumidityPct,
  meanJanLow,
  meanSummerHigh,
  meanWinterSunshinePct,
  RISK_VALUE,
  meanAnnualSunshinePct,
  seasonalUsabilityScore,
} from "./climate-metrics";
import {
  atmosphericComfortScore,
  feltComfortScore,
  livedRealityCoverage,
  livedFrictionScore,
  mugginessScore,
  windExposureScore,
} from "./livability-score";
import { dominantPlaceFeelDrag, placeFeelScore, scorePlaceFeel } from "./place-feel";
import { elevatedRiskSentence, severeRiskSentence } from "./top-hazard";
import { observedSunshinePct } from "./hero-glance";
import { effectiveAccessRemoteness, effectiveHousingPressure } from "./research/lived-indicators";

export type LiveFitPresetId =
  | "cool-summers"
  | "mild-winters"
  | "sunny-winters"
  | "dry-air"
  | "gardenable"
  | "low-fire-smoke"
  | "four-seasons"
  | "snow-country"
  | "coastal-buffer"
  | "quiet-small-town";

export interface LiveFitPreset {
  id: LiveFitPresetId;
  label: string;
  shortLabel: string;
  description: string;
}

/** The numeric and risk limits in Must-haves (everything except the preset chips). */
export interface LiveFitLimits {
  maxSummerHighC?: number;
  minWinterLowC?: number;
  minGrowability?: number;
  maxFireRisk?: RiskLevel;
  maxOverallRisk?: RiskLevel;
  maxSmokeRisk?: RiskLevel;
  /** Coldest USDA hardiness zone allowed, by number (8 keeps 8a and warmer). */
  minHardinessZone?: number;
  /** Housing pressure, 0–100, higher is harder. */
  maxHousingPressure?: number;
  /** Remoteness, 0–100, higher is farther from services. */
  maxRemoteness?: number;
}

export interface LiveFitFilters extends LiveFitLimits {
  fitPresets?: Set<LiveFitPresetId>;
}

export type LiveFitLimitKey = keyof LiveFitLimits;

/** The limits as they travel in the URL and to the worker: unset is null. */
export type NullableLiveFitLimits = {
  [K in LiveFitLimitKey]-?: NonNullable<LiveFitLimits[K]> | null;
};

/** Every limit with its control label. Code that handles "all limits" loops over this. */
export const LIVE_FIT_LIMIT_LABELS: Record<LiveFitLimitKey, string> = {
  maxSummerHighC: "Max summer high",
  minWinterLowC: "Min winter low",
  minGrowability: "Min growability",
  minHardinessZone: "Hardiness zone",
  maxFireRisk: "Max fire risk",
  maxSmokeRisk: "Max smoke risk",
  maxOverallRisk: "Max overall risk",
  maxHousingPressure: "Housing pressure",
  maxRemoteness: "Max remoteness",
};

export const LIVE_FIT_LIMIT_KEYS = Object.keys(LIVE_FIT_LIMIT_LABELS) as LiveFitLimitKey[];

/** Every limit, null when unset. */
export function nullableLiveFitLimits(limits: Partial<NullableLiveFitLimits>): NullableLiveFitLimits {
  return Object.fromEntries(LIVE_FIT_LIMIT_KEYS.map(key => [key, limits[key] ?? null])) as NullableLiveFitLimits;
}

/** Every limit, undefined when unset; spread over a filter state to replace all of its limits. */
export function liveFitLimits(limits: LiveFitLimits = {}): LiveFitLimits {
  return Object.fromEntries(LIVE_FIT_LIMIT_KEYS.map(key => [key, limits[key]]));
}

export function countLiveFitLimits(limits: LiveFitLimits): number {
  return LIVE_FIT_LIMIT_KEYS.filter(key => limits[key] != null).length;
}

/** Narrow a broader filter bag to the fields `assessLiveFit` actually reads. */
export function pickLiveFitFilters(filters: LiveFitFilters): LiveFitFilters {
  return { fitPresets: filters.fitPresets, ...liveFitLimits(filters) };
}

/** The unit-free limits (smoke, zone, housing, remoteness) in words, for the surfaces that list active limits. */
export function describeUnitFreeLimits(limits: LiveFitLimits): { key: LiveFitLimitKey; text: string }[] {
  const { maxSmokeRisk, minHardinessZone, maxHousingPressure, maxRemoteness } = limits;
  const out: { key: LiveFitLimitKey; text: string }[] = [];
  if (maxSmokeRisk) out.push({ key: "maxSmokeRisk", text: `smoke risk ${maxSmokeRisk} or lower` });
  if (minHardinessZone != null) out.push({ key: "minHardinessZone", text: `hardiness zone ${minHardinessZone} or warmer` });
  if (maxHousingPressure != null) out.push({ key: "maxHousingPressure", text: `housing pressure ${maxHousingPressure} or less` });
  if (maxRemoteness != null) out.push({ key: "maxRemoteness", text: `remoteness ${maxRemoteness} or less` });
  return out;
}

export interface LiveFitAssessment {
  score: number;
  reasons: string[];
  cautions: string[];
  badges: string[];
}

const LIVE_FIT_CACHE_LIMIT_PER_PLACE = 96;
const LIVE_FIT_KEY_SEP = "\u001f";
const liveFitAssessmentCache = new WeakMap<Place, Map<string, LiveFitAssessment>>();

export const LIVE_FIT_PRESETS: readonly LiveFitPreset[] = [
  {
    id: "cool-summers",
    label: "Cool summers",
    shortLabel: "Cool",
    description: "Reward places where peak-season afternoons stay restrained.",
  },
  {
    id: "mild-winters",
    label: "Mild winters",
    shortLabel: "Mild",
    description: "Winter nights, December–February, average −5°C or warmer.",
  },
  {
    id: "sunny-winters",
    label: "Sunny winters",
    shortLabel: "Sun",
    description: "Prefer brighter cold-season light and fewer gray-winter months.",
  },
  {
    id: "dry-air",
    label: "Dry air",
    shortLabel: "Dry",
    description: "Mean relative humidity at or below 50% for the year and for June–August, with a summer dew point at or below 16°C.",
  },
  {
    id: "gardenable",
    label: "Gardenable",
    shortLabel: "Garden",
    description: "Lift places with usable soils, growing season, and crop potential.",
  },
  {
    id: "low-fire-smoke",
    label: "Low fire / smoke",
    shortLabel: "Low fire",
    description: "Wildfire risk and smoke risk are both moderate or lower.",
  },
  {
    id: "four-seasons",
    label: "Four seasons",
    shortLabel: "Seasons",
    description: "Look for real seasonal contrast without punishing extremes.",
  },
  {
    id: "snow-country",
    label: "Snow country",
    shortLabel: "Snow",
    description: "Find winter places where snow is part of the identity.",
  },
  {
    id: "coastal-buffer",
    label: "Coastal buffering",
    shortLabel: "Coast",
    description: "On an ocean or large lake that keeps summers cooler and winters milder.",
  },
  {
    id: "quiet-small-town",
    label: "Quiet / small-town",
    shortLabel: "Quiet",
    description: "Lesser-known places whose main town has 50,000 people or fewer.",
  },
];

export const LIVE_FIT_PRESET_BY_ID: Record<LiveFitPresetId, LiveFitPreset> =
  Object.fromEntries(LIVE_FIT_PRESETS.map(p => [p.id, p])) as Record<LiveFitPresetId, LiveFitPreset>;

const PRESET_CANONICAL_RANK = new Map<LiveFitPresetId, number>(
  LIVE_FIT_PRESETS.map((p, i) => [p.id, i]),
);

/**
 * Order a preset set by its canonical position in {@link LIVE_FIT_PRESETS}.
 *
 * A `Set<LiveFitPresetId>` carries whatever insertion order its source used —
 * URL `fit=` order, a lifestyle bundle's authored order, or the order a user
 * toggled chips. Two logically-identical sets could therefore differ, which
 * destabilized both the live-fit cache key and the surfaced badge order
 * (`presets.slice(0, 3)`). Canonicalizing makes the assessment a pure function
 * of the *set's contents*, so the cache always hits and badges read in the
 * same intentional order the preset list uses in the UI.
 */
function canonicalPresetOrder(
  presets: ReadonlySet<LiveFitPresetId> | undefined,
): LiveFitPresetId[] {
  if (!presets || presets.size === 0) return [];
  return [...presets].sort(
    (a, b) => (PRESET_CANONICAL_RANK.get(a) ?? 0) - (PRESET_CANONICAL_RANK.get(b) ?? 0),
  );
}

export const LIVE_FIT_SUMMER_CAPS_C = [22, 26, 29, 32] as const;
export const LIVE_FIT_WINTER_FLOORS_C = [-5, 0, 2] as const;
export const LIVE_FIT_GROWABILITY_FLOORS = [65, 75] as const;
export const LIVE_FIT_HARDINESS_FLOORS = [7, 8, 9, 10] as const;
/** Ceilings for housing pressure and remoteness: the green and amber band edges on the card. */
export const LIVE_FIT_LIVED_CEILINGS = [35, 60] as const;
export const LIVE_FIT_RISK_CEILINGS = ["low", "moderate", "elevated"] as const satisfies readonly RiskLevel[];

/**
 * v3 - Relocation-first blend. Raw novelty is now only a tie-breaker, while
 * place feel gets a direct lane so authored daily texture, scouting anchors,
 * and practical ease can move the live-here ranking without overpowering
 * felt comfort, hazards, and resilience.
 */
const LIVE_FIT_DEFAULT_WEIGHTS = {
  feltComfort: 0.31,
  seasonalRunway: 0.12,
  atmosphericEase: 0.14,
  hazardEase: 0.12,
  resilience: 0.09,
  growability: 0.07,
  livedFriction: 0.04,
  placeFeel: 0.10,
  uniqueness: 0.01,
} as const;

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function scoreNear(value: number, ideal: number, perUnitPenalty: number): number {
  return clamp100(100 - Math.abs(value - ideal) * perUnitPenalty);
}

function riskEase(level: RiskLevel): number {
  return clamp100(100 - RISK_VALUE[level] * 20);
}

function snowScore(place: Place): number {
  const snow = place.climate.snowCm;
  if (!snow) return 0;
  const annual = snow.reduce((a, b) => a + b, 0);
  const months = snow.filter(v => v >= 2).length;
  return clamp100(annual / 3 + months * 7);
}

/** Dry-air must-have: mean relative humidity ceiling, for the year and for June–August. */
export const DRY_AIR_MAX_HUMIDITY_PCT = 50;
/** Dry-air must-have: mean June–August dew point ceiling (16°C is about 60°F, where air starts to feel sticky). */
export const DRY_AIR_MAX_SUMMER_DEW_POINT_C = 16;

/** Mean June–August dew point (°C) from monthly mean temperature and relative humidity. */
export function meanSummerDewPointC(place: Place): number | null {
  const humidity = place.climate.humidity;
  if (!humidity) return null;
  const months = [5, 6, 7];
  return months.reduce((sum, i) => {
    const meanC = (place.climate.tempHighC[i] + place.climate.tempLowC[i]) / 2;
    return sum + dewPointC(meanC, humidity[i]);
  }, 0) / months.length;
}

/**
 * Dry-air score (0–100) from the same humidity series the profile shows.
 *
 * The score is the weakest of three sub-scores, each of which crosses 50
 * (the must-have pass line, {@link LIVE_FIT_PRESET_POOL_THRESHOLD}) exactly at
 * its ceiling: annual mean relative humidity, June–August mean relative
 * humidity, and June–August dew point. A place therefore passes only when all
 * three are at or below their ceilings, so a summer-rain highland with a dry
 * winter (Mazamitla: 44% for the year, 57% in summer) cannot pass on its
 * annual mean alone. Places without a humidity series do not pass.
 */
function dryAirScore(place: Place): number {
  const annual = meanAnnualHumidityPct(place);
  const summer = meanSummerHumidityPct(place);
  const dewPoint = meanSummerDewPointC(place);
  if (annual == null || summer == null || dewPoint == null) return 0;
  return Math.round(Math.min(
    clamp100(50 + (DRY_AIR_MAX_HUMIDITY_PCT - annual) * 2.5),
    clamp100(50 + (DRY_AIR_MAX_HUMIDITY_PCT - summer) * 2.5),
    clamp100(50 + (DRY_AIR_MAX_SUMMER_DEW_POINT_C - dewPoint) * 5),
  ));
}

export { meanWinterSunshinePct } from "./climate-metrics";

export function winterSunshineScore(place: Place): number {
  const winterSun = meanWinterSunshinePct(place);
  if (winterSun == null) return 0;
  // 58% possible sunshine is the same atlas-neutral baseline used by the
  // broader sky-comfort model; this preset is stricter because it is an
  // explicit gray-season escape screen, not a general comfort bonus.
  return clamp100(50 + (winterSun - 58) * 1.5);
}

/**
 * Sunshine + fog-free comfort score (0–100).
 *
 * Calibrated to research baselines (PMC12272345, Frontiers Public Health 2025):
 * - 58% possible sunshine = US national average → neutral (50 pts)
 * - Eureka CA: ~48% → ~35 pts; Bisbee AZ: ~80% → ~83 pts
 * - Summer marine layer (May–Aug) penalised more heavily than winter grayness:
 *   "June Gloom" / "Fogust" pattern where the gray season coincides with peak
 *   cultural outdoor expectations is the most mood-damaging pattern.
 */
function sunshineScore(place: Place): number {
  const annualSun = meanAnnualSunshinePct(place);
  const hum = place.climate.humidity;
  const diurnal = place.climate.diurnalSummerC ?? (place.climate.tempHighC[6] - place.climate.tempLowC[6]);

  if (annualSun == null && !hum) return 50; // no data — neutral

  let score = 50; // neutral baseline tied to US average

  if (annualSun != null) {
    // 58% = US avg = 50 pts; +1.5 pts per % above, -1.5 below; capped 0–100
    score = clamp100(50 + (annualSun - 58) * 1.5);
  }

  if (hum) {
    // Summer months (May–Aug = indices 4–7) are the most damaging for marine-layer coasts.
    // A place with fog in winter only (Portland pattern) is less harmful than one where
    // summer is the gray season (Eureka, Half Moon Bay "June Gloom" pattern).
    const summerHum = (hum[4] + hum[5] + hum[6] + hum[7]) / 4;
    const annualHum = hum.reduce((a, b) => a + b, 0) / 12;

    if (summerHum > 72 && diurnal < 12) {
      // Summer fog-belt signature — strongest penalty
      const fogPenalty = Math.min(25, (summerHum - 72) * 0.65 + Math.max(0, 12 - diurnal) * 0.75);
      score = clamp100(score - fogPenalty);
    } else if (annualHum > 76 && diurnal < 12) {
      // Year-round overcast without a strong summer peak
      const fogPenalty = Math.min(15, (annualHum - 76) * 0.4 + Math.max(0, 12 - diurnal) * 0.5);
      score = clamp100(score - fogPenalty);
    }
  }

  return score;
}

/** Climate types named for the ocean, inlet or lake the place lies on. Maritime and tropical types also reach inland. */
const WATERSIDE_TYPES = new Set<Place["archetypes"][number]>([
  "fog-belt-coast", "coastal-upwelling", "lake-moderated", "hyper-maritime", "fjord-inlet",
]);

function coastalModerationScore(place: Place): number {
  const archetypeHit = place.archetypes.some(a =>
    a === "cool-summer-maritime" ||
    a === "fog-belt-coast" ||
    a === "coastal-upwelling" ||
    a === "lake-moderated" ||
    a === "hyper-maritime" ||
    a === "fjord-inlet" ||
    a === "tropical-isothermal",
  );
  const summer = meanSummerHigh(place);
  const winter = meanJanLow(place);
  const range = summer - winter;
  const rangeScore = clamp100(100 - Math.max(0, range - 18) * 4);
  const score = clamp100(rangeScore + (archetypeHit ? 22 : 0));
  // A small yearly range alone also describes the Mexican highlands. Without water
  // nearby there is no coastal buffer, whatever the range.
  const byWater = place.archetypes.some(a => WATERSIDE_TYPES.has(a)) || place.risks.coastal.level !== "very-low";
  return byWater ? score : Math.min(score, LIVE_FIT_PRESET_POOL_THRESHOLD - 1);
}

/** More people than this in the main town is a city, however little known the place is. */
export const SMALL_TOWN_MAX_POPULATION = 50_000;

function quietScore(place: Place): number {
  const anchors = place.settlementsWithinZone?.length ?? 0;
  const isMajorCity =
    /\b(city|metro|urban)\b/i.test(place.name) ||
    place.relocationFit.some(t => /urban|nightlife|major|big-city/i.test(t));
  const hidden = place.scores.hiddenGem;
  const tierLift = place.tier === "B" ? 8 : place.tier === "C" ? 10 : 0;
  const score = clamp100(hidden + anchors * 4 + tierLift - (isMajorCity ? 24 : 0));
  return (place.mainTownPopulation ?? 0) > SMALL_TOWN_MAX_POPULATION
    ? Math.min(score, LIVE_FIT_PRESET_POOL_THRESHOLD - 1)
    : score;
}

/** Minimum presetScore for a place to remain in the Explorer pool when a preset is active in filters/URL. */
export const LIVE_FIT_PRESET_POOL_THRESHOLD = 50;

export function liveFitPresetsPoolPass(place: Place, presets?: Set<LiveFitPresetId>): boolean {
  if (!presets?.size) return true;
  for (const id of presets) {
    if (presetScore(place, id) < LIVE_FIT_PRESET_POOL_THRESHOLD) return false;
  }
  return true;
}

function presetScore(place: Place, preset: LiveFitPresetId): number {
  const summer = meanSummerHigh(place);
  const winter = meanJanLow(place);
  switch (preset) {
    case "cool-summers":
      return clamp100(100 - Math.max(0, summer - 22) * 7);
    case "mild-winters":
      return clamp100(100 - Math.max(0, -winter) * 10);
    case "sunny-winters":
      return winterSunshineScore(place);
    case "dry-air":
      return dryAirScore(place);
    case "gardenable":
      return place.scores.growability;
    case "low-fire-smoke":
      // The weaker of the two, so low fire cannot hide a bad smoke season (or the reverse).
      return Math.min(riskEase(place.risks.wildfire.level), riskEase(place.risks.smoke.level));
    case "four-seasons":
      return scoreNear(summer - winter, 25, 3.6);
    case "snow-country":
      return snowScore(place);
    case "coastal-buffer":
      return coastalModerationScore(place);
    case "quiet-small-town":
      return quietScore(place);
  }
}

function defaultLiveScore(place: Place): number {
  const hazardEase = clamp100(100 - avgRisk(place) * 16);
  const w = LIVE_FIT_DEFAULT_WEIGHTS;
  return Math.round(clamp100(
    feltComfortScore(place) * w.feltComfort +
    seasonalUsabilityScore(place) * w.seasonalRunway +
    atmosphericComfortScore(place) * w.atmosphericEase +
    hazardEase * w.hazardEase +
    place.scores.resilience * w.resilience +
    place.scores.growability * w.growability +
    livedFrictionScore(place) * w.livedFriction +
    placeFeelScore(place) * w.placeFeel +
    place.scores.microclimateUniqueness * w.uniqueness,
  ));
}

/** Points taken off the fit score when a place misses a limit. */
const LIVE_FIT_MISS_PENALTY: Record<LiveFitLimitKey, number> = {
  maxSummerHighC: 18,
  minWinterLowC: 14,
  minGrowability: 12,
  minHardinessZone: 12,
  maxFireRisk: 18,
  maxSmokeRisk: 18,
  maxOverallRisk: 14,
  maxHousingPressure: 12,
  maxRemoteness: 12,
};

/** Highest nine-hazard average (0–5 scale) allowed under each overall-risk ceiling. */
const OVERALL_RISK_MAX_AVERAGE: Partial<Record<RiskLevel, number>> = { low: 1.5, moderate: 2 };

/**
 * Overall risk is an average of nine hazards, so on its own it hides one severe
 * hazard. Each ceiling therefore also limits the worst single hazard: nothing
 * high for Low and Moderate, nothing very high for Elevated.
 */
function withinOverallRisk(place: Place, ceiling: RiskLevel): boolean {
  const worstAllowed = ceiling === "elevated" ? RISK_VALUE.high : RISK_VALUE.elevated;
  return avgRisk(place) <= (OVERALL_RISK_MAX_AVERAGE[ceiling] ?? RISK_VALUE[ceiling]) &&
    Object.values(place.risks).every(risk => RISK_VALUE[(risk as { level: RiskLevel }).level] <= worstAllowed);
}

/** USDA zone number; the colder one when the record gives two ("9b/10a" is 9). */
export function hardinessZoneNumber(place: Place): number | undefined {
  const match = /\d+/.exec(place.climate.hardinessZone ?? place.growability.hardinessZone ?? "");
  return match ? Number(match[0]) : undefined;
}

/** Whether a place meets one limit. An unset limit always passes; a place with no figure never meets a set one. */
export function meetsLiveFitLimit(place: Place, limits: LiveFitLimits, key: LiveFitLimitKey): boolean {
  if (limits[key] == null) return true;
  switch (key) {
    case "maxSummerHighC": return meanSummerHigh(place) <= limits[key]!;
    case "minWinterLowC": return meanJanLow(place) >= limits[key]!;
    case "minGrowability": return place.scores.growability >= limits[key]!;
    case "minHardinessZone": return (hardinessZoneNumber(place) ?? -Infinity) >= limits[key]!;
    case "maxFireRisk": return RISK_VALUE[place.risks.wildfire.level] <= RISK_VALUE[limits[key]!];
    case "maxSmokeRisk": return RISK_VALUE[place.risks.smoke.level] <= RISK_VALUE[limits[key]!];
    case "maxOverallRisk": return withinOverallRisk(place, limits[key]!);
    case "maxHousingPressure": return (effectiveHousingPressure(place.liveSignals) ?? Infinity) <= limits[key]!;
    case "maxRemoteness": return (effectiveAccessRemoteness(place.liveSignals) ?? Infinity) <= limits[key]!;
  }
}

function pushUnique(list: string[], value: string, max: number): void {
  if (list.length >= max || list.includes(value)) return;
  list.push(value);
}

function pushPinnedUnique(list: string[], value: string, max: number): void {
  if (list.includes(value)) return;
  if (list.length >= max) {
    list.splice(max - 1, 1, value);
    return;
  }
  list.push(value);
}

function liveFitFilterKey(filters: LiveFitFilters = {}): string {
  return [
    canonicalPresetOrder(filters.fitPresets).join(","),
    ...LIVE_FIT_LIMIT_KEYS.map(key => filters[key] ?? ""),
  ].join(LIVE_FIT_KEY_SEP);
}

function cloneLiveFitAssessment(fit: LiveFitAssessment): LiveFitAssessment {
  return {
    score: fit.score,
    reasons: [...fit.reasons],
    cautions: [...fit.cautions],
    badges: [...fit.badges],
  };
}

function getCachedLiveFitAssessment(place: Place, filters: LiveFitFilters = {}): LiveFitAssessment {
  const key = liveFitFilterKey(filters);
  let placeCache = liveFitAssessmentCache.get(place);
  if (!placeCache) {
    placeCache = new Map();
    liveFitAssessmentCache.set(place, placeCache);
  }
  const cached = placeCache.get(key);
  if (cached) return cached;

  const fit = computeLiveFitAssessment(place, filters);
  if (placeCache.size >= LIVE_FIT_CACHE_LIMIT_PER_PLACE) placeCache.clear();
  placeCache.set(key, fit);
  return fit;
}

function computeLiveFitAssessment(place: Place, filters: LiveFitFilters = {}): LiveFitAssessment {
  const presets = canonicalPresetOrder(filters.fitPresets);
  const presetScores = presets.map(id => presetScore(place, id));
  let score = presetScores.length
    ? Math.round((defaultLiveScore(place) * 0.35) + (presetScores.reduce((a, b) => a + b, 0) / presetScores.length) * 0.65)
    : defaultLiveScore(place);

  for (const key of LIVE_FIT_LIMIT_KEYS) {
    if (!meetsLiveFitLimit(place, filters, key)) score -= LIVE_FIT_MISS_PENALTY[key];
  }
  score = Math.round(clamp100(score));

  const reasons: string[] = [];
  const cautions: string[] = [];
  const badges: string[] = [];
  const summer = meanSummerHigh(place);
  const winter = meanJanLow(place);
  const annualRange = summer - winter;
  const comfortMonths = annualComfortMonthCount(place);
  const atmosphere = atmosphericComfortScore(place);
  const windEase = windExposureScore(place);
  const humidityEase = mugginessScore(place);
  const sunEase = sunshineScore(place);
  const feel = scorePlaceFeel(place);

  if (presets.length) {
    for (const id of presets
      .map(id => ({ id, s: presetScore(place, id) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 3)) {
      if (id.s >= 68) pushUnique(reasons, `${LIVE_FIT_PRESET_BY_ID[id.id].label} match (${Math.round(id.s)}/100).`, 3);
    }
    badges.push(...presets.slice(0, 3).map(id => LIVE_FIT_PRESET_BY_ID[id].shortLabel));
  }

  if (summer <= 23) pushUnique(reasons, "Summer afternoons stay comparatively cool for the atlas.", 3);
  if (winter >= -2) pushUnique(reasons, "Winter lows are relatively easy compared with colder inland basins.", 3);
  // Name only what is good: the blended score can clear 74 with one weak part.
  if (atmosphere >= 74 && Math.min(windEase, humidityEase, sunEase) >= 55) {
    pushUnique(reasons, RISK_VALUE[place.risks.smoke.level] >= 3
      ? "Sun, humidity and wind are easy on daily time outdoors."
      : "Sun, humidity, wind and smoke are all easy on daily time outdoors.", 3);
  }
  if (place.scores.growability >= 72) pushUnique(reasons, "Growing conditions are strong enough for a serious garden or orchard.", 3);
  if (comfortMonths >= 8) pushUnique(reasons, `${comfortMonths} months of the year have easy days outdoors, without cold, strong heat or heavy rain.`, 3);
  if (feel.score >= 74) pushUnique(reasons, `Place feel is ${feel.band.toLowerCase()}: ${feel.strengths[0]}`, 3);
  if (place.scores.microclimateUniqueness >= 78) pushUnique(reasons, "The terrain gives it a climate of its own, not the general weather of the region.", 3);
  if (place.settlementsWithinZone?.length) pushUnique(reasons, "Named towns inside the zone make the climate easier to picture on the ground.", 3);
  if (reasons.length === 0) pushUnique(reasons, "Balanced climate, risk, and terrain scores make it worth a closer look.", 3);

  // Named first: a flood or storm rating of "high" outweighs any comfort note below.
  const severeRisks = severeRiskSentence(place);
  if (severeRisks) pushUnique(cautions, severeRisks, 3);
  if (place.scores.tradeoff >= 65) pushUnique(cautions, "Tradeoffs are substantial; read the risk and fit sections before you save it.", 3);
  if (place.risks.wildfire.level === "elevated") pushUnique(cautions, `Wildfire risk is ${place.risks.wildfire.level}.`, 3);
  if (place.risks.smoke.level === "elevated") pushUnique(cautions, `Smoke risk is ${place.risks.smoke.level}.`, 3);
  if (place.risks.coastal.level === "elevated") pushUnique(cautions, `Coastal exposure is ${place.risks.coastal.level}.`, 3);
  if (winter < -12 && RISK_VALUE[place.risks.extremeCold.level] < 4) pushUnique(cautions, "Winter cold is a real lifestyle filter.", 3);
  if (summer > 31 && RISK_VALUE[place.risks.extremeHeat.level] < 4) pushUnique(cautions, "Peak summer heat will matter for daily routines.", 3);
  if (atmosphere < 48) pushUnique(cautions, "Air and sky are the main drawback: cloud, wind, humidity, smoke or strong sun make it less comfortable than the temperatures suggest.", 3);
  if (windEase < 55) pushUnique(cautions, `Wind is a real drawback for comfort (${Math.round(windEase)}/100, higher is calmer).`, 3);
  if (humidityEase < 55) pushUnique(cautions, `Air that is too humid or too dry lowers comfort (${Math.round(humidityEase)}/100, higher is better).`, 3);
  if (comfortMonths === 0) pushUnique(cautions, "No month of the year is easy outdoors by day.", 3);
  else if (comfortMonths <= 4) pushUnique(cautions, `Only ${comfortMonths} ${comfortMonths === 1 ? "month" : "months"} of the year ${comfortMonths === 1 ? "is" : "are"} easy outdoors by day.`, 3);
  if (annualRange > 36) pushUnique(cautions, "Annual temperature range is large; expect harder seasonal swings.", 3);
  if (feel.score < 58) {
    const drag = dominantPlaceFeelDrag(place);
    pushUnique(cautions, `Place feel is ${feel.band.toLowerCase()}; verify ${drag.label.toLowerCase()} before you save it.`, 3);
  }

  // Lived-friction cautions — surface housing pressure and access remoteness
  // so a climatically perfect coast cannot bury dated lived constraints.
  const lived = place.liveSignals;
  const livedCoverage = livedRealityCoverage(place);
  if (lived) {
    const housing = lived.housingPressureIndex ?? lived.costPressure;
    const access = lived.accessRemotenessIndex ?? lived.accessFriction;
    if (housing != null && housing >= 70) {
      pushUnique(cautions, `Housing cost is a hurdle: housing pressure ${Math.round(housing)}/100, higher is harder.`, 3);
    }
    if (access != null && access >= 60) {
      pushUnique(cautions, `Hospital or airport access is limited: remoteness ${Math.round(access)}/100, higher is farther.`, 3);
    }
    if ((housing ?? 100) <= 35 && (access ?? 100) <= 40) {
      pushUnique(reasons, "Housing cost and travel times are both easy here.", 3);
    }
    if (livedCoverage.confidence === "partial") {
      pushPinnedUnique(cautions, "Cost and access data is partial; check housing cost, hospital access and transport before you save it.", 3);
    }
  } else {
    pushPinnedUnique(cautions, "There is no sourced cost and access data yet; check housing cost, hospital access and transport before you save it.", 3);
  }

  // Marine-fog / low-sunshine caution
  const diurnal = place.climate.diurnalSummerC ?? (place.climate.tempHighC[6] - place.climate.tempLowC[6]);
  const observedSunshine = observedSunshinePct(place);
  // Measured low sunshine says the same thing more precisely, so it replaces the fog inference.
  if (place.climate.humidity && coolSummer(place) && !(observedSunshine != null && observedSunshine < 55)) {
    const hum = place.climate.humidity;
    const summerHum = (hum[4] + hum[5] + hum[6] + hum[7]) / 4;
    const annualHum = hum.reduce((a, b) => a + b, 0) / 12;
    if (summerHum > 72 && diurnal < 12) {
      pushUnique(cautions, "Summer fog and low cloud likely — temperatures feel colder and greyer than they appear on paper.", 3);
    } else if (annualHum > 76 && diurnal < 12) {
      pushUnique(cautions, "Persistent overcast or fog — mild temperatures can feel colder and greyer than the numbers suggest.", 3);
    }
  }
  if (observedSunshine != null) {
    // US average is ~58%; below 48% (Eureka's level) is a clear quality-of-life drag per research.
    // Use authored percent-of-possible sunshine (the number the dossier shows), not Daymet solar.
    if (observedSunshine < 48) {
      pushUnique(cautions, `Below-average sunshine (~${observedSunshine}% of possible; US avg 58%) — expect frequent overcast days.`, 3);
    } else if (observedSunshine < 55) {
      pushUnique(cautions, `Sunshine runs about ${observedSunshine}% of possible, below the US average of 58% — overcast days are common.`, 3);
    }
  }

  if (sunEase < 40) pushUnique(cautions, `Sunlight and fog score poorly (${Math.round(sunEase)}/100), so mild temperatures may still feel gloomy.`, 3);

  // Never "nothing stands out" beside an elevated flood or storm rating.
  const elevatedRisks = cautions.length === 0 ? elevatedRiskSentence(place) : null;
  if (elevatedRisks) cautions.push(elevatedRisks);

  if (place.scores.resilience >= 72) badges.push("Resilient");
  if (place.scores.hiddenGem >= 78) badges.push("Hidden");
  if (place.scores.comfort >= 72) badges.push("Comfort");
  if (comfortMonths >= 8) badges.push("8+ easy months");
  if (feel.score >= 74) badges.push("Good feel");
  // Only when the climate figures are as well checked as the sources.
  if (overallConfidence(place) === "high") badges.push("High confidence");

  return { score, reasons, cautions, badges: [...new Set(badges)].slice(0, 5) };
}

export function assessLiveFit(place: Place, filters: LiveFitFilters = {}): LiveFitAssessment {
  return cloneLiveFitAssessment(getCachedLiveFitAssessment(place, filters));
}

export function rankLiveFit(pool: Place[], filters: LiveFitFilters = {}) {
  return pool
    .map(place => {
      const fit = getCachedLiveFitAssessment(place, filters);
      return {
        place,
        score: fit.score,
        note: `${fit.score}/100 live-here fit · ${fit.reasons[0] ?? "No single strength stands out."}`,
      };
    })
    .sort((a, b) =>
      b.score - a.score ||
      a.place.name.localeCompare(b.place.name) ||
      a.place.id.localeCompare(b.place.id),
    );
}

export function liveFitFilterPass(place: Place, filters: LiveFitFilters = {}): boolean {
  return liveFitPresetsPoolPass(place, filters.fitPresets) &&
    LIVE_FIT_LIMIT_KEYS.every(key => meetsLiveFitLimit(place, filters, key));
}
