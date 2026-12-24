import { describe, expect, it } from "vitest";
import { PLACES_FULL } from "../../data/places.full";
import { PLACES, PLACES_BY_ID, getPlaceSearchFields } from "../../data/places";
import { cropWordsOf } from "../../data/profile-extras/crop-words";
import { orderBySearchMatch } from "../scoring";
import { SEARCH_TIER, searchNamesPlace, searchPlaces, searchTierOfRank, suggestPlaceSearches } from "../place-search";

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
    // A variety's nickname and a crop named after another are not that crop.
    expect(cropWordsOf(["Plums such as ‘Methley’, ‘Santa Rosa’ and ‘Satsuma’ (NMSU)"])).toEqual(["plum", "plums"]);
    expect(cropWordsOf(["West Indian (‘summer pear’) avocados"])).not.toContain("pear");
    expect(cropWordsOf(["Cherry tomatoes"])).not.toContain("cherry");
    expect(cropWordsOf(["Sweet cherries (l'Acadie) and wine grapes"])).toEqual(expect.arrayContaining(["cherry", "wine"]));
  });

  it.each([["peach", "peaches"], ["cherry", "cherries"], ["apple", "apples"], ["tomato", "tomatoes"], ["wine", "wines"]])(
    "%s and %s give the same list", (one, many) => expect(ids(many)).toEqual(ids(one)));

  it("olive and olives give the same list, before the towns “olive” begins (Oliver)", () => {
    const many = ids("olives");
    expect(ids("olive").slice(0, many.length)).toEqual(many);
  });
});

describe("hardiness zones", () => {
  it.each([["zone 9", /9/], ["zone 9b", /9b/], ["USDA hardiness zone 5a", /5a/], ["zone 11a", /11(?!b)/]])("%s", (query, zone) => {
    const found = ids(query as string);
    expect(found.length).toBeGreaterThan(0);
    for (const id of found) expect(PLACES_BY_ID[id]!.climate.hardinessZone, id).toMatch(zone as RegExp);
    expect(suggestPlaceSearches(query as string)).toEqual([]);
  });

  it("takes lists, ranges and the zone without the word", () => {
    const zones = (q: string) => [...new Set(ids(q).flatMap(id => PLACES_BY_ID[id]!.climate.hardinessZone.match(/\d+/g)!))];
    expect(zones("zones 8 and 9")).toEqual(expect.arrayContaining(["8", "9"]));
    expect(ids("zones 8 and 9").length).toBeGreaterThan(ids("zone 9").length);
    expect(ids("zone 9a/9b").sort()).toEqual(ids("zone 9").sort());
    expect(ids("zone 8-10").length).toBeGreaterThan(ids("zones 8 and 10").length);
    for (const q of ["9b", "usda 9b", "hardiness 9b"]) expect(ids(q), q).toEqual(ids("zone 9b"));
    expect(PLACES_BY_ID[ids("zone 9 or 10 california")[0]!]!.region).toBe("California");
  });

  it("combines with other words", () => {
    expect(PLACES_BY_ID[ids("zone 6 colorado")[0]!]!.region).toBe("Colorado");
    expect(ids("zone 99")).toEqual([]);
  });

  it("a named scale keeps to the places that use it", () => {
    const canadian = (q: string) => ids(q).map(id => PLACES_BY_ID[id]!.country === "Canada");
    for (const zone of ["5", "6-8"]) {
      const all = ids(`zone ${zone}`);
      const usda = ids(`usda zone ${zone}`);
      const canada = ids(`canadian zone ${zone}`);
      expect(usda.length).toBeGreaterThan(0);
      expect(canada.length).toBeGreaterThan(0);
      expect(canadian(`usda zone ${zone}`)).not.toContain(true);
      expect(canadian(`canadian zone ${zone}`)).not.toContain(false);
      expect([...usda, ...canada].sort()).toEqual([...all].sort());
      expect(ids(`zone ${zone} usda`)).toEqual(usda);
      expect(ids(`usda or canadian zone ${zone}`)).toEqual(all);
    }
    for (const q of ["canadian 5b", "5b canadian", "5b (Canadian scale)"]) expect(ids(q), q).toEqual(ids("canadian zone 5b"));
    expect(ids("5b usda")).toEqual(ids("usda zone 5b"));
    expect(new Set(ids("canadian zone 1-9 ontario").map(id => PLACES_BY_ID[id]!.region))).toEqual(new Set(["Ontario"]));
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
    // The whole province first; a neighbour whose text names it (Banff and British Columbia) may follow.
    const inside = PLACES.filter(p => p.region === region).length;
    expect(new Set(ids(query).slice(0, inside).map(id => PLACES_BY_ID[id]!.region))).toEqual(new Set([region]));
    expect(PLACES.filter(p => p.region === region && !ids(query).includes(p.id))).toEqual([]);
  });

  it("countries, and the capital's nearest places", () => {
    const only = (q: string) => [...new Set(ids(q).map(id => PLACES_BY_ID[id]!.country))];
    expect(only("Mexique")).toEqual(["Mexico"]);
    for (const q of ["Estados Unidos", "États-Unis", "EE. UU."]) expect(only(q)[0]).toBe("USA");
    for (const q of ["Ciudad de México", "CDMX", "Mexico City"]) expect(ids(q).slice(0, 2).sort()).toEqual(["cuernavaca-mx", "toluca-mx"]);
  });
});

describe("words that name the place Enter may open", () => {
  const opens = (q: string) => {
    const found = ids(q);
    return found.length > 0 && searchNamesPlace(q, PLACES_BY_ID[found[0]!]!, found.length === 1) ? found[0] : null;
  };

  // In quarters: every place in one test ran close to the time limit on a busy machine.
  it.each([0, 1, 2, 3])("every place opens by its full name and by name and region, unless another shares the name (part %i of 0–3)", part => {
    for (const p of PLACES.filter((_, i) => i % 4 === part)) {
      const f = getPlaceSearchFields(p);
      const alone = PLACES.filter(o => getPlaceSearchFields(o).nameCore === f.nameCore).length === 1;
      if (!alone) continue;
      expect(opens(p.name), p.name).toBe(p.id);
      expect(opens(`${f.nameCore.trim()} ${p.region}`), p.name).toBe(p.id);
    }
  });

  it.each([
    ["asheville nc", "asheville-nc"], ["ashvile", "asheville-nc"], ["sedonna", "sedona-az"], ["sequ", "sequim-wa"],
    ["Durango, CO", "durango-co"], ["jacksonville", "medford-or"],
  ])("%s opens", (q, id) => expect(opens(q)).toBe(id));

  // A kind of place, a region however spelled, a shared name, or a city that is only part of a name.
  it.each([
    "mountain", "beach", "desert", "ocean", "lake", "coast", "snow", "coffee", "san", "colorado", "colarado", "californa",
    "oregan", "pennsilvania", "pheonix", "durango", "grand marais", "nashville", "sacramento", "richmond", "zone 9", "humdi",
  ])("%s goes to the list", q => expect(opens(q)).toBeNull());
});

describe("towns inside a zone", () => {
  it.each([
    // A whole town name and its state.
    ["Shelter Valley CA", "borrego-springs-ca"], ["North East PA", "erie-pa"], ["mountain city ga", "clayton-ga"],
    ["valley head al", "mentone-al"], ["Alley Spring MO", "eminence-mo"], ["rock island washington", "wenatchee-wa"],
    ["madison ohio", "geneva-on-the-lake-oh"], ["bend or", "bend-or"], ["seaside ca", "monterey-ca"],
    // The place's own name before a town of that name next door, and before another state's.
    ["Marfa TX", "marfa-tx"], ["Crested Butte Colorado", "crested-butte-co"], ["Grand Marais MI", "grand-marais-mi"], ["boulder c", "boulder-co"],
    // The last town in its list.
    ["plain wa", "leavenworth-wa"], ["Sandy", "alta-ut"], ["Albion", "mendocino-ca"],
    // A town's whole name before part of another place's.
    ["Townsend", "gatlinburg-tn"], ["Fern Valley", "idyllwild-ca"], ["The Dalles", "hood-river-gorge"], ["victor", "driggs-id"],
    ["san miguel", "san-miguel-de-allende-mx"],
    // The last word still being typed.
    ["suttons b", "traverse-city-mi"], ["suttons ba", "traverse-city-mi"], ["sister ba", "door-county-wi"], ["auke ba", "juneau-ak"],
    ["sturgeon ba", "door-county-wi"], ["egg ha", "door-county-wi"],
    ["Mount Desert Island", "bar-harbor-me"], ["acadia", "bar-harbor-me"],
  ])("%s leads to %s", (q, id) => expect(ids(q)[0]).toBe(id));

  it("a word that mostly describes places stays a description", () => {
    expect(ids("beach")[0]).not.toBe("medora-nd");
    expect(ids("plain")[0]).not.toBe("leavenworth-wa");
    // Mount Desert Island is no desert.
    expect(ids("desert").indexOf("bar-harbor-me")).toBeGreaterThan(20);
    expect(regions("washington").has("Washington")).toBe(true);
    expect(ids("washington").indexOf("st-george-ut")).toBeGreaterThan(ids("washington").indexOf("leavenworth-wa"));
  });

  it("a town with its state finds the places in that state that have it", () => {
    const missed: string[] = [];
    // One town in three keeps this quick.
    const towns = PLACES.flatMap(p => (p.settlementsWithinZone ?? []).map(({ name }) => ({ name, region: p.region }))).filter((_, i) => i % 3 === 0);
    for (const { name, region } of towns) {
      const { rankByPlace } = searchPlaces(PLACES, `${name} ${region}`);
      const best = Math.min(...rankByPlace.values());
      const top = PLACES.filter(p => rankByPlace.get(p) === best);
      if (!top.length || !top.every(p => p.region === region && p.settlementsWithinZone?.some(s => s.name === name))) missed.push(`${name} ${region}`);
    }
    expect(missed).toEqual([]);
  });
});

describe("a town, a state and a country", () => {
  it("a country after a common word does not make it a town", () => {
    expect(ids("beach usa")[0]).toBe("cannon-beach-or");
    expect(ids("washington usa").slice(0, 4)).not.toContain("st-george-ut");
  });
  it.each([["everglades city usa", "naples-fl"], ["gold beach usa", "brookings-or"], ["mount desert usa", "bar-harbor-me"],
    ["lake country canada", "kelowna-bc"], ["columbia c", "columbia-sc"], ["washington usa", "washington-dc"]])("%s finds %s", (query, id) => expect(ids(query)[0]).toBe(id));
  it("the name in brackets is a name too", () => {
    expect(ids("lookout mountain")[0]).toBe("mentone-al");
    expect(ids("san luis")[0]).toBe("alamosa-co");
  });
  it.each([["ithaca new y", "ithaca-ny"], ["pigeon forge te", "gatlinburg-tn"], ["kelowna british co", "kelowna-bc"]])(
    "%s, half typed, finds %s", (query, id) => expect(ids(query)[0]).toBe(id));
});
