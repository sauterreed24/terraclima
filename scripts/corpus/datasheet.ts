/**
 * Data sheet for one or more places: the measured figures a writer or checker
 * may quote. Prose must take its numbers from here, never from memory.
 *
 *   npx tsx scripts/corpus/datasheet.ts sequim-wa [more ids] > sheet.json
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const bundle = JSON.parse(readFileSync(`${ROOT}src/data/generated/climate-v2/records.json`, "utf8"));
const atlasRecords: any[] = Array.isArray(bundle) ? bundle : bundle.records ?? Object.values(bundle)[0];
// Places still being written (data/corpus/drafts) have their records beside them.
const draftPath = `${ROOT}data/corpus/drafts/climate-records.json`;
const records: any[] = [...atlasRecords, ...(existsSync(draftPath) ? JSON.parse(readFileSync(draftPath, "utf8")) : [])];
const r1 = (n: number) => Math.round(n * 10) / 10;
const mean = (a: number[]) => r1(a.reduce((s, v) => s + v, 0) / a.length);
const pick = (a: number[], idx: number[]) => idx.map(i => a[i]!);

export function dataSheet(id: string) {
  const rec = records.find(r => r.placeId === id);
  if (!rec) return { id, error: "no climate record yet" };
  const c = rec.periods["rolling-1996-2025"];
  const seasons = { winter: [11, 0, 1], spring: [2, 3, 4], summer: [5, 6, 7], autumn: [8, 9, 10] } as const;
  return {
    id,
    basis: "Daymet V4 R1 daily 1 km grid, 1996–2025 means" + (rec.validation?.status === "validated" ? ", corrected to a nearby station" : ""),
    validation: { status: rec.validation?.status, notes: rec.validation?.notes, confidence: rec.climateDataConfidence },
    elevation: { authoredM: rec.anchor?.elevationM, gridCellM: rec.gridElevationM, differenceM: rec.elevationDeltaM },
    monthly: { highC: c.tempHighC, lowC: c.tempLowC, precipMm: c.precipMm, humidityPct: c.humidity },
    seasonal: Object.fromEntries(Object.entries(seasons).map(([k, idx]) => [k, {
      meanHighC: mean(pick(c.tempHighC, [...idx])), meanLowC: mean(pick(c.tempLowC, [...idx])),
      precipMm: r1(pick(c.precipMm, [...idx]).reduce((s, v) => s + v, 0)),
    }])),
    annual: {
      precipMm: c.annualPrecipMm, warmestMonthHighC: Math.max(...c.tempHighC), coldestMonthLowC: Math.min(...c.tempLowC),
      frostFreeDays: c.frostFreeDays, frostDays: c.frostDays, daysAbove35C: c.heatDays35C, nightsAbove20C: c.warmNights20C,
      growingDegreeDaysBase10C: c.gdd10, summerDayNightSwingC: c.diurnalSummerC, winterDayNightSwingC: c.diurnalWinterC,
      snowpackDays: c.snowpackDays,
      // Hardiness zones rest on 1991–2020, so that is the one texts quote.
      coldestNightOfAnAverageYearC: rec.periods["wmo-1991-2020"]?.extremeMinC, coldestNight1996to2025C: c.extremeMinC, wettest5DayMm: c.rx5dayMm, longestDrySpellDays: c.maxDrySpellDays,
    },
    changeSince1991to2020: rec.recentShift,
    notes: [
      "Daymet snow is snow water on the ground, not snowfall. Do not state snowfall in cm from this sheet.",
      "Sunshine hours are not measured here. Do not state hours or percent of sunshine as measured.",
    ],
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(JSON.stringify(process.argv.slice(2).map(dataSheet), null, 1));
}
