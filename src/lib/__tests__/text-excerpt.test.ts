import { describe, expect, it } from "vitest";
import { PLACES_FULL } from "../../data/places.full";
import { buildPracticalReadCards } from "../practical-read";
import { excerpt } from "../text-excerpt";
import { localizeProse } from "../units";

describe("excerpt", () => {
  it("never cuts a figure from its unit", () => {
    const text = "The airport recorded 137 mm in 2001, against a 1991–2020 normal of about 336 mm of rain and snow";
    for (let max = 40; max < text.length; max += 1) {
      const cut = excerpt(text, max);
      if (cut.endsWith("...")) expect(cut, String(max)).not.toMatch(/\d\S*\.\.\.$/);
      expect(localizeProse(cut, "F"), String(max)).not.toMatch(/ft|\d m\b/);
    }
  });
  it("ends on a whole sentence when that fills most of the room", () => {
    expect(excerpt("Winters are long and cold here. Summers are short and mild.", 45)).toBe("Winters are long and cold here.");
  });
});

it("degree days in the practical notes are converted once, at every place", () => {
  for (const place of PLACES_FULL) {
    const text = buildPracticalReadCards(place).flatMap(c => Object.values(c)).flat().join(" ");
    const own = /[\d,]+ growing degree days \(base 50°F\)/.exec(text)?.[0];
    if (own) expect(localizeProse(text, "F"), place.id).toContain(own);
  }
});

it("does not end on a measure whose reference was cut off", () => {
  const text = "The Chiricahuas stand high above the valleys, and Chiricahua Peak rises about 1,520 m above the village.";
  for (let max = text.indexOf("1,520"); max < text.indexOf("village"); max++) {
    expect(excerpt(text, max, "...", true), String(max)).toMatch(/ Chiricahua Peak rises\.\.\.$/);
  }
});
