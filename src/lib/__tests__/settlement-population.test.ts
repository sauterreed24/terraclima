import { describe, expect, it } from "vitest";
import { PLACES_BY_ID } from "../../data/places";
import { mainTownPopulationOf, parsePopulation } from "../settlement-population";

describe("settlement population", () => {
  it("reads the first figure of a population note", () => {
    expect(parsePopulation("120,500 (2020)")).toBe(120_500);
    expect(parsePopulation("about 1.14 million (2020)")).toBe(1_140_000);
    expect(parsePopulation("223,876 city; 910,608 municipality (2020)")).toBe(223_876);
    expect(parsePopulation("No year-round residents")).toBeNull();
    expect(parsePopulation(undefined)).toBeNull();
  });

  it("takes the town the place is named after, not the city next door", () => {
    const zone = [{ name: "Council Bluffs", population: "62,799 (2020)" }, { name: "Loess", population: "120 (2020)" }];
    expect(mainTownPopulationOf("Loess Hills", zone)).toBe(120);
    expect(mainTownPopulationOf("Driftless", zone)).toBeNull();
    expect(mainTownPopulationOf("Querétaro", [{ name: "Santiago de Queretaro", population: "794,789 (2020)" }])).toBe(794_789);
  });

  it("puts the figure on the atlas record", () => {
    expect(PLACES_BY_ID["monterrey-mx"]!.mainTownPopulation).toBe(1_140_000);
    expect(PLACES_BY_ID["loess-hills-ia"]!.mainTownPopulation).toBeUndefined();
  });
});
