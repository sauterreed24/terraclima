import { describe, expect, it } from "vitest";
import { ARCHETYPES } from "../../data/archetypes";
import { PLACES } from "../../data/places";
import { clusterMapColor, inkOn, MAP_COLOR_MODES, mapColorScale, placeMapColor, placeMapValue } from "../atlas-map-color";
import { getAnnualPrecipMm } from "../climate-metrics";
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

  it("gives a group the colour of its middle place", () => {
    const [low, mid, high] = [10, 1000, 3000].map(elevationM => makePlace({ elevationM }));
    expect(clusterMapColor([high!, low!, mid!], "elevation")).toBe(placeMapColor(mid!, "elevation"));
  });

  it("keeps numbers on coloured pins readable", () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map(i => {
        const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    for (const { color } of MAP_COLOR_MODES.flatMap(m => mapColorScale(m).classes)) {
      const [a, b] = [lum(color), lum(inkOn(color))].sort((x, y) => y - x);
      expect((a! + 0.05) / (b! + 0.05), color).toBeGreaterThanOrEqual(4.5);
    }
  });
});
