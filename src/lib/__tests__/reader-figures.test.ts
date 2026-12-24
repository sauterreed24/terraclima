import { describe, expect, it } from "vitest";
import { placeTextClues } from "../place-text-clues";
import { PLACES, PLACES_BY_ID } from "../../data/places";
import { withSiteHistoryDeepSections } from "../../data/site-history/apply";
import housingPressureJson from "../../data/generated/research/housing-pressure-by-id.json";
import profileAuthoredJson from "../../data/generated/corpus/profile-authored.json";
import type { Place } from "../../types";
import { getBioclimCardSignal } from "../atlas-corpus-stats";
import { computeBestMonths } from "../best-months";
import { annualComfortMonthCount, getAnnualPrecipMm, isEasyMonth, visitMonthScore } from "../climate-metrics";
import { overallConfidence } from "../climate-data-basis";
import { projectPlace } from "../climate-projection";
import { buildComfortPrecisionProfile } from "../comfort-precision";
import { livedFrictionScore } from "../livability-score";
import { buildAtAGlanceTiles } from "../place-at-a-glance";
import { scorePlaceFeel } from "../place-feel";
import { synthesizePlaceSignals } from "../place-signals";
import { dropUnsourcedAccess, effectiveAccessRemoteness, housingPressurePercentile } from "../research/lived-indicators";
import { rankPlaces } from "../scoring";
import { fmtPrecip, localizeProse } from "../units";
import { buildCompareDecisionProfiles, buildCompareDecisionRead } from "../compare-finalist-verdict";
import { buildCompareCoachRecommendations } from "../compare-workbench-coach";
import { buildExplorerScoutBrief } from "../explorer-scout-brief";
import { livedFiguresFact, missingLivedFigures } from "../research/lived-indicators";
import { exportShortlistAsMarkdown } from "../shortlist-export";

const PROFILE_AUTHORED = profileAuthoredJson as unknown as Record<string, { confidenceNotes?: string }>;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const at = (id: string): Place => {
  const place = PLACES_BY_ID[id];
  if (!place) throw new Error(`missing ${id}`);
  return place;
};
const windowOf = (place: Place, id: string) => computeBestMonths(place).find(w => w.id === id);
const monthsIn = (range: string | undefined): number[] => {
  if (!range) return [];
  if (range === "Year-round") return MONTHS.map((_, i) => i);
  return range.split(", ").flatMap(part => {
    const [from, to = from] = part.split("–").map(name => MONTHS.indexOf(name));
    const out: number[] = [];
    for (let i = from!; ; i = (i + 1) % 12) {
      out.push(i);
      if (i === to) return out;
    }
  });
};

describe("easy months", () => {
  it("never counts a month whose average high is above 32°C", () => {
    for (const place of PLACES) {
      place.climate.tempHighC.forEach((high, i) => {
        if (high > 32) expect(isEasyMonth(place, i), `${place.id} ${MONTHS[i]}`).toBe(false);
      });
      expect(annualComfortMonthCount(place)).toBe(MONTHS.filter((_, i) => isEasyMonth(place, i)).length);
    }
  });

  it("never counts a month whose average high is below 13°C", () => {
    let cold = 0;
    for (const place of PLACES) {
      place.climate.tempHighC.forEach((high, i) => {
        if (high >= 13) return;
        cold += 1;
        expect(isEasyMonth(place, i), `${place.id} ${MONTHS[i]}`).toBe(false);
      });
    }
    expect(cold).toBeGreaterThan(500);
    // January afternoons average about 47°F in Asheville.
    expect(annualComfortMonthCount(at("asheville-nc"))).toBe(9);
  });

  it("leaves the hot months out in Tucson, Mérida, Monterrey and Puerto Escondido", () => {
    for (const id of ["tucson-az", "merida-mx", "monterrey-mx", "puerto-escondido-mx"]) {
      const place = at(id);
      const cool = place.climate.tempHighC.filter(high => high <= 32).length;
      expect(annualComfortMonthCount(place), id).toBeLessThanOrEqual(cool);
      expect(cool, id).toBeLessThan(12);
    }
  });

  it("gives one count on the profile", () => {
    for (const place of PLACES) {
      const line = synthesizePlaceSignals(place, "F", "imperial").lines.find(l => /easy months/i.test(l.label));
      expect(line?.value, place.id).toBe(`${annualComfortMonthCount(place)} / 12`);
    }
  });
});

describe("month windows", () => {
  it("puts a month in the outdoor window when a place ranks near its own best for it", () => {
    for (let month = 0; month < 12; month += 1) {
      for (const { place } of rankPlaces("best-this-month", PLACES, new Date(2026, month, 15)).slice(0, 10)) {
        const best = Math.max(...MONTHS.map((_, i) => visitMonthScore(place, i)));
        if (visitMonthScore(place, month) < best - 15 || place.climate.tempHighC[month]! > 32) continue;
        expect(monthsIn(windowOf(place, "outdoor")?.range), `${place.id} ${MONTHS[month]}`).toContain(month);
      }
    }
  });

  it("ranks and windows months from one score", () => {
    const row = rankPlaces("best-this-month", PLACES, new Date(2026, 1, 15))[0]!;
    expect(row.score).toBe(visitMonthScore(row.place, 1));
  });

  it("gives Duluth its summer, Key West its winter and every place a window", () => {
    expect(monthsIn(windowOf(at("duluth-mn"), "outdoor")?.range)).toEqual(expect.arrayContaining([5, 6, 7, 8]));
    expect(monthsIn(windowOf(at("key-west-fl"), "outdoor")?.range)).toEqual(expect.arrayContaining([11, 0, 1, 2]));
    for (const place of PLACES) expect(windowOf(place, "outdoor"), place.id).toBeDefined();
  });

  it("does not call a month comfortable and too hot at once", () => {
    for (const place of PLACES) {
      const hot = monthsIn(windowOf(place, "heat")?.range);
      const outdoor = windowOf(place, "outdoor");
      if (outdoor?.label !== "Outdoor comfort") continue;
      expect(monthsIn(outdoor.range).filter(m => hot.includes(m)), place.id).toEqual([]);
    }
  });

  it("warns when the comfortable months are wet", () => {
    expect(windowOf(at("hilo-hi"), "outdoor")?.note).toMatch(/very wet/);
    expect(windowOf(at("sequim-wa"), "outdoor")?.note).toMatch(/without a heavy-rain month/);
  });

  it("does not promise comfort where no month is mild", () => {
    for (const id of ["iqaluit-nu", "puerto-escondido-mx"]) {
      expect(windowOf(at(id), "outdoor")?.label, id).toBe("Mildest months");
    }
  });

  it("keeps summer in the gardening window", () => {
    expect(monthsIn(windowOf(at("palisade-co"), "garden")?.range)).toEqual(expect.arrayContaining([4, 5, 6, 7, 8]));
    expect(windowOf(at("hilo-hi"), "garden")?.range).toBe("Year-round");
  });
});

describe("2050 frost-free days", () => {
  it("lengthens every season that still has frost, without a jump", () => {
    for (const place of PLACES) {
      const now = place.climate.frostFreeDays;
      if (now == null || now >= 350) continue;
      const mid = projectPlace(place, "ssp245").climate.frostFreeDays! - now;
      const high = projectPlace(place, "ssp585").climate.frostFreeDays! - now;
      expect(mid, place.id).toBeGreaterThanOrEqual(4);
      expect(high, place.id).toBeGreaterThanOrEqual(mid);
      expect(high, place.id).toBeLessThanOrEqual(100);
    }
  });
});

describe("place feel", () => {
  it("scores the same with the site-history chapter added", () => {
    const entry = { deepTitle: "History", deep: ["One paragraph."] } as never;
    for (const place of PLACES) {
      expect(scorePlaceFeel(withSiteHistoryDeepSections(place, entry)).score, place.id).toBe(scorePlaceFeel(place).score);
    }
  });
});

describe("card wording", () => {
  it("explains the growability rank on every card", () => {
    for (const row of rankPlaces("best-growability", PLACES)) {
      expect(row.note, row.place.id).toMatch(/^Hardiness zone \S.*\d+ frost-free days$/);
    }
  });

  it("does not call a cold place with little rain or snow very wet", () => {
    for (const id of ["iqaluit-nu", "churchill-mb"]) {
      expect(getBioclimCardSignal(at(id))?.label, id).toMatch(/^Cold, little rain or snow · /);
    }
    expect(getBioclimCardSignal(at("tofino-bc"))?.label).toMatch(/^Very wet/);
  });
});

describe("housing and access figures", () => {
  it("gives places with the same housing estimate the same rank", () => {
    const peers = [{ id: "a", value: 10 }, { id: "b", value: 44 }, { id: "c", value: 44 }, { id: "d", value: 44 }, { id: "e", value: 90 }];
    expect(["a", "b", "c", "d", "e"].map(id => housingPressurePercentile(id, peers))).toEqual([0, 50, 50, 50, 100]);

    const byId = (housingPressureJson as { byId: Record<string, number> }).byId;
    const seen = new Map<string, number>();
    for (const place of PLACES) {
      if (place.country === "USA") continue;
      const key = `${place.country}:${place.liveSignals?.costPressure}`;
      expect(byId[place.id], place.id).toBe(seen.get(key) ?? byId[place.id]);
      seen.set(key, byId[place.id]!);
    }
  });

  it("treats a remoteness default nobody wrote a note for as missing", () => {
    for (const place of PLACES) {
      // First load carries only whether a note was written (the note itself loads with the profile).
      if (place.country === "USA" || placeTextClues(place).livedNote) continue;
      expect(effectiveAccessRemoteness(place.liveSignals), place.id).toBeUndefined();
      expect(place.liveSignals?.accessFriction, place.id).toBeUndefined();
      expect(Number.isFinite(livedFrictionScore(place))).toBe(true);
    }
    // Every place has a note now; the rule still guards the next one added without.
    const bare = dropUnsourcedAccess({ costPressure: 45, accessFriction: 62 }, "Mexico", false);
    expect(effectiveAccessRemoteness(bare)).toBeUndefined();
    expect(effectiveAccessRemoteness(dropUnsourcedAccess({ costPressure: 45, accessFriction: 62 }, "Mexico", true))).toBe(62);
    expect(effectiveAccessRemoteness(at("tofino-bc").liveSignals)).toBeGreaterThan(50);
  });
});

describe("a place with a housing figure and no access figure", () => {
  it("is not judged on housing alone", () => {
    const base = at("tofino-bc");
    const only = (housing: number) => livedFrictionScore({ ...base, liveSignals: { housingPressureIndex: housing } });
    const both = (housing: number) => livedFrictionScore({ ...base, liveSignals: { housingPressureIndex: housing, accessRemotenessIndex: housing } });
    expect(only(94)).toBeGreaterThan(both(94));
    expect(only(94)).toBeLessThan(70);
    expect(only(5)).toBeLessThan(both(5));
    expect(only(5)).toBeGreaterThan(70);
  });
});

describe("rankings that need services", () => {
  it("do not lift a place for having no access estimate", () => {
    const place = at("tofino-bc");
    const near = { ...place, liveSignals: { ...place.liveSignals, accessFriction: 20, accessRemotenessIndex: 20 } };
    const unknown = { ...place, liveSignals: { ...place.liveSignals, accessFriction: undefined, accessRemotenessIndex: undefined } };
    for (const ranking of ["best-for-remote-work", "best-retirement"] as const) {
      expect(rankPlaces(ranking, [unknown])[0]!.score, ranking).toBeLessThan(rankPlaces(ranking, [near])[0]!.score);
    }
  });
});

describe("confidence and source wording", () => {
  const tile = (place: Place, label: string) =>
    buildAtAGlanceTiles(place, mm => `${mm}`, c => `${c}`).find(t => t.label === label);

  it("shows the lower of the sources and climate ratings", () => {
    for (const place of PLACES) {
      const shown = tile(place, "Data confidence")!;
      expect(shown.value.toLowerCase(), place.id).toBe(overallConfidence(place));
      if (place.climateDataConfidence === "low") expect(shown.value, place.id).toBe("Low");
    }
  });

  it("keeps no stock source note: every place says how its own figures were checked", () => {
    for (const [id, { confidenceNotes }] of Object.entries(PROFILE_AUTHORED)) {
      expect(confidenceNotes ?? "", id).not.toMatch(/Tier C entry|published normals \(NOAA/);
    }
  });

  it("says humidity is estimated and the growing season comes from daily data", () => {
    for (const place of PLACES) {
      const profile = buildComfortPrecisionProfile(place);
      expect(`${profile.humidityBasisNote} ${profile.confidenceNote}`, place.id).not.toMatch(/authored|measured for/i);
      expect(profile.humidityBasisNote, place.id).toMatch(/estimated/i);
      if (place.climateDataConfidence === "low") expect(profile.confidence, place.id).not.toBe("high");
    }
    expect(tile(at("sequim-wa"), "Growing season (est.)")?.hint).toMatch(/daily/i);
  });
});

describe("a dropped figure is named as missing everywhere", () => {
  // Every place has an access figure now; drop it from two, as for a new place without a note.
  const bare = (id: string): Place => ({ ...at(id), liveSignals: { ...at(id).liveSignals, accessFriction: undefined, accessRemotenessIndex: undefined } });

  it("does not claim access data for a place with only a housing figure", () => {
    expect(missingLivedFigures(bare("toluca-mx").liveSignals)).toBe("access");
    expect(missingLivedFigures(at("tofino-bc").liveSignals)).toBeNull();
    expect(missingLivedFigures(undefined)).toBe("cost or access");
    expect(livedFiguresFact(at("tofino-bc").liveSignals)).toBe("cost and access data");

    const plan = exportShortlistAsMarkdown([bare("toluca-mx")]).body;
    expect(plan).toMatch(/- Sources: .*housing figure, no access data/);
    expect(plan).toMatch(/- Gaps: .*missing access data/);

    const profiles = buildCompareDecisionProfiles([bare("toluca-mx"), bare("monterrey-mx")]);
    const sources = buildCompareDecisionRead(profiles)!.verificationChecklist.find(i => i.id === "source-gap")!;
    expect(sources.proof).toContain("access data");
    // A foil that takes the other coach rows, so Toluca is the evidence row.
    const cold = buildCompareDecisionProfiles([at("iqaluit-nu")])[0]!;
    const foil = { ...cold, place: { ...cold.place, confidence: "low" as const, citations: [], deepSections: [] }, liveFitScore: 100, livabilityScore: 100, feltComfort: 100, livedEase: 100, riskLoad: 0 };
    const evidence = buildCompareCoachRecommendations({ activePlaces: [at("sequim-wa")], candidateProfiles: [foil, profiles[0]!], lens: "balanced" }).find(r => r.lane === "evidence")!;
    expect(evidence.detail).toContain("housing figure, no access data");
  });

  it("says in the visit plan that the confidence is in the written sources", () => {
    const plan = exportShortlistAsMarkdown([at("tucson-az")]).body;
    expect(plan).toMatch(/confidence in the written sources/);
    expect(plan).not.toMatch(/-confidence entry|Sources: \w+ confidence;/);
  });
});

describe("the visit window outside the profile", () => {
  it("is the same in the visit plan as in the other exports", () => {
    const plan = exportShortlistAsMarkdown([at("key-west-fl")]).body;
    expect(plan).toContain(`- Best visit window: Outdoor comfort (${windowOf(at("key-west-fl"), "outdoor")!.range})`);
  });

  it("reads as a sentence where no month is mild", () => {
    const brief = buildExplorerScoutBrief([{ place: at("iqaluit-nu"), score: 50 }], "Test")!;
    expect(brief.nextStep.action).toMatch(/in its mildest months: /);
  });
});

describe("rain figures built in metric", () => {
  it("print the same inches as the card at every place", () => {
    // Rounding to a whole millimetre first moved five places by a step (Jackson, Inuvik…).
    for (const p of PLACES) {
      const mm = getAnnualPrecipMm(p);
      const shown = localizeProse(`${mm.toFixed(1)} mm`, "F", "imperial");
      expect(shown, p.id).toMatch(/^[\d.]+ in$/);
      expect(parseFloat(shown), p.id).toBe(parseFloat(fmtPrecip(mm, "imperial")));
    }
  });
});
