import { describe, expect, it } from "vitest";
import { PLACES } from "../../data/places";
import { PLACES_FULL } from "../../data/places.full";
import { searchPlaces } from "../place-search";
import { britishSpellings } from "../research/contracts";
import { americanSpelling, americanStart } from "../us-spelling";

describe("britishSpellings", () => {
  it("finds British spellings in the atlas's own words", () => {
    expect(britishSpellings("A grey harbour, a remodelled theatre and an organised programme."))
      .toEqual(["grey", "harbour", "remodelled", "theatre", "organised", "programme"]);
    expect(britishSpellings("Po‘alima kept sheep by the harbour, the town’s first")).toEqual(["harbour"]);
  });
  it("leaves names, quotations and American words alone", () => {
    expect(britishSpellings("Coal Harbour, Centre County, Woodfibre and the Grey Lady")).toEqual([]);
    expect(britishSpellings("The sign says “harbour this way”; see https://example.org/town-centre")).toEqual([]);
    expect(britishSpellings("A gray harbor whose excellent travel, cancellation, levels, exercise and four hours")).toEqual([]);
  });
});

describe("americanSpelling", () => {
  it("covers endings, prefixes and one-off words", () => {
    const pairs: Record<string, string> = {
      snorkelling: "snorkeling", unspoilt: "unspoilt", unrecognised: "unrecognized", favourite: "favorite", centred: "centered",
      catalogued: "cataloged", understorey: "understory", storeys: "stories", judgements: "judgments", enrols: "enrolls",
      analysed: "analyzed", subsidised: "subsidized", odour: "odor", aluminium: "aluminum", ageing: "aging", sulphate: "sulfate",
    };
    for (const [british, us] of Object.entries(pairs)) expect(americanSpelling(british) ?? british).toBe(us);
  });
  it("leaves words alone that only look British", () => {
    for (const word of "programmed programmer labellum boise promise premise exercise tourism four hour tour pour contour glamour surprise advertise revise rolling falling called filled story tire practice acre ochre genre massacre controlled excellent".split(" ")) {
      expect(americanSpelling(word), word).toBeNull();
    }
  });
  it("carries on from a British word typed in part, once the spellings have parted", () => {
    expect(["theatr", "sulph", "labou", "organis"].map(americanStart)).toEqual([expect.stringMatching(/^theat/), "sulf", "labo", "organiz"]);
    for (const typed of ["thea", "sul", "organi", "color", "moun"]) expect(americanStart(typed), typed).toBeNull();
  });
});

describe("search in either spelling", () => {
  const ids = (query: string) => [...searchPlaces(PLACES, query).rankByPlace.keys()].map(p => p.id).sort();
  it("finds the same places, and never stops finding them part way through the word", () => {
    for (const [british, us] of [["organised", "organized"], ["amphitheatre", "amphitheater"], ["defence", "defense"], ["storeys", "stories"], ["harbour", "harbor"], ["travelling", "traveling"]]) {
      expect(ids(british!), british).toEqual(ids(us!));
    }
    // Inside a phrase too, quoted or not.
    const phrase = (query: string) => [...searchPlaces(PLACES_FULL, query).rankByPlace].map(([p, rank]) => `${p.id} ${rank}`).sort();
    expect(phrase('"organize summer"')).not.toHaveLength(0);
    expect(phrase('"organise summer"')).toEqual(phrase('"organize summer"'));
    expect(phrase("organise summer")).toEqual(phrase("organize summer"));
    for (const word of ["theatre", "harbour", "neighbour", "colour"]) {
      for (let length = 3; length <= word.length; length++) expect(ids(word.slice(0, length)).length, word.slice(0, length)).toBeGreaterThan(0);
    }
  });
});
