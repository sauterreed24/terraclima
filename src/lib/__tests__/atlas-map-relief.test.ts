import { describe, expect, it } from "vitest";
import {
  assertReliefManifest,
  pickReliefLevel,
  reliefImageRect,
  reliefTierFor,
  reliefTileBounds,
  reliefTileFile,
  reliefTilesForView,
  reliefTilesInBounds,
  reliefVisibleBounds,
  RELIEF_MAX_TILES,
  type ReliefManifest,
} from "../atlas-map-relief";

function fixture(): ReliefManifest {
  const all = (cols: number, rows: number): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) out.push([c, r]);
    return out;
  };
  return {
    version: 1,
    source: "test",
    attribution: "test",
    projection: { rotate: [100, 0], center: [0, 48], parallels: [29, 55] },
    origin: [-1, -1],
    basePpu: 800,
    tileSize: 512,
    gutter: 1,
    land: {
      overview: { file: "land-overview.webp", bounds: [-1, -1, 1, 1], width: 1600, height: 1600 },
      levels: [
        { level: 1, ppu: 1600, metersPerPixel: 3982, tiles: all(7, 7) },
        { level: 2, ppu: 3200, metersPerPixel: 1991, tiles: all(13, 13) },
        // Level 3 has a hole: column 5, row 5 was all sea and never rendered.
        { level: 3, ppu: 6400, metersPerPixel: 995, tiles: all(25, 25).filter(([c, r]) => !(c === 5 && r === 5)) },
      ],
    },
    ocean: {
      overview: { file: "ocean-overview.webp", bounds: [-1, -1, 1, 1], width: 1600, height: 1600 },
      levels: [{ level: 1, ppu: 1600, metersPerPixel: 3982, tiles: all(7, 7) }],
    },
  };
}

const FULL = { maxLevel: 3, pixelRatio: 1 };

describe("relief tile placement", () => {
  it("names tiles by layer, level, column and row", () => {
    expect(reliefTileFile("land", 3, 12, 7)).toBe("land-3-12-7.webp");
  });

  it("places a tile on the global grid with its apron", () => {
    const m = fixture();
    // Level 1: 1600 px per unit → a 512 px tile spans 0.32 units; the apron adds 1 px (1/1600) per side.
    const b = reliefTileBounds(m, 1600, 2, 1);
    expect(b[0]).toBeCloseTo(-1 + 0.64 - 1 / 1600, 12);
    expect(b[1]).toBeCloseTo(-1 + 0.32 - 1 / 1600, 12);
    expect(b[2]).toBeCloseTo(-1 + 0.96 + 1 / 1600, 12);
    expect(b[3]).toBeCloseTo(-1 + 0.64 + 1 / 1600, 12);
  });

  it("makes neighbouring tiles overlap by exactly two pixels (no seam)", () => {
    const m = fixture();
    const left = reliefTileBounds(m, 3200, 4, 4);
    const right = reliefTileBounds(m, 3200, 5, 4);
    expect(left[2] - right[0]).toBeCloseTo(2 / 3200, 12);
  });

  it("turns atlas units into SVG geometry, scaling y by the width", () => {
    const rect = reliefImageRect([-0.5, -0.25, 0.5, 0.25], 1000, 400, 0.95);
    expect(rect).toEqual({ x: 500 - 475, y: 200 - 237.5, width: 950, height: 475 });
  });
});

describe("relief level selection", () => {
  const m = fixture();

  it("stays on the overview while it is sharp enough", () => {
    // 1000 px wide map at k = 1 → 950 screen px per unit; ÷ 1.3 tolerance = 731 ≤ 800.
    expect(pickReliefLevel(m.land, m.basePpu, 950, FULL)).toBe(0);
    expect(pickReliefLevel(m.land, m.basePpu, 800 * 1.29, FULL)).toBe(0);
  });

  it("steps up one level per doubling of zoom", () => {
    expect(pickReliefLevel(m.land, m.basePpu, 950 * 1.2, FULL)).toBe(1);
    expect(pickReliefLevel(m.land, m.basePpu, 950 * 2.4, FULL)).toBe(2);
    expect(pickReliefLevel(m.land, m.basePpu, 950 * 4.8, FULL)).toBe(3);
  });

  it("caps at the finest level the layer or the device allows", () => {
    expect(pickReliefLevel(m.land, m.basePpu, 950 * 14, FULL)).toBe(3);
    expect(pickReliefLevel(m.land, m.basePpu, 950 * 14, { maxLevel: 2, pixelRatio: 1 })).toBe(2);
    expect(pickReliefLevel(m.ocean, m.basePpu, 950 * 14, FULL)).toBe(1);
    expect(pickReliefLevel(m.land, m.basePpu, 950 * 14, { maxLevel: 0, pixelRatio: 1 })).toBe(0);
  });

  it("asks for more pixels on dense screens", () => {
    expect(pickReliefLevel(m.land, m.basePpu, 950, { maxLevel: 3, pixelRatio: 2 })).toBe(1);
  });

  it("falls back to the overview for a degenerate view", () => {
    expect(pickReliefLevel(m.land, m.basePpu, 0, FULL)).toBe(0);
    expect(pickReliefLevel(m.land, m.basePpu, Number.NaN, FULL)).toBe(0);
  });
});

describe("relief device tiers", () => {
  it("gives data-saver connections the overview only", () => {
    expect(reliefTierFor({ rich: true, coarsePointer: false, saveData: true, devicePixelRatio: 2, finestLevel: 4 })).toEqual({ maxLevel: 0, pixelRatio: 1 });
  });
  it("limits touch and low-power devices to level 2 at 1×", () => {
    expect(reliefTierFor({ rich: true, coarsePointer: true, saveData: false, devicePixelRatio: 3, finestLevel: 4 })).toEqual({ maxLevel: 2, pixelRatio: 1 });
    expect(reliefTierFor({ rich: false, coarsePointer: false, saveData: false, devicePixelRatio: 1, finestLevel: 4 })).toEqual({ maxLevel: 2, pixelRatio: 1 });
  });
  it("gives capable pointers the whole pyramid, sharpened up to 2×", () => {
    expect(reliefTierFor({ rich: true, coarsePointer: false, saveData: false, devicePixelRatio: 3, finestLevel: 4 })).toEqual({ maxLevel: 4, pixelRatio: 2 });
    expect(reliefTierFor({ rich: true, coarsePointer: false, saveData: false, devicePixelRatio: 0.8, finestLevel: 4 })).toEqual({ maxLevel: 4, pixelRatio: 1 });
  });
});

describe("relief tiles for a view", () => {
  const m = fixture();

  it("returns the visible rectangle in atlas units, with a margin", () => {
    // 1000×600 map, k = 2, centred: visible svg x 250…750 → units ±250/950.
    const rect = reliefVisibleBounds({ width: 1000, height: 600, k: 2, x: -500, y: -300, scalePerWidth: 0.95 }, 0)!;
    expect(rect[0]).toBeCloseTo(-250 / 950, 9);
    expect(rect[2]).toBeCloseTo(250 / 950, 9);
    expect(rect[1]).toBeCloseTo(-150 / 950, 9);
    expect(rect[3]).toBeCloseTo(150 / 950, 9);
    const padded = reliefVisibleBounds({ width: 1000, height: 600, k: 2, x: -500, y: -300, scalePerWidth: 0.95 }, 0.25)!;
    expect(padded[0]).toBeCloseTo((-250 - 125) / 950, 9);
    expect(reliefVisibleBounds({ width: 0, height: 600, k: 2, x: 0, y: 0, scalePerWidth: 0.95 })).toBeNull();
  });

  it("lists only tiles that exist, centre first", () => {
    const tiles = reliefTilesInBounds(m, "land", 3, [-0.65, -0.65, -0.45, -0.45]);
    // Level 3 tiles are 0.08 units: columns/rows 4…6 → 9 cells minus the missing (5, 5).
    expect(tiles).toHaveLength(8);
    expect(tiles.some(t => t.key === "land-3-5-5")).toBe(false);
    expect(tiles[0]!.key).toMatch(/^land-3-(4|5|6)-(4|5|6)$/);
    expect(new Set(tiles.map(t => t.key)).size).toBe(8);
    expect(tiles[0]!.file).toBe(`${tiles[0]!.key}.webp`);
  });

  it("returns nothing for an unknown level or an absurd rectangle", () => {
    expect(reliefTilesInBounds(m, "land", 9, [-1, -1, 1, 1])).toEqual([]);
    expect(reliefTilesInBounds(m, "land", 3, [-1e9, -1e9, 1e9, 1e9])).toEqual([]);
    expect(reliefTilesInBounds(m, "land", 3, [Number.NaN, 0, 1, 1])).toEqual([]);
  });

  it("never mounts more than the cap", () => {
    expect(reliefTilesInBounds(m, "land", 3, [-1, -1, 1, 1]).length).toBeLessThanOrEqual(RELIEF_MAX_TILES);
  });

  it("uses the overview alone at the continental view and tiles once zoomed", () => {
    const base = { width: 1000, height: 600, scalePerWidth: 0.95 };
    expect(reliefTilesForView(m, "land", { ...base, k: 1, x: 0, y: 0 }, FULL)).toEqual({ level: 0, tiles: [] });
    const zoomed = reliefTilesForView(m, "land", { ...base, k: 6, x: -2500, y: -1500 }, FULL);
    expect(zoomed.level).toBe(3);
    expect(zoomed.tiles.length).toBeGreaterThan(0);
    // Every returned tile intersects the padded viewport.
    const rect = reliefVisibleBounds({ ...base, k: 6, x: -2500, y: -1500 })!;
    for (const t of zoomed.tiles) {
      expect(t.bounds[2]).toBeGreaterThan(rect[0]);
      expect(t.bounds[0]).toBeLessThan(rect[2]);
      expect(t.bounds[3]).toBeGreaterThan(rect[1]);
      expect(t.bounds[1]).toBeLessThan(rect[3]);
    }
  });
});

describe("relief manifest shape check", () => {
  it("accepts a well-formed manifest", () => {
    expect(() => assertReliefManifest(fixture())).not.toThrow();
  });
  it("rejects malformed manifests", () => {
    expect(() => assertReliefManifest(null)).toThrow(/not an object/);
    expect(() => assertReliefManifest({ ...fixture(), basePpu: 0 })).toThrow(/bad grid/);
    expect(() => assertReliefManifest({ ...fixture(), origin: [0] })).toThrow(/origin/);
    expect(() => assertReliefManifest({ ...fixture(), ocean: undefined })).toThrow(/ocean overview/);
    const unordered = fixture();
    unordered.land.levels.reverse();
    expect(() => assertReliefManifest(unordered)).toThrow(/malformed/);
  });
});
