import { describe, expect, it } from "vitest";
import { placeMapSecondaryLine, placeMapTitle, truncateMapTitle } from "../atlas-map-label";
import { makePlace } from "./test-fixtures";

describe("placeMapSecondaryLine", () => {
  it("names the state or province, and the country only for Mexico", () => {
    expect(placeMapSecondaryLine(makePlace({ country: "USA", region: " Oregon " }))).toBe("Oregon");
    expect(placeMapSecondaryLine(makePlace({ country: "Canada", region: "Alberta" }))).toBe("Alberta");
    expect(placeMapSecondaryLine(makePlace({ country: "Mexico", region: "Michoacán" }))).toBe("Michoacán, Mexico");
  });

  it("falls back to the country", () => {
    expect(placeMapSecondaryLine(makePlace({ country: "Canada", region: "" }))).toBe("Canada");
  });
});

describe("placeMapTitle", () => {
  it("drops the note in brackets and a trailing district", () => {
    expect(placeMapTitle("Death Valley (Furnace Creek)")).toBe("Death Valley");
    expect(placeMapTitle("Portal & the Chiricahua Sky Island")).toBe("Portal");
  });

  it("keeps short pairs whole and cuts very long names", () => {
    expect(placeMapTitle("Hilo & Puna")).toBe("Hilo & Puna");
    expect(placeMapTitle("San Cristóbal de las Casas y Barrios")).toHaveLength(26);
  });
});

describe("truncateMapTitle", () => {
  it("cuts to the limit with an ellipsis", () => {
    expect(truncateMapTitle("Mountain", 8)).toBe("Mountain");
    expect(truncateMapTitle("Mountain View", 8)).toBe("Mountai…");
    expect(truncateMapTitle("ABC", 0)).toBe("A…");
  });
});
