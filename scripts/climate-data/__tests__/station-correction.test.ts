import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aggregateDaymetPeriod } from "../lib/aggregate";
import type { DaymetDailyRow } from "../lib/daymet-parse";
import {
  applyStationCorrection,
  stationValidation,
  validateStationCorrection,
  type StationCorrection,
  type StationCorrectionFile,
} from "../lib/station-correction";

function syntheticYears(from: number, to: number): DaymetDailyRow[] {
  const rows: DaymetDailyRow[] = [];
  for (let year = from; year <= to; year++) {
    for (let yday = 1; yday <= 365; yday++) {
      rows.push({ year, yday, tmax: 10, tmin: -2, prcp: 2, vp: 600, srad: 200, dayl: 40000, swe: 0 });
    }
  }
  return rows;
}

const correction: StationCorrection = {
  station: { network: "GHCNd", stationId: "USC00000001", name: "TEST TOWN", lat: 1, lon: 2, elevationM: 1000, distanceKm: 1.5, elevationDeltaM: -10, usableYears: 30 },
  reason: "Cold-air pool.",
  tmaxDeltaC: [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
  tminDeltaC: [-4, -3, -2, -1, 0, 0, 0, 0, 0, -1, -2, -3],
  precipRatio: 0.8,
};

describe("station correction", () => {
  it("shifts each month's normals by its delta and scales precipitation", () => {
    const rows = syntheticYears(1991, 2020);
    const before = aggregateDaymetPeriod(rows, { period: "wmo-1991-2020", startYear: 1991, endYear: 2020 }).normals;
    const after = aggregateDaymetPeriod(applyStationCorrection(rows, correction), {
      period: "wmo-1991-2020",
      startYear: 1991,
      endYear: 2020,
    }).normals;
    for (let m = 0; m < 12; m++) {
      expect(after.tempHighC[m]).toBeCloseTo(before.tempHighC[m]! + correction.tmaxDeltaC![m]!, 5);
      expect(after.tempLowC[m]).toBeCloseTo(before.tempLowC[m]! + correction.tminDeltaC![m]!, 5);
    }
    expect(after.annualPrecipMm).toBeCloseTo(before.annualPrecipMm * 0.8, 0);
    // Derived daily indices follow the corrected days: colder nights, more frost.
    expect(after.frostDays!).toBeGreaterThanOrEqual(before.frostDays!);
  });

  it("scales precipitation only from precipFromYear on", () => {
    const rows = syntheticYears(2010, 2015);
    const drift: StationCorrection = { station: correction.station, reason: "Grid drifted.", precipRatio: 0.5, precipFromYear: 2013 };
    const out = applyStationCorrection(rows, drift);
    for (const row of out) expect(row.prcp).toBe(row.year >= 2013 ? 1 : 2);
    expect(stationValidation(drift).notes).toContain("precipitation from 2013 corrected");
    expect(stationValidation(drift).bias?.annualPrecipBiasPct).toBeUndefined();
    expect(() => validateStationCorrection("x", { ...drift, precipRatio: undefined })).toThrow(/precipFromYear/);
  });

  it("never leaves a day with Tmin above Tmax", () => {
    const rows = syntheticYears(2000, 2000).map(r => ({ ...r, tmax: 5, tmin: 4.5 }));
    const warmNights = { ...correction, tmaxDeltaC: Array(12).fill(-1), tminDeltaC: Array(12).fill(1) };
    for (const row of applyStationCorrection(rows, warmNights)) expect(row.tmin).toBeLessThanOrEqual(row.tmax);
  });

  it("rejects malformed corrections", () => {
    expect(() => validateStationCorrection("x", { ...correction, tmaxDeltaC: [1, 2] })).toThrow(/12 finite/);
    expect(() => validateStationCorrection("x", { ...correction, tminDeltaC: undefined })).toThrow(/together/);
    expect(() => validateStationCorrection("x", { ...correction, precipRatio: 9 })).toThrow(/precipRatio/);
    expect(() => validateStationCorrection("x", { ...correction, regionalStandIn: true })).toThrow(/precipitation only/);
  });

  it("records the station as the validation receipt", () => {
    const v = stationValidation(correction);
    expect(v.status).toBe("validated");
    expect(v.stations[0]!.stationId).toBe("USC00000001");
    expect(v.bias?.annualPrecipBiasPct).toBeCloseTo(25, 1);
    expect(v.notes).toContain("temperature and precipitation corrected to GHCN-Daily USC00000001");
  });

  it("does not call a regional stand-in validated", () => {
    const standIn = { station: correction.station, reason: "x", precipRatio: 0.73, regionalStandIn: true };
    const v = stationValidation(standIn);
    expect(v.status).toBe("reviewed-exception");
    expect(v.exceptionReason).toBe("regional-stand-in");
    expect(v.stations).toHaveLength(1);
  });

  it("records a coastal stand-in as a reviewed exception that must correct temperature", () => {
    const deltas = Array(12).fill(-1) as number[];
    const coastal = { station: { ...correction.station, elevationDeltaM: -8 }, reason: "x", tmaxDeltaC: deltas, tminDeltaC: deltas, coastalStandIn: true };
    const v = stationValidation(coastal);
    expect(v.status).toBe("reviewed-exception");
    expect(v.exceptionReason).toBe("coastal-stand-in");
    expect(() => validateStationCorrection("x", coastal)).not.toThrow();
    expect(() => validateStationCorrection("x", { station: correction.station, reason: "x", precipRatio: 0.9, coastalStandIn: true })).toThrow();
    expect(() => validateStationCorrection("x", { ...coastal, station: { ...correction.station, elevationDeltaM: 120 } })).toThrow();
    expect(() => validateStationCorrection("x", { ...coastal, regionalStandIn: true, precipRatio: 0.9 })).toThrow();
  });

  const ones = Array(12).fill(1) as number[];
  const zeros = Array(12).fill(0) as number[];
  const halfThenDouble: StationCorrection = {
    station: correction.station,
    reason: "Grid breaks in 2013.",
    precipPeriods: [
      { fromYear: 1991, toYear: 2012, monthlyRatio: ones, gaugeYears: 20, gaugeMm: 730, gridMm: 730 },
      { fromYear: 2013, toYear: 2025, monthlyRatio: ones.map((_, m) => (m < 6 ? 4 : 2)), gaugeYears: 10, gaugeMm: 1100, gridMm: 365 },
    ],
    tempPeriods: [
      { fromYear: 1991, toYear: 2012, tmaxDeltaC: ones, tminDeltaC: zeros, pairedDaysMin: 500 },
      { fromYear: 2013, toYear: 2025, tmaxDeltaC: ones.map(() => -5), tminDeltaC: ones, pairedDaysMin: 300 },
    ],
  };

  it("applies each period's own monthly ratios and differences, and leaves years outside them alone", () => {
    const c = { ...halfThenDouble, precipPeriods: halfThenDouble.precipPeriods!.slice(1) };
    expect(() => validateStationCorrection("x", c)).not.toThrow();
    for (const row of applyStationCorrection(syntheticYears(2011, 2014), c)) {
      const late = row.year >= 2013;
      expect(row.prcp).toBe(!late ? 2 : row.yday <= 181 ? 8 : row.yday > 182 ? 4 : row.prcp);
      expect(row.tmax).toBe(late ? 5 : 11);
      expect(row.tmin).toBe(late ? -1 : -2);
    }
  });

  it("does not call rainfall validated after a large, thin, drift-only or doubtful correction", () => {
    const periods = (gaugeMm: number, gaugeYears: number) => ({
      station: correction.station,
      reason: "x",
      precipPeriods: [{ fromYear: 1991, toYear: 2025, monthlyRatio: ones, gaugeYears, gaugeMm, gridMm: 1000 }],
    });
    expect(stationValidation(periods(1200, 20)).status).toBe("validated");
    expect(stationValidation(periods(1500, 20)).exceptionReason).toBe("large-precipitation-correction");
    expect(stationValidation(periods(700, 20)).exceptionReason).toBe("large-precipitation-correction");
    expect(stationValidation(periods(1200, 6)).exceptionReason).toBe("short-gauge-record");
    const drift = { ...periods(1200, 20), driftGauges: [{ stationId: "A", name: "A", distanceKm: 9, elevationDeltaM: 0, gaugeYears: [15, 9], annualRatio: [1, 2] }] };
    expect(stationValidation(drift).exceptionReason).toBe("precipitation-drift-only");
    const doubtful = { ...periods(1200, 20), precipDoubt: { level: "low" as const, note: "No gauge." } };
    expect(stationValidation(doubtful).status).toBe("grid-only");
    const warmNights = { ...periods(1200, 20), tempDoubt: { level: "low" as const, note: "No station." } };
    expect(stationValidation(warmNights)).toMatchObject({ status: "grid-only", exceptionReason: "grid-break-uncorrected" });
    expect(stationValidation({ ...correction, precipRatio: 0.65 }).status).toBe("reviewed-exception");
    expect(stationValidation({ ...correction, precipRatio: 0.8 }).status).toBe("validated");
  });

  it("rejects overlapping periods, mixed fields and far gauges", () => {
    const [early, late] = halfThenDouble.precipPeriods!;
    expect(() => validateStationCorrection("x", { ...halfThenDouble, precipPeriods: [early!, { ...late!, fromYear: 2010 }] })).toThrow(/overlapping/);
    expect(() => validateStationCorrection("x", { ...halfThenDouble, precipRatio: 1.2 })).toThrow(/not both/);
    expect(() => validateStationCorrection("x", { ...halfThenDouble, precipPeriods: [{ ...early!, monthlyRatio: [1] }] })).toThrow(/12 ratios/);
    expect(() => validateStationCorrection("x", { ...halfThenDouble, precipStation: { ...correction.station, distanceKm: 18 } })).toThrow(/rain gauge/);
  });

  it("names an SMN station and a separate rain gauge in the receipt", () => {
    const v = stationValidation({ ...halfThenDouble, station: { ...correction.station, network: "SMN" }, precipStation: { ...correction.station, network: "SMN", stationId: "MXN00000002", name: "GAUGE" } });
    expect(v.stations.map(s => s.stationId)).toEqual(["USC00000001", "MXN00000002"]);
    expect(v.notes).toContain("SMN station USC00000001");
    expect(v.notes).toContain("to SMN station MXN00000002 (GAUGE");
  });

  it("fits every place in the reviewed break plan", () => {
    const read = (f: string) => JSON.parse(readFileSync(new URL(`../../../data/climate-v2/stations/${f}`, import.meta.url), "utf8"));
    const plans = read("grid-breaks.json").plans as Record<string, { rain?: { method: string }; temperature?: unknown }>;
    const corrections = (read("station-bias.json") as StationCorrectionFile).corrections;
    for (const [id, plan] of Object.entries(plans)) {
      const c = corrections[id]!;
      expect(Boolean(c.precipPeriods), id).toBe(Boolean(plan.rain));
      expect(Boolean(c.tempPeriods), id).toBe(Boolean(plan.temperature));
      expect(Boolean(c.driftGauges), id).toBe(plan.rain?.method === "drift");
      // Each period reproduces its gauge: the ratios keep the gauge's total.
      for (const p of c.precipPeriods ?? []) if (p.gaugeMm) expect(p.gaugeMm / p.gridMm!, id).toBeGreaterThan(0.4);
    }
  });

  it("names the stations behind a step and the years left out in the receipt", () => {
    const v = stationValidation({ ...halfThenDouble, tempStepStations: { tmax: 23 } }, { years: [2022, 2025], reason: "the grid ran hot." });
    expect(v.notes).toContain("the median of 23 stations (afternoons) within 40 km");
    expect(v.notes).toContain("2022 and 2025 are left out of every temperature figure: the grid ran hot.");
    expect(stationValidation({ ...halfThenDouble, tempDoubt: { level: "moderate", note: "x" } }).exceptionReason).toBe("temperature-doubtful");
  });

  it("answers everything the break check finds", () => {
    // break-check.json comes from `period-bias.py --check --write`: a faulty grid year must be left out of
    // the record, a faulty station year out of the fit, and a change that rests on a leftover step withheld.
    const read = (f: string) => JSON.parse(readFileSync(new URL(`../../../data/climate-v2/stations/${f}`, import.meta.url), "utf8"));
    const checks = read("break-check.json") as Record<string, { faultYears?: Array<{ year: number; of: string }>; doubtful?: string[] }>;
    const { shiftWithheld, gridFaultYears } = read("grid-breaks.json") as {
      shiftWithheld: Record<string, { fields: string[] }>;
      gridFaultYears: Record<string, { years: number[] }>;
    };
    const { corrections } = read("station-bias.json") as StationCorrectionFile;
    expect(Object.keys(checks).length).toBeGreaterThan(40);
    // The grid moves again inside one correction period at Ensenada (2019) and Creel (1999), which the
    // step at the break does not show; Creel has no neighbour to test it either.
    expect(checks["ensenada-mx"]!.doubtful).toContain("jjaHighDeltaC");
    expect(checks["creel-mx"]!.doubtful).toEqual(expect.arrayContaining(["jjaHighDeltaC", "janLowDeltaC"]));
    for (const [id, check] of Object.entries(checks)) {
      for (const field of check.doubtful ?? []) expect(shiftWithheld[id]?.fields, id).toContain(field);
      for (const fault of check.faultYears ?? []) {
        if (fault.of === "grid") expect(gridFaultYears[id]?.years, id).toContain(fault.year);
        else expect(corrections[id]!.reason, id).toContain(String(fault.year));
      }
    }
  });

  it("takes rain provenance from the rain gauge where it is not the temperature station", () => {
    const records = JSON.parse(readFileSync(new URL("../../../src/data/generated/climate-v2/records.json", import.meta.url), "utf8")) as Array<{
      placeId: string;
      provenance: Array<{ metric: string; method: string }>;
    }>;
    const { corrections } = JSON.parse(
      readFileSync(new URL("../../../data/climate-v2/stations/station-bias.json", import.meta.url), "utf8"),
    ) as StationCorrectionFile;
    const split = Object.entries(corrections).filter(([, c]) => c.precipStation);
    expect(split.map(([id]) => id).sort()).toEqual(["churchill-mb", "puebla-mx", "puerto-vallarta-mx", "queretaro-mx", "valle-de-bravo-mx"]);
    for (const [id, c] of split) {
      for (const p of records.find(r => r.placeId === id)!.provenance) {
        if (/precip/i.test(p.metric)) expect(p.method, id).toContain(c.precipStation!.stationId);
        if (/^temp/.test(p.metric)) expect(p.method, id).toContain(c.station.stationId);
      }
    }
  });

  it("keeps the reviewed corrections file well-formed", () => {
    const file = JSON.parse(
      readFileSync(new URL("../../../data/climate-v2/stations/station-bias.json", import.meta.url), "utf8"),
    ) as StationCorrectionFile;
    const ids = Object.keys(file.corrections);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const c = file.corrections[id]!;
      expect(() => validateStationCorrection(id, c)).not.toThrow();
      // A regional stand-in (precipitation only) or a coastal stand-in may sit up to 30 km away.
      expect(c.station.distanceKm, id).toBeLessThanOrEqual(c.regionalStandIn || c.coastalStandIn || c.driftGauges ? 30 : 15);
      // Within 100 m of the climate anchor, or of the place's published elevation when the
      // anchor's terrain sample sits off the town (Alta: Wikipedia's point samples 2,840 m on the
      // hillside; the town is published at 2,600 m and its station stands at 2,655 m).
      const placeFile = new URL(`../../../data/corpus/places/${id}.json`, import.meta.url);
      const publishedM = existsSync(placeFile)
        ? (JSON.parse(readFileSync(placeFile, "utf8")) as { place: { elevationM: number } }).place.elevationM
        : null;
      const nearAnchor = Math.abs(c.station.elevationDeltaM ?? 0) <= 100;
      const nearTown = publishedM != null && c.station.elevationM != null && Math.abs(c.station.elevationM - publishedM) <= 100;
      expect(nearAnchor || nearTown, `${id}: station ${c.station.elevationM} m, anchor Δ ${c.station.elevationDeltaM} m, town ${publishedM} m`).toBe(true);
    }
  });
});
