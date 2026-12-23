// ============================================================
// Terraclima — How a place's climate figures were checked
// ============================================================
//
// Every place's normals come from the Daymet 1 km grid. Some were corrected to
// a weather station beside the place; some sit where stations disagree with
// the grid for a known reason; the rest have no nearby station to check
// against. Readers see this next to the figures, so a "high confidence"
// rating of the written sources is never read as a check of the numbers.
// ============================================================

import { CLIMATE_V2_OVERLAY_BY_ID } from "../data/generated/climate-v2";
import type { Confidence, Place } from "../types";

export interface ClimateDataBasis {
  status: "validated" | "reviewed-exception" | "grid-only" | "unknown";
  /** Short label for the normals header and Compare. */
  label: string;
  /** One sentence for a tooltip or the Evidence panel. */
  detail: string;
}

/** What is doubtful at a place, by the reason in its climate record. Reasons not listed are terrain, coast or distance. */
const DOUBTS: Record<string, string> = {
  "large-precipitation-correction": "Rainfall was corrected to nearby gauges, but it is less certain: the correction was large.",
  "short-gauge-record": "Rainfall was corrected to a nearby gauge with a short record, so it is less certain.",
  "precipitation-drift-only": "Rainfall is less certain: a jump in the climate grid was repaired, but no single gauge stands for this place.",
  "precipitation-doubtful": "Rainfall here is uncertain: nearby gauges disagree, are few or do not stand for this place. Treat the rain figures as rough.",
  "temperature-doubtful": "Temperatures here are less certain: the climate grid or the station beside it changed level part-way through the record. Treat them as rough.",
  "grid-break-uncorrected": "From a 1 km climate grid with a known fault here that nearby stations could not repair. Treat the figures as rough.",
  "regional-stand-in": "Rainfall was corrected to a gauge farther along the valley. Temperatures are uncorrected grid figures.",
};

/** Listed for review, but no station has been compared yet. */
const NOT_YET_CHECKED = new Set(["station-mapping-pending", "zone-vs-town"]);

export function climateDataBasis(place: Pick<Place, "id">): ClimateDataBasis {
  const overlay = CLIMATE_V2_OVERLAY_BY_ID[place.id];
  const reason = overlay?.exceptionReason ?? "";
  const status = NOT_YET_CHECKED.has(reason) ? "grid-only" : overlay?.validationStatus;
  switch (status) {
    case "validated":
      return {
        status: "validated",
        label: "station-checked",
        detail: "Grid figures checked against, or corrected to, a nearby weather station.",
      };
    case "reviewed-exception":
      return {
        status: "reviewed-exception",
        label: "checked, with caveats",
        detail: DOUBTS[reason] ?? "Nearby stations differ from the grid for a known reason (terrain, coast or distance); local figures may be off by a few degrees.",
      };
    case "grid-only":
      return {
        status: "grid-only",
        label: "grid estimate",
        detail: DOUBTS[reason] ?? "From a 1 km climate grid, not corrected to a weather station.",
      };
    default:
      return { status: "unknown", label: "source pending", detail: "Climate figures not yet matched to a source record." };
  }
}

const CONFIDENCE_ORDER: readonly Confidence[] = ["low", "moderate", "high"];

/**
 * The confidence a single badge may claim for a place: the lower of the
 * sources rating and the climate-data rating.
 */
export function overallConfidence(place: Pick<Place, "confidence" | "climateDataConfidence">): Confidence {
  const sources = CONFIDENCE_ORDER.indexOf(place.confidence);
  const data = place.climateDataConfidence ? CONFIDENCE_ORDER.indexOf(place.climateDataConfidence) : sources;
  return CONFIDENCE_ORDER[Math.max(0, Math.min(sources, data))]!;
}
