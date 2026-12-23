import { describe, expect, it } from "vitest";
import { tapRadii } from "../atlas-map-tap-area";

const mark = (id: string, x: number, y: number, r: number, want: number) => ({ id, x, y, r, want });

describe("tapRadii", () => {
  it("gives a mark on its own the full tap area", () => {
    expect(tapRadii([mark("a", 0, 0, 6, 22), mark("b", 200, 0, 14, 30)])).toEqual(new Map([["a", 22], ["b", 30]]));
  });

  it("never reaches over a neighbour that is drawn beside it", () => {
    // A group of 3 beside a group of 24: a click on the 24 used to open the 3.
    const marks = [mark("small", 0, 0, 11, 30), mark("large", 28, 0, 16, 30)];
    const radii = tapRadii(marks);
    expect(radii.get("small")! + marks[1]!.r).toBeLessThanOrEqual(29);
    expect(radii.get("small")).toBeGreaterThanOrEqual(11);
    expect(radii.get("large")).toBeGreaterThanOrEqual(16);
  });

  it("keeps at least the drawn size when two marks touch", () => {
    expect(tapRadii([mark("a", 0, 0, 10, 22), mark("b", 12, 0, 10, 22)])).toEqual(new Map([["a", 10], ["b", 10]]));
  });
});
