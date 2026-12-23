import { rectsIntersect, type MapScreenRect } from "./atlas-map-label-visibility";

/** A state, province or city to letter behind the pins, in map units. */
export interface ReferenceSpot {
  name: string;
  x: number;
  y: number;
  /** City size in thousands; absent for states and provinces. */
  people?: number;
}

export interface ReferenceLabel extends ReferenceSpot {
  /** Offset of the lettering from the spot, in screen pixels. */
  dx: number;
  dy: number;
  anchor: "middle" | "start" | "end";
}

/** Map widths (px across the projection's unit) at which each layer starts. */
export const STATE_NAMES_FROM_SCALE = 1500;
export const FINE_COAST_FROM_SCALE = 1500;
const CITY_STEPS: readonly (readonly [scale: number, people: number])[] = [
  [2400, 2500], [3600, 900], [5200, 400], [7600, 180], [11000, 0],
];

/** Smallest city (in thousands) worth lettering at this scale; null for none. */
export function cityFloor(scale: number): number | null {
  return [...CITY_STEPS].reverse().find(([from]) => scale >= from)?.[1] ?? null;
}

const STATE_SEATS = [[0, 0], [0, -16], [0, 16], [-34, 0], [34, 0], [0, -32], [0, 32], [-34, -18], [34, -18], [-34, 18], [34, 18]] as const;

/**
 * Letter states and cities where nothing else is: `blocked` holds every pin,
 * group, place name and control already on screen.
 */
export function placeReferenceLabels(
  states: readonly ReferenceSpot[],
  cities: readonly ReferenceSpot[],
  view: { k: number; x: number; y: number },
  viewport: { width: number; height: number; scale: number },
  blocked: readonly MapScreenRect[],
): { states: ReferenceLabel[]; cities: ReferenceLabel[] } {
  const taken = [...blocked];
  const free = (box: MapScreenRect) => box.left >= 2 && box.right <= viewport.width - 2
    && box.top >= 2 && box.bottom <= viewport.height - 2
    && !taken.some(other => rectsIntersect(box, other, 3));
  const onScreen = (s: ReferenceSpot) => {
    const x = s.x * view.k + view.x;
    const y = s.y * view.k + view.y;
    return { x, y, visible: x > 0 && x < viewport.width && y > 0 && y < viewport.height };
  };
  const out = { states: [] as ReferenceLabel[], cities: [] as ReferenceLabel[] };

  if (viewport.scale >= STATE_NAMES_FROM_SCALE) {
    for (const s of states) {
      const at = onScreen(s);
      if (!at.visible) continue;
      const half = s.name.length * 4.3;
      for (const [dx, dy] of STATE_SEATS) {
        const box = { left: at.x + dx - half, right: at.x + dx + half, top: at.y + dy - 7, bottom: at.y + dy + 7 };
        if (!free(box)) continue;
        taken.push(box);
        out.states.push({ ...s, dx, dy, anchor: "middle" });
        break;
      }
    }
  }

  const floor = cityFloor(viewport.scale);
  if (floor != null) {
    for (const c of cities) {
      if ((c.people ?? 0) < floor) break;
      const at = onScreen(c);
      if (!at.visible) continue;
      const width = c.name.length * 5.6;
      for (const anchor of ["start", "end"] as const) {
        const dx = anchor === "start" ? 6 : -6;
        const box = {
          left: anchor === "start" ? at.x - 3 : at.x - 6 - width,
          right: anchor === "start" ? at.x + 6 + width : at.x + 3,
          top: at.y - 7,
          bottom: at.y + 7,
        };
        if (!free(box)) continue;
        taken.push(box);
        out.cities.push({ ...c, dx, dy: 0, anchor });
        break;
      }
    }
  }
  return out;
}
