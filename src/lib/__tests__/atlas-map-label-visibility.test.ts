import { describe, expect, it } from "vitest";
import { pinLabelRect, placePinLabels } from "../atlas-map-label-visibility";
import type { Place, Tier } from "../../types";

const place = (id: string, tier: Tier, name = id) => ({ id, tier, name, region: "Oregon", country: "USA" }) as Place;
const viewport = { viewportWidth: 500, viewportHeight: 320 };
const AT = (k: number) => ({ k, x: 0, y: 0 });

describe("placePinLabels", () => {
  it("gives a ranked place the room before its neighbours", () => {
    const pts = [
      { place: place("a", "A", "Alpha Ridge"), x: 200, y: 60 },
      { place: place("b", "C", "Beta Valley"), x: 210, y: 68 },
      { place: place("far", "C", "Lone Town"), x: 60, y: 250 },
    ];
    const labels = placePinLabels(pts, AT(1), undefined, { ...viewport, featuredRankById: new Map([["b", 1]]) });
    expect(labels.get("b")?.side).toBe("right");
    expect(labels.get("a")?.side).not.toBe("right");
    expect(labels.has("far")).toBe(true);
  });

  it("puts a name on the other side of its pin before dropping it", () => {
    const labels = placePinLabels(
      [
        { place: place("a", "A", "Alpha Ridge"), x: 200, y: 60 },
        { place: place("b", "B", "Beta"), x: 195, y: 63 },
        { place: place("c", "C", "Gamma"), x: 198, y: 65 },
      ],
      AT(1.3), undefined, viewport,
    );
    expect(labels.get("a")?.side).toBe("right");
    expect(labels.get("b")?.side).toBe("left");
    expect(labels.has("c")).toBe(false);
  });

  it("never lets two names, a control or another pin overlap", () => {
    const pts = Array.from({ length: 24 }, (_, i) => ({
      place: place(`p${i}`, "B", `Place number ${i}`), x: 20 + ((i * 53) % 330), y: 15 + ((i * 37) % 200),
    }));
    const marks = pts.map(p => ({ id: p.place.id, x: p.x * 1.4, y: p.y * 1.4, r: 8 }));
    const hud = { left: 0, right: 120, top: 200, bottom: 320 };
    const labels = placePinLabels(pts, AT(1.4), undefined, { ...viewport, marks, reservedRects: [hud] });
    const boxes = [...labels].map(([id, label]) => {
      const pt = marks.find(m => m.id === id)!;
      return { id, ...pinLabelRect(pts.find(p => p.place.id === id)!.place, pt.x, pt.y, label) };
    });
    expect(boxes.length).toBeGreaterThan(4);
    const hit = (a: typeof hud, b: typeof hud) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    for (const box of boxes) {
      expect(hit(box, hud)).toBe(false);
      expect(boxes.some(o => o.id !== box.id && hit(box, o))).toBe(false);
      expect(marks.some(m => m.id !== box.id && hit(box, { left: m.x - 8, right: m.x + 8, top: m.y - 8, bottom: m.y + 8 }))).toBe(false);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(500);
    }
  });

  it("always names the open place, with its region, turned away from the edge", () => {
    const labels = placePinLabels(
      [{ place: place("open", "C", "Edge Town"), x: 490, y: 100 }], AT(1), "open", viewport,
    );
    expect(labels.get("open")).toEqual({ mode: "full", side: "left" });
  });
});
