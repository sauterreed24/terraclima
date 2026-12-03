import { describe, expect, it } from "vitest";
import { geoAlbers } from "d3-geo";
import {
  ATLAS_ALBERS,
  ATLAS_SCALE_PER_WIDTH,
  atlasScreenProjection,
  atlasUnitProjection,
  atlasUnitToScreen,
} from "../atlas-map-projection";

/** The projection exactly as the map component wrote it before the constants were shared. */
function legacyProjection(width: number, height: number) {
  return geoAlbers()
    .rotate([100, 0])
    .center([0, 48])
    .parallels([29, 55])
    .scale(width * 0.95)
    .translate([width / 2, height / 2]);
}

const POINTS: Array<[string, number, number]> = [
  ["Denver", -104.99, 39.74],
  ["Anchorage", -149.9, 61.22],
  ["Honolulu", -157.86, 21.31],
  ["Mexico City", -99.13, 19.43],
  ["St. John's", -52.71, 47.56],
  ["Iqaluit", -68.52, 63.75],
];

describe("atlas map projection", () => {
  it("keeps the published Albers parameters", () => {
    expect(ATLAS_ALBERS.rotate).toEqual([100, 0]);
    expect(ATLAS_ALBERS.center).toEqual([0, 48]);
    expect(ATLAS_ALBERS.parallels).toEqual([29, 55]);
    expect(ATLAS_SCALE_PER_WIDTH).toBe(0.95);
  });

  it.each([[1000, 600], [1440, 820], [390, 520]])("reproduces the map's projection at %i×%i", (width, height) => {
    const legacy = legacyProjection(width, height);
    const shared = atlasScreenProjection(width, height);
    for (const [, lon, lat] of POINTS) {
      const a = legacy([lon, lat])!;
      const b = shared([lon, lat])!;
      expect(b[0]).toBeCloseTo(a[0], 9);
      expect(b[1]).toBeCloseTo(a[1], 9);
    }
  });

  it("maps atlas units to the screen with y scaled by the width", () => {
    const unit = atlasUnitProjection();
    const screen = atlasScreenProjection(1200, 500);
    for (const [, lon, lat] of POINTS) {
      const [ux, uy] = unit([lon, lat])!;
      const [sx, sy] = screen([lon, lat])!;
      const [x, y] = atlasUnitToScreen(ux, uy, 1200, 500);
      expect(x).toBeCloseTo(sx, 7);
      expect(y).toBeCloseTo(sy, 7);
    }
    // The projection centre (100° W, 48° N) is the middle of the map.
    expect(unit([-100, 48])![0]).toBeCloseTo(0, 12);
    expect(unit([-100, 48])![1]).toBeCloseTo(0, 12);
  });
});
