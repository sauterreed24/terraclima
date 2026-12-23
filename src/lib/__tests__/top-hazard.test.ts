import { describe, expect, it } from "vitest";
import { PLACES } from "../../data/places";
import { buildClimateTourismProfile } from "../climate-tourism";
import { getAnnualPrecipMm } from "../climate-metrics";
import { apparentComfortIndex } from "../comfort-precision";
import { buildGrowabilityRationale } from "../growability-score";
import { buildAtAGlanceTiles } from "../place-at-a-glance";
import { synthesizePlaceSignals } from "../place-signals";
import { rankedHazards, topHazard } from "../top-hazard";

describe("top hazard", () => {
  it("puts the worst first and settles ties by name", () => {
    for (const place of PLACES) {
      const rows = rankedHazards(place);
      expect(rows).toHaveLength(9);
      for (let i = 1; i < rows.length; i++) {
        const [a, b] = [rows[i - 1]!, rows[i]!];
        expect(a.value > b.value || (a.value === b.value && a.label.localeCompare(b.label) < 0), place.id).toBe(true);
      }
    }
  });

  it("names the same hazard in Trips as everywhere else, in words", () => {
    for (const place of PLACES) {
      const top = topHazard(place);
      const [first] = buildClimateTourismProfile(place).riskRead.topRisks;
      expect(first!.startsWith(`${top.label}: ${top.levelText}`), place.id).toBe(true);
      expect(first, place.id).not.toMatch(/very-(high|low)| - /);
      expect(synthesizePlaceSignals(place).topRisks.join(" ")).not.toMatch(/very-high/);
    }
  });
});

describe("profile wording that has to hold for every place", () => {
  it("never says wetter than 100%, and does not warn wet places about water supply from a note", () => {
    for (const place of PLACES) {
      expect(JSON.stringify(buildAtAGlanceTiles(place, String, String)), place.id).not.toMatch(/than 100%/);
      if (getAnnualPrecipMm(place) >= 1000) expect(JSON.stringify(buildGrowabilityRationale(place)), place.id).not.toMatch(/notes flag water access/);
    }
  });

  it("does not say heat strain beside a full score", () => {
    for (const place of PLACES) {
      const index = apparentComfortIndex(place);
      if (index.score >= 100) expect(index.bandLabel, place.id).not.toMatch(/heat strain/);
    }
  });
});
