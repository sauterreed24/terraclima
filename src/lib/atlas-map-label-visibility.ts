import type { Place, Tier } from "../types";
import type { MapViewState } from "./atlas-map-fit";
import { placeMapSecondaryLine, placeMapTitle } from "./atlas-map-label";

/** `name` letters the place; `full` adds its region (the open place only). */
export interface MapPinLabel {
  mode: "name" | "full";
  side: "left" | "right";
}

const TIER_RANK: Record<Tier, number> = { A: 3, B: 2, C: 1 };

/** Gap between the pin's centre and its lettering. */
export const PIN_LABEL_GAP_PX = 13;

export interface MapPinLabelOptions {
  viewportWidth: number;
  viewportHeight: number;
  featuredRankById?: ReadonlyMap<string, number>;
  /** The reader's home base: named right after the open place. */
  homeId?: string;
  /** Screen rectangles under map controls: a name never slides under one. */
  reservedRects?: readonly MapScreenRect[];
  /** Other marks a name must not cover: every pin and group on screen, as circles. */
  marks?: readonly { id: string; x: number; y: number; r: number }[];
}

/** Axis-aligned rectangle in map-viewport pixels. */
export interface MapScreenRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function rectsIntersect(a: MapScreenRect, b: MapScreenRect, gutter = 0): boolean {
  return a.right + gutter > b.left && a.left - gutter < b.right && a.bottom + gutter > b.top && a.top - gutter < b.bottom;
}

/** Pin name as set on the map: about 6.6 px a letter at 12 px semibold. */
export function pinLabelWidth(place: Place, mode: MapPinLabel["mode"]): number {
  const title = placeMapTitle(place.name).length * 6.6;
  return Math.ceil(mode === "full" ? Math.max(title, placeMapSecondaryLine(place).length * 5.8) : title);
}

export function pinLabelRect(place: Place, x: number, y: number, { mode, side }: MapPinLabel): MapScreenRect {
  const width = pinLabelWidth(place, mode);
  const left = side === "right" ? x + PIN_LABEL_GAP_PX : x - PIN_LABEL_GAP_PX - width;
  const half = mode === "full" ? 16 : 8;
  return { left, right: left + width, top: y - half, bottom: y + half };
}

/**
 * Choose which places are named, and on which side of the pin. The open place
 * always is; ranked places come next, then the rest while there is room (on
 * the wide view most places stand in groups, so only lone pins are named). A
 * name that fits on neither side is left out: better none than one under
 * another.
 */
export function placePinLabels(
  pts: readonly { place: Place; x: number; y: number }[],
  view: MapViewState,
  selectedId: string | undefined,
  opts: MapPinLabelOptions,
): ReadonlyMap<string, MapPinLabel> {
  const out = new Map<string, MapPinLabel>();
  const taken: MapScreenRect[] = [];
  const rankOf = (id: string) => opts.featuredRankById?.get(id);
  const score = (place: Place) => {
    if (place.id === selectedId) return 1000;
    if (place.id === opts.homeId) return 500;
    const rank = rankOf(place.id);
    return rank ? 100 - rank : TIER_RANK[place.tier] - place.name.length / 100;
  };
  const candidates = pts
    .map(pt => ({ place: pt.place, x: pt.x * view.k + view.x, y: pt.y * view.k + view.y }))
    .sort((a, b) => score(b.place) - score(a.place) || a.place.id.localeCompare(b.place.id));

  for (const pt of candidates) {
    const selected = pt.place.id === selectedId;
    const mode = selected ? "full" : "name";
    const seats = (["right", "left"] as const).map(side => ({ mode, side }) satisfies MapPinLabel);
    const fits = (label: MapPinLabel) => {
      const box = pinLabelRect(pt.place, pt.x, pt.y, label);
      return box.left >= 4 && box.right <= opts.viewportWidth - 4
        && box.top >= 2 && box.bottom <= opts.viewportHeight - 2
        && !taken.some(other => rectsIntersect(box, other, 3))
        && !opts.reservedRects?.some(rect => rectsIntersect(box, rect, 4))
        && !opts.marks?.some(m => m.id !== pt.place.id
          && rectsIntersect(box, { left: m.x - m.r, right: m.x + m.r, top: m.y - m.r, bottom: m.y + m.r }));
    };
    const label = seats.find(fits)
      ?? (selected ? seats[pt.x > opts.viewportWidth * 0.62 ? 1 : 0] : undefined);
    if (!label) continue;
    out.set(pt.place.id, label);
    taken.push(pinLabelRect(pt.place, pt.x, pt.y, label));
  }
  return out;
}
