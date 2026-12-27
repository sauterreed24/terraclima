import { describe, expect, it } from "vitest";
import { ARCHETYPES } from "../../data/archetypes";
import { PLACES } from "../../data/places";
import { HOME_COLOR_MODES, inkOn, MAP_COLOR_MODES, mapColorMix, mapColorScale, placeMapColor, placeMapValue } from "../atlas-map-color";
import { getAnnualPrecipMm } from "../climate-metrics";
import { buildHomeBaseComparison } from "../home-base";
import { fmtDelta } from "../units";
import { makePlace } from "./test-fixtures";

describe("map pin colours", () => {
  it("never writes zero degrees as minus zero", () => {
    for (const mode of MAP_COLOR_MODES) {
      expect(PLACES.filter(p => /^[-−]0(\D|$)/.test(placeMapValue(p, mode) ?? "")).map(p => p.id), mode).toEqual([]);
    }
  });

  it("explains every colour used on the map in the legend", () => {
    for (const mode of MAP_COLOR_MODES) {
      const legend = new Set(mapColorScale(mode).classes.map(c => c.color));
      const missing = PLACES.filter(p => (mode === "type" ? p.archetypes.length > 0 : placeMapValue(p, mode) != null))
        .filter(p => !legend.has(placeMapColor(p, mode)));
      expect(missing.map(p => p.id), mode).toEqual([]);
    }
  });

  it("puts every climate type in one group", () => {
    const grey = placeMapColor(makePlace({ archetypes: [] }), "type");
    const ungrouped = ARCHETYPES.filter(a => placeMapColor(makePlace({ archetypes: [a.id] }), "type") === grey);
    expect(ungrouped.map(a => a.id)).toEqual([]);
  });

  it("colours a place by the figure it shows, also right at an edge", () => {
    const scale = mapColorScale("elevation");
    expect(scale.edges[1]).toBe("2,000");
    const at = makePlace({ elevationM: 609.5 }); // 1,999.7 ft reads as 2,000 ft
    expect(placeMapValue(at, "elevation")).toBe("2,000 ft");
    expect(placeMapColor(at, "elevation")).toBe(scale.classes[2]!.color);
  });

  it("shows the same rain figure as the profile", () => {
    const p = PLACES[0]!;
    expect(placeMapValue(p, "rain")).toBe(`${Math.round(getAnnualPrecipMm(p) / 25.4)} in`);
  });

  it("counts a group's places by colour, in legend order", () => {
    const at = (elevationM: number) => makePlace({ elevationM });
    const mix = mapColorMix([at(3000), at(10), at(3000), at(1000)], "elevation");
    expect(mix.map(s => s.count)).toEqual([1, 1, 2]);
    expect(mix.map(s => s.color)).toEqual([10, 1000, 3000].map(m => placeMapColor(at(m), "elevation")));
    for (const mode of MAP_COLOR_MODES) {
      const all = mapColorMix(PLACES, mode);
      expect(all.reduce((sum, s) => sum + s.count, 0), mode).toBe(PLACES.length);
      expect(all.map(s => s.index ?? 99), mode).toEqual(all.map(s => s.index ?? 99).sort((a, b) => a - b));
    }
  });

  it("shows the difference from home that the cards show, in a class whose name covers it", () => {
    const home = PLACES.find(p => p.id === "asheville-nc")!;
    for (const mode of HOME_COLOR_MODES) {
      const scale = mapColorScale(mode);
      expect(scale.classes).toHaveLength(scale.edges.length + 1);
      const key = mode === "home-summer" ? "summer-days" : "winter-nights";
      for (const p of PLACES) {
        const shown = placeMapValue(p, mode, home)!;
        const n = shown === "same" ? 0 : Number(shown.replace("−", "-").replace("°F", ""));
        if (p.id !== home.id) {
          const card = buildHomeBaseComparison(home, p).signals.find(s => s.id === key)!;
          expect(Number(fmtDelta(card.delta, "F", { digits: 0 }).replace("−", "-").replace("°F", "")), `${mode} ${p.id}`).toBe(n);
        }
        const name = scale.classes.find(c => c.color === placeMapColor(p, mode, home))!.name!;
        const size = Math.abs(n);
        const step = size <= 3 ? /^within 3°F/ : size <= 9 ? /^4–9°F/ : size <= 19 ? /^10–19°F/ : /^20°F or more/;
        expect(name, `${mode} ${p.id} ${shown}`).toMatch(step);
        if (size > 3) expect(/hotter|warmer/.test(name)).toBe(n > 0);
      }
      expect(placeMapValue(home, mode, home)).toBe("same");
      expect(placeMapValue(home, mode)).toBeNull();
    }
  });

  it("keeps numbers on coloured pins readable", () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map(i => {
        const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    for (const { color } of [...MAP_COLOR_MODES, ...HOME_COLOR_MODES].flatMap(m => mapColorScale(m).classes)) {
      const [a, b] = [lum(color), lum(inkOn(color))].sort((x, y) => y - x);
      expect((a! + 0.05) / (b! + 0.05), color).toBeGreaterThanOrEqual(4.5);
    }
  });
});
