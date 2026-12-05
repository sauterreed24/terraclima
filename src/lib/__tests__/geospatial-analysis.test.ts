import { describe, it, expect } from "vitest";
import { buildGeospatialAnalysis, GEOSPATIAL_WEIGHTS } from "../geospatial-analysis";
import { makeClimate, makePlace } from "./test-fixtures";

describe("buildGeospatialAnalysis", () => {
  it("clamps geospatialSignalScore to [0, 100]", () => {
    const p = makePlace();
    const g = buildGeospatialAnalysis(p);
    expect(g.geospatialSignalScore).toBeGreaterThanOrEqual(0);
    expect(g.geospatialSignalScore).toBeLessThanOrEqual(100);
    expect(g.eoObservabilityScore).toBeGreaterThanOrEqual(0);
    expect(g.eoObservabilityScore).toBeLessThanOrEqual(100);
    expect(g.structuralTextureScore).toBeGreaterThanOrEqual(0);
    expect(g.structuralTextureScore).toBeLessThanOrEqual(100);
  });

  it("survives a malformed localContrast.radiusKm = 0 (E7 guard)", () => {
    const p = makePlace({ localContrast: [{ radiusKm: 0, note: "boom" }] });
    const g = buildGeospatialAnalysis(p);
    // Floor kicks in: radiusKm becomes 8, so reliefEnergy = elevation/8 = 1000/8 = 125.
    expect(Number.isFinite(g.reliefEnergyMPerKm)).toBe(true);
    expect(g.reliefEnergyMPerKm).toBeGreaterThan(0);
  });

  it("returns memoised result for the same place reference", () => {
    const p = makePlace();
    const a = buildGeospatialAnalysis(p);
    const b = buildGeospatialAnalysis(p);
    expect(a).toBe(b);
  });

  it("yields between 2 and 5 spectral signals", () => {
    const p = makePlace();
    const g = buildGeospatialAnalysis(p);
    expect(g.spectralSignals.length).toBeGreaterThanOrEqual(2);
    expect(g.spectralSignals.length).toBeLessThanOrEqual(5);
  });

  it("structure weights and final-signal weights each sum to 1.0", () => {
    const s = GEOSPATIAL_WEIGHTS.structure;
    const sumS = s.relief + s.elevation + s.thermalAmplitude + s.hydroSeasonality + s.uniqueness + s.canopy;
    expect(sumS).toBeCloseTo(1.0, 5);

    const f = GEOSPATIAL_WEIGHTS.signal;
    const sumF = f.relief + f.thermalAmplitude + f.hydroSeasonality + f.terrainExposure + f.eoObservability + f.uniqueness + f.structuralTexture;
    expect(sumF).toBeCloseTo(1.0, 5);

    const eo = GEOSPATIAL_WEIGHTS.eoObservability;
    expect(eo.sentinel + eo.landsat).toBeCloseTo(1.0, 5);
  });

  it("a constant-precip place still yields finite hydroseasonality", () => {
    const p = makePlace({ climate: makeClimate({ precipMm: [40,40,40,40,40,40,40,40,40,40,40,40], annualPrecipMm: 480 }) });
    const g = buildGeospatialAnalysis(p);
    expect(Number.isFinite(g.hydroSeasonalityRatio)).toBe(true);
    expect(g.hydroSeasonalityRatio).toBeGreaterThan(0);
  });
});

describe("measured local relief (round 10)", () => {
  it("every atlas place has relief measured from elevation data", async () => {
    const { PLACES } = await import("../../data/places");
    const { measuredLocalRelief } = await import("../geospatial-analysis");
    const missing = PLACES.filter(p => measuredLocalRelief(p.id) == null).map(p => p.id);
    // If this fails after adding places, run: TERRACLIMA_HTTP=curl npx tsx scripts/terrain/place-relief.ts
    expect(missing).toEqual([]);
  });

  it("reads flat plains as flat and mountain fronts as steep", async () => {
    const { PLACES_BY_ID } = await import("../../data/places");
    const flat = buildGeospatialAnalysis(PLACES_BY_ID["lubbock-tx"]!);
    const steep = buildGeospatialAnalysis(PLACES_BY_ID["palm-springs-ca"]!);
    expect(flat.localRelief!.reliefM).toBeLessThan(150);
    expect(steep.localRelief!.reliefM).toBeGreaterThan(2000);
    expect(steep.reliefEnergyMPerKm).toBeGreaterThan(flat.reliefEnergyMPerKm * 10);
    // Lowest ground never below North America's lowest dry land (Badwater, −86 m).
    const dv = buildGeospatialAnalysis(PLACES_BY_ID["death-valley-ca"]!);
    expect(dv.localRelief!.lowM).toBeGreaterThanOrEqual(-86);
  });

  it("falls back to a labelled rough proxy for a place without a measurement", () => {
    const g = buildGeospatialAnalysis(makePlace({ id: "not-a-real-place" }));
    expect(g.localRelief).toBeNull();
    expect(g.contextLine).toMatch(/not measured/);
  });
});
