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

/** Rain is the doubtful part; temperatures are as good as elsewhere. */
const RAIN_REASONS = new Set(["large-precipitation-correction", "short-gauge-record", "precipitation-drift-only", "precipitation-doubtful"]);

export function climateDataBasis(place: Pick<Place, "id">): ClimateDataBasis {
  const overlay = CLIMATE_V2_OVERLAY_BY_ID[place.id];
  const reason = overlay?.exceptionReason;
  switch (overlay?.validationStatus) {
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
        detail: RAIN_REASONS.has(reason ?? "")
          ? "Rainfall was corrected to nearby gauges, but it is less certain: the correction was large, or the gauges are few or disagree."
          : reason === "temperature-doubtful"
            ? "Corrected to a nearby station, but the temperatures are less certain: the grid changed level part-way through the record."
            : "Nearby stations differ from the grid for a known reason (terrain, coast or distance); local figures may be off by a few degrees.",
      };
    case "grid-only":
      return {
        status: "grid-only",
        label: "grid estimate",
        detail: reason
          ? "From a 1 km climate grid with a known fault here that nearby stations could not fully repair; treat the figures as rough."
          : "From a 1 km climate grid; no weather station near enough to check it against.",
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
