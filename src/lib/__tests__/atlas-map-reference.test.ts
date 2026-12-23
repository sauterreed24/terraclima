import { geoContains } from "d3-geo";
import { feature } from "topojson-client";
import { describe, expect, it } from "vitest";
import { PLACES } from "../../data/places";
import { loadAtlasMapDetail, loadFineCoast } from "../atlas-map-detail";
import { cityFloor, placeReferenceLabels } from "../atlas-map-reference";

const VIEW = { k: 1, x: 0, y: 0 };

describe("placeReferenceLabels", () => {
  const states = [{ name: "Oregon", x: 100, y: 100 }, { name: "Idaho", x: 220, y: 100 }];
  const cities = [{ name: "Portland", x: 80, y: 60, people: 1875 }, { name: "Salem", x: 80, y: 62, people: 230 }];

  it("adds states first, then larger cities, then smaller ones", () => {
    const at = (scale: number) => placeReferenceLabels(states, cities, VIEW, { width: 400, height: 300, scale }, []);
    expect(at(1000)).toEqual({ states: [], cities: [] });
    expect(at(1600).states.map(s => s.name)).toEqual(["Oregon", "Idaho"]);
    expect(at(4000).cities.map(c => c.name)).toEqual(["Portland"]);
    expect(cityFloor(1600)).toBeNull();
  });

  it("moves a state name off a pin and drops a city with no room", () => {
    const pin = { left: 92, right: 108, top: 92, bottom: 108 };
    const got = placeReferenceLabels(states, cities, VIEW, { width: 400, height: 300, scale: 12000 }, [pin]);
    const oregon = got.states.find(s => s.name === "Oregon")!;
    expect([oregon.dx, oregon.dy]).not.toEqual([0, 0]);
    const alone = placeReferenceLabels([], cities, VIEW, { width: 400, height: 300, scale: 12000 }, [pin]);
    expect(alone.cities.map(c => c.name)).toEqual(["Portland"]);
  });
});

describe("close-up map data", () => {
  it("covers all three countries and puts inland places inside their own", async () => {
    const detail = await loadAtlasMapDetail();
    expect(detail.states).toHaveLength(94);
    expect(detail.cities.length).toBeGreaterThan(300);
    expect(detail.cities.map(c => c.people)).toEqual([...detail.cities.map(c => c.people)].sort((a, b) => b - a));
    const coast = await loadFineCoast();
    const { features } = feature(coast, coast.objects.countries);
    const names = { USA: "United States of America", Canada: "Canada", Mexico: "Mexico" } as const;
    const outside = PLACES.filter(p => p.elevationM > 60).filter(p => (
      !geoContains(features.find(f => f.properties?.name === names[p.country])!, [p.lon, p.lat])
    ));
    expect(outside.map(p => p.id)).toEqual([]);
  });
});
