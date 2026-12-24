import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLACES, getPlaceSearchFields, normalizeSearchText } from "../../data/places";
import { PLACES_FULL } from "../../data/places.full";
import { withProfileExtras } from "../../data/profile-extras/registry";
import statsJson from "../../data/profile-extras/stats.json";
import { computeProfileFieldGroups, computeProfileStats, reviewDatesFrom } from "../profile-stats-compute";
import receipts from "../../data/generated/research/receipts.json";
import { rankPlaces } from "../scoring";
import { ALL_RANKING_PROFILES } from "../ranking-options";
import { assessLiveFit, rankLiveFit } from "../live-fit";
import { scorePlaceFeel } from "../place-feel";
import { scoreLivability } from "../livability-score";
import { getClimateTourismProfile } from "../climate-tourism";
import { exportShortlistAsCSV, exportShortlistAsMarkdown } from "../shortlist-export";
import { searchPlaces } from "../place-search";
import { getPlaceVisualSignature } from "../place-visual-signature";

const NOW = new Date(Date.UTC(2026, 5, 15));
/** Drop embedded place objects so results compare by value, not by which fields the place carried. */
const values = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (k, v) => (k === "place" ? v?.id : v)));

describe("experience copy (feel, seasons, fit, texture) is profile-only", () => {
  it("every full place carries the whole block", () => {
    for (const p of PLACES_FULL) {
      const e = p.experience;
      expect(e?.feel, p.id).toBeTruthy();
      for (const season of ["winter", "spring", "summer", "autumn"] as const) expect(e?.seasons?.[season], `${p.id} ${season}`).toBeTruthy();
      expect(e?.travelerFit, p.id).toBeTruthy();
      expect(e?.residentFit, p.id).toBeTruthy();
      expect(e?.texture, p.id).toBeTruthy();
    }
  });

  it("search reads the same text for an atlas place (once its profile file has arrived) as for the full place", () => {
    // Importing places.full primed the registry, as the downloads do in the app.
    const fullById = new Map(PLACES_FULL.map(p => [p.id, p]));
    for (const p of PLACES) {
      expect(getPlaceSearchFields(p), p.id).toEqual(getPlaceSearchFields(fullById.get(p.id)!));
    }
  });

  it("finds places by words that only their experience copy uses", () => {
    for (const [query, id] of [["jacarandas", "cuernavaca-mx"], ["wet by local standards", "sequim-wa"]] as const) {
      const ids = [...searchPlaces(PLACES, query).rankByPlace.keys()].map(p => p.id);
      expect(ids, query).toContain(id);
    }
    // The literal phrase (Monterey's chapter text) outranks places whose words merely start
    // with the same letters ("Bight … surge").
    const bigSur = [...searchPlaces(PLACES, "big sur").rankByPlace.entries()].sort((a, b) => a[1] - b[1]).map(([p]) => p.id);
    expect(bigSur[0]).toBe("big-sur-ca");
    // Monterey's chapter text still mentions Big Sur, so it stays in the results, behind the place itself.
    expect(bigSur).toContain("monterey-ca");
  });
});

describe("profile-only fields (citations, confidence notes, climate-change outlook, In depth chapters)", () => {
  it("atlas places do not carry them; the full list does", () => {
    for (const p of PLACES) {
      expect(p.citations, p.id).toBeUndefined();
      expect(p.climateChange, p.id).toBeUndefined();
      expect(p.confidenceNotes, p.id).toBeUndefined();
      expect(p.deepSections, p.id).toBeUndefined();
      expect(p.experience, p.id).toBeUndefined();
    }
    for (const p of PLACES_FULL) {
      expect(p.citations?.length, p.id).toBeGreaterThan(0);
      expect(p.climateChange?.outlook2050, p.id).toBeTruthy();
    }
  });

  it("the registry puts back exactly what the full list has", () => {
    PLACES.forEach((p, i) => {
      expect(values(withProfileExtras(p)), p.id).toEqual(values(PLACES_FULL[i]!));
    });
  });

  it("stats.json and the generated group files are up to date (run npm run corpus:profile-stats)", async () => {
    expect(statsJson).toEqual(computeProfileStats(PLACES_FULL, reviewDatesFrom(receipts as never)));
    const groups = computeProfileFieldGroups(PLACES_FULL);
    for (const [group, fields] of Object.entries(groups)) {
      const file = (await import(`../../data/profile-extras/generated/${group}.json`)).default;
      expect(file, group).toEqual(JSON.parse(JSON.stringify(fields)));
    }
  });

  it("rankings, fit, feel and livability are the same with or without the fields", () => {
    for (const profile of ALL_RANKING_PROFILES) {
      const a = rankPlaces(profile, [...PLACES], NOW).map(r => [r.place.id, r.score]);
      const b = rankPlaces(profile, [...PLACES_FULL], NOW).map(r => [r.place.id, r.score]);
      expect(a, profile).toEqual(b);
    }
    expect(rankLiveFit([...PLACES]).map(r => [r.place.id, r.score])).toEqual(rankLiveFit([...PLACES_FULL]).map(r => [r.place.id, r.score]));
    PLACES.forEach((p, i) => {
      const f = PLACES_FULL[i]!;
      expect(values(assessLiveFit(p)), p.id).toEqual(values(assessLiveFit(f)));
      expect(values(scorePlaceFeel(p)), p.id).toEqual(values(scorePlaceFeel(f)));
      expect(values(scoreLivability(p)), p.id).toEqual(values(scoreLivability(f)));
      // Trip scores (which App ranks by on first load) never wait for notes; the Trips view's text
      // (risk and soil notes) is read from the merged place.
      expect(getClimateTourismProfile(p).scores, p.id).toEqual(getClimateTourismProfile(f).scores);
      expect(values(getClimateTourismProfile(withProfileExtras(p))), p.id).toEqual(values(getClimateTourismProfile(f)));
      expect(values(getPlaceVisualSignature(p)), p.id).toEqual(values(getPlaceVisualSignature(f)));
    });
  });

  it("exports are the same with or without the fields", () => {
    const at = { generatedAt: NOW, home: PLACES[3]! };
    expect(exportShortlistAsCSV(PLACES, at).body).toEqual(exportShortlistAsCSV(PLACES_FULL, { ...at, home: PLACES_FULL[3]! }).body);
    expect(exportShortlistAsMarkdown(PLACES.slice(0, 6), at).body).toEqual(exportShortlistAsMarkdown(PLACES_FULL.slice(0, 6), { ...at, home: PLACES_FULL[3]! }).body);
  });

  it("search matches the same places once the chapters are loaded", () => {
    for (const q of ["bandelier", "lavender", "orographic", "cold-air pool", "mennonite", "fog", "santa fe", "hoh rainforest", "terroir", "smoke jumpers"]) {
      const a = [...searchPlaces(PLACES, q).rankByPlace].map(([p, r]) => [p.id, r]);
      const b = [...searchPlaces(PLACES_FULL, q).rankByPlace].map(([p, r]) => [p.id, r]);
      expect(a, q).toEqual(b);
    }
  });
});

describe("long notes load with the profile, not on first load (round 12)", () => {
  it("atlas places carry no risk, soil or home-garden notes and no housing source list", () => {
    for (const p of PLACES) {
      for (const [key, risk] of Object.entries(p.risks)) expect(risk.note, `${p.id} ${key}`).toBeUndefined();
      expect(p.soil.notes, p.id).toBeUndefined();
      expect(p.growability.homeGarden, p.id).toBeUndefined();
      expect(p.liveSignals?.sources, p.id).toBeUndefined();
    }
    // The full list carries exactly the corpus files' notes, so the profile, Trips and exports lose nothing.
    let riskNotes = 0, soilNotes = 0, sources = 0;
    for (const p of PLACES_FULL) {
      const src = JSON.parse(readFileSync(`data/corpus/places/${p.id}.json`, "utf8")).place;
      for (const [key, risk] of Object.entries(p.risks)) { expect(risk.note, `${p.id} ${key}`).toBe(src.risks[key].note); if (risk.note) riskNotes++; }
      expect(p.soil.notes, p.id).toBe(src.soil.notes);
      expect(p.growability.homeGarden, p.id).toBe(src.growability.homeGarden);
      expect(p.liveSignals?.sources, p.id).toEqual(src.liveSignals?.sources);
      if (p.soil.notes) soilNotes++;
      if (p.liveSignals?.sources?.length) sources++;
    }
    expect(riskNotes).toBeGreaterThan(250);
    expect(soilNotes).toBeGreaterThan(50);
    expect(sources).toBeGreaterThan(50);
  });

  it("the build-time source count is the list's length and the livability score's count", async () => {
    const { countLivedSourceEvidence } = await import("../lived-sources");
    PLACES.forEach((p, i) => {
      const sources = PLACES_FULL[i]!.liveSignals?.sources;
      if (!sources) return;
      expect(p.livedSourceCount, p.id).toBe(sources.length);
      expect(countLivedSourceEvidence(sources), p.id).toBe(sources.length);
    });
  });

  it("merging notes keeps a projected copy's risk levels and the Census housing figures", () => {
    const base = PLACES.find(p => p.id === "sequim-wa")!;
    const projected = { ...base, risks: { ...base.risks, extremeHeat: { ...base.risks.extremeHeat, level: "high" as const } } };
    const merged = withProfileExtras(projected);
    expect(merged.risks.extremeHeat.level).toBe("high");
    expect(merged.risks.extremeHeat.note).toBeTruthy();
    const us = PLACES.find(p => p.liveSignals?.housingBasis === "census-acs")!;
    const usMerged = withProfileExtras(us);
    expect(usMerged.liveSignals?.medianHomeValueUsd).toBe(us.liveSignals?.medianHomeValueUsd);
    expect(usMerged.liveSignals?.sources?.length).toBe(us.livedSourceCount);
  });
});

describe("settlement, activity and contrast notes load with the profile (round 19)", () => {
  it("atlas places keep the lists without their notes; the full list carries the corpus files' notes", () => {
    let settlementNotes = 0, activityNotes = 0, contrastNotes = 0;
    PLACES.forEach((p, i) => {
      const full = PLACES_FULL[i]!;
      const src = JSON.parse(readFileSync(`data/corpus/places/${p.id}.json`, "utf8")).place;
      expect(p.settlementsWithinZone?.length, p.id).toBe(src.settlementsWithinZone?.length);
      expect(p.thingsToDo?.length, p.id).toBe(src.thingsToDo?.length);
      expect(p.nearbyContrasts?.length, p.id).toBe(src.nearbyContrasts?.length);
      for (const s of p.settlementsWithinZone ?? []) expect([s.note, s.population], p.id).toEqual([undefined, undefined]);
      for (const a of p.thingsToDo ?? []) expect([a.note, a.season], p.id).toEqual([undefined, undefined]);
      for (const c of p.nearbyContrasts ?? []) expect(c.note, p.id).toBe("");
      expect(full.settlementsWithinZone, p.id).toEqual(src.settlementsWithinZone);
      expect(full.thingsToDo, p.id).toEqual(src.thingsToDo);
      expect(full.nearbyContrasts, p.id).toEqual(src.nearbyContrasts);
      settlementNotes += (src.settlementsWithinZone ?? []).filter((s: { note?: string }) => s.note).length;
      activityNotes += (src.thingsToDo ?? []).filter((a: { note?: string }) => a.note).length;
      contrastNotes += (src.nearbyContrasts ?? []).filter((c: { note?: string }) => c.note).length;
    });
    expect(settlementNotes).toBeGreaterThan(200);
    expect(activityNotes).toBeGreaterThan(200);
    expect(contrastNotes).toBeGreaterThan(200);
  });

  it("the Explorer's scout brief is the same once the leader's notes have arrived", async () => {
    const { buildExplorerScoutBrief } = await import("../explorer-scout-brief");
    for (const profile of ALL_RANKING_PROFILES.slice(0, 6)) {
      const ranked = rankPlaces(profile, [...PLACES], NOW);
      // App passes the leader with its notes once they have arrived.
      const a = buildExplorerScoutBrief(ranked, profile, {}, "now", withProfileExtras(ranked[0]!.place));
      const b = buildExplorerScoutBrief(rankPlaces(profile, [...PLACES_FULL], NOW), profile);
      expect(values(a?.fieldCheck), profile).toEqual(values(b?.fieldCheck));
    }
  });

  it("search finds a place by words only its notes use, once its profile file has arrived", () => {
    const withNote = PLACES_FULL.find(p => (p.thingsToDo ?? []).some(a => (a.note ?? "").length > 40))!;
    const word = (withNote.thingsToDo ?? []).map(a => a.note ?? "").join(" ").split(/\s+/)
      // A distinctive one: a word many places use ("lighthouse") is dropped from long text by design.
      .find(w => w.length > 9 && /^[a-z]+$/i.test(w) && searchPlaces(PLACES_FULL, w).rankByPlace.has(withNote))!;
    const a = [...searchPlaces(PLACES, word).rankByPlace].map(([p, r]) => [p.id, r]);
    const b = [...searchPlaces(PLACES_FULL, word).rankByPlace].map(([p, r]) => [p.id, r]);
    expect(b.map(([id]) => id), word).toContain(withNote.id);
    expect(a, word).toEqual(b);
  });
});

describe("growing lists and the orchard note load with the profile (round 24)", () => {
  it("atlas places carry only the build-time clues; the full list carries the corpus files' lists and no clues", async () => {
    const { growabilityCluesFrom } = await import("../growability-clues");
    let foodClues = 0, vibeClues = 0;
    PLACES.forEach((p, i) => {
      const full = PLACES_FULL[i]!;
      const src = JSON.parse(readFileSync(`data/corpus/places/${p.id}.json`, "utf8")).place;
      expect(p.growability.growsWell, p.id).toBeUndefined();
      expect(p.growability.tricky, p.id).toBeUndefined();
      expect(p.growability.orchard, p.id).toBeUndefined();
      expect(p.growability.clues, p.id).toEqual(growabilityCluesFrom(src.growability));
      expect(full.growability.growsWell, p.id).toEqual(src.growability.growsWell);
      expect(full.growability.tricky, p.id).toEqual(src.growability.tricky);
      expect(full.growability.orchard, p.id).toBe(src.growability.orchard);
      expect(full.growability.clues, p.id).toBeUndefined();
      expect(withProfileExtras(p).growability, p.id).toEqual(full.growability);
      if (p.growability.clues?.food) foodClues++;
      if (p.growability.clues?.vibeFood) vibeClues++;
    });
    // Both clues are live for a real share of the atlas, so the identity checks below exercise them.
    expect(foodClues).toBeGreaterThan(50);
    expect(vibeClues).toBeGreaterThan(20);
  });

  it("practical activities and the trip vibe are the same from the clues as from the lists", async () => {
    const { buildPracticalActivities } = await import("../practical-read");
    PLACES.forEach((p, i) => {
      const full = PLACES_FULL[i]!;
      expect(buildPracticalActivities(p).map(a => a.label), p.id).toEqual(buildPracticalActivities(full).map(a => a.label));
      expect(getClimateTourismProfile(p).vibe.label, p.id).toBe(getClimateTourismProfile(full).vibe.label);
    });
  });
});

describe("the long texts load with the profile (round 31)", () => {
  it("atlas places carry only the build-time clues; the merged place carries the corpus files' texts and no clues", async () => {
    const { fitQuotesLivedNote, placeTextClues, placeTextCluesFrom } = await import("../place-text-clues");
    const live = { city: 0, vibeFood: 0, water: 0, noteKept: 0, noteMoved: 0 };
    PLACES.forEach((p, i) => {
      const full = PLACES_FULL[i]!;
      const src = JSON.parse(readFileSync(`data/corpus/places/${p.id}.json`, "utf8")).place;
      expect(p.summaryImmersive, p.id).toBeUndefined();
      expect(p.whyDistinct, p.id).toBeUndefined();
      expect(p.reliefContext, p.id).toBeUndefined();
      expect(p.textClues, p.id).toEqual(placeTextCluesFrom(src));
      expect(placeTextClues(p), p.id).toEqual(placeTextClues(full));
      for (const place of [full, withProfileExtras(p)]) {
        expect(place.summaryImmersive, p.id).toBe(src.summaryImmersive);
        expect(place.whyDistinct, p.id).toBe(src.whyDistinct);
        expect(place.reliefContext, p.id).toBe(src.reliefContext);
        expect(place.liveSignals?.note, p.id).toBe(src.liveSignals?.note);
        expect(place.textClues, p.id).toBeUndefined();
      }
      // The housing note stays in first load exactly where a card's fit caution can quote it.
      const ls = p.liveSignals;
      if (src.liveSignals?.note !== undefined) {
        const quoted = fitQuotesLivedNote(ls?.housingPressureIndex, ls?.accessRemotenessIndex);
        expect(ls?.note, p.id).toBe(quoted ? src.liveSignals.note : undefined);
        live[quoted ? "noteKept" : "noteMoved"]++;
      }
      for (const flag of ["city", "vibeFood", "water"] as const) if (p.textClues?.[flag]) live[flag]++;
    });
    // Every clue is live for a real share of the atlas, so the identity checks in this file exercise them.
    for (const [flag, n] of Object.entries(live)) expect(n, flag).toBeGreaterThan(15);
  });

  it("projected 2050 places score the same from the clues as from the texts", async () => {
    const { projectPlace } = await import("../climate-projection");
    PLACES.forEach((p, i) => {
      const a = projectPlace(p, "ssp585"), b = projectPlace(PLACES_FULL[i]!, "ssp585");
      expect(values(scorePlaceFeel(a)), p.id).toEqual(values(scorePlaceFeel(b)));
      expect(values(assessLiveFit(a)), p.id).toEqual(values(assessLiveFit(b)));
      expect(getClimateTourismProfile(a).scores, p.id).toEqual(getClimateTourismProfile(b).scores);
    });
  });

  it("the climate story is the short summary first, says how much is to come, and is whole once merged", async () => {
    const { climateStoryOf, climateStoryPendingLength } = await import("../climate-tourism");
    const overHalfALine: string[] = [];
    PLACES.forEach((p, i) => {
      const full = climateStoryOf(PLACES_FULL[i]!);
      const first = climateStoryOf(p);
      expect(first, p.id).toBe(p.summaryShort);
      expect(climateStoryOf(withProfileExtras(p)), p.id).toBe(full);
      // The cut backs off to a word that is not a figure, its unit or a joining word: under one line (about 42 characters on a phone).
      const off = Math.abs(first.length + climateStoryPendingLength(p) - full.length);
      expect(off, p.id).toBeLessThanOrEqual(42);
      if (off > 24) overHalfALine.push(p.id);
      expect(climateStoryPendingLength(PLACES_FULL[i]!), p.id).toBe(0);
    });
    expect(overHalfALine.length, overHalfALine.join(", ")).toBeLessThanOrEqual(4);
  });

  it("search keeps the tiers: why-distinct words in the headline, the immersive summary in its own tier", () => {
    PLACES.forEach((p, i) => {
      const full = PLACES_FULL[i]!;
      const fields = getPlaceSearchFields(p);
      expect(fields.headline, p.id).toContain(normalizeSearchText(full.whyDistinct!));
      expect(fields.summary, p.id).toBe(normalizeSearchText(full.summaryImmersive!));
      expect(fields.prose.startsWith(normalizeSearchText(full.reliefContext!)), p.id).toBe(true);
    });
  });
});
