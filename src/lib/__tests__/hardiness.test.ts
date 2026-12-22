import { describe, expect, it } from "vitest";
import { PLACES_BY_ID } from "../../data/places";
import { hardinessZoneLabel } from "../hardiness";

describe("hardinessZoneLabel", () => {
  it("names Canada’s own scale and leaves US zones as they are", () => {
    expect(hardinessZoneLabel(PLACES_BY_ID["tofino-bc"]!)).toMatch(/^\d+[ab] \(Canadian scale\)$/);
    expect(hardinessZoneLabel(PLACES_BY_ID["duluth-mn"]!)).toMatch(/^\d+[ab]$/);
  });
  it("says when there is no zone", () => {
    const { country } = PLACES_BY_ID["duluth-mn"]!;
    expect(hardinessZoneLabel({ country, climate: {}, growability: {} } as never, "no data")).toBe("no data");
  });
});
