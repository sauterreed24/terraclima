import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ATLAS_ALBERS } from "../atlas-map-projection";
import { reliefTileFile, RELIEF_EARTH_RADIUS_M } from "../atlas-map-relief";
import { getReliefManifest, reliefImageUrl } from "../atlas-map-relief-assets";

const DIR = fileURLToPath(new URL("../../data/terrain", import.meta.url));

describe("generated relief pyramid", () => {
  const manifest = getReliefManifest();

  it("was rendered in the map's projection", () => {
    expect(manifest.projection).toEqual({
      rotate: ATLAS_ALBERS.rotate,
      center: ATLAS_ALBERS.center,
      parallels: ATLAS_ALBERS.parallels,
    });
  });

  it("carries the attribution the elevation source asks for", () => {
    expect(manifest.attribution).toMatch(/Mapzen/);
    expect(manifest.attribution).toMatch(/USGS 3DEP/);
    expect(manifest.attribution).toMatch(/ETOPO1/);
  });

  it("doubles resolution per level, down to about 500 m per pixel on land", () => {
    for (const kind of ["land", "ocean"] as const) {
      for (const lvl of manifest[kind].levels) {
        expect(lvl.ppu).toBe(manifest.basePpu * 2 ** lvl.level);
        expect(lvl.metersPerPixel).toBe(Math.round(RELIEF_EARTH_RADIUS_M / lvl.ppu));
        expect(lvl.tiles.length).toBeGreaterThan(0);
      }
    }
    const finest = manifest.land.levels[manifest.land.levels.length - 1]!;
    expect(finest.metersPerPixel).toBeGreaterThan(400);
    expect(finest.metersPerPixel).toBeLessThan(600);
  });

  it("ships a file and a URL for every image the manifest names, and nothing else", () => {
    const named = new Set<string>([manifest.land.overview.file, manifest.ocean.overview.file]);
    for (const kind of ["land", "ocean"] as const) {
      for (const lvl of manifest[kind].levels) {
        for (const [col, row] of lvl.tiles) named.add(reliefTileFile(kind, lvl.level, col, row));
      }
    }
    for (const file of named) {
      expect(existsSync(join(DIR, file)), file).toBe(true);
      expect(reliefImageUrl(file), file).toBeTruthy();
    }
    const onDisk = readdirSync(DIR).filter(name => name.endsWith(".webp"));
    expect(onDisk.filter(name => !named.has(name))).toEqual([]);
    expect(reliefImageUrl("land-9-0-0.webp")).toBeNull();
  });

  it("keeps the overview images small enough to load right after the borders", () => {
    const bytes = statSync(join(DIR, manifest.land.overview.file)).size + statSync(join(DIR, manifest.ocean.overview.file)).size;
    expect(bytes).toBeLessThan(250_000);
  });

  it("covers the focus countries with the land overview", () => {
    const [x0, y0, x1, y1] = manifest.land.overview.bounds;
    // Attu … Newfoundland, Ellesmere … Chiapas, in atlas units.
    expect(x0).toBeLessThan(-0.9);
    expect(x1).toBeGreaterThan(0.52);
    expect(y0).toBeLessThan(-0.55);
    expect(y1).toBeGreaterThan(0.57);
  });
});
