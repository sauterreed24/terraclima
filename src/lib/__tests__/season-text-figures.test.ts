import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PLACES } from "../../data/places";
import { fmtTemp, localizeProse } from "../units";

const SEASONS = { winter: [11, 0, 1], spring: [2, 3, 4], summer: [5, 6, 7], autumn: [8, 9, 10] } as const;
const mean = (values: readonly number[], months: readonly number[]) => months.reduce((sum, m) => sum + values[m]!, 0) / months.length;

// A season card prints its average high and low, then a text that often opens
// with the same two figures. Whole °C in the text turn into a °F one off the
// heading, so those texts carry one decimal where it matters.
describe("season card texts", () => {
  it("open with the figures printed in their own heading", () => {
    const wrong: string[] = [];
    let read = 0;
    for (const place of PLACES) {
      const file = JSON.parse(fs.readFileSync(path.resolve("data/corpus/places", `${place.id}.json`), "utf8")) as { experience?: { seasons?: Record<string, string> } };
      for (const [season, months] of Object.entries(SEASONS)) {
        const text = file.experience?.seasons?.[season] ?? "";
        const m = /^Afternoons[^.;,\d−]{0,25}?(−?[\d.]+)\s?°\s?C(?:,? and (?:the )?nights[^.;,\d−]{0,25}?(−?[\d.]+)\s?°\s?C)?/.exec(text);
        if (!m) continue;
        for (const [said, figure] of [[m[1], mean(place.climate.tempHighC, months)], [m[2], mean(place.climate.tempLowC, months)]] as const) {
          if (!said) continue;
          // A text may quote another span or a range; only the double rounding is checked.
          if (Math.abs(figure - Number(said.replace("−", "-"))) > 0.55) continue;
          read += 1;
          if (localizeProse(`${said} °C`, "F", "imperial").replace("−", "-") !== fmtTemp(figure, "F").replace("−", "-")) wrong.push(`${place.id} ${season}: ${said} for ${figure.toFixed(2)}`);
        }
      }
    }
    expect(read).toBeGreaterThan(500);
    expect(wrong).toEqual([]);
  });
});
