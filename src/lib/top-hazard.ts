import type { Place, RiskLevel } from "../types";
import { RISK_VALUE } from "./climate-metrics";

export type HazardAxis = keyof Place["risks"];

export const HAZARD_LABELS: Record<HazardAxis, string> = {
  wildfire: "Wildfire",
  flood: "Flood",
  drought: "Drought",
  extremeHeat: "Extreme heat",
  extremeCold: "Extreme cold",
  smoke: "Smoke",
  storm: "Storm",
  landslide: "Landslide",
  coastal: "Coastal",
};

export interface RankedHazard {
  axis: HazardAxis;
  label: string;
  level: RiskLevel;
  /** The level in words: "very high", not "very-high". */
  levelText: string;
  value: number;
  note?: string;
}

/**
 * A place's hazards, worst first. Equal levels go by name, so every page names
 * the same "top hazard" for the same place.
 */
export function rankedHazards(place: Place): RankedHazard[] {
  return (Object.entries(place.risks) as Array<[HazardAxis, Place["risks"][HazardAxis]]>)
    .map(([axis, risk]) => ({
      axis,
      label: HAZARD_LABELS[axis] ?? axis,
      level: risk.level,
      levelText: risk.level.replace(/-/g, " "),
      value: RISK_VALUE[risk.level] ?? 0,
      note: risk.note,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

export function topHazard(place: Place): RankedHazard {
  return rankedHazards(place)[0]!;
}

const HAZARD_IN_SENTENCE: Record<HazardAxis, string> = {
  wildfire: "wildfire",
  flood: "flood",
  drought: "drought",
  extremeHeat: "extreme heat",
  extremeCold: "extreme cold",
  smoke: "smoke",
  storm: "storms",
  landslide: "landslide",
  coastal: "coastal hazards",
};

/** Every hazard rated high or very high, worst first, as one sentence; null when there is none. */
export function severeRiskSentence(place: Place): string | null {
  const severe = rankedHazards(place).filter(h => h.value >= RISK_VALUE.high);
  const parts = (["very-high", "high"] as const).flatMap(level => {
    const names = severe.filter(h => h.level === level).map(h => HAZARD_IN_SENTENCE[h.axis]);
    if (!names.length) return [];
    const last = names.pop()!;
    const list = names.length > 1 ? `${names.join(", ")}, and ${last}` : names.length ? `${names[0]} and ${last}` : last;
    return [`${level.replace("-", " ")} risk for ${list}`];
  });
  return parts.length ? `Rated ${parts.join(", and ")}.` : null;
}
