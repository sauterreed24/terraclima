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

describe("terrain figures after independent review (round 10)", () => {
  it("does not read single-pixel spikes as hills on flat coasts", async () => {
    const { measuredLocalRelief } = await import("../geospatial-analysis");
    // Key West's real high point is about 5.5 m; spikes in the source gave it 67 m.
    for (const id of ["key-west-fl", "naples-fl", "new-orleans-la", "cape-may-nj", "south-padre-tx"]) {
      expect(measuredLocalRelief(id)!.reliefM, id).toBeLessThan(40);
    }
  });

  it("never puts ground below sea level around a place that is above it", async () => {
    const { measuredLocalRelief } = await import("../geospatial-analysis");
    for (const p of PLACES.filter(x => x.elevationM > 0)) {
      expect(measuredLocalRelief(p.id)!.lowM, p.id).toBeGreaterThanOrEqual(0);
      const s = (await loadTerrainSection(p.id))!;
      expect(Math.min(...s.we, ...s.sn), p.id).toBeGreaterThanOrEqual(0);
    }
  });

  it("never reads below Badwater (−86 m)", async () => {
    const { measuredLocalRelief } = await import("../geospatial-analysis");
    expect(measuredLocalRelief("death-valley-ca")!.lowM).toBeGreaterThanOrEqual(-86);
    const s = (await loadTerrainSection("death-valley-ca"))!;
    expect(Math.min(...s.we, ...s.sn)).toBeGreaterThanOrEqual(-86);
  });

  it("is centred on the place's current climate anchor", async () => {
    const { readFileSync } = await import("node:fs");
    const anchors = JSON.parse(readFileSync("data/climate-v2/anchors.json", "utf8")).anchors as Array<{ id: string; climateAnchor: { lat: number; lon: number } }>;
    const relief = JSON.parse(readFileSync("src/data/generated/terrain/place-relief.json", "utf8")).byId as Record<string, { lat?: number; lon?: number }>;
    for (const a of anchors) {
      // If this fails, the anchor moved: TERRACLIMA_HTTP=curl npx tsx scripts/terrain/place-relief.ts
      expect([relief[a.id]?.lat, relief[a.id]?.lon], a.id).toEqual([a.climateAnchor.lat, a.climateAnchor.lon]);
    }
  });

  it("captions never say '0 mi' or '0 km'", async () => {
    const { describeSection } = await import("../place-terrain-sections");
    for (const p of PLACES) {
      const s = (await loadTerrainSection(p.id))!;
      for (const dist of ["imperial", "metric"] as const) {
        const text = describeSection("West to east", s.we, s, dist, "west", "east") + describeSection("South to north", s.sn, s, dist, "south", "north");
        expect(text, p.id).not.toMatch(/\(0 (mi|km) /);
      }
    }
  });

  it("draws flat places flat: the vertical scale spans at least 150 m", async () => {
    const { sectionScale } = await import("../place-terrain-sections");
    const s = (await loadTerrainSection("key-west-fl"))!;
    const { lo, hi } = sectionScale([...s.we, ...s.sn]);
    expect(hi - lo).toBeGreaterThanOrEqual(150);
  });

  it("names the nearest point when the lowest or highest ground is a tie (open sea)", async () => {
    // Key West sits in the sea; "lowest 0 ft (19 mi west)" pointed at the far end of the line.
    for (const id of ["key-west-fl", "twillingate-nl"]) {
      const s = (await loadTerrainSection(id))!;
      for (const values of [s.we, s.sn]) {
        const e = sectionExtremes(values, s.halfKm, s.stepKm);
        const nearest = Math.min(...values.map((v, i) => (v === e.low.m ? Math.abs(i * s.stepKm - s.halfKm) : Infinity)));
        expect(Math.abs(e.low.km), id).toBe(nearest);
        expect(Math.abs(e.low.km), id).toBeLessThan(10);
      }
    }
    expect(sectionExtremes([0, 5, 9, 5, 0], 1, 0.5).low.km).toBe(-1);
    expect(sectionExtremes([0, 0, 9, 0, 3], 1, 0.5).low.km).toBe(-0.5);
    expect(sectionExtremes([7, 0, 3, 7, 0], 1, 0.5).high.km).toBe(0.5);
  });

  it("puts the place's own ground inside its local relief range (summits included)", async () => {
    // Mount Washington's summit read 1,898 m while "highest ground within 10 km" said 1,882 m:
    // the spike filter shaved the top. The place's own reading must always count.
    const { measuredLocalRelief } = await import("../geospatial-analysis");
    for (const p of PLACES) {
      const s = (await loadTerrainSection(p.id))!;
      const here = sectionExtremes(s.we, s.halfKm, s.stepKm).here;
      expect(sectionExtremes(s.sn, s.halfKm, s.stepKm).here, p.id).toBe(here);
      const r = measuredLocalRelief(p.id)!;
      expect(here, p.id).toBeGreaterThanOrEqual(r.lowM);
      expect(here, p.id).toBeLessThanOrEqual(r.highM);
    }
  });
});
