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
