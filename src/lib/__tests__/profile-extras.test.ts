import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLACES, getPlaceSearchFields } from "../../data/places";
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
    for (const [query, id] of [["jacarandas", "cuernavaca-mx"], ["lavender light", "sequim-wa"]] as const) {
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
    PLACES.forEach((p, i) => expect(values(withProfileExtras(p)), p.id).toEqual(values(PLACES_FULL[i])));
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
      expect(p.liveSignals?.sourceCount, p.id).toBe(sources.length);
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
    expect(usMerged.liveSignals?.sources?.length).toBe(us.liveSignals?.sourceCount);
  });
});
