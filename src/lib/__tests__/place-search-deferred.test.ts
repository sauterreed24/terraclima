import { describe, expect, it } from "vitest";
import { PLACES_FULL } from "../../data/places.full";
import { PLACES, PLACES_BY_ID, getPlaceSearchFields } from "../../data/places";
import { cropWordsOf } from "../../data/profile-extras/crop-words";
import { orderBySearchMatch } from "../scoring";
import { SEARCH_TIER, searchPlaces, searchTierOfRank, suggestPlaceSearches } from "../place-search";

const ids = (q: string) => {
  const { rankByPlace } = searchPlaces(PLACES, q);
  return orderBySearchMatch(PLACES.filter(p => rankByPlace.has(p)).map(place => ({ place })), PLACES, q).map(r => r.place.id);
};
const regions = (q: string) => new Set(ids(q).map(id => PLACES_BY_ID[id]!.region));

describe("crops", () => {
  it.each(["olive", "avocado", "peaches", "cherry", "wine"])("%s finds every place that lists it, ahead of mere mentions", crop => {
    const found = searchPlaces(PLACES, crop).rankByPlace;
    const growers = PLACES_FULL.filter(p => cropWordsOf(p.growability.growsWell).includes(crop));
    expect(growers.length).toBeGreaterThan(5);
    for (const p of growers) expect(searchTierOfRank(found.get(PLACES_BY_ID[p.id]!) ?? 9900), p.id).toBeLessThanOrEqual(SEARCH_TIER.headline);
  });

  it("does not take the crop for the start or middle of a name", () => {
    expect(ids("olive")).not.toContain("south-bend-in"); // Oliver Mansion
    expect(ids("wine")).not.toContain("wilmington-de"); // Brandywine
    expect(ids("peach")[0]).toBe("palisade-co");
  });

  it("keeps a half-typed town the crop word begins, behind every grower", () => {
    // Cornwall, beside Charlottetown.
    expect(ids("corn")).toContain("charlottetown-pei");
    expect(ids("corn")[0]).toBe("des-moines-ia");
    const rank = searchPlaces(PLACES, "corn").rankByPlace.get(PLACES_BY_ID["charlottetown-pei"]!)!;
    expect(searchTierOfRank(rank)).toBeGreaterThanOrEqual(SEARCH_TIER.summary);
  });

  it("reads the crop, not the comparison beside it", () => {
    expect(cropWordsOf(["Wine grapes"])).toEqual(expect.arrayContaining(["wine", "grape", "grapes"]));
    expect(cropWordsOf(["Pears, which bloom before apples", "Sweet cherries"])).toEqual(["pear", "pears", "cherry", "cherries"]);
    expect(cropWordsOf(["Hardy natives", "Cool-season vegetables"])).toEqual([]);
  });
});

describe("hardiness zones", () => {
  it.each([["zone 9", /9/], ["zone 9b", /9b/], ["USDA hardiness zone 5a", /5a/], ["zone 11a", /11(?!b)/]])("%s", (query, zone) => {
    const found = ids(query as string);
    expect(found.length).toBeGreaterThan(0);
    for (const id of found) expect(PLACES_BY_ID[id]!.climate.hardinessZone, id).toMatch(zone as RegExp);
    expect(suggestPlaceSearches(query as string)).toEqual([]);
  });

  it("combines with other words", () => {
    expect(PLACES_BY_ID[ids("zone 6 colorado")[0]!]!.region).toBe("Colorado");
    expect(ids("zone 99")).toEqual([]);
  });
});

describe("names people slip on", () => {
  it("ashville means Asheville, though Nashville contains it", () => {
    expect(searchPlaces(PLACES, "ashville").mode).toBe("fuzzy");
    expect(ids("ashville").slice(0, 2)).toEqual(["asheville-nc", "brown-county-in"]);
    expect(ids("ashvile")[0]).toBe("asheville-nc");
    expect(ids("nashville")[0]).toBe("brown-county-in");
    expect(ids("like asheville")[0]).toBe("asheville-nc");
  });

  it("keeps a real mid-name search", () => {
    const place = PLACES.find(p => p.id === "grand-marais-mn")!;
    expect(getPlaceSearchFields(place).name).toContain("superior");
    expect(searchPlaces(PLACES, "perior").mode).toBe("exact");
    expect(searchPlaces(PLACES, "perior").rankByPlace.has(place)).toBe(true);
  });

  it("does not offer look-alikes for a sentence", () => {
    expect(suggestPlaceSearches("near the ocean cheap").map(s => s.text)).not.toContain("Chiapas");
    expect(suggestPlaceSearches("good for arthritis")).toEqual([]);
  });
});

describe("French and Spanish names of provinces and countries", () => {
  it.each([
    ["Colombie-Britannique", "British Columbia"], ["Nouvelle-Écosse", "Nova Scotia"], ["Terre-Neuve", "Newfoundland and Labrador"],
    ["Île-du-Prince-Édouard", "Prince Edward Island"], ["Nouveau-Brunswick", "New Brunswick"],
    ["Territoires du Nord-Ouest", "Northwest Territories"],
  ])("%s", (query, region) => {
    expect([...regions(query)]).toEqual([region]);
    expect(ids(query).length).toBe(PLACES.filter(p => p.region === region).length);
  });

  it("countries, and the capital's nearest places", () => {
    const only = (q: string) => [...new Set(ids(q).map(id => PLACES_BY_ID[id]!.country))];
    expect(only("Mexique")).toEqual(["Mexico"]);
    for (const q of ["Estados Unidos", "États-Unis", "EE. UU."]) expect(only(q)[0]).toBe("USA");
    for (const q of ["Ciudad de México", "CDMX", "Mexico City"]) expect(ids(q).slice(0, 2).sort()).toEqual(["cuernavaca-mx", "toluca-mx"]);
  });
});
