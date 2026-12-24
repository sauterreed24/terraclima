import { describe, expect, it } from "vitest";
import { PLACES, PLACES_BY_ID } from "../../data/places";
import { DRY_AIR_MAX_HUMIDITY_PCT, DRY_AIR_MAX_SUMMER_DEW_POINT_C, LIVE_FIT_PRESET_BY_ID, LIVE_FIT_PRESETS, SMALL_TOWN_MAX_POPULATION, assessLiveFit, meanSummerDewPointC, liveFitFilterPass, liveFitPresetsPoolPass, rankLiveFit, type LiveFitPresetId } from "../live-fit";
import { makeClimate, makePlace } from "./test-fixtures";
import type { Monthly12, Place, RiskLevel } from "../../types";
import { meanAnnualHumidityPct, meanJanLow, meanSummerHumidityPct, RISK_VALUE } from "../climate-metrics";

describe("dry-air must-have", () => {
  const dryAir = { fitPresets: new Set<LiveFitPresetId>(["dry-air"]) };

  it("fails Mazamitla, a summer-rain highland the profile shows as humid in summer", () => {
    const place = PLACES_BY_ID["mazamitla-mx"]!;
    expect(liveFitFilterPass(place, dryAir)).toBe(false);
    expect(assessLiveFit(place, dryAir).reasons.join(" ")).not.toMatch(/Dry air match/);
  });

  it.each(["yuma-az", "bishop-ca", "santa-fe-nm"])("passes %s", id => {
    const place = PLACES_BY_ID[id]!;
    expect(liveFitFilterPass(place, dryAir)).toBe(true);
  });

  it("passes exactly the places at or below every stated ceiling", () => {
    for (const place of PLACES) {
      const annual = meanAnnualHumidityPct(place);
      const summer = meanSummerHumidityPct(place);
      const dewPoint = meanSummerDewPointC(place);
      const expected = annual != null && summer != null && dewPoint != null &&
        annual <= DRY_AIR_MAX_HUMIDITY_PCT &&
        summer <= DRY_AIR_MAX_HUMIDITY_PCT &&
        dewPoint <= DRY_AIR_MAX_SUMMER_DEW_POINT_C;
      // Half-point rounding at the pass line is the only tolerated slack.
      const nearLine = [annual, summer].some(v => v != null && Math.abs(v - DRY_AIR_MAX_HUMIDITY_PCT) < 0.25) ||
        (dewPoint != null && Math.abs(dewPoint - DRY_AIR_MAX_SUMMER_DEW_POINT_C) < 0.15);
      if (!nearLine) expect(liveFitFilterPass(place, dryAir), place.id).toBe(expected);
    }
  });

  it("does not pass a place with no humidity series", () => {
    const place = makePlace({ climate: makeClimate({ humidity: undefined }) });
    expect(liveFitFilterPass(place, dryAir)).toBe(false);
  });

  it("states the thresholds in its description", () => {
    const description = LIVE_FIT_PRESET_BY_ID["dry-air"].description;
    expect(description).toContain(`${DRY_AIR_MAX_HUMIDITY_PCT}%`);
    expect(description).toContain(`${DRY_AIR_MAX_SUMMER_DEW_POINT_C}°C`);
  });
});

describe("live-fit scoring", () => {
  it("keeps presets unique and stable for URL serialization", () => {
    const ids = LIVE_FIT_PRESETS.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("cool-summers");
    expect(ids).toContain("sunny-winters");
    expect(ids).toContain("quiet-small-town");
  });

  it("returns bounded scores with human-readable reasons and cautions", () => {
    const place = makePlace({
      scores: { hiddenGem: 84, microclimateUniqueness: 82, comfort: 76, resilience: 74, growability: 78, tradeoff: 70 },
      settlementsWithinZone: [{ name: "Test Town", role: "town", population: "~12,000", note: "A compact valley anchor." }],
      risks: {
        ...makePlace().risks,
        wildfire: { level: "high" },
      },
    });
    const fit = assessLiveFit(place, { fitPresets: new Set(["gardenable", "quiet-small-town"]) });
    expect(fit.score).toBeGreaterThanOrEqual(0);
    expect(fit.score).toBeLessThanOrEqual(100);
    expect(fit.reasons.length).toBeGreaterThanOrEqual(2);
    expect(fit.reasons.length).toBeLessThanOrEqual(3);
    expect(fit.cautions.length).toBeGreaterThanOrEqual(1);
    expect(fit.cautions.length).toBeLessThanOrEqual(3);
    expect(fit.badges).toContain("Hidden");
  });

  it("hard-filters places outside explicit live-here constraints", () => {
    const cool = makePlace({
      id: "cool",
      climate: makeClimate({ tempHighC: [5, 7, 10, 14, 18, 20, 21, 20, 17, 12, 8, 5] as Monthly12 }),
      risks: { ...makePlace().risks, wildfire: { level: "low" } },
    });
    const hot = makePlace({
      id: "hot",
      climate: makeClimate({ tempHighC: [12, 15, 20, 25, 31, 36, 38, 37, 32, 25, 18, 13] as Monthly12 }),
      risks: { ...makePlace().risks, wildfire: { level: "high" } },
    });
    const filters = { maxSummerHighC: 24, maxFireRisk: "moderate" as const };
    expect(liveFitFilterPass(cool, filters)).toBe(true);
    expect(liveFitFilterPass(hot, filters)).toBe(false);
  });

  it("uses measured winter sunshine for the sunny-winters preset and fails closed when missing", () => {
    const bright = makePlace({
      id: "bright-winter-sun",
      climate: makeClimate({
        sunshinePct: [82, 80, 74, 68, 65, 64, 63, 64, 68, 72, 78, 84] as Monthly12,
      }),
    });
    const gray = makePlace({
      id: "gray-winter-sun",
      climate: makeClimate({
        sunshinePct: [34, 36, 45, 52, 58, 62, 66, 65, 58, 48, 38, 32] as Monthly12,
      }),
    });
    const missing = makePlace({
      id: "missing-winter-sun",
      climate: makeClimate({ sunshinePct: undefined }),
    });

    const filters = { fitPresets: new Set<LiveFitPresetId>(["sunny-winters"]) };

    expect(liveFitFilterPass(bright, filters)).toBe(true);
    expect(liveFitFilterPass(gray, filters)).toBe(false);
    expect(liveFitFilterPass(missing, filters)).toBe(false);
    expect(assessLiveFit(bright, filters).reasons).toContain("Sunny winters match (86/100).");
  });

  it("ranks the same filtered pool by live-fit assessment", () => {
    const gardenTown = makePlace({
      id: "garden-town",
      scores: { hiddenGem: 80, microclimateUniqueness: 75, comfort: 78, resilience: 76, growability: 86, tradeoff: 32 },
      growability: { ...makePlace().growability, score: 86 },
    });
    const dryRock = makePlace({
      id: "dry-rock",
      scores: { hiddenGem: 60, microclimateUniqueness: 65, comfort: 56, resilience: 58, growability: 42, tradeoff: 45 },
      growability: { ...makePlace().growability, score: 42 },
    });
    const ranked = rankLiveFit([dryRock, gardenTown], { fitPresets: new Set(["gardenable"]) });
    expect(ranked[0].place.id).toBe("garden-town");
    expect(ranked[0].note).toContain("live-here fit");
  });

  it("keeps tied live-fit results stable regardless of input order", () => {
    const alpha = makePlace({ id: "alpha-ridge", name: "Alpha Ridge" });
    const zulu = makePlace({ id: "zulu-ridge", name: "Zulu Ridge" });

    expect(assessLiveFit(alpha).score).toBe(assessLiveFit(zulu).score);
    expect(rankLiveFit([zulu, alpha]).map(result => result.place.id)).toEqual(["alpha-ridge", "zulu-ridge"]);
    expect(rankLiveFit([alpha, zulu]).map(result => result.place.id)).toEqual(["alpha-ridge", "zulu-ridge"]);
  });

  it("returns defensive copies from the cached live-fit assessment", () => {
    const place = makePlace({ id: "cache-copy", name: "Cache Copy" });
    const first = assessLiveFit(place);
    first.reasons.push("mutated reason");
    first.cautions.push("mutated caution");
    first.badges.push("mutated badge");

    const second = assessLiveFit(place);

    expect(second.reasons).not.toContain("mutated reason");
    expect(second.cautions).not.toContain("mutated caution");
    expect(second.badges).not.toContain("mutated badge");
  });

  it("surfaces a caution when lived-reality coverage is missing", () => {
    const unrated = makePlace({ id: "unrated-live-reality", liveSignals: undefined });
    const fit = assessLiveFit(unrated);
    expect(fit.cautions.some(c => c.includes("There is no sourced cost and access data yet"))).toBe(true);
  });

  it("keeps missing lived-reality coverage visible even when other cautions are saturated", () => {
    const saturated = makePlace({
      id: "risk-saturated-unrated-live-reality",
      liveSignals: undefined,
      scores: { ...makePlace().scores, tradeoff: 72 },
      risks: {
        ...makePlace().risks,
        wildfire: { level: "high" },
        smoke: { level: "elevated" },
      },
    });
    const fit = assessLiveFit(saturated);
    expect(fit.cautions.length).toBeLessThanOrEqual(3);
    expect(fit.cautions.some(c => c.includes("There is no sourced cost and access data yet"))).toBe(true);
  });

  it("rewards a longer livable season when peak-season temperatures tie", () => {
    const longSeason = makePlace({
      id: "long-season",
      climate: makeClimate({
        tempHighC: [22,22,22,22,22,22,22,22,22,22,22,22] as Monthly12,
        tempLowC: [12,12,12,12,12,12,12,12,12,12,12,12] as Monthly12,
        precipMm: [45,45,45,45,45,45,45,45,45,45,45,45] as Monthly12,
        snowCm: [0,0,0,0,0,0,0,0,0,0,0,0] as Monthly12,
      }),
    });
    const narrowSeason = makePlace({
      id: "narrow-season",
      climate: makeClimate({
        tempHighC: [22,22,2,6,10,22,22,22,10,6,2,22] as Monthly12,
        tempLowC: [12,12,-10,-6,0,12,12,12,0,-6,-10,12] as Monthly12,
        precipMm: [45,45,45,45,45,45,45,45,45,45,45,45] as Monthly12,
        snowCm: [0,0,8,4,0,0,0,0,0,4,8,0] as Monthly12,
      }),
    });

    const ranked = rankLiveFit([narrowSeason, longSeason]);

    expect(ranked[0].place.id).toBe("long-season");
    expect(assessLiveFit(longSeason).badges).toContain("8+ easy months");
  });

  it("ranks dry highland comfort anchors ahead of fog, extreme heat, and Alaska anchors", () => {
    const silverCity = PLACES_BY_ID["silver-city-nm"]!;
    const saltillo = PLACES_BY_ID["saltillo-mx"]!;
    const eureka = PLACES_BY_ID["eureka-ca"]!;
    const deathValley = PLACES_BY_ID["death-valley-ca"]!;
    const fairbanks = PLACES_BY_ID["fairbanks-ak"]!;

    const silver = assessLiveFit(silverCity).score;
    const salt = assessLiveFit(saltillo).score;
    const fog = assessLiveFit(eureka).score;
    const heat = assessLiveFit(deathValley).score;
    const arctic = assessLiveFit(fairbanks).score;

    expect(silver).toBeGreaterThan(fog);
    expect(salt).toBeGreaterThan(fog);
    expect(silver).toBeGreaterThan(heat);
    expect(salt).toBeGreaterThan(heat);
    expect(silver).toBeGreaterThan(arctic);
    expect(salt).toBeGreaterThan(arctic);
    expect(fog).toBeGreaterThan(heat);
  });

  it("warns from authored sunshine percent, not Daymet solar, on gray-coast dossiers", () => {
    const sequim = assessLiveFit(PLACES_BY_ID["sequim-wa"]!);
    const forks = assessLiveFit(PLACES_BY_ID["forks-wa"]!);
    const astoria = assessLiveFit(PLACES_BY_ID["astoria-or"]!);
    const yuma = assessLiveFit(PLACES_BY_ID["yuma-az"]!);

    expect(sequim.cautions.some(c => /Sunshine runs about 50% of possible, below the US average of 58%/.test(c))).toBe(true);
    expect(forks.cautions.some(c => /Below-average sunshine \(~44% of possible/.test(c))).toBe(true);
    // Astoria's three caution slots now go to higher-priority items (coastal exposure is high since
    // its round-22 upgrade); any sunshine caution it shows must still use the authored percent.
    expect(astoria.cautions.filter(c => /sunshine/i.test(c)).every(c => /~43% of possible/.test(c))).toBe(true);
    expect(yuma.cautions.some(c => /sunshine/i.test(c))).toBe(false);
  });

  it("keeps the fog caution to cool-summer coasts, not humid heat", () => {
    for (const place of PLACES) {
      const fog = assessLiveFit(place).cautions.some(c => /fog and low cloud|Persistent overcast or fog/.test(c));
      if (fog) expect(Math.max(place.climate.tempHighC[6]!, place.climate.tempHighC[7]!)).toBeLessThanOrEqual(24);
    }
    for (const id of ["apalachicola-fl", "naples-fl", "mobile-al", "merida-mx", "campeche-mx"]) {
      expect(assessLiveFit(PLACES_BY_ID[id]!).cautions.some(c => /fog/i.test(c))).toBe(false);
    }
  });
});

describe("low fire / smoke must-have", () => {
  const filters = { fitPresets: new Set<LiveFitPresetId>(["low-fire-smoke"]) };

  it("keeps exactly the places where wildfire and smoke are both moderate or lower", () => {
    for (const place of PLACES) {
      const worst = Math.max(RISK_VALUE[place.risks.wildfire.level], RISK_VALUE[place.risks.smoke.level]);
      expect(liveFitFilterPass(place, filters), place.id).toBe(worst <= RISK_VALUE.moderate);
    }
    expect(LIVE_FIT_PRESET_BY_ID["low-fire-smoke"].description).toMatch(/both moderate or lower/);
  });
});

describe("overall risk ceiling", () => {
  const worst = (p: Place) => Math.max(...Object.values(p.risks).map(r => RISK_VALUE[(r as { level: RiskLevel }).level]));
  const pool = (level: RiskLevel) => PLACES.filter(p => liveFitFilterPass(p, { maxOverallRisk: level }));

  it("returns a usable Low set, also within the US", () => {
    expect(pool("low").length).toBeGreaterThan(20);
    expect(pool("low").filter(p => p.country === "USA").length).toBeGreaterThan(5);
  });

  it("never hides a single severe hazard behind the average", () => {
    for (const p of pool("moderate")) expect(worst(p), p.id).toBeLessThan(RISK_VALUE.high);
    for (const p of pool("elevated")) expect(worst(p), p.id).toBeLessThan(RISK_VALUE["very-high"]);
  });

  it("nests: low within moderate within elevated, and elevated removes something", () => {
    const [low, moderate, elevated] = [pool("low"), pool("moderate"), pool("elevated")];
    expect(low.every(p => moderate.includes(p))).toBe(true);
    expect(moderate.every(p => elevated.includes(p))).toBe(true);
    expect(elevated.length).toBeLessThan(PLACES.length);
  });
});

describe("smoke, housing, remoteness and zone limits", () => {
  it("caps smoke on its own", () => {
    const kept = PLACES.filter(p => liveFitFilterPass(p, { maxSmokeRisk: "low" }));
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every(p => RISK_VALUE[p.risks.smoke.level] <= RISK_VALUE.low)).toBe(true);
  });

  it("caps housing pressure and remoteness, and leaves out places with no figure", () => {
    const withSignals = (housing?: number, access?: number) => makePlace({
      liveSignals: { housingPressureIndex: housing, accessRemotenessIndex: access },
    });
    expect(liveFitFilterPass(withSignals(35, 35), { maxHousingPressure: 35, maxRemoteness: 35 })).toBe(true);
    expect(liveFitFilterPass(withSignals(36, 10), { maxHousingPressure: 35 })).toBe(false);
    expect(liveFitFilterPass(withSignals(10, 61), { maxRemoteness: 60 })).toBe(false);
    expect(liveFitFilterPass(withSignals(undefined, 10), { maxHousingPressure: 60 })).toBe(false);
    expect(liveFitFilterPass(withSignals(10, undefined), { maxRemoteness: 60 })).toBe(false);
    expect(liveFitFilterPass(makePlace({ liveSignals: undefined }), { maxRemoteness: 60 })).toBe(false);
    expect(liveFitFilterPass(makePlace({ liveSignals: undefined }), {})).toBe(true);
  });

  it("reads the colder zone when a record gives two, and leaves out places with none", () => {
    const zoned = (zone?: string) => makePlace({
      climate: makeClimate({ hardinessZone: zone }),
      growability: { ...makePlace().growability, hardinessZone: undefined },
    });
    expect(liveFitFilterPass(zoned("8a"), { minHardinessZone: 8 })).toBe(true);
    expect(liveFitFilterPass(zoned("7b"), { minHardinessZone: 8 })).toBe(false);
    expect(liveFitFilterPass(zoned("9b/10a"), { minHardinessZone: 10 })).toBe(false);
    expect(liveFitFilterPass(zoned("12 equiv."), { minHardinessZone: 10 })).toBe(true);
    expect(liveFitFilterPass(zoned(undefined), { minHardinessZone: 7 })).toBe(false);
  });

  it("gives a new limit its own cached score", () => {
    const place = PLACES.find(p => RISK_VALUE[p.risks.smoke.level] >= 3)!;
    expect(assessLiveFit(place, { maxSmokeRisk: "low" }).score).toBeLessThan(assessLiveFit(place).score);
  });
});

describe("fit reasons and cautions agree", () => {
  it("never praises smoke, wind, sun or humidity that the same card warns about", () => {
    for (const place of PLACES) {
      const { reasons, cautions } = assessLiveFit(place);
      const praise = reasons.find(r => /easy on daily time outdoors/.test(r));
      if (!praise) continue;
      const warned = cautions.join(" ");
      if (RISK_VALUE[place.risks.smoke.level] >= 3) expect(praise, place.id).not.toMatch(/smoke/);
      expect(warned, place.id).not.toMatch(/Wind is a real drawback|too humid or too dry|Sunlight and fog score poorly/);
    }
  });
});

describe("the first caution", () => {
  it("names every hazard rated high or very high", () => {
    const words = {
      wildfire: "wildfire", flood: "flood", drought: "drought", extremeHeat: "extreme heat", extremeCold: "extreme cold",
      smoke: "smoke", storm: "storms", landslide: "landslides", coastal: "coastal hazards",
    } as const;
    let severe = 0;
    for (const place of PLACES) {
      const axes = (Object.keys(words) as Array<keyof typeof words>).filter(axis => RISK_VALUE[place.risks[axis].level] >= RISK_VALUE.high);
      const first = assessLiveFit(place).cautions[0] ?? "";
      if (axes.length === 0) {
        expect(first, place.id).not.toMatch(/^Rated/);
        continue;
      }
      for (const axis of axes) {
        severe += 1;
        expect(first, `${place.id} ${axis}`).toContain(words[axis]);
      }
    }
    expect(severe).toBeGreaterThan(200);
    // With nothing rated high, an elevated hazard is still named before "no warning stands out".
    for (const place of PLACES) {
      if (assessLiveFit(place).cautions.length > 0) continue;
      expect(Object.values(place.risks).some(risk => RISK_VALUE[risk.level] >= RISK_VALUE.elevated), place.id).toBe(false);
    }
    expect(assessLiveFit(PLACES_BY_ID["asheville-nc"]!).cautions[0]).toBe("Rated high risk for flood.");
  });

  it("stays short enough for a card", () => {
    for (const place of PLACES) {
      for (const caution of assessLiveFit(place).cautions) expect(caution.length, `${place.id}: ${caution}`).toBeLessThan(170);
    }
  });
});

describe("goals keep out places that plainly miss them", () => {
  const passes = (id: string, preset: LiveFitPresetId) => liveFitPresetsPoolPass(PLACES_BY_ID[id]!, new Set([preset]));

  it("coastal buffering needs an ocean or a large lake nearby", () => {
    for (const id of ["guanajuato-mx", "san-miguel-de-allende-mx", "zacatecas-mx", "xalapa-mx", "palenque-mx", "paradise-wa"]) expect(passes(id, "coastal-buffer"), id).toBe(false);
    for (const id of ["point-reyes-ca", "victoria-bc", "block-island-ri"]) expect(passes(id, "coastal-buffer"), id).toBe(true);
  });

  it("quiet and small-town leaves out cities", () => {
    for (const place of PLACES) {
      if ((place.mainTownPopulation ?? 0) > SMALL_TOWN_MAX_POPULATION) expect(passes(place.id, "quiet-small-town"), place.id).toBe(false);
    }
    expect(PLACES.filter(place => passes(place.id, "quiet-small-town")).length).toBeGreaterThan(100);
  });

  it("mild winters means winter nights average −5°C or warmer", () => {
    for (const place of PLACES) expect(passes(place.id, "mild-winters"), place.id).toBe(meanJanLow(place) >= -5);
  });
});
