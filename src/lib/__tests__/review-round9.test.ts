import { describe, expect, it } from "vitest";
import { PLACES } from "../../data/places";
// Prime experience and chapter text, as the app has it a moment after start-up.
import "../../data/places.full";
import { searchPlaces } from "../place-search";
import { localizeProse } from "../units";

const top = (query: string) => [...searchPlaces(PLACES, query).rankByPlace.entries()].sort((a, b) => a[1] - b[1])[0]?.[0].id;

describe("search: partial typing of a place's own name still finds it (independent review, round 9)", () => {
  // The rule that ranks coincidental prefix matches last ("big sur" in "Bight … surge")
  // must not touch words that match a name or a region.
  it.each([
    ["mt cha", "mount-charleston-nv"],
    ["mt char", "mount-charleston-nv"],
    ["pt town", "port-townsend-wa"],
    ["crest but", "crested-butte-co"],
    ["cre but", "crested-butte-co"],
    ["lon pin", "lone-pine-ca"],
    ["pin cre", "pincher-creek-ab"],
    ["sal spr", "salt-spring-bc"],
    ["pue val", "puerto-vallarta-mx"],
    ["mou was", "mount-washington-nh"],
    ["ash nort", "asheville-nc"],
    ["sit alas", "sitka-ak"],
    ["ell wash", "ellensburg-wa"],
    ["was dist", "washington-dc"],
    ["savanna geor", "savannah-ga"],
    // Big Sur has its own place since round 10 (it used to resolve to Monterey through chapter text).
    ["big sur", "big-sur-ca"],
    // A new place whose name contains "Nashville" must not capture a typo for Asheville.
    ["ashvile", "asheville-nc"],
    ["nashvile", "brown-county-in"],
  ])("%s → %s", (query, id) => {
    expect(top(query)).toBe(id);
  });
});

describe("Census housing figures (independent review, round 9)", () => {
  it("never shows a survey placeholder as a home value, rent or income", () => {
    for (const p of PLACES) {
      const ls = p.liveSignals;
      if (ls?.housingBasis !== "census-acs") continue;
      // ACS marks open-ended medians with fixed codes (9,999 = under $10,000; 2,000,001 = over $2 million; 99 / 3,501 for rent).
      expect(ls.medianHomeValueUsd, `${p.id} home value`).not.toBe(9999);
      expect(ls.medianHomeValueUsd, `${p.id} home value`).not.toBe(2_000_001);
      expect(ls.medianGrossRentUsd, `${p.id} rent`).not.toBe(99);
      expect(ls.medianGrossRentUsd, `${p.id} rent`).not.toBe(3501);
      expect(ls.homeValueToIncomeRatio, `${p.id} ratio`).toBeGreaterThanOrEqual(1);
      expect(ls.homeValueToIncomeRatio, `${p.id} ratio`).toBeLessThanOrEqual(30);
    }
  });

  it("does not report a renter share from a handful of households", () => {
    // Death Valley (73 people), Grand Marais MI (153) and Mentone (377) showed "0% of renters".
    for (const id of ["death-valley-ca", "grand-marais-mi", "mentone-al"]) {
      const ls = PLACES.find(p => p.id === id)!.liveSignals!;
      expect(ls.housingCostBurdenPct, id).toBeUndefined();
    }
  });
});

describe("units: tide and surge heights convert, unrelated figures do not", () => {
  it("converts a tidal range", () => {
    expect(localizeProse("The tide range on the Georgia coast is roughly 2–3 m.", "F", "imperial")).toMatch(/7–10 ft/);
  });
  it("converts river gauge heights", () => {
    expect(localizeProse("The NWS sets major flood stage at a gauge height of 6.4 m.", "F", "imperial")).toMatch(/21 ft/);
    expect(localizeProse("The river crested at a record 3.87 m in 2018; the previous record was 3.32 m.", "F", "imperial")).not.toMatch(/\d m\b/);
  });
  it("leaves a non-height figure alone", () => {
    expect(localizeProse("The town reaches 2–3 m visitors a year.", "F", "imperial")).toContain("2–3 m visitors");
  });
});
