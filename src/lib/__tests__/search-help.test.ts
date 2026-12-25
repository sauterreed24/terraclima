import { describe, expect, it } from "vitest";
import { PLACES, PLACES_BY_ID } from "../../data/places";
import { MISSING_CITIES } from "../missing-cities";
import { LIVE_FIT_PRESETS, LIVE_FIT_SUMMER_CAPS_C, LIVE_FIT_WINTER_FLOORS_C } from "../live-fit";
import { PRESET_LABELS, englishFor, likenessPlace, missingCitiesFor, nearestPlaces, searchWish, standInFor } from "../search-help";

const cities = (q: string) => missingCitiesFor(q).map(c => `${c.name}, ${c.region}`);

describe("cities the atlas lacks", () => {
  it("every row has real coordinates, a stand-in that exists and a name the atlas does not use", () => {
    expect(MISSING_CITIES.length).toBeGreaterThan(80);
    for (const city of MISSING_CITIES) {
      expect(city.lat, city.name).toBeGreaterThan(14);
      expect(city.lat, city.name).toBeLessThan(60);
      expect(city.lon, city.name).toBeGreaterThan(-125);
      expect(city.lon, city.name).toBeLessThan(-60);
      if (city.standInId) expect(PLACES_BY_ID[city.standInId], city.name).toBeDefined();
      // Another state's place may share the name (Madison), never the same state's.
      expect(PLACES.some(p => p.region === city.region && p.name.split(" (")[0] === city.name), city.name).toBe(false);
      expect(nearestPlaces(city, 1)[0]!.miles, city.name).toBeLessThan(250);
    }
  });

  it.each([
    ["phoenix", ["Phoenix, Arizona"]],
    ["Phoenix, AZ", ["Phoenix, Arizona"]],
    ["phoenix oregon", []],
    ["pheonix", ["Phoenix, Arizona"]],
    ["san deigo", ["San Diego, California"]],
    ["portland", ["Portland, Oregon", "Portland, Maine"]],
    ["portland maine", ["Portland, Maine"]],
    ["CDMX", ["Mexico City, Mexico"]],
    ["montreal", ["Montréal, Quebec"]],
    // The atlas has these.
    ["madison", []],
    ["madison wi", ["Madison, Wisconsin"]],
    ["new york", []],
    ["tuscon", []],
    ["sedonna", []],
    ["houghton", []],
    ["monterey", []],
    ["quebec", []],
  ])("%s", (query, expected) => expect(cities(query as string)).toEqual(expected));

  it("home stand-ins follow climate, not just distance", () => {
    const standIn = (q: string) => standInFor(missingCitiesFor(q)[0]!).id;
    expect(standIn("phoenix")).toBe("tucson-az");
    expect(standIn("las vegas")).not.toBe("mount-charleston-nv");
    expect(standIn("denver")).toBe("boulder-co");
    // No summit or ski town stands in for a city.
    for (const city of MISSING_CITIES) {
      expect(["mount-washington-nh", "mount-magazine-ar", "mount-charleston-nv", "alta-ut", "paradise-wa", "cloudcroft-nm", "big-meadows-va"], city.name)
        .not.toContain(standInFor(city).id);
    }
  });
});

const WARM = { minWinterLowC: 0 } as const;
const COOL = { maxSummerHighC: 26 } as const;
describe("wishes", () => {
  it.each([
    ["no snow", [], WARM, ""],
    ["warm in winter", [], WARM, ""],
    ["warm winters not humid", ["dry-air"], WARM, ""],
    ["not too hot", [], COOL, ""],
    ["cool summers oregon", [], COOL, "oregon"],
    ["sunny", ["sunny-winters"], {}, ""],
    ["near the ocean cheap", ["coastal-buffer"], { maxHousingPressure: 35 }, ""],
    ["quiet small town in oregon", ["quiet-small-town"], {}, "oregon"],
    ["no humidity", ["dry-air"], {}, ""],
    ["warm all year", [], WARM, ""],
    ["hot summers", [], {}, ""],
    ["no wildfire smoke", ["low-fire-smoke"], {}, ""],
    ["less humid", ["dry-air"], {}, ""],
    ["somewhere dry with no snow", ["dry-air"], WARM, ""],
    ["dry places", ["dry-air"], {}, ""],
    ["dry no snow", ["dry-air"], WARM, ""],
    ["dry not hot", ["dry-air"], COOL, ""],
    ["dry sunny", ["sunny-winters", "dry-air"], {}, ""],
    ["dry cheap", ["dry-air"], { maxHousingPressure: 35 }, ""],
    ["somewhere dry near the ocean", ["dry-air", "coastal-buffer"], {}, ""],
    ["i like warm winters", [], WARM, ""],
    ["not snowy", [], WARM, ""],
    // The opposite of a must-have must not offer it.
    ["not near the ocean", [], {}, ""],
    ["not too dry", [], {}, ""],
    ["not somewhere dry", [], {}, ""],
    ["not hot or dry", [], {}, ""],
    ["not dry or sunny", [], {}, ""],
    // A wish of its own after "and" still counts.
    ["not dry and cool summers", [], COOL, ""],
    ["not dry and no snow", [], WARM, ""],
    ["anywhere but dry", [], {}, ""],
    ["not a small town", [], {}, ""],
    ["no warm winters", [], {}, ""],
  ])("%s", (query, presets, limits, rest) => expect(searchWish(query as string)).toMatchObject({ presets, limits, rest }));

  it.each(["don't want dry places", "avoid dry places", "tired of dry places", "hate dry towns", "don’t like quiet places"])("%s never offers what it turns down", q => {
    expect(searchWish(q)).toMatchObject({ presets: [], limits: {} });
  });

  it("uses only limits the filters and links accept", () => {
    expect(LIVE_FIT_WINTER_FLOORS_C).toContain(WARM.minWinterLowC);
    expect(LIVE_FIT_SUMMER_CAPS_C).toContain(COOL.maxSummerHighC);
  });

  it.each(["no", "nova scotia", "snow", "sunshine coast", "dry tortugas", "cold bay", "asheville", "north", "Carmel-by-the-Sea"])("%s is not a wish", q => {
    expect(searchWish(q)).toBeNull();
  });
});

it("names the must-haves as the filters do", () => {
  expect(PRESET_LABELS).toEqual(Object.fromEntries(LIVE_FIT_PRESETS.map(p => [p.id, p.label])));
});

it("reads the place in a likeness", () => {
  expect(likenessPlace("like asheville")?.id).toBe("asheville-nc");
  expect(likenessPlace("Asheville but drier")?.id).toBe("asheville-nc");
  expect(likenessPlace("places similar to sequim with less rain")?.id).toBe("sequim-wa");
  // Words that only occur in a name.
  for (const q of ["like snow", "like the ocean", "i like the beach", "mountain but warm", "cold but sunny", "like colorado", "like coffee"]) {
    expect(likenessPlace(q), q).toBeNull();
  }
  expect(likenessPlace("asheville")).toBeNull();
});

it("knows a few Spanish and French climate words, and tells montaña from Montana", () => {
  expect(["costa", "nieve", "neige", "niebla", "bosque de niebla", "montaña"].map(englishFor))
    .toEqual(["coast", "snow", "snow", "fog", "cloud forest", "mountain"]);
  expect(["montana", "costa rica", "lagos", "constructor"].map(englishFor)).toEqual(["", "", "", ""]);
});
