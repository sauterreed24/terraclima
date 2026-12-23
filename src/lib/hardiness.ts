import type { Place } from "../types";

/**
 * The hardiness zone as shown to readers. Canada maps its own zones, which also
 * weigh summer warmth, rain, snow and wind, so its figures are named as such:
 * Tofino is 7b there, though its coldest nights would make it about 9a on the US map.
 */
export function hardinessZoneLabel(place: Pick<Place, "country" | "climate" | "growability">, missing = "—"): string {
  const zone = place.climate.hardinessZone ?? place.growability.hardinessZone;
  if (!zone) return missing;
  return place.country === "Canada" ? `${zone} (Canadian scale)` : zone;
}
