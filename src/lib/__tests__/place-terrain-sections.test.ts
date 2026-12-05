import { describe, expect, it } from "vitest";
import { PLACES } from "../../data/places";
import { loadTerrainSection, sectionExtremes } from "../place-terrain-sections";

describe("terrain cross-sections", () => {
  it("every atlas place has both lines, centred on the place", async () => {
    const missing: string[] = [];
    for (const p of PLACES) {
      const s = await loadTerrainSection(p.id);
      if (!s) { missing.push(p.id); continue; }
      const n = Math.round((2 * s.halfKm) / s.stepKm) + 1;
      expect(s.we, p.id).toHaveLength(n);
      expect(s.sn, p.id).toHaveLength(n);
    }
    // If this fails after adding places: TERRACLIMA_HTTP=curl npx tsx scripts/terrain/place-relief.ts && npm run corpus:build
    expect(missing).toEqual([]);
  });

  it("shows the shapes that define well-known places", async () => {
    // Sequim: the Olympics rise to the south-west, the strait lies north.
    const sequim = (await loadTerrainSection("sequim-wa"))!;
    const ns = sectionExtremes(sequim.sn, sequim.halfKm, sequim.stepKm);
    expect(ns.high.km).toBeLessThan(0);
    expect(ns.high.m).toBeGreaterThan(1000);
    // Death Valley: floor below sea level, Panamints far above it within 30 km.
    const dv = (await loadTerrainSection("death-valley-ca"))!;
    const we = sectionExtremes(dv.we, dv.halfKm, dv.stepKm);
    expect(we.here).toBeLessThan(0);
    expect(we.low.m).toBeGreaterThanOrEqual(-90);
    expect(we.high.m).toBeGreaterThan(1500);
    // Lubbock: the Llano Estacado is flat.
    const lb = (await loadTerrainSection("lubbock-tx"))!;
    expect(Math.max(...lb.we) - Math.min(...lb.we)).toBeLessThan(150);
  });

  it("answers null for an unknown place", async () => {
    expect(await loadTerrainSection("not-a-place")).toBeNull();
  });
});
