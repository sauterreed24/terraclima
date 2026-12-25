import type { MicroclimateArchetype, Place } from "../types";
import { getAnnualPrecipMm, meanJanLow, meanSummerHigh, meanSummerHumidityPct } from "./climate-metrics";

/** What the pin colours stand for. The reader picks one; the legend spells it out. */
export type MapColorMode = "summer" | "winter" | "rain" | "humidity" | "elevation" | "type";

export interface MapColorClass {
  color: string;
  label: string;
}

export interface MapColorScale {
  id: MapColorMode;
  /** Name in the picker and in tooltips. */
  label: string;
  /** What exactly is measured, for the key. */
  note: string;
  /** Unit word shown once beside the legend ("" when the labels carry it). */
  unit: string;
  classes: readonly MapColorClass[];
  /** The figures between neighbouring classes; none for climate types. */
  edges: readonly string[];
}

const cToF = (c: number) => c * 1.8 + 32;

interface MeasureSpec {
  label: string;
  note: string;
  unit: string;
  /** Value in the unit shown. */
  value: (place: Place) => number | null;
  /** Lower edge of every class but the first. */
  edges: readonly number[];
  colors: readonly string[];
  suffix: string;
}

const MEASURES: Record<Exclude<MapColorMode, "type">, MeasureSpec> = {
  summer: {
    label: "Summer highs",
    note: "Average daily high, June to August.",
    unit: "°F",
    value: p => cToF(meanSummerHigh(p)),
    edges: [65, 75, 82, 90, 100],
    colors: ["#2f6fd6", "#86b6ef", "#f1eadb", "#f6b26b", "#e8662f", "#a81d2b"],
    suffix: "°F",
  },
  winter: {
    label: "Winter lows",
    note: "Average nightly low, December to February. The palest class starts at freezing.",
    unit: "°F",
    value: p => cToF(meanJanLow(p)),
    edges: [0, 15, 32, 45, 55],
    colors: ["#2a3fae", "#3f86e4", "#9cc4f2", "#f1eadb", "#f6b26b", "#e8662f"],
    suffix: "°F",
  },
  rain: {
    label: "Rain and snow",
    note: "Average for a whole year, with snow counted as the water it melts to.",
    unit: "in",
    value: p => getAnnualPrecipMm(p) / 25.4,
    edges: [10, 20, 35, 50, 80],
    colors: ["#f4efdf", "#cde2fb", "#8dbbee", "#4a8bdd", "#235fb3", "#123a78"],
    suffix: " in",
  },
  humidity: {
    label: "Summer humidity",
    note: "Average relative humidity over whole days, June to August.",
    unit: "%",
    value: meanSummerHumidityPct,
    edges: [35, 50, 60, 70, 80],
    colors: ["#f4efdf", "#cdeee2", "#8ad3bd", "#3fae92", "#17806a", "#0a5145"],
    suffix: "%",
  },
  elevation: {
    label: "Elevation",
    note: "Height of the town above sea level.",
    unit: "ft",
    value: p => p.elevationM * 3.28084,
    edges: [500, 2000, 4000, 6000, 8000],
    colors: ["#f4efdf", "#dfd2fb", "#b9a3f3", "#9079e2", "#664cc0", "#40287f"],
    suffix: " ft",
  },
};

/** Five readable families of the 38 climate types; the exact type is in the tooltip. */
const TYPE_FAMILIES: readonly (MapColorClass & { types: readonly MicroclimateArchetype[] })[] = [
  {
    label: "Dry or sheltered",
    color: "#e0a100",
    types: [
      "rain-shadow-sanctuary", "high-desert-escape", "desert-oasis", "badland-steppe", "canyon-sheltered",
      "chinook-corridor", "gap-wind-corridor", "santa-ana-corridor", "mediterranean-pocket", "orchard-valley",
      "thermal-belt", "urban-heat-contrast",
    ],
  },
  {
    label: "Coast, lake or river",
    color: "#2f7fe0",
    types: [
      "cool-summer-maritime", "fog-belt-coast", "lake-moderated", "lake-effect-snowbelt", "coastal-upwelling",
      "hyper-maritime", "fjord-inlet", "river-valley-moderation",
    ],
  },
  {
    label: "Highland or hill country",
    color: "#0f8f6a",
    types: [
      "sky-island-refuge", "eternal-spring-highland", "cloud-forest", "volcanic-upland", "monsoon-edge",
      "mild-winter-foothills", "humidity-refuge", "limestone-karst", "driftless-relief", "piedmont-transition",
    ],
  },
  {
    label: "Cold basin or far north",
    color: "#b28dff",
    types: ["basin-inversion", "cold-air-pool", "frost-hollow", "alpine-tundra", "subarctic-continental"],
  },
  {
    label: "Tropical or hurricane coast",
    color: "#e0503a",
    types: ["tropical-isothermal", "tropical-dry", "hurricane-coast"],
  },
];
const OTHER: MapColorClass = { label: "Other", color: "#c3c9d2" };
const familyByType = new Map(TYPE_FAMILIES.flatMap(f => f.types.map(t => [t, f] as const)));

export const MAP_COLOR_MODES = ["summer", "winter", "rain", "humidity", "elevation", "type"] as const satisfies readonly MapColorMode[];
export const DEFAULT_MAP_COLOR_MODE: MapColorMode = "summer";
const STORAGE_KEY = "terraclima.mapColor.v1";

export function loadMapColorMode(): MapColorMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return MAP_COLOR_MODES.find(mode => mode === saved) ?? DEFAULT_MAP_COLOR_MODE;
  } catch {
    return DEFAULT_MAP_COLOR_MODE;
  }
}

export function saveMapColorMode(mode: MapColorMode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* the choice lasts for this visit */
  }
}

function classLabels({ edges }: MeasureSpec): string[] {
  const n = (v: number) => v.toLocaleString("en-US");
  return [
    `under ${n(edges[0]!)}`,
    ...edges.slice(1).map((hi, i) => `${n(edges[i]!)}–${n(hi)}`),
    `${n(edges.at(-1)!)}+`,
  ];
}

function measureScale(id: keyof typeof MEASURES): MapColorScale {
  const m = MEASURES[id];
  return {
    id,
    label: m.label,
    note: m.note,
    unit: m.unit,
    classes: classLabels(m).map((label, i) => ({ label, color: m.colors[i]! })),
    edges: m.edges.map(edge => edge.toLocaleString("en-US")),
  };
}

const SCALES: Record<MapColorMode, MapColorScale> = {
  summer: measureScale("summer"),
  winter: measureScale("winter"),
  rain: measureScale("rain"),
  humidity: measureScale("humidity"),
  elevation: measureScale("elevation"),
  type: {
    id: "type",
    label: "Climate type",
    note: "The main reason the local climate stands out, in five broad groups.",
    unit: "",
    classes: TYPE_FAMILIES,
    edges: [],
  },
};

export function mapColorScale(mode: MapColorMode): MapColorScale {
  return SCALES[mode];
}

/** Which class of the legend a place falls in; null when there is no figure for it. */
export function placeMapClass(place: Place, mode: MapColorMode): number | null {
  if (mode === "type") {
    const family = familyByType.get(place.archetypes[0]!);
    return family ? TYPE_FAMILIES.indexOf(family) : null;
  }
  const value = MEASURES[mode].value(place);
  if (value == null) return null;
  // Class by the rounded figure the reader sees, so "90°F" is never coloured as 82–90.
  const shown = Math.round(value);
  return MEASURES[mode].edges.filter(edge => shown >= edge).length;
}

export function placeMapColor(place: Place, mode: MapColorMode): string {
  const index = placeMapClass(place, mode);
  return index == null ? OTHER.color : SCALES[mode].classes[index]!.color;
}

/** The figure behind a pin's colour, e.g. "88°F"; null for climate types and gaps. */
export function placeMapValue(place: Place, mode: MapColorMode): string | null {
  if (mode === "type") return null;
  const value = MEASURES[mode].value(place);
  if (value == null) return null;
  // "|| 0": a figure just under zero rounds to -0, which would read "−0°F".
  return `${(Math.round(value) || 0).toLocaleString("en-US")}${MEASURES[mode].suffix}`.replace(/^-/, "−");
}

/** One colour of a group's ring: `index` is the legend class, null for places without a figure. */
export interface MapColorShare {
  index: number | null;
  color: string;
  count: number;
}

/** How many places of a group fall in each class, in legend order. */
export function mapColorMix(places: readonly Place[], mode: MapColorMode): MapColorShare[] {
  const { classes } = SCALES[mode];
  const counts = new Array<number>(classes.length + 1).fill(0);
  for (const p of places) counts[placeMapClass(p, mode) ?? classes.length]! += 1;
  return counts.flatMap((count, i) => count === 0 ? [] : [
    i < classes.length ? { index: i, color: classes[i]!.color, count } : { index: null, color: OTHER.color, count },
  ]);
}

/** Dark or light lettering for a number printed on `hex`. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  // Above this luminance dark lettering has the better contrast.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.186 ? "#070b14" : "#ffffff";
}
