// @vitest-environment jsdom
import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import type { ReliefManifest } from "../lib/atlas-map-relief";

const { manifest, missing } = vi.hoisted(() => {
  const all = (cols: number, rows: number): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) out.push([c, r]);
    return out;
  };
  const m: ReliefManifest = {
    version: 1,
    source: "test",
    attribution: "test",
    projection: { rotate: [100, 0], center: [0, 48], parallels: [29, 55] },
    origin: [-1, -1],
    basePpu: 800,
    tileSize: 512,
    gutter: 1,
    land: {
      overview: { file: "land-overview.webp", bounds: [-1, -1, 1, 1], width: 1600, height: 1600 },
      levels: [
        { level: 1, ppu: 1600, metersPerPixel: 3982, tiles: all(7, 7) },
        { level: 2, ppu: 3200, metersPerPixel: 1991, tiles: all(13, 13) },
        { level: 3, ppu: 6400, metersPerPixel: 995, tiles: all(25, 25) },
      ],
    },
    ocean: {
      overview: { file: "ocean-overview.webp", bounds: [-1, -1, 1, 1], width: 1600, height: 1600 },
      levels: [],
    },
  };
  return { manifest: m, missing: new Set<string>() };
});

vi.mock("../lib/atlas-map-relief-assets", () => ({
  getReliefManifest: () => manifest,
  reliefImageUrl: (file: string) => (missing.has(file) ? null : `/assets/${file}`),
}));

import { AtlasReliefLayer } from "../components/AtlasReliefLayer";

const BASE = { kind: "land" as const, width: 1000, height: 600, rich: true, coarsePointer: false, fade: true };
const CONTINENT = { k: 1, x: 0, y: 0 };
const ZOOMED = { k: 2.4, x: -700, y: -420 };
const CLOSE = { k: 6, x: -2500, y: -1500 };

function mount(props: Partial<ComponentProps<typeof AtlasReliefLayer>> = {}) {
  return render(
    <svg>
      <AtlasReliefLayer {...BASE} view={CONTINENT} {...props} />
    </svg>,
  );
}

const images = (root: HTMLElement) => [...root.querySelectorAll("image")];
const keys = (root: HTMLElement) => images(root).map(el => el.getAttribute("data-relief-tile"));
const opacity = (el: Element) => (el as SVGElement).style.opacity;

describe("AtlasReliefLayer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    missing.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("mounts only the overview at the continental view, hidden from pointers and assistive tech", () => {
    const { container } = mount();
    const group = container.querySelector("g.map-relief")!;
    expect(group.getAttribute("aria-hidden")).toBe("true");
    expect(group.getAttribute("pointer-events")).toBe("none");
    expect(group.getAttribute("data-relief-level")).toBe("0");
    expect(keys(container)).toEqual(["land-overview"]);
    const [overview] = images(container);
    expect(overview!.getAttribute("href")).toBe("/assets/land-overview.webp");
    // bounds [-1, 1] on a 1000 px wide map: x = 500 − 950, width = 1900.
    expect(Number(overview!.getAttribute("x"))).toBeCloseTo(-450, 6);
    expect(Number(overview!.getAttribute("width"))).toBeCloseTo(1900, 6);
    expect(overview!.getAttribute("preserveAspectRatio")).toBe("none");
  });

  it("keeps the overview invisible until it has loaded, then reports ready", () => {
    const onReady = vi.fn();
    const { container } = mount({ onReady });
    const [overview] = images(container);
    expect(opacity(overview!)).toBe("0");
    expect(onReady).not.toHaveBeenCalled();
    fireEvent.load(overview!);
    expect(opacity(overview!)).toBe("1");
    expect(onReady).toHaveBeenLastCalledWith(true);
  });

  it("reports a failed overview and stays mounted without throwing", () => {
    const onReady = vi.fn();
    const { container } = mount({ onReady });
    fireEvent.error(images(container)[0]!);
    expect(onReady).toHaveBeenLastCalledWith(false);
    expect(opacity(images(container)[0]!)).toBe("0");
    expect(container.querySelector("g.map-relief")).not.toBeNull();
  });

  it("reports not ready when the overview file was never shipped", () => {
    missing.add("land-overview.webp");
    const onReady = vi.fn();
    const { container } = mount({ onReady });
    expect(images(container)).toHaveLength(0);
    expect(onReady).toHaveBeenLastCalledWith(false);
  });

  it("adds finer tiles for the settled view and shows each only once loaded", () => {
    const { container } = mount({ view: ZOOMED });
    expect(container.querySelector("g.map-relief")!.getAttribute("data-relief-level")).toBe("2");
    const tiles = images(container).filter(el => el.getAttribute("data-relief-tile")!.startsWith("land-2-"));
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.every(el => opacity(el) === "0")).toBe(true);
    fireEvent.load(tiles[0]!);
    expect(opacity(tiles[0]!)).toBe("1");
    // A tile that fails is left transparent; the overview under it still shows.
    fireEvent.error(tiles[1]!);
    expect(opacity(tiles[1]!)).toBe("0");
    expect(keys(container)[0]).toBe("land-overview");
  });

  it("keeps the previous level under the new one until every new tile has settled", () => {
    const { container, rerender } = mount({ view: ZOOMED });
    for (const el of images(container)) fireEvent.load(el);
    const before = keys(container).filter(k => k!.startsWith("land-2-"));
    expect(before.length).toBeGreaterThan(0);

    rerender(<svg><AtlasReliefLayer {...BASE} view={CLOSE} /></svg>);
    const mixed = keys(container);
    expect(mixed.some(k => k!.startsWith("land-3-"))).toBe(true);
    // Old tiles are still mounted and still visible, beneath (before) the new ones.
    for (const k of before) expect(mixed).toContain(k);
    expect(mixed.indexOf(before[0]!)).toBeLessThan(mixed.findIndex(k => k!.startsWith("land-3-")));
    const old = container.querySelector(`[data-relief-tile="${before[0]}"]`)!;
    expect(opacity(old)).toBe("1");

    // Time alone does not drop them: the new tiles have not loaded yet.
    act(() => { vi.advanceTimersByTime(2000); });
    expect(keys(container)).toContain(before[0]);

    for (const el of images(container)) {
      if (el.getAttribute("data-relief-tile")!.startsWith("land-3-")) fireEvent.load(el);
    }
    act(() => { vi.advanceTimersByTime(400); });
    act(() => { vi.advanceTimersByTime(400); });
    const after = keys(container);
    expect(after.some(k => k!.startsWith("land-2-"))).toBe(false);
    expect(after.some(k => k!.startsWith("land-3-"))).toBe(true);
  });

  it("drops outgoing tiles at once when fading is off (reduced motion)", () => {
    const { container, rerender } = mount({ view: ZOOMED, fade: false });
    for (const el of images(container)) fireEvent.load(el);
    expect(images(container)[0]!.style.transition).toBe("");
    rerender(<svg><AtlasReliefLayer {...BASE} fade={false} view={CONTINENT} /></svg>);
    act(() => { vi.advanceTimersByTime(1); });
    expect(keys(container)).toEqual(["land-overview"]);
  });

  it("limits touch devices to level 2 and data-saver to the overview", () => {
    const touch = mount({ view: CLOSE, coarsePointer: true });
    expect(touch.container.querySelector("g.map-relief")!.getAttribute("data-relief-level")).toBe("2");
    touch.unmount();

    Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true } });
    try {
      const saver = mount({ view: CLOSE });
      expect(keys(saver.container)).toEqual(["land-overview"]);
    } finally {
      Reflect.deleteProperty(navigator, "connection");
    }
  });
});
