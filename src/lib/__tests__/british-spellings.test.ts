import { describe, expect, it } from "vitest";
import { britishSpellings } from "../research/contracts";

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
