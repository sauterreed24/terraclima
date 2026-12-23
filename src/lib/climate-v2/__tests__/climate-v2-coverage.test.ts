import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import expectedCount from "../../../../data/corpus/expected-count.json";
import { PLACES } from "../../../data/places";
import {
  CLIMATE_V2_DATA_THROUGH_YEAR,
  CLIMATE_V2_OVERLAY_BY_ID,
  CLIMATE_V2_PLACE_IDS,
  loadClimateV2Records,
} from "../../../data/generated/climate-v2";
import { regionalDelta } from "../../climate-projection";

const SNAPSHOT_IDS = [
  "sequim-wa",
  "lethbridge-ab",
  "real-catorce-mx",
  "cuernavaca-mx",
  "prince-rupert-bc",
  "death-valley-ca",
  "hilo-hi",
  "iqaluit-nu",
] as const;

describe("Climate Data V2 coverage", () => {
  it("covers every place with generated 1996–2025 overlay normals", () => {
    expect(CLIMATE_V2_PLACE_IDS).toHaveLength(PLACES.length);
    // The one deliberate literal: bump data/corpus/expected-count.json when places are added.
    expect(PLACES).toHaveLength(expectedCount.places);
    expect(CLIMATE_V2_DATA_THROUGH_YEAR).toBe(2025);
    for (const p of PLACES) {
      const rec = CLIMATE_V2_OVERLAY_BY_ID[p.id];
      expect(rec, p.id).toBeTruthy();
      expect(rec!.climate.solarEnergyMjM2Day).toHaveLength(12);
      expect(rec!.climate.humidity).toHaveLength(12);
      const precipSum = rec!.climate.precipMm.reduce((a, b) => a + b, 0);
      expect(Math.abs(precipSum - rec!.climate.annualPrecipMm)).toBeLessThan(0.2);
      expect(p.climate.solarEnergyMjM2Day).toEqual(rec!.climate.solarEnergyMjM2Day);
      expect(p.climate.annualPrecipMm).toBe(rec!.climate.annualPrecipMm);
      expect(p.climateDataConfidence).toBeTruthy();
    }
  });

  it("has finite values and no template humidity/solar duplicates", () => {
    const hum = new Map<string, string[]>();
    const sol = new Map<string, string[]>();
    for (const id of CLIMATE_V2_PLACE_IDS) {
      const recent = CLIMATE_V2_OVERLAY_BY_ID[id]!.climate;
      const flat = JSON.stringify(recent);
      expect(flat).not.toMatch(/NaN|Infinity/);
      const hk = recent.humidity!.map(v => v.toFixed(2)).join(",");
      const sk = recent.solarEnergyMjM2Day!.map(v => v.toFixed(2)).join(",");
      hum.set(hk, [...(hum.get(hk) ?? []), id]);
      sol.set(sk, [...(sol.get(sk) ?? []), id]);
    }
    expect([...hum.values()].filter(g => g.length > 1)).toHaveLength(0);
    expect([...sol.values()].filter(g => g.length > 1)).toHaveLength(0);
  });

  it("snapshot anchors stay within physical bounds", () => {
    for (const id of SNAPSHOT_IDS) {
      const rec = CLIMATE_V2_OVERLAY_BY_ID[id];
      expect(rec, id).toBeTruthy();
      expect(rec!.climate.annualPrecipMm).toBeGreaterThan(0);
      expect(Math.max(...rec!.climate.tempHighC)).toBeLessThan(60);
      expect(Math.min(...rec!.climate.tempLowC)).toBeGreaterThan(-70);
      expect(rec!.recentShift).toBeTruthy();
    }
  });

  it("shows no change since 1991–2020 where it comes from an unrepaired break in the grid", async () => {
    const { shiftWithheld } = JSON.parse(readFileSync("data/climate-v2/stations/grid-breaks.json", "utf8")) as {
      shiftWithheld: Record<string, { fields: string[]; reason: string }>;
    };
    const full = await loadClimateV2Records();
    for (const id of CLIMATE_V2_PLACE_IDS) {
      const nulls = Object.entries(CLIMATE_V2_OVERLAY_BY_ID[id]!.recentShift).filter(([, v]) => v === null).map(([k]) => k);
      expect(nulls.sort(), id).toEqual([...(shiftWithheld[id]?.fields ?? [])].sort());
      expect(full[id]!.shiftWithheldReason, id).toBe(shiftWithheld[id]?.reason);
    }
    // 2050 then adds the whole regional change to today's figures instead of subtracting a false one.
    const place = { ...PLACES.find(p => p.id === "puerto-escondido-mx")!, projection: undefined };
    expect(regionalDelta(place, "ssp245")).toEqual(regionalDelta({ ...place, id: "no-record" }, "ssp245"));
  });

  it("lazy full records retain WMO comparison + provenance", async () => {
    const byId = await loadClimateV2Records();
    expect(Object.keys(byId)).toHaveLength(PLACES.length);
    const sequim = byId["sequim-wa"]!;
    expect(sequim.periods["rolling-1996-2025"].isWmoStandardNormal).toBe(false);
    expect(sequim.periods["wmo-1991-2020"].isWmoStandardNormal).toBe(true);
    expect(sequim.provenance.length).toBeGreaterThan(0);
    expect(sequim.sources["daymet-v4r1"]).toBeTruthy();
    // Redfield has no representative station: still a documented exception. Its anchor was a point in the
    // Salmon River Reservoir, 252 m off the grid's elevation; since round 31 it is the hamlet itself.
    const redfield = byId["redfield-ny"]!;
    expect(Math.abs(redfield.elevationDeltaM)).toBeLessThan(50);
    expect(redfield.anchor.note).toBeTruthy();
    expect(redfield.validation.status).toBe("reviewed-exception");
    // The east-Gorge entry was a hillside point ~340 m up the wall; since round 23 it sits in Lyle,
    // Washington (108 m), within 100 m of its grid cell, corrected to Dallesport airport.
    const gorge = byId["hood-river-gorge"]!;
    expect(Math.abs(gorge.elevationDeltaM)).toBeLessThan(100);
    expect(gorge.validation.status).toBe("validated");
    expect(gorge.validation.stations[0]!.stationId).toBe("USW00024219");
  });

  it("station-validated places carry their station and a corrected provenance trail", async () => {
    const byId = await loadClimateV2Records();
    const validated = Object.values(byId).filter(r => r.validation.status === "validated");
    expect(validated.length).toBeGreaterThan(40);
    for (const rec of validated) {
      // One station, or two where the rain gauge is not the temperature station (Querétaro).
      expect([1, 2], rec.placeId).toContain(rec.validation.stations.length);
      expect(rec.validation.stations[0]!.distanceKm, rec.placeId).toBeLessThanOrEqual(15);
      // Either the grid was corrected to the station, or the station agreed with
      // the grid closely enough that no correction applies and the record says so.
      const corrected = rec.provenance.some(p => p.fallback === "station-override");
      const confirmed = /No correction needed/.test(rec.validation.notes ?? "") && (rec.validation.bias?.annualTempMaeC ?? 9) < 1.2;
      expect(corrected || confirmed, rec.placeId).toBe(true);
      expect(rec.climateDataConfidence, rec.placeId).toBe("high");
    }
    // Cold-air pools the grid smoothed over now read like their towns' stations.
    expect(byId["stanley-id"]!.periods["wmo-1991-2020"].tempLowC[0]).toBeLessThan(-17);
    expect(byId["crested-butte-co"]!.periods["wmo-1991-2020"].tempLowC[0]).toBeLessThan(-20);
  });
});
