import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLACES } from "../../../data/places";
import { CLIMATE_V2_OVERLAY_BY_ID } from "../../../data/generated/climate-v2";
import { applyClimateV2Overlay } from "../overlay";
import type { Place } from "../../../types";

// The first-load atlas files leave out the climate fields the overlay replaces (scripts/corpus/build.ts).
// Every place's runtime climate must be exactly what the full authored place gives with the overlay.
const SRC = new URL("../../../../data/corpus/places/", import.meta.url);
const AUTHORED = new Map(
  readdirSync(SRC).filter(f => f.endsWith(".json")).map(f => {
    const place = (JSON.parse(readFileSync(new URL(f, SRC), "utf8")) as { place: Place }).place;
    return [place.id, place] as const;
  }),
);

describe("climate fields left out of the first-load atlas", () => {
  it("leave every place's runtime climate unchanged", () => {
    expect(PLACES.length).toBe(AUTHORED.size);
    for (const place of PLACES) {
      const full = applyClimateV2Overlay(AUTHORED.get(place.id)!, CLIMATE_V2_OVERLAY_BY_ID[place.id]);
      expect(place.climate, place.id).toStrictEqual(full.climate);
      expect(place.climate.tempHighC, place.id).toHaveLength(12);
      expect(place.climate.precipMm, place.id).toHaveLength(12);
    }
  });

  it("are left out only where an overlay record replaces them", () => {
    const atlas = [
      ...JSON.parse(readFileSync(new URL("../../../data/generated/corpus/atlas-usa.json", import.meta.url), "utf8")),
      ...JSON.parse(readFileSync(new URL("../../../data/generated/corpus/atlas-canada.json", import.meta.url), "utf8")),
      ...JSON.parse(readFileSync(new URL("../../../data/generated/corpus/atlas-mexico.json", import.meta.url), "utf8")),
    ] as Array<{ id: string; climate: Record<string, unknown> }>;
    for (const p of atlas) {
      const hasRecord = Boolean(CLIMATE_V2_OVERLAY_BY_ID[p.id]);
      expect("tempHighC" in p.climate, p.id).toBe(!hasRecord);
      expect(p.climate.hardinessZone, p.id).toBe(AUTHORED.get(p.id)!.climate.hardinessZone);
    }
  });
});
