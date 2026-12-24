import { severeRiskSentence } from "./top-hazard";
import type { Place } from "../types";
import {
  annualComfortMonthCount,
  avgRisk,
  coolSummer,
  meanJanLow,
  meanSummerHigh,
  RISK_VALUE,
  seasonalUsabilityScore,
  meanAnnualSunshinePct,
  summerDiurnalC,
} from "./climate-metrics";
import { researchedChapterCount } from "./research-chapters";
import { toFixedClean } from "./units";
import { citationCount } from "./profile-stats";
import { CITY_WORDS_RE, placeTextClues } from "./place-text-clues";
import { effectiveAccessRemoteness } from "./research/lived-indicators";

export type PlaceFeelComponentKey =
  | "sensoryComfort"
  | "dailyEase"
  | "placeIdentity"
  | "scoutingClarity";

export interface PlaceFeelComponent {
  key: PlaceFeelComponentKey;
  label: string;
  value: number;
  contribution: number;
  rationale: string;
}

export interface PlaceFeelResult {
  place: Place;
  score: number;
  band: "Exceptional" | "Easy" | "Mixed" | "Demanding" | "Hard";
  headline: string;
  summary: string;
  components: PlaceFeelComponent[];
  strengths: string[];
  frictions: string[];
}

export const PLACE_FEEL_WEIGHTS: Record<PlaceFeelComponentKey, number> = {
  sensoryComfort: 0.34,
  dailyEase: 0.30,
  placeIdentity: 0.20,
  scoutingClarity: 0.16,
};

const COMPONENT_LABEL: Record<PlaceFeelComponentKey, string> = {
  sensoryComfort: "Sensory comfort",
  dailyEase: "Daily ease",
  placeIdentity: "Place identity",
  scoutingClarity: "How well documented",
};

function clamp(n: number, lo = 0, hi = 100): number {
  return Math.min(hi, Math.max(lo, n));
}

function placeBand(score: number): PlaceFeelResult["band"] {
  if (score >= 84) return "Exceptional";
  if (score >= 74) return "Easy";
  if (score >= 62) return "Mixed";
  if (score >= 48) return "Demanding";
  return "Hard";
}

function pushLimited(list: string[], value: string, max = 3): void {
  if (list.length >= max || list.includes(value)) return;
  list.push(value);
}

function compact(text: string, max = 128): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.lastIndexOf(" ", max - 1);
  return `${clean.slice(0, cut > 64 ? cut : max).replace(/[;,:.\s]+$/, "")}...`;
}

function sourceCount(place: Place): number {
  const liveSources = place.liveSignals?.sources?.length ?? place.livedSourceCount ?? 0;
  return citationCount(place) + liveSources;
}

function authoredTextureScore(place: Place): number {
  const deep = researchedChapterCount(place);
  const settlements = place.settlementsWithinZone?.length ?? 0;
  const activities = place.thingsToDo?.length ?? 0;
  const local = (place.localContrast?.length ?? 0) + (place.nearbyContrasts?.length ?? 0);
  const text = placeTextClues(place);
  const proseDepth =
    Math.min(22, text.immersive / 36) +
    Math.min(16, text.distinct / 32) +
    Math.min(10, place.whoWouldLove.length / 22) +
    Math.min(10, place.whoMightNot.length / 22);

  return clamp(
    proseDepth +
      Math.min(18, deep * 7) +
      Math.min(12, settlements * 4) +
      Math.min(12, activities * 3) +
      Math.min(10, local * 3),
  );
}

function confidenceScore(place: Place): number {
  if (place.confidence === "high") return 92;
  if (place.confidence === "moderate") return 74;
  return 54;
}

function serviceAnchorScore(place: Place): number {
  const settlementCount = place.settlementsWithinZone?.length ?? 0;
  const isCityLike =
    CITY_WORDS_RE.test(place.name) || placeTextClues(place).city ||
    place.relocationFit.some(tag => /urban|professionals|students|families|retirees|remote/i.test(tag));
  const access = effectiveAccessRemoteness(place.liveSignals);
  const authored = clamp(54 + Math.min(22, settlementCount * 7) + (isCityLike ? 14 : 0));
  // No access figure: score what is known, and do not guess the rest.
  if (access == null) return authored;
  return clamp(authored * 0.55 + (100 - clamp(access)) * 0.45);
}

function livedAxisEase(place: Place): number {
  const ls = place.liveSignals;
  if (!ls) return 68;
  const axes = [
    ls.housingPressureIndex ?? ls.costPressure,
    ls.accessRemotenessIndex ?? ls.accessFriction,
  ].filter((v): v is number => v != null);
  if (axes.length === 0) return 68;
  const friction = axes.reduce((sum, v) => sum + clamp(v), 0) / axes.length;
  const ease = clamp(100 - friction);
  // One axis of two is half an answer, so it moves the neutral 68 half as far.
  return axes.length === 2 ? ease : (ease + 68) / 2;
}

function skyAirCue(place: Place): number {
  let score = 68;
  const annualSun = meanAnnualSunshinePct(place);
  if (annualSun != null) score += (annualSun - 58) * 0.55;
  if (place.climate.humidity) {
    const summerHumidity = (place.climate.humidity[5] + place.climate.humidity[6] + place.climate.humidity[7]) / 3;
    if (summerHumidity > 74 && summerDiurnalC(place) < 11 && coolSummer(place)) score -= (summerHumidity - 74) * 0.7;
  }
  score -= RISK_VALUE[place.risks.smoke.level] * 4;
  score -= RISK_VALUE[place.risks.storm.level] * 2.2;
  return clamp(score);
}

function thermalEnvelopeScore(place: Place): number {
  const summer = meanSummerHigh(place);
  const winter = meanJanLow(place);
  let score = 82;
  if (summer > 30) score -= (summer - 30) * 4.2;
  if (summer < 16) score -= (16 - summer) * 1.8;
  if (winter < -8) score -= (-8 - winter) * 3.4;
  if (winter > 16) score -= (winter - 16) * 1.7;
  if (summerDiurnalC(place) >= 12 && summer < 33) score += 5;
  return clamp(score);
}

function sensoryComfort(place: Place): number {
  return clamp(
    place.scores.comfort * 0.38 +
      seasonalUsabilityScore(place) * 0.24 +
      thermalEnvelopeScore(place) * 0.24 +
      skyAirCue(place) * 0.14,
  );
}

function dailyEase(place: Place): number {
  const riskEase = clamp(100 - avgRisk(place) * 17);
  return clamp(
    livedAxisEase(place) * 0.34 +
      serviceAnchorScore(place) * 0.26 +
      riskEase * 0.24 +
      confidenceScore(place) * 0.16,
  );
}

function placeIdentity(place: Place): number {
  const identityTags = new Set([
    ...place.archetypes,
    ...place.drivers,
    ...place.relocationFit.map(s => s.toLowerCase()),
    ...place.travelFit.map(s => s.toLowerCase()),
  ]);
  return clamp(
    authoredTextureScore(place) * 0.46 +
      place.scores.microclimateUniqueness * 0.22 +
      place.scores.hiddenGem * 0.16 +
      Math.min(100, identityTags.size * 8) * 0.16,
  );
}

function scoutingClarity(place: Place): number {
  const anchors =
    (place.settlementsWithinZone?.length ?? 0) +
    (place.thingsToDo?.length ?? 0) +
    (place.localContrast?.length ?? 0) +
    (place.nearbyContrasts?.length ?? 0);
  return clamp(
    confidenceScore(place) * 0.30 +
      Math.min(100, sourceCount(place) * 14) * 0.24 +
      Math.min(100, anchors * 10) * 0.28 +
      authoredTextureScore(place) * 0.18,
  );
}

function componentRationale(place: Place, key: PlaceFeelComponentKey): string {
  switch (key) {
    case "sensoryComfort":
      return `${annualComfortMonthCount(place)}/12 easy months, summer ${toFixedClean(meanSummerHigh(place), 2)}°C, winter ${toFixedClean(meanJanLow(place), 2)}°C, sky and air ${Math.round(skyAirCue(place))}/100`;
    case "dailyEase":
      return `Services and access ${Math.round(serviceAnchorScore(place))}/100, ease of cost and travel ${Math.round(livedAxisEase(place))}/100, hazard ease ${Math.round(clamp(100 - avgRisk(place) * 17))}/100 (all higher is better)`;
    case "placeIdentity":
      return `Depth of the written entry ${Math.round(authoredTextureScore(place))}/100, uniqueness ${Math.round(place.scores.microclimateUniqueness)}/100, hidden gem ${Math.round(place.scores.hiddenGem)}/100`;
    case "scoutingClarity":
      return `${sourceCount(place)} sources, ${(place.settlementsWithinZone?.length ?? 0)} settlements, ${(place.thingsToDo?.length ?? 0)} activities, ${place.confidence} confidence in the written sources`;
  }
}

const _feelCache = new WeakMap<Place, PlaceFeelResult>();

export function scorePlaceFeel(place: Place): PlaceFeelResult {
  const cached = _feelCache.get(place);
  if (cached) return cached;

  const values: Record<PlaceFeelComponentKey, number> = {
    sensoryComfort: sensoryComfort(place),
    dailyEase: dailyEase(place),
    placeIdentity: placeIdentity(place),
    scoutingClarity: scoutingClarity(place),
  };
  const components: PlaceFeelComponent[] = (Object.keys(values) as PlaceFeelComponentKey[]).map(key => ({
    key,
    label: COMPONENT_LABEL[key],
    value: values[key],
    contribution: values[key] * PLACE_FEEL_WEIGHTS[key],
    rationale: componentRationale(place, key),
  }));
  const score = Math.round(clamp(components.reduce((sum, c) => sum + c.contribution, 0)));
  const band = placeBand(score);
  const sorted = [...components].sort((a, b) => b.value - a.value);
  const weak = [...components].sort((a, b) => a.value - b.value);
  const strengths: string[] = [];
  const frictions: string[] = [];

  if (values.sensoryComfort >= 72) pushLimited(strengths, "The climate reads easy at skin level, not only on annual averages.");
  if (values.dailyEase >= 72) {
    pushLimited(strengths, severeRiskSentence(place)
      ? "Daily life looks workable: access and cost do not dominate."
      : "Daily life looks workable: access, hazards, and cost do not dominate.");
  }
  if (values.placeIdentity >= 72) pushLimited(strengths, "The place has a clear identity: its terrain, culture and activities point the same way.");
  if (values.scoutingClarity >= 72) pushLimited(strengths, "The entry names enough towns, activities and nearby contrasts to check the place in person instead of guessing from a map.");
  if (strengths.length === 0) pushLimited(strengths, `${sorted[0]!.label} is the strongest part of the feel read.`);

  if (values.sensoryComfort < 55) pushLimited(frictions, "Sensory comfort is mixed: temperature, sky, storm, smoke, or dampness can change the mood fast.");
  if (values.dailyEase < 55) pushLimited(frictions, "Check daily ease before you save it: remoteness, housing cost or hazards can bite.");
  if (values.placeIdentity < 55) pushLimited(frictions, "The entry is still thin here; treat the place-feel score as a starting point, not a finished portrait.");
  if (values.scoutingClarity < 55) pushLimited(frictions, "Documentation is limited; the entry names fewer towns, activities or nearby contrasts than stronger entries.");
  if (frictions.length === 0) pushLimited(frictions, `${weak[0]!.label} is the first thing to verify in person.`);

  const headline = `${band} place feel (${score}/100)`;
  const summary = `${strengths[0]} ${frictions[0]}`;
  const result: PlaceFeelResult = {
    place,
    score,
    band,
    headline,
    summary: compact(summary, 220),
    components,
    strengths,
    frictions,
  };
  _feelCache.set(place, result);
  return result;
}

export function placeFeelScore(place: Place): number {
  return scorePlaceFeel(place).score;
}

export function dominantPlaceFeelDrag(place: Place): PlaceFeelComponent {
  return [...scorePlaceFeel(place).components].sort((a, b) => a.value - b.value)[0]!;
}

export function dominantPlaceFeelStrength(place: Place): PlaceFeelComponent {
  return [...scorePlaceFeel(place).components].sort((a, b) => b.value - a.value)[0]!;
}
