import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { geoPath } from "d3-geo";
import type { GeoProjection } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { FeatureCollection, Geometry } from "geojson";
import { Info, Maximize2, Minus, Plus, RotateCw, X } from "lucide-react";
import type { Place } from "../types";
import { ARCHETYPE_BY_ID } from "../data/archetypes";
import { useFocusTrap } from "../hooks/use-focus-trap";
import { useUnits } from "../lib/units";
import { atlasLandFeatureCollection, getCachedAtlasTopology, loadAtlasTopology, type AtlasTopology } from "../lib/atlas-map-topology";
import {
  getCachedAtlasHydrography,
  loadAtlasHydrography,
  riverTier,
  riverTierOpacity,
  type AtlasHydrography,
  type RiverTier,
} from "../lib/atlas-map-hydrography";
import { physicalLabelOpacity, projectPhysicalLabels, type PhysicalLabelKind } from "../lib/atlas-map-physical-labels";
import { estimateMapLabelWidth, placeMapLabels, type MapLabelObstacle, type MapLabelRequest } from "../lib/atlas-map-label-placement";
import { motionPolicy, useRichVisualEffects } from "../lib/device-profile";
import { atlasScreenProjection } from "../lib/atlas-map-projection";
import type { AtlasReliefLayerProps } from "./AtlasReliefLayer";

type AtlasReliefLayerComponent = ComponentType<AtlasReliefLayerProps>;
import {
  atlasSafeAreaForChrome,
  contentBBoxFromPoints,
  ensurePointVisible,
  fitMapViewToPoints,
  isPointInSafeFrame,
  mapPointToScreen,
  viewForViewportResize,
  type MapSafeArea,
  type MapViewState,
} from "../lib/atlas-map-fit";
import {
  atlasClusterFocusId,
  endpointMarkerId,
  isMarkerKeyboardTarget,
  nextMarkerId,
  type AtlasArrowDirection,
  type AtlasMarkerLayoutPoint,
} from "../lib/atlas-map-keyboard";
import {
  firstTwoPointers,
  formatLatLon,
  haversineKm,
  pointerDistance,
  svgPointFromClient,
} from "../lib/atlas-map-geometry";
import {
  clampZoom,
  MAX_ZOOM,
  MIN_ZOOM,
  wheelDeltaConsumable,
  wheelZoomFactor as wheelZoomFactorImpl,
  zoomAtScreenPoint,
} from "../lib/atlas-map-zoom";
import { updateScaleBar } from "../lib/atlas-map-scale-bar";

/** Re-export so existing imports of `wheelZoomFactor` from this component
 *  (notably the dom-test that imports it from "../components/AtlasMap")
 *  keep working unchanged. */
export const wheelZoomFactor = wheelZoomFactorImpl;

/** How long after a page-scroll wheel tick the map keeps yielding the wheel. */
const PAGE_WHEEL_HANDOFF_MS = 420;
import {
  canClusterSeparateAtZoom,
  clusterMapPoints,
  fitMapViewToCluster,
  type AtlasClusterItem,
} from "../lib/atlas-map-cluster";
import { layoutAtlasMapPins } from "../lib/atlas-map-pin-layout";
import { separateClustersFromPins } from "../lib/atlas-map-cluster-separation";
import { defaultRankBadgeOffset, layoutRankBadges } from "../lib/atlas-map-rank-badges";
import { placeMapSecondaryLine, truncateMapTitle } from "../lib/atlas-map-label";
import { computePinLabelModes, type MapPinLabelMode, type MapScreenRect } from "../lib/atlas-map-label-visibility";
import {
  ATLAS_DEFAULT_TOUCH_MODE,
  atlasTouchActionForMode,
  needsAtlasScrollEscape,
  resolveAtlasMapInteractive,
  type AtlasTouchMode,
} from "../lib/atlas-map-touch-gesture";
import { useAtlasMapViewCommit } from "../hooks/use-atlas-map-view";
import { useMediaQuery } from "../hooks/use-media-query";
import { AtlasMapTooltip } from "./AtlasMapTooltip";
import { AtlasMapClusterPicker, pluralCount } from "./atlas-map/AtlasMapClusterPicker";
import { CLIMATE_NORMALS_PERIOD } from "../lib/atlas-metadata";
import { getPlaceVisualSignature } from "../lib/place-visual-signature";

// Topojson atlas data lives in the `atlas-data` Rollup chunk (~74 kB gz).
// Loading it eagerly would block first paint even though the UI shell
// (ocean, projection math, markers, legend, scale bar, compass) is perfectly
// happy to render without it. Instead we dynamically import both datasets on
// mount — the map appears instantly with markers on a warm ocean, and the
// country / state polygons fade in one frame after the chunk arrives.
interface Props {
  places: Place[];
  selectedId?: string;
  onSelect: (id: string) => void;
  featuredIds?: readonly string[];
  featuredLabel?: string;
  onEmptyRecovery?: () => void;
  emptyRecoveryLabel?: string;
  bookmarkIds?: ReadonlySet<string>;
  onToggleBookmark?: (id: string) => void;
  onMapEngaged?: () => void;
  width?: number;
  height?: number;
}

const MOBILE_CLUSTER_RADIUS_PX = 48;
const DESKTOP_CLUSTER_RADIUS_PX = 36;
const MOBILE_CLUSTER_LABEL_ZOOM_CUTOFF = 1.95;
const DESKTOP_CLUSTER_LABEL_ZOOM_CUTOFF = 1.7;
const DESKTOP_MARKER_CULL_ZOOM_CUTOFF = 1.7;
const MOBILE_PIN_MIN_SPACING_PX = 48;
const DESKTOP_PIN_MIN_SPACING_PX = 40;
const MOBILE_PIN_MAX_OFFSET_PX = 54;
const DESKTOP_PIN_MAX_OFFSET_PX = 50;
const MOBILE_CLUSTER_ENABLE_MIN_POINTS = 18;
const DESKTOP_CLUSTER_ENABLE_MIN_POINTS = 60;
const CLUSTER_VISUAL_BANDS = [
  { max: 3, band: "small", outerR: 14.5, innerR: 11, fontSize: 11.5, textY: 4 },
  { max: 8, band: "standard", outerR: 17, innerR: 13, fontSize: 12.5, textY: 4.4 },
  { max: 24, band: "dense", outerR: 20, innerR: 15.5, fontSize: 13.5, textY: 4.8 },
  { max: Number.POSITIVE_INFINITY, band: "mass", outerR: 23.5, innerR: 18.5, fontSize: 14.5, textY: 5.2 },
] as const;

/** Candidate screen-pixel offsets for country names, in preference order. */
const COUNTRY_LABEL_CANDIDATES: readonly (readonly [number, number])[] = [
  [0, 0], [0, -24], [0, 24], [-64, 0], [64, 0],
  [-56, -26], [56, -26], [-56, 26], [56, 26],
  [0, -48], [0, 48], [-112, -12], [112, -12], [-112, 14], [112, 14],
];
/** Small slides tried around each alternate (non-primary) country seat. */
const COUNTRY_LABEL_SEAT_NUDGES: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = [];
  for (let dx = -40; dx <= 40; dx += 8) {
    for (let dy = -24; dy <= 24; dy += 8) out.push([dx, dy]);
  }
  // Nearest slides first; ties prefer staying on the seat's own line.
  return out.sort((a, b) => Math.hypot(a[0], a[1] * 1.5) - Math.hypot(b[0], b[1] * 1.5));
})();
/**
 * Country-name seats in preference order (lon/lat). The first is the classic
 * centred seat; the rest sit over quieter parts of the country so a name can
 * step out from under a pin-dense region instead of disappearing.
 */
const COUNTRY_LABEL_SEATS: readonly {
  id: string;
  label: string;
  /** Scales how far the name may slide from a seat (small countries: less). */
  slide: number;
  /** Whether the wide classic slides around the primary seat stay on land. */
  wideSlides: boolean;
  seats: readonly (readonly [number, number])[];
}[] = [
  {
    id: "usa",
    label: "UNITED STATES",
    slide: 1,
    wideSlides: true,
    seats: [[-98.0, 40.5], [-100.5, 46.2], [-99.5, 43.5], [-87.0, 33.2], [-100.0, 36.5], [-92.5, 38.5], [-106.5, 43.2], [-98.5, 33.0]],
  },
  {
    id: "canada",
    label: "CANADA",
    slide: 1,
    wideSlides: true,
    seats: [[-98.0, 58.0], [-108.0, 56.5], [-88.0, 52.5], [-112.0, 61.5], [-74.0, 53.5]],
  },
  {
    id: "mexico",
    label: "MÉXICO",
    slide: 0.45,
    wideSlides: false,
    seats: [[-102.0, 23.5], [-105.0, 27.6], [-103.3, 25.6], [-106.8, 29.6], [-100.5, 21.6], [-99.6, 26.0]],
  },
];
/** Tighter fallback setting for a country name: less tracking, one size down. */
const COUNTRY_LABEL_COMPACT_SCALE = 0.92;
const COUNTRY_LABEL_COMPACT_TRACKING_EM = 0.16;
/** Smallest setting, for maps where even the compact name finds no seat. */
const COUNTRY_LABEL_TIGHT_SCALE = 0.84;
const COUNTRY_LABEL_TIGHT_TRACKING_EM = 0.08;
const COUNTRY_LABEL_STACK_LEADING = 1.18;
/** Tight settings of a country name: one line, then (two words) stacked. */
function countryLabelFallbacks(label: string, tightW: number, roomPx: number, fontPx: number) {
  const out: { variant: string; halfW: number; halfH?: number }[] = [];
  if (tightW <= roomPx || !label.includes(" ")) out.push({ variant: "tight", halfW: tightW / 2 });
  const words = label.split(" ");
  if (words.length === 2) {
    const widest = Math.max(words[0]!.length, words[1]!.length) / label.length;
    out.push({ variant: "stacked", halfW: (tightW * widest) / 2, halfH: 6 + (fontPx * COUNTRY_LABEL_STACK_LEADING) / 2 });
  }
  return out;
}
/** A country name may sit partly behind pins only up to this share of its length. */
const COUNTRY_LABEL_MAX_COVER = 0.3;
/**
 * Last-resort seats just offshore (lon/lat), for small maps whose badges
 * leave no room on the land itself: a small name set clear beside its
 * coast, the way an atlas letters a crowded country, beats no name at all.
 */
const COUNTRY_LABEL_OFFSHORE_SEATS: Record<string, readonly (readonly [number, number, number, number])[]> = {
  // [lon, lat, push x, push y]: the name backs away from the coast along the
  // push direction until it clears the badges.
  usa: [[-73.5, 32.5, 1, 0], [-71, 36, 1, 0]],
  mexico: [[-93, 23.5, 0, 0], [-112, 19.5, -0.8, 0.6], [-116, 23.5, -1, 0]],
};
const COUNTRY_LABEL_OFFSHORE_NUDGES: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = [];
  for (let t = 0; t <= 64; t += 8) {
    for (const d of [0, 8, -8, 16, -16, 32, -32, 48, -48]) out.push([t, d]);
  }
  return out;
})();
const OCEAN_LABEL_CANDIDATES: readonly (readonly [number, number])[] = [[0, 0], [0, -22], [0, 22], [-48, 0], [48, 0]];
const SEA_LABEL_CANDIDATES: readonly (readonly [number, number])[] = [[0, 0], [0, -13], [0, 13]];
const STATIC_LABEL_CANDIDATES: readonly (readonly [number, number])[] = [[0, 0]];
const COUNTRY_LABEL_FONT_PX = 12.5;
const COUNTRY_LABEL_TRACKING_EM = 0.3;

function clusterVisualForCount(count: number) {
  return CLUSTER_VISUAL_BANDS.find(band => count <= band.max) ?? CLUSTER_VISUAL_BANDS[CLUSTER_VISUAL_BANDS.length - 1];
}

function clusterPlacePreview(points: readonly ClusterPoint[]): string {
  const names = points
    .map(point => point.place.name)
    .filter((name, index, all) => all.indexOf(name) === index);
  if (names.length === 0) return "";
  if (names.length === 1) return ` around ${names[0]}`;
  if (names.length === 2) return ` around ${names[0]} and ${names[1]}`;
  return ` including ${names[0]}, ${names[1]}, and ${names.length - 2} more`;
}

type ClusterPoint = { place: Place; x: number; y: number; id: string };
type RenderedClusterPoint = ClusterPoint & {
  anchorX: number;
  anchorY: number;
  offsetPx: number;
  needsLeader: boolean;
  crowded: boolean;
  /** Rank-badge offset in inverse-scaled marker local space (featured pins only). */
  badgeDx?: number;
  badgeDy?: number;
  badgeFanned?: boolean;
};

type ClimateRibbon = {
  id: string;
  /** Lettered along the band at mid zoom so the corridor explains itself. */
  label: string;
  d: string;
  color: string;
  width: number;
  opacity: number;
  dash?: string;
};

type AtlasMapReadout = {
  accentRgb: string;
  ariaLabel: string;
  headline: string;
  items: Array<{
    label: string;
    value: string;
    detail: string;
  }>;
};

/** Microclimate driver legend — lives on the dark map chrome with high-contrast labels. */
function MapLegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <span
        className="inline-block w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-[rgba(255,255,255,0.45)]"
        style={{ background: color }}
        aria-hidden
      />
      <span className="font-medium text-[rgba(245,250,255,0.98)] [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">{label}</span>
    </span>
  );
}

/** Compact north arrow for the bottom-left cartography cluster. The map is a
 *  fixed north-up Albers projection, so this reads as orientation furniture
 *  (paired with the scale bar) rather than an interactive control. */
function MapCompassGlyph() {
  return (
    <div className="map-compass" aria-hidden>
      <svg viewBox="0 0 40 40" width="40" height="40" focusable="false" role="presentation">
        <circle cx="20" cy="20" r="16.5" fill="rgba(13,20,32,0.78)" stroke="rgba(170,193,220,0.5)" strokeWidth="1" />
        <circle cx="20" cy="20" r="12.5" fill="none" stroke="rgba(170,193,220,0.2)" strokeWidth="0.6" strokeDasharray="2 2.4" />
        {/* East–west crossbar (quiet), then the north–south needle on top. */}
        <path d="M6 20 L20 17.4 L34 20 L20 22.6 Z" fill="rgba(195,228,241,0.26)" />
        <path d="M20 33.5 L22.6 20 L20 20 Z" fill="rgba(158,182,210,0.55)" />
        <path d="M20 7 L22.6 20 L20 20 Z" fill="rgba(247,219,164,0.95)" />
        <path d="M20 7 L17.4 20 L20 20 Z" fill="rgba(255,238,200,0.78)" />
        <circle cx="20" cy="20" r="1.5" fill="rgba(230,242,252,0.92)" />
        <text
          x="20"
          y="6.4"
          textAnchor="middle"
          fontSize="7"
          fontWeight={800}
          fill="rgba(247,237,213,0.98)"
          fontFamily="var(--font-sans),system-ui,sans-serif"
          style={{ paintOrder: "stroke fill", stroke: "rgba(8,14,24,0.92)", strokeWidth: 1.7, strokeLinejoin: "round" }}
        >
          N
        </text>
      </svg>
    </div>
  );
}

function pinLayoutPriority(place: Place, selectedId: string | undefined, featuredRank?: number): number {
  if (place.id === selectedId) return 100;
  if (featuredRank) return 28 - featuredRank;
  const tierPriority = place.tier === "A" ? 8 : place.tier === "B" ? 4 : 1;
  return tierPriority + Math.max(0, 2 - place.name.length / 24);
}

function countByValue<T extends string>(values: readonly T[]): Array<{ value: T; count: number }> {
  const counts = new Map<T, { count: number; firstIndex: number }>();
  values.forEach((value, index) => {
    const current = counts.get(value);
    counts.set(value, current ? { ...current, count: current.count + 1 } : { count: 1, firstIndex: index });
  });
  return [...counts.entries()]
    .map(([value, meta]) => ({ value, count: meta.count, firstIndex: meta.firstIndex }))
    .sort((a, b) => b.count - a.count || a.firstIndex - b.firstIndex)
    .map(({ value, count }) => ({ value, count }));
}

function countDetail(count: number, total: number, noun: string): string {
  if (total <= 1) return total === 1 ? `1 ${noun}` : `No ${noun}s`;
  return `${count}/${total} ${noun}${total === 1 ? "" : "s"}`;
}

function compactAtlasLabel(label: string): string {
  return label
    .replace(/\s*\/\s*/g, " / ")
    .replace(/\bSanctuary\b/g, "")
    .replace(/\bBelt\b/g, "")
    .replace(/\bPocket\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildAtlasMapReadout({
  places,
  featuredIds,
  featuredLabel,
  clusterCount,
  visiblePinCount,
}: {
  places: readonly Place[];
  featuredIds: readonly string[];
  featuredLabel?: string;
  clusterCount: number;
  visiblePinCount: number;
}): AtlasMapReadout | null {
  if (places.length === 0) return null;

  const placeById = new Map(places.map(place => [place.id, place]));
  const leaders = featuredIds.slice(0, 5).map(id => placeById.get(id)).filter((place): place is Place => Boolean(place));
  const readPlaces = leaders.length > 0 ? leaders : places.slice(0, Math.min(5, places.length));
  const total = readPlaces.length;
  const signatures = readPlaces.map(getPlaceVisualSignature);
  const axisCounts = countByValue(signatures.map(signature => signature.strength.shortLabel));
  const topAxis = axisCounts[0] ?? { value: "Mixed", count: total };
  const driverCounts = countByValue(readPlaces.flatMap(place => place.archetypes[0] ? [place.archetypes[0]] : []));
  const topDriver = driverCounts[0];
  const driverMeta = topDriver ? ARCHETYPE_BY_ID[topDriver.value] : null;
  const leaderLabel = leaders.length > 1
    ? `${leaders.length} linked`
    : leaders.length === 1
      ? "1 leader"
      : `${places.length} pins`;
  const clusterValue = clusterCount > 0
    ? pluralCount(clusterCount, "cluster")
    : pluralCount(visiblePinCount, "open pin");
  const clusterDetail = clusterCount > 0
    ? "Dense areas grouped"
    : "Labels adapt to zoom";
  const driverLabel = driverMeta ? compactAtlasLabel(driverMeta.label) : "Mixed drivers";
  const driverDetail = topDriver ? countDetail(topDriver.count, total, "leader") : "Current field";
  const axisDetail = countDetail(topAxis.count, total, "leader");
  const accent = signatures.find(signature => signature.strength.shortLabel === topAxis.value) ?? signatures[0];
  const lensLabel = featuredLabel ?? (leaders.length > 0 ? "Ranked lens" : "Visible field");
  const lensIsComfort = Boolean(featuredLabel && /comfortable/i.test(featuredLabel));
  const headline = leaders[0]
    ? `${leaders[0].name} leads`
    : `${places.length} mapped places`;
  const feelDetail = lensIsComfort
    ? `${axisDetail} · aura = feel`
    : axisDetail;
  const leaderDetail = lensIsComfort
    ? `${lensLabel} · gold = comfort leaders`
    : lensLabel;

  return {
    accentRgb: accent?.mapAccentRgb ?? "94, 196, 220",
    headline,
    ariaLabel: `Current map read. ${leaderLabel} for ${lensLabel}. Main driver ${driverLabel}, ${driverDetail}. Strongest feel signal ${topAxis.value}, ${axisDetail}. ${clusterValue}.${lensIsComfort ? " Pin fill is the climate driver; colored aura is feel; gold marks comfort leaders." : ""}`,
    items: [
      { label: "Leaders", value: leaderLabel, detail: leaderDetail },
      { label: "Driver", value: driverLabel, detail: lensIsComfort ? `${driverDetail} · fill color` : driverDetail },
      { label: "Feel", value: `${topAxis.value}-led`, detail: feelDetail },
      { label: "Field", value: clusterValue, detail: clusterDetail },
    ],
  };
}

/** Short headline for the mobile Atlas Read chip — keep the control corner-sized. */
function compactAtlasReadHeadline(headline: string): string {
  const base = headline.replace(/\s+leads$/i, "").trim();
  const amp = base.indexOf(" & ");
  if (amp > 0 && amp <= 20) return base.slice(0, amp);
  if (base.length <= 22) return base;
  return `${base.slice(0, 20).trimEnd()}…`;
}

function linePath(points: Array<[number, number]>): string {
  if (points.length === 0) return "";
  const [first, ...rest] = points;
  return `M ${first[0].toFixed(1)} ${first[1].toFixed(1)}${rest.map(([x, y]) => ` L ${x.toFixed(1)} ${y.toFixed(1)}`).join("")}`;
}

function smoothTrailPath(points: Array<[number, number]>): string {
  if (points.length < 2) return "";
  if (points.length === 2) return linePath(points);
  const [first] = points;
  let d = `M ${first[0].toFixed(1)} ${first[1].toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    const current = points[i];
    const next = points[i + 1];
    if (next) {
      const mx = (current[0] + next[0]) / 2;
      const my = (current[1] + next[1]) / 2;
      d += ` Q ${current[0].toFixed(1)} ${current[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    } else {
      d += ` L ${current[0].toFixed(1)} ${current[1].toFixed(1)}`;
    }
  }
  return d;
}

/**
 * North-America microclimate atlas map.
 *
 * Performance:
 *   - Pan is applied directly to the SVG transform via a ref + RAF, so no
 *     React re-renders fire during a drag (markers, borders, etc. stay put).
 *   - Wheel and pinch commit through React `setView` (RAF-coalesced for wheel;
 *     per-move for pinch). Wheel gesturing clears after ~90 ms idle. Drag is
 *     the only path that mutates the SVG transform imperatively mid-gesture.
 *     Each pin counter-scales with translate→scale(1/k).
 *   - `data-gesturing` is toggled on the shell via DOM, not React state.
 *   - All geo strokes use vector-effect="non-scaling-stroke" so we don't
 *     have to recompute stroke widths on zoom.
 *   - Markers are React.memo'd; hover/focus stay on a compact peek
 *     (name, archetype, one climate line). Click/tap opens the dossier.
 *   - Marker visual size stays constant at any zoom via a counter-scale
 *     wrapper (no per-marker arithmetic).
 *   - Pins call the parent `onSelect` directly — not gated on pan `moved`,
 *     because marker pointerdown stops propagation so the map never resets
 *     that flag after a drag (which previously made pins “dead” until reload).
 *   - SVG filters are avoided on the marker layer (replaced with stacked
 *     translucent halo circles, which composite far cheaper than a blur).
 *   - Coastline blur / marker pulse / land grain follow `useRichVisualEffects()`
 *     (`device-profile.ts`, paired with App `tc-low-power`).
 */
export const AtlasMap = memo(function AtlasMap({
  places,
  selectedId,
  onSelect,
  featuredIds = [],
  featuredLabel,
  onEmptyRecovery,
  emptyRecoveryLabel = "Reset the atlas",
  bookmarkIds,
  onToggleBookmark,
  onMapEngaged,
  width: widthProp = 820,
  height: heightProp = 520,
}: Props) {
  /** Skip SVG Gaussian blur on coast & heavy marker pulse on low-power / save-data devices (e.g. older Surfaces). */
  const coarsePointer = useMediaQuery("(pointer: coarse)");
  const anyCoarsePointer = useMediaQuery("(any-pointer: coarse)");
  const touchCapable = typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0;
  const showScrollEscape = needsAtlasScrollEscape({
    coarsePointer,
    anyCoarsePointer,
    touchCapable,
  });
  // Touch devices skip rich effects unconditionally — the SVG blur filter and
  // marker pulses are the largest paint cost on iOS Safari, and modern phones
  // still report >4 GB / >4 cores so the generic `useRichVisualEffects()`
  // probe leaves them on. We always keep gradients, halos, and tier glyphs.
  const richEffects = useRichVisualEffects() && !coarsePointer;
  const topoFadeMs = motionPolicy() === "full" ? 420 : 0;
  const borderFadeMs = motionPolicy() === "full" ? 520 : 0;
  const [touchMode, setTouchMode] = useState<AtlasTouchMode>(ATLAS_DEFAULT_TOUCH_MODE);
  const mapInteractive = resolveAtlasMapInteractive({
    coarsePointer,
    touchMode,
    anyCoarsePointer,
    touchCapable,
  });
  const [legendOpen, setLegendOpen] = useState(false);
  // Roving-tabindex state: which marker currently owns Tab focus. Defaults to
  // null; the first visible marker takes over until the user moves arrows or
  // focuses a different pin. Tracking this in state (not a ref) so memoised
  // Marker children can re-render only the two affected pins on a step.
  const [focusedMarkerId, setFocusedMarkerId] = useState<string | null>(null);
  // Polite announcement for keyboard pin navigation reaching a top/bottom edge.
  const [navAnnounce, setNavAnnounce] = useState("");

  const shellRef = useRef<HTMLDivElement>(null);
  const setShellGesturing = useCallback((active: boolean) => {
    shellRef.current?.setAttribute("data-gesturing", active ? "true" : "false");
  }, []);
  const legendToggleRef = useRef<HTMLButtonElement>(null);
  const legendPanelRef = useRef<HTMLDialogElement>(null);
  const legendCloseBtnRef = useRef<HTMLButtonElement>(null);
  const controlColumnRef = useRef<HTMLDivElement>(null);
  const keyPopoverRef = useRef<HTMLDivElement>(null);
  /** Extra right inset (px) that opens the desktop Key beside the control column on short stages. */
  const [keyPopoverInset, setKeyPopoverInset] = useState(0);
  const [dims, setDims] = useState({ width: widthProp, height: heightProp, measured: false });

  useLayoutEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const apply = () => {
      const r = el.getBoundingClientRect();
      const w = Math.max(280, Math.round(r.width));
      const h = Math.max(260, Math.round(r.height));
      setDims(d => (d.width === w && d.height === h && d.measured ? d : { width: w, height: h, measured: true }));
    };
    apply();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    window.addEventListener("resize", apply);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, []);

  const width = dims.width;
  const height = dims.height;
  const mapMeasured = dims.measured;
  const compactMapChrome = coarsePointer || width < 760;
  // Height the collapsed readout bar takes at the bottom of the stage, so the
  // default fit keeps the southernmost pins above it.
  const [readoutInset, setReadoutInset] = useState(0);
  const safeArea = useMemo<MapSafeArea>(() => {
    const base = atlasSafeAreaForChrome(compactMapChrome);
    if (readoutInset <= base.bottom) return base;
    // On a phone the bar sits mid-stage above the scale and Key row; clearing
    // all of it would shrink the map, so only nudge the fit upward there.
    return { ...base, bottom: width < 480 ? Math.min(readoutInset, base.bottom + 40) : readoutInset };
  }, [compactMapChrome, readoutInset, width]);

  useEffect(() => {
    if (!showScrollEscape) {
      setTouchMode(ATLAS_DEFAULT_TOUCH_MODE);
    }
    if (!compactMapChrome) {
      setLegendOpen(false);
    }
  }, [showScrollEscape, compactMapChrome]);

  useEffect(() => {
    // Page-scroll mode is for browsing the atlas; collapse the readout so a
    // leftover expanded panel cannot sit in the middle of the viewport.
    if (!mapInteractive) setAtlasReadoutExpanded(false);
  }, [mapInteractive]);

  useEffect(() => {
    if (mapInteractive) return;
    activeTouchPointersRef.current.clear();
    const live = pinchLiveRef.current;
    pinchRef.current = null;
    pinchLiveRef.current = null;
    wheelActiveRef.current = false;
    if (wheelIdleTimerRef.current) {
      clearTimeout(wheelIdleTimerRef.current);
      wheelIdleTimerRef.current = null;
    }
    setShellGesturing(false);
    dragRef.current.active = false;
    dragRef.current.dx = 0;
    dragRef.current.dy = 0;
    if (live) {
      viewRef.current = live;
      setView(live);
    }
  }, [mapInteractive, setShellGesturing]);

  const svgRef = useRef<SVGSVGElement>(null);
  const transformRef = useRef<SVGGElement>(null);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  /** Live pinch transform — kept out of React until release (mirrors drag.dx). */
  const pinchLiveRef = useRef<{ k: number; x: number; y: number } | null>(null);
  // Sync React → ref, but never clobber an in-flight pinch live view.
  if (!pinchLiveRef.current) {
    viewRef.current = view;
  }
  // `settledView` lags `view` by ~70–90 ms (idle callback / timeout) while a
  // gesture is in flight. We use it for expensive O(n²) work — clustering and
  // label-bucket layout — so a 60 Hz pinch doesn't recompute them every frame.
  // The marker layer still tracks the finger because pan/zoom is applied
  // imperatively on `transformRef` (pinch commits to React only on release).
  const [settledView, setSettledView] = useState(view);
  useEffect(() => {
    const ric: ((cb: () => void, opts?: { timeout?: number }) => number) | undefined =
      typeof window !== "undefined"
        ? (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number }).requestIdleCallback
        : undefined;
    const cic: ((id: number) => void) | undefined =
      typeof window !== "undefined"
        ? (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback
        : undefined;
    let idleId: number | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const commit = () => setSettledView(view);
    if (ric) {
      idleId = ric(commit, { timeout: 90 });
    } else {
      timeoutId = setTimeout(commit, 70);
    }
    return () => {
      if (idleId !== null && cic) cic(idleId);
      if (timeoutId !== null) clearTimeout(timeoutId);
    };
  }, [view]);
  const fitSignatureRef = useRef<string | null>(null);
  const { dist } = useUnits();
  // Units read from a closure-captured ref so our direct-DOM scale-bar updater
  // never fires a React re-render when the user toggles imperial/metric —
  // instead we recompute on mount/unit change and when view changes.
  const distRef = useRef(dist);
  distRef.current = dist;

  const [hoverId, setHoverId] = useState<string | null>(null);
  const hoverIdRef = useRef<string | null>(null);
  hoverIdRef.current = hoverId;
  // Raising the hovered pin to the top re-orders the SVG, which re-inserts its
  // node. If that lands between pointerdown and pointerup the browser drops the
  // click, so a quick click on a pin the pointer has only just reached did
  // nothing. Hold the paint order while a button is down; raise afterwards.
  const pointerPressedRef = useRef(false);
  const raisedHoverRef = useRef<string | null>(null);
  const [, bumpRaise] = useState(0);
  useEffect(() => {
    const down = () => { pointerPressedRef.current = true; };
    const up = () => {
      pointerPressedRef.current = false;
      // After the click has been dispatched, not between pointerup and click.
      if (raisedHoverRef.current !== hoverIdRef.current) window.setTimeout(() => bumpRaise(n => n + 1), 0);
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, []);
  if (!pointerPressedRef.current) raisedHoverRef.current = hoverId;
  const raisedHoverId = raisedHoverRef.current;
  /** Distinguishes pointer peek from keyboard-compact preview. */
  const tooltipInputRef = useRef<"pointer" | "keyboard">("pointer");
  /** Pin id that owns the keyboard compact peek until blur. */
  const keyboardPreviewIdRef = useRef<string | null>(null);
  const [tooltipAnchor, setTooltipAnchor] = useState<{ x: number; y: number } | null>(null);
  const [clusterPicker, setClusterPicker] = useState<{
    cluster: AtlasClusterItem<{ place: Place; x: number; y: number; id: string }>;
  } | null>(null);
  /** Open cluster picker — keyboard zoom/pan must not move the map underneath. */
  const clusterPickerOpenRef = useRef(false);
  clusterPickerOpenRef.current = clusterPicker != null;
  const selectionFromMapRef = useRef(false);
  const [atlasReadoutExpanded, setAtlasReadoutExpanded] = useState(false);
  /** Map chrome footprints (viewport px) that background pin labels avoid. */
  const [hudRects, setHudRects] = useState<readonly MapScreenRect[]>(NO_HUD_RECTS);
  // Compact chrome (phones / narrow shells): keep the atlas read as a corner
  // chip so it cannot dominate the map mid-band while the user scrolls places.
  const hoverClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelHoverClear = useCallback(() => {
    if (hoverClearTimerRef.current) {
      clearTimeout(hoverClearTimerRef.current);
      hoverClearTimerRef.current = null;
    }
  }, []);

  const scheduleHoverClear = useCallback(() => {
    cancelHoverClear();
    hoverClearTimerRef.current = setTimeout(() => {
      hoverClearTimerRef.current = null;
      // Pointer left a pin that still has keyboard focus — keep the compact peek.
      if (keyboardPreviewIdRef.current && keyboardPreviewIdRef.current === hoverIdRef.current) {
        tooltipInputRef.current = "keyboard";
        return;
      }
      setHoverId(null);
      setTooltipAnchor(null);
      tooltipInputRef.current = "pointer";
      keyboardPreviewIdRef.current = null;
      const root = transformRef.current;
      root?.querySelectorAll(".map-pin-leader--active").forEach(el => {
        el.classList.remove("map-pin-leader--active");
      });
    }, 180);
  }, [cancelHoverClear]);

  useEffect(() => () => {
    cancelHoverClear();
  }, [cancelHoverClear]);

  // Direct-DOM refs for the cursor lat/lon readout and the scale bar. These
  // are mutated imperatively (via ref.textContent / ref.style.width) on
  // pointer move / zoom — no React reconciliation on the hot path.
  const coordLabelRef = useRef<HTMLDivElement>(null);
  const scaleBarRef = useRef<HTMLDivElement>(null);
  const scaleBarBarRef = useRef<HTMLDivElement>(null);

  const dragRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    dx: 0,
    dy: 0,
    moved: false,
    raf: 0,
  });
  const activeTouchPointersRef = useRef(new Map<number, { clientX: number; clientY: number }>());
  const suppressTouchActivationRef = useRef(false);
  const suppressTouchActivationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinchRef = useRef<{
    startDistance: number;
    startK: number;
    mapCenterX: number;
    mapCenterY: number;
  } | null>(null);
  /** Tracks active wheel zoom for pausing decorative animations. */
  const wheelActiveRef = useRef(false);
  const wheelIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Tracks the previous touch's pointerdown for double-tap-to-zoom detection.
  // The follow-up tap zooms ~1.9× centered on the tap point — only when the
  // gesture didn't move and didn't land on a marker (markers stop propagation
  // so this handler never sees their taps). Desktop double-click uses 1.7×.
  const lastTouchTapRef = useRef<{ t: number; clientX: number; clientY: number } | null>(null);

  const projection: GeoProjection = useMemo(() =>
    atlasScreenProjection(width, height)
  , [width, height]);

  const pathGen = useMemo(() => geoPath(projection), [projection]);

  // Lazy-loaded topology. Starts null — all the country/state path strings
  // below resolve to "" until the chunk arrives. The ocean, markers,
  // graticule, compass, scale bar, and zoom controls all render
  // immediately; the country fills and state borders fade in via CSS a
  // frame after loadAtlasTopology() resolves. If the load fails the map stays usable
  // (pins still work) and surfaces a retry control instead of silently
  // sitting border-less forever.
  const [topo, setTopo] = useState<AtlasTopology | null>(getCachedAtlasTopology);
  const [topoError, setTopoError] = useState(false);
  const [topoRetryNonce, setTopoRetryNonce] = useState(0);

  useEffect(() => {
    if (topo) return;
    let cancelled = false;
    setTopoError(false);
    loadAtlasTopology()
      .then(t => { if (!cancelled) setTopo(t); })
      .catch(() => { if (!cancelled) setTopoError(true); });
    return () => { cancelled = true; };
  }, [topo, topoRetryNonce]);

  const retryTopo = useCallback(() => {
    setTopoError(false);
    setTopoRetryNonce(n => n + 1);
  }, []);

  // Rivers and lakes are decorative context: load after the borders land and
  // fail quietly (the atlas stays fully usable without them).
  const [hydro, setHydro] = useState<AtlasHydrography | null>(getCachedAtlasHydrography);
  useEffect(() => {
    if (!topo || hydro) return;
    let cancelled = false;
    loadAtlasHydrography()
      .then(h => { if (!cancelled) setHydro(h); })
      .catch(() => { /* decorative layer — keep the map without water detail */ });
    return () => { cancelled = true; };
  }, [topo, hydro]);

  // Shaded relief (real elevation, pre-rendered images) is decoration too: its
  // chunk loads after the borders, and a failure leaves the plain land fill.
  const [ReliefLayer, setReliefLayer] = useState<AtlasReliefLayerComponent | null>(null);
  const [reliefReady, setReliefReady] = useState(false);
  useEffect(() => {
    if (!topo || ReliefLayer) return;
    let cancelled = false;
    import("./AtlasReliefLayer")
      .then(mod => { if (!cancelled) setReliefLayer(() => mod.AtlasReliefLayer); })
      .catch(() => { /* decorative layer — keep the map without relief */ });
    return () => { cancelled = true; };
  }, [topo, ReliefLayer]);

  // Topology features (decoded once, only once the chunk is present)
  const focusFC = useMemo<FeatureCollection<Geometry, { name: string }> | null>(() => {
    if (!topo) return null;
    return feature(topo.countries, topo.countries.objects.countries) as unknown as FeatureCollection<Geometry, { name: string }>;
  }, [topo]);

  const focusCountries = useMemo(
    () => focusFC?.features.filter(f => ["United States of America", "Canada", "Mexico"].includes(f.properties?.name ?? "")) ?? [],
    [focusFC]
  );
  const otherCountries = useMemo(
    () => focusFC?.features.filter(f => !["United States of America", "Canada", "Mexico", "Antarctica"].includes(f.properties?.name ?? "")) ?? [],
    [focusFC]
  );

  // Mesh borders only (much faster than per-state polygon paths)
  const stateMeshGeo = useMemo(() => {
    if (!topo) return null;
    return mesh(topo.states, topo.states.objects.states, (a, b) => a !== b);
  }, [topo]);
  const countryBorderMesh = useMemo(() => {
    if (!topo) return null;
    return mesh(topo.countries, topo.countries.objects.countries, (a, b) => {
      const an = (a as unknown as { properties?: { name?: string } }).properties?.name;
      const bn = (b as unknown as { properties?: { name?: string } }).properties?.name;
      const focus = ["United States of America", "Canada", "Mexico"];
      return focus.includes(an ?? "") || focus.includes(bn ?? "");
    });
  }, [topo]);

  const focusPath = useMemo(
    () => focusCountries.map(f => pathGen(f) ?? "").join(" "),
    [focusCountries, pathGen]
  );
  const landPath = useMemo(() => {
    if (!topo) return "";
    return pathGen(atlasLandFeatureCollection(topo)) ?? "";
  }, [topo, pathGen]);
  const otherPath = useMemo(
    () => otherCountries.map(f => pathGen(f) ?? "").join(" "),
    [otherCountries, pathGen]
  );
  const statePath = useMemo(
    () => stateMeshGeo ? pathGen(stateMeshGeo as never) : null,
    [stateMeshGeo, pathGen]
  );
  const countryPath = useMemo(
    () => countryBorderMesh ? pathGen(countryBorderMesh as never) : null,
    [countryBorderMesh, pathGen]
  );
  const lakePath = useMemo(() => {
    if (!hydro) return "";
    return hydro.lakes.map(l => pathGen(l.geometry) ?? "").join(" ");
  }, [hydro, pathGen]);
  const riverPaths = useMemo<Record<RiverTier, string>>(() => {
    const out: Record<RiverTier, string[]> = { trunk: [], major: [], regional: [] };
    for (const r of hydro?.rivers ?? []) out[riverTier(r.rank)].push(pathGen(r.geometry) ?? "");
    return { trunk: out.trunk.join(" "), major: out.major.join(" "), regional: out.regional.join(" ") };
  }, [hydro, pathGen]);
  const physicalLabels = useMemo(() => projectPhysicalLabels(projection), [projection]);
  const ribbonIdPrefix = `tc-ribbon-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  /** Phone-width maps hold continent lettering until the reader zooms in. */
  const smallMapLettering = width < 560;

  const pts = useMemo(() => {
    const out: { place: Place; x: number; y: number }[] = [];
    for (const p of places) {
      const xy = projection([p.lon, p.lat]);
      if (xy) out.push({ place: p, x: xy[0], y: xy[1] });
    }
    return out;
  }, [places, projection]);

  const pointsSignature = useMemo(
    () => places.map(p => p.id).sort().join("|"),
    [places],
  );

  const contentBBox = useMemo(
    () => contentBBoxFromPoints(pts.map(p => ({ x: p.x, y: p.y }))),
    [pts],
  );

  const { clampView, commitView, fitOpts } = useAtlasMapViewCommit({
    width,
    height,
    safeArea,
    contentBBox,
    setView,
  });

  useLayoutEffect(() => {
    if (!mapMeasured) return;
    if (fitSignatureRef.current === pointsSignature) return;
    fitSignatureRef.current = pointsSignature;
    setClusterPicker(null);
    if (pts.length === 0) {
      setView({ k: 1, x: 0, y: 0 });
      return;
    }
    setView(clampView(
      fitMapViewToPoints(
        pts.map(p => ({ x: p.x, y: p.y })),
        width,
        height,
        48,
        fitOpts({ inset: 0.065 }),
      ),
    ));
  }, [pts, pointsSignature, width, height, mapMeasured, clampView, fitOpts]);

  /**
   * Opening a place from outside the map (a card, search, a link) zooms to it.
   * Keep the view from before, so closing the place puts the map back unless
   * the reader has moved it since.
   */
  const returnViewRef = useRef<{ before: MapViewState; fitted: MapViewState } | null>(null);

  const prevViewportRef = useRef<{ width: number; height: number; safeArea: MapSafeArea } | null>(null);
  useLayoutEffect(() => {
    if (!mapMeasured) return;
    const prev = prevViewportRef.current;
    prevViewportRef.current = { width, height, safeArea };
    if (!prev) return;
    if (
      prev.width === width
      && prev.height === height
      && prev.safeArea.top === safeArea.top
      && prev.safeArea.right === safeArea.right
      && prev.safeArea.bottom === safeArea.bottom
      && prev.safeArea.left === safeArea.left
    ) {
      return;
    }
    // Preserve geographic center across resize/orientation using chrome-aware
    // frame centers, then clamp so content cannot vanish.
    const resized = (v: MapViewState) => clampView(viewForViewportResize(
      v,
      prev.width,
      prev.height,
      width,
      height,
      { prevSafeArea: prev.safeArea, nextSafeArea: safeArea },
    ));
    const back = returnViewRef.current;
    if (back) returnViewRef.current = { before: resized(back.before), fitted: resized(back.fitted) };
    setView(resized);
  }, [width, height, mapMeasured, clampView, safeArea]);

  const lastPanSelectionRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!mapMeasured || !selectedId) return;
    if (lastPanSelectionRef.current === selectedId) return;
    const pt = pts.find(p => p.place.id === selectedId);
    if (!pt) return;
    lastPanSelectionRef.current = selectedId;
    const fromMap = selectionFromMapRef.current;
    selectionFromMapRef.current = false;
    if (fromMap) {
      setView(v => {
        const ensured = ensurePointVisible(
          { x: pt.x, y: pt.y },
          v,
          width,
          height,
          { safeArea, margin: 28 },
        );
        const clamped = clampView(ensured);
        if (isPointInSafeFrame({ x: pt.x, y: pt.y }, clamped, width, height, safeArea, 0, 28)) {
          return clamped;
        }
        return ensurePointVisible(
          { x: pt.x, y: pt.y },
          clamped,
          width,
          height,
          { safeArea, margin: 28 },
        );
      });
      return;
    }
    const fitted = clampView(
      fitMapViewToPoints(
        [{ x: pt.x, y: pt.y }],
        width,
        height,
        48,
        fitOpts({ inset: 0.14 }),
      ),
    );
    const back = returnViewRef.current;
    setView(v => {
      returnViewRef.current = { before: back && sameView(v, back.fitted) ? back.before : v, fitted };
      return fitted;
    });
  }, [selectedId, pts, width, height, mapMeasured, clampView, fitOpts, safeArea]);

  useEffect(() => {
    if (selectedId) return;
    lastPanSelectionRef.current = null;
    const back = returnViewRef.current;
    returnViewRef.current = null;
    if (back) setView(v => (sameView(v, back.fitted) ? back.before : v));
  }, [selectedId]);

  // Country labels — computed from geographic anchor points (not polygon
  // centroids, which sit at Nunavut for Canada and the Aleutians for the US).
  // Hand-picked lon/lat anchors give visually balanced placement at every
  // zoom level. Positions projected once; the parent pan/zoom `<g>` moves
  // them so they always stay tied to the land.
  const countryLabels = useMemo(() => {
    const out: {
      id: string; label: string; x: number; y: number; slide: number; wideSlides: boolean;
      altSeats: { dx: number; dy: number }[];
      offshoreSeats: { dx: number; dy: number; ux: number; uy: number }[];
    }[] = [];
    for (const a of COUNTRY_LABEL_SEATS) {
      const xy = projection(a.seats[0] as [number, number]);
      if (!xy) continue;
      // Alternate seats as map-unit offsets from the primary anchor.
      const altSeats: { dx: number; dy: number }[] = [{ dx: 0, dy: 0 }];
      for (const seat of a.seats.slice(1)) {
        const alt = projection(seat as [number, number]);
        if (alt) altSeats.push({ dx: alt[0] - xy[0], dy: alt[1] - xy[1] });
      }
      const offshoreSeats: { dx: number; dy: number; ux: number; uy: number }[] = [];
      for (const [lon, lat, ux, uy] of COUNTRY_LABEL_OFFSHORE_SEATS[a.id] ?? []) {
        const o = projection([lon, lat]);
        if (o) offshoreSeats.push({ dx: o[0] - xy[0], dy: o[1] - xy[1], ux, uy });
      }
      out.push({ id: a.id, label: a.label, x: xy[0], y: xy[1], slide: a.slide, wideSlides: a.wideSlides, altSeats, offshoreSeats });
    }
    return out;
  }, [projection]);


  const climateRibbons = useMemo<ClimateRibbon[]>(() => {
    const ribbons: Array<{
      id: string;
      label: string;
      lonLat: Array<[number, number]>;
      color: string;
      width: number;
      opacity: number;
      dash?: string;
    }> = [
      {
        id: "marine-layer",
        label: "marine-layer coast",
        lonLat: [[-129, 51], [-126, 47], [-124, 43], [-122, 39], [-120, 35], [-116, 31]],
        color: "rgba(120, 220, 245, 0.42)",
        width: 16,
        opacity: 0.16,
      },
      {
        id: "rocky-rain-shadow",
        label: "Rocky Mountain rain shadow",
        lonLat: [[-116, 51], [-113, 46], [-110, 42], [-107, 38], [-105, 34], [-104, 30]],
        color: "rgba(255, 204, 112, 0.4)",
        width: 14,
        opacity: 0.14,
      },
      {
        id: "gulf-moisture",
        label: "Gulf moisture corridor",
        lonLat: [[-98, 24], [-93, 29], [-88, 33], [-83, 37], [-77, 41]],
        color: "rgba(143, 217, 154, 0.38)",
        width: 15,
        opacity: 0.12,
      },
      {
        id: "sierra-madre",
        label: "monsoon spine",
        lonLat: [[-108, 31], [-104, 27], [-101, 23], [-98, 19], [-95, 16]],
        color: "rgba(212, 168, 255, 0.4)",
        width: 13,
        opacity: 0.13,
      },
    ];

    return ribbons.flatMap(r => {
      const projected = r.lonLat
        .map(ll => projection(ll))
        .filter((xy): xy is [number, number] => Boolean(xy));
      if (projected.length < 2) return [];
      return [{ ...r, d: linePath(projected) }];
    });
  }, [projection]);

  // Precompute km-per-pixel at the map centre at zoom=1. Scale bar width at
  // any zoom is then `nicePixels = niceDistance_km / (kmPerPx / k)`. We
  // derive this using the projection's own inverse so it's robust to any
  // projection parameter change.
  const kmPerPxAt1 = useMemo(() => {
    const midX = width / 2;
    const midY = height / 2;
    const a = projection.invert?.([midX, midY]);
    const b = projection.invert?.([midX + 100, midY]);
    if (!a || !b) return 25; // reasonable fallback
    return haversineKm(a[0], a[1], b[0], b[1]) / 100;
  }, [projection, width, height]);

  // Update the scale bar imperatively whenever zoom changes or the user
  // flips the unit toggle. We avoid re-rendering the map; instead we mutate
  // the DOM directly via refs.
  useEffect(() => {
    updateScaleBar(scaleBarRef.current, scaleBarBarRef.current, view.k, kmPerPxAt1, distRef.current);
  }, [view, kmPerPxAt1, dist]);

  const hoverPlace = useMemo(
    () => pts.find(pt => pt.place.id === hoverId)?.place ?? null,
    [pts, hoverId]
  );

  const featuredRankById = useMemo(() => {
    const rankById = new Map<string, number>();
    featuredIds.slice(0, 5).forEach((id, index) => {
      if (!rankById.has(id)) rankById.set(id, index + 1);
    });
    return rankById;
  }, [featuredIds]);

  const featuredTrailPoints = useMemo(() => {
    const pointById = new Map(pts.map(pt => [pt.place.id, pt]));
    return featuredIds.slice(0, 5).flatMap(id => {
      const pt = pointById.get(id);
      return pt ? [{ id, x: pt.x, y: pt.y }] : [];
    });
  }, [featuredIds, pts]);
  const featuredTrailPath = useMemo(
    () => smoothTrailPath(featuredTrailPoints.map(pt => [pt.x, pt.y])),
    [featuredTrailPoints],
  );

  const clusterSourcePoints = useMemo(
    () => pts.map(pt => ({ ...pt, id: pt.place.id })),
    [pts],
  );

  const protectedClusterIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedId) ids.add(selectedId);
    for (const id of featuredRankById.keys()) ids.add(id);
    return ids;
  }, [selectedId, featuredRankById]);

  const clusterRadiusPx = coarsePointer ? MOBILE_CLUSTER_RADIUS_PX : DESKTOP_CLUSTER_RADIUS_PX;
  const clusterZoomCutoff = coarsePointer ? MOBILE_CLUSTER_LABEL_ZOOM_CUTOFF : DESKTOP_CLUSTER_LABEL_ZOOM_CUTOFF;
  const clusterEnabled =
    pts.length > (coarsePointer ? MOBILE_CLUSTER_ENABLE_MIN_POINTS : DESKTOP_CLUSTER_ENABLE_MIN_POINTS) &&
    (settledView.k < clusterZoomCutoff || (coarsePointer && settledView.k >= MAX_ZOOM * 0.96));
  const mapEngagedRef = useRef(false);
  const notifyMapEngaged = useCallback(() => {
    if (mapEngagedRef.current) return;
    mapEngagedRef.current = true;
    onMapEngaged?.();
  }, [onMapEngaged]);
  const renderItems = useMemo(
    () => clusterMapPoints(clusterSourcePoints, {
      enabled: clusterEnabled,
      view: settledView,
      radiusPx: clusterRadiusPx,
      protectedIds: protectedClusterIds,
    }),
    [clusterSourcePoints, clusterEnabled, settledView, clusterRadiusPx, protectedClusterIds],
  );
  const rawClusterItems = useMemo(
    () => renderItems.filter((item): item is AtlasClusterItem<{ place: Place; x: number; y: number; id: string }> => item.kind === "cluster"),
    [renderItems],
  );
  const markerPointsAll = useMemo(
    () => renderItems.flatMap(item => item.kind === "point" ? [item.point] : []),
    [renderItems],
  );

  // Viewport-cull markers once the user is zoomed in. Below the cutoff,
  // clustering/label modes already reduce visual work. Above it, only a small
  // fraction of the atlas is visible; rendering off-screen markers just costs
  // paint and reconciliation. Always include selected/hovered ids so they
  // survive even when scrolled out of frame.
  const markerPoints = useMemo(() => {
    const cullZoomCutoff = coarsePointer ? MOBILE_CLUSTER_LABEL_ZOOM_CUTOFF : DESKTOP_MARKER_CULL_ZOOM_CUTOFF;
    const minCountForCull = coarsePointer ? 32 : 70;
    if (settledView.k < cullZoomCutoff) return markerPointsAll;
    if (markerPointsAll.length <= minCountForCull) return markerPointsAll;
    const pad = coarsePointer ? 80 : 120;
    const k = settledView.k;
    const minX = (-settledView.x - pad) / k;
    const maxX = (width - settledView.x + pad) / k;
    const minY = (-settledView.y - pad) / k;
    const maxY = (height - settledView.y + pad) / k;
    const currentHoverId = hoverIdRef.current;
    return markerPointsAll.filter(pt => {
      if (pt.place.id === selectedId || pt.place.id === currentHoverId) return true;
      return pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY;
    });
  }, [markerPointsAll, coarsePointer, settledView, width, height, selectedId]);

  const basePinLayout = useMemo(() => {
    const baseMaxOffset = coarsePointer ? MOBILE_PIN_MAX_OFFSET_PX : DESKTOP_PIN_MAX_OFFSET_PX;
    // Mid-zoom is where highland stacks hurt most: give the collision pass more
    // room once clustering has released pins but labels still compete.
    const midZoomBoost = settledView.k >= 1.15 && settledView.k < 2.9 ? (coarsePointer ? 14 : 12) : 0;
    const layout = layoutAtlasMapPins(
      markerPoints.map(pt => ({
        ...pt,
        priority: pinLayoutPriority(pt.place, selectedId, featuredRankById.get(pt.place.id)),
        locked: pt.place.id === selectedId,
      })),
      {
        enabled: markerPoints.length > 1,
        view: settledView,
        minSpacingPx: coarsePointer ? MOBILE_PIN_MIN_SPACING_PX : DESKTOP_PIN_MIN_SPACING_PX,
        maxOffsetPx: baseMaxOffset + midZoomBoost,
        iterations: coarsePointer ? 16 : 12,
        leaderThresholdPx: coarsePointer ? 5 : 4,
      },
    );

    return layout.pins.map(pin => ({
      ...pin.point,
      x: pin.x,
      y: pin.y,
      anchorX: pin.anchorX,
      anchorY: pin.anchorY,
      offsetPx: pin.offsetPx,
      needsLeader: pin.needsLeader,
      crowded: pin.crowded,
      screenX: pin.screenX,
      screenY: pin.screenY,
    }));
  }, [markerPoints, settledView, coarsePointer, selectedId, featuredRankById]);

  // Featured and selected places are drawn on their own (and are excluded
  // from every cluster's count), but a neighbouring cluster's centroid can
  // still land under the glyph and hide its number. Slide the cluster badge
  // clear — the pin keeps its true seat. Settled-view work only.
  const clusterItems = useMemo(() => {
    if (rawClusterItems.length === 0) return rawClusterItems;
    const pins = basePinLayout.flatMap(pt => {
      const rank = featuredRankById.get(pt.place.id);
      const isSelected = pt.place.id === selectedId;
      if (!rank && !isSelected) return [];
      return [{ x: pt.x, y: pt.y, r: markerPinRadius(pt.place, isSelected, false) * 1.45 + 2.5 }];
    });
    if (pins.length === 0) return rawClusterItems;
    const moved = separateClustersFromPins(
      rawClusterItems.map(cluster => ({
        id: cluster.id,
        x: cluster.x,
        y: cluster.y,
        r: clusterVisualForCount(cluster.points.length).innerR,
      })),
      pins,
      settledView.k,
      { gapPx: 3, maxOffsetPx: coarsePointer ? 34 : 30 },
    );
    if (moved.size === 0) return rawClusterItems;
    return rawClusterItems.map(cluster => {
      const seat = moved.get(cluster.id);
      return seat ? { ...cluster, x: seat.x, y: seat.y } : cluster;
    });
  }, [rawClusterItems, basePinLayout, featuredRankById, selectedId, settledView.k, coarsePointer]);

  const laidOutMarkerPoints = useMemo<RenderedClusterPoint[]>(() => {
    const basePins = basePinLayout;

    const featuredForBadges = basePins
      .map(pt => {
        const rank = featuredRankById.get(pt.place.id);
        if (!rank) return null;
        const baseSize = pt.place.tier === "A" ? 7.2 : pt.place.tier === "B" ? 5.4 : 4.35;
        return {
          id: pt.place.id,
          screenX: pt.screenX,
          screenY: pt.screenY,
          rank,
          pinRadiusPx: baseSize,
          crowded: pt.crowded,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row != null);

    const badgeById = new Map(
      layoutRankBadges(featuredForBadges, {
        minSpacingPx: coarsePointer ? 22 : 20,
        proximityPx: coarsePointer ? 64 : 56,
        // Rank badges also keep off the neighbouring cluster counts.
        obstacles: clusterItems.map(cluster => ({
          x: cluster.x * settledView.k + settledView.x,
          y: cluster.y * settledView.k + settledView.y,
          r: clusterVisualForCount(cluster.points.length).innerR,
        })),
        badgeRadiusPx: 10,
      }).map(badge => [badge.id, badge]),
    );

    return basePins.map(pt => {
      const badge = badgeById.get(pt.place.id);
      return {
        ...pt,
        badgeDx: badge?.dx,
        badgeDy: badge?.dy,
        badgeFanned: badge?.fanned,
      };
    });
  }, [basePinLayout, clusterItems, settledView, coarsePointer, featuredRankById]);

  const pinLabelModes = useMemo(
    () => computePinLabelModes(laidOutMarkerPoints, settledView, selectedId, hoverId, {
      viewportWidth: width,
      viewportHeight: height,
      featuredRankById,
      reservedRects: hudRects,
    }),
    [laidOutMarkerPoints, settledView, selectedId, hoverId, width, height, featuredRankById, hudRects]
  );

  /**
   * SVG paint order = hit-test order. Render inactive pins first, then featured
   * (worse rank → best rank so #1 wins overlaps), then hover, then selection.
   *
   * Featured sort matters after Climate V2: several lenses concentrate nearby
   * Mexico highland places in the top five, so paint order must prefer the
   * current leader when hit targets still graze each other.
   */
  const markerRenderOrder = useMemo(() => {
    const base: RenderedClusterPoint[] = [];
    const featured: RenderedClusterPoint[] = [];
    let hover: RenderedClusterPoint | null = null;
    let selected: RenderedClusterPoint | null = null;
    for (const pt of laidOutMarkerPoints) {
      if (pt.place.id === selectedId) selected = pt;
      else if (pt.place.id === raisedHoverId) hover = pt;
      else if (featuredRankById.has(pt.place.id)) featured.push(pt);
      else base.push(pt);
    }
    featured.sort((a, b) => {
      const ra = featuredRankById.get(a.place.id) ?? 99;
      const rb = featuredRankById.get(b.place.id) ?? 99;
      return rb - ra;
    });
    base.push(...featured);
    if (hover) base.push(hover);
    if (selected) base.push(selected);
    return base;
  }, [laidOutMarkerPoints, selectedId, raisedHoverId, featuredRankById]);

  const rankTrailTopMarkerIds = useMemo(() => {
    const ids = new Set(featuredRankById.keys());
    if (selectedId) ids.add(selectedId);
    return ids;
  }, [featuredRankById, selectedId]);
  const baseMarkerRenderOrder = useMemo(
    () => markerRenderOrder.filter(pt => !rankTrailTopMarkerIds.has(pt.place.id)),
    [markerRenderOrder, rankTrailTopMarkerIds],
  );
  const topMarkerRenderOrder = useMemo(
    () => markerRenderOrder.filter(pt => rankTrailTopMarkerIds.has(pt.place.id)),
    [markerRenderOrder, rankTrailTopMarkerIds],
  );
  // Background lettering (country names, oceans, seas) yields to pins and
  // cluster badges: each label takes the first clear candidate seat or steps
  // aside. Keyed on the settled view so gestures never re-run it per frame.
  const backgroundLabelPlacement = useMemo(() => {
    const k = settledView.k;
    const obstacles: MapLabelObstacle[] = [];
    for (const cluster of clusterItems) {
      const visual = clusterVisualForCount(cluster.points.length);
      obstacles.push({ x: cluster.x, y: cluster.y, r: visual.outerR + 4, solidR: visual.innerR + 1 });
    }
    for (const pt of markerRenderOrder) {
      const featured = featuredRankById.has(pt.place.id);
      obstacles.push({ x: pt.x, y: pt.y, r: featured ? 24 : 12, solidR: featured ? 13 : 8 });
      if (featured && pt.badgeDx != null && pt.badgeDy != null) {
        obstacles.push({ x: pt.x + pt.badgeDx / k, y: pt.y + pt.badgeDy / k, r: 11, solidR: 10 });
      }
    }
    // Seats may only wander as far as the land is wide on screen, so a
    // country name never drifts out to sea on a phone-sized map.
    const west = projection([-124, 40]);
    const east = projection([-72, 40]);
    const landSpanPx = west && east ? Math.abs(east[0] - west[0]) * k : 480;
    const reach = Math.max(0.2, Math.min(1, landSpanPx / 520));
    const letterScale = smallMapLettering ? 0.88 : 1;
    const requests: MapLabelRequest[] = [];
    for (const cl of countryLabels) {
      const labelW = estimateMapLabelWidth(cl.label, COUNTRY_LABEL_FONT_PX * letterScale, COUNTRY_LABEL_TRACKING_EM, 0.7);
      const compactW = estimateMapLabelWidth(
        cl.label,
        COUNTRY_LABEL_FONT_PX * letterScale * COUNTRY_LABEL_COMPACT_SCALE,
        COUNTRY_LABEL_COMPACT_TRACKING_EM,
        0.7,
      );
      const tightW = estimateMapLabelWidth(
        cl.label,
        COUNTRY_LABEL_FONT_PX * letterScale * COUNTRY_LABEL_TIGHT_SCALE,
        COUNTRY_LABEL_TIGHT_TRACKING_EM,
        0.7,
      );
      // A name wider than its country has no honest seat — leave it out.
      const roomPx = landSpanPx * (cl.id === "mexico" ? 0.5 : 0.95);
      // Classic seat and its slides first, then the quieter alternate seats
      // (each with a few short slides), all as pixel offsets from the anchor.
      const candidates: (readonly [number, number])[] = cl.wideSlides
        ? COUNTRY_LABEL_CANDIDATES.map(([dx, dy]) => [dx * reach, dy * reach] as const)
        : [];
      const slide = reach * cl.slide;
      for (const seat of cl.altSeats) {
        for (const [dx, dy] of COUNTRY_LABEL_SEAT_NUDGES) {
          candidates.push([seat.dx * k + dx * slide, seat.dy * k + dy * slide] as const);
        }
      }
      const tightSettings = countryLabelFallbacks(
        cl.label, tightW, roomPx, COUNTRY_LABEL_FONT_PX * letterScale * COUNTRY_LABEL_TIGHT_SCALE,
      );
      // Offshore seats must also stay on screen and clear of the map chrome
      // (caption above, readout and scale below) to be worth drawing.
      const tightHalfW = Math.max(0, ...tightSettings.slice(-1).map(f => f.halfW)) + 6;
      const offshoreCandidates = cl.offshoreSeats.flatMap(seat => COUNTRY_LABEL_OFFSHORE_NUDGES.map(
        // `t` px along the push direction, `d` px across it.
        ([t, d]) => [seat.dx * k + t * seat.ux - d * seat.uy, seat.dy * k + t * seat.uy + d * (seat.ux || 1)] as const,
      )).filter(([dx, dy]) => {
        const sx = cl.x * k + dx + settledView.x;
        const sy = cl.y * k + dy + settledView.y;
        if (!(sx >= tightHalfW && sx <= width - tightHalfW && sy >= 76 && sy <= height - (smallMapLettering ? 150 : 64))) return false;
        // Never under a control: the stacked name is about 40px tall.
        return !hudRects.some(h => sx + tightHalfW > h.left && sx - tightHalfW < h.right && sy + 22 > h.top && sy - 22 < h.bottom);
      });
      requests.push({
        id: `country:${cl.id}`,
        x: cl.x,
        y: cl.y,
        halfW: labelW <= roomPx ? labelW / 2 : Number.POSITIVE_INFINITY,
        compactHalfW: compactW <= roomPx ? compactW / 2 : undefined,
        // Only the most compact setting may step offshore, after its land seats.
        fallbacks: tightSettings.map((f, i) => (
          i === tightSettings.length - 1 ? { ...f, candidates: candidates.concat(offshoreCandidates) } : f
        )),
        maxCover: COUNTRY_LABEL_MAX_COVER,
        halfH: 8,
        candidates,
      });
    }
    for (const label of physicalLabels) {
      if (label.kind !== "ocean" && label.kind !== "sea") continue;
      const style = PHYSICAL_LABEL_STYLE[label.kind];
      const size = style.size * letterScale;
      const halfW = estimateMapLabelWidth(label.text, size, Number.parseFloat(style.tracking) || 0, style.upper ? 0.66 : 0.5) / 2;
      const rotated = Math.abs(label.angle) > 1;
      const rad = (label.angle * Math.PI) / 180;
      requests.push({
        id: label.id,
        x: label.x,
        y: label.y,
        halfW: rotated ? Math.abs(halfW * Math.cos(rad)) + 6 : halfW,
        halfH: rotated ? Math.abs(halfW * Math.sin(rad)) + 6 : 7,
        candidates: rotated
          ? STATIC_LABEL_CANDIDATES
          : label.kind === "ocean" ? OCEAN_LABEL_CANDIDATES : SEA_LABEL_CANDIDATES,
      });
    }
    return placeMapLabels(requests, obstacles, k);
  }, [settledView, width, height, clusterItems, markerRenderOrder, featuredRankById, countryLabels, physicalLabels, projection, smallMapLettering, hudRects]);

  const rankTrailTone =
    clusterEnabled || settledView.k < 1.35
      ? "quiet"
      : "full";
  const atlasMapReadout = useMemo(
    () => buildAtlasMapReadout({
      places,
      featuredIds,
      featuredLabel,
      clusterCount: clusterItems.length,
      visiblePinCount: markerPoints.length,
    }),
    [places, featuredIds, featuredLabel, clusterItems.length, markerPoints.length],
  );

  // Measure the HUD (zoom column, scale bar, readout, key, and the stage
  // caption App overlays on the map) so background labels never slide under
  // chrome. Re-measured on resize and whenever a HUD element changes size.
  const measureHud = useCallback(() => {
    const shell = shellRef.current;
    const svg = svgRef.current;
    if (!shell || !svg) return;
    const svgRect = svg.getBoundingClientRect();
    if (svgRect.width < 1 || svgRect.height < 1) return;
    const sx = width / svgRect.width;
    const sy = height / svgRect.height;
    const next: MapScreenRect[] = [];
    (shell.parentElement ?? shell).querySelectorAll<HTMLElement>("[data-map-hud]").forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      if (r.right <= svgRect.left || r.left >= svgRect.right || r.bottom <= svgRect.top || r.top >= svgRect.bottom) return;
      next.push({
        left: Math.round((r.left - svgRect.left) * sx),
        right: Math.round((r.right - svgRect.left) * sx),
        top: Math.round((r.top - svgRect.top) * sy),
        bottom: Math.round((r.bottom - svgRect.top) * sy),
      });
    });
    setHudRects(prev => sameScreenRects(prev, next) ? prev : next);
    const readout = (shell.parentElement ?? shell).querySelector<HTMLElement>(".map-atlas-readout");
    if (readout && !atlasReadoutExpanded) {
      const r = readout.getBoundingClientRect();
      const inset = r.height > 2 ? Math.ceil(((svgRect.bottom - r.top) * sy + (width < 480 ? 10 : 26)) / 8) * 8 : 0;
      setReadoutInset(prev => (prev === inset ? prev : inset));
    }
  }, [width, height, atlasReadoutExpanded]);
  useLayoutEffect(() => {
    measureHud();
  }, [measureHud, atlasReadoutExpanded, legendOpen, atlasMapReadout?.headline]);
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measureHud());
    (shell.parentElement ?? shell).querySelectorAll<HTMLElement>("[data-map-hud]").forEach(el => ro.observe(el));
    return () => ro.disconnect();
  }, [measureHud, atlasMapReadout, coarsePointer, showScrollEscape]);

  // Roving-tabindex layout points — pins and clusters in one list so Tab
  // hits a single entry and arrows walk both. Screen coords drive Up/Down.
  const markerLayoutPoints = useMemo<AtlasMarkerLayoutPoint[]>(() => {
    const pins = markerRenderOrder.map(pt => ({
      id: pt.place.id,
      x: pt.x * settledView.k + settledView.x,
      y: pt.y * settledView.k + settledView.y,
    }));
    const clusters = clusterItems.map(cluster => ({
      id: atlasClusterFocusId(cluster.id),
      x: cluster.x * settledView.k + settledView.x,
      y: cluster.y * settledView.k + settledView.y,
    }));
    return [...clusters, ...pins];
  }, [markerRenderOrder, clusterItems, settledView]);
  const markerLayoutById = useMemo(() => {
    const map = new Map<string, AtlasMarkerLayoutPoint>();
    for (const p of markerLayoutPoints) map.set(p.id, p);
    return map;
  }, [markerLayoutPoints]);
  // The "effective" focused id — what each Marker/Cluster compares against to
  // decide whether to render with tabIndex=0. When state is null (initial mount)
  // the first visible target becomes the keyboard entry point; when state points
  // to a target that's no longer visible we also fall back.
  const effectiveFocusedMarkerId =
    focusedMarkerId && markerLayoutById.has(focusedMarkerId)
      ? focusedMarkerId
      : markerLayoutPoints[0]?.id ?? null;
  const focusMarkerInDom = useCallback((id: string) => {
    const svg = svgRef.current;
    if (!svg) return;
    const el = svg.querySelector<SVGGElement>(
      `[data-atlas-focus-id="${CSS.escape(id)}"], [data-marker-id="${CSS.escape(id)}"]`,
    );
    el?.focus();
  }, []);
  const onMarkerArrow = useCallback(
    (fromId: string, direction: AtlasArrowDirection) => {
      const next = nextMarkerId(fromId, direction, markerLayoutPoints);
      if (!next) return;
      if (next === fromId) {
        // Focus can't move. For Up/Down that means a top/bottom edge — announce
        // it so a keyboard/AT user can tell the edge from a broken control. For
        // Left/Right this only happens with a lone visible pin (they otherwise
        // wrap circularly), where an "edge row" message would be wrong — stay
        // silent there.
        if (direction === "up") setNavAnnounce("Top row of the visible map targets.");
        else if (direction === "down") setNavAnnounce("Bottom row of the visible map targets.");
        return;
      }
      setNavAnnounce("");
      setFocusedMarkerId(next);
      requestAnimationFrame(() => focusMarkerInDom(next));
    },
    [markerLayoutPoints, focusMarkerInDom],
  );
  const onMarkerHomeEnd = useCallback(
    (position: "home" | "end") => {
      const next = endpointMarkerId(position, markerLayoutPoints);
      if (!next) return;
      setNavAnnounce("");
      setFocusedMarkerId(next);
      requestAnimationFrame(() => focusMarkerInDom(next));
    },
    [markerLayoutPoints, focusMarkerInDom],
  );
  const onMarkerFocusReceived = useCallback((id: string) => {
    setFocusedMarkerId(curr => (curr === id ? curr : id));
  }, []);

  const selectFromMap = useCallback((id: string) => {
    selectionFromMapRef.current = true;
    // Re-tapping an already-selected pin should still nudge it into the safe frame.
    if (lastPanSelectionRef.current === id) {
      lastPanSelectionRef.current = null;
    }
    notifyMapEngaged();
    onSelect(id);
  }, [notifyMapEngaged, onSelect]);

  const syncShellGesturing = useCallback(() => {
    // Pan must hide hover cards / leaders once the drag threshold is crossed —
    // pinch and wheel already did; one-finger / mouse drag used to leave them live.
    const gesturing =
      pinchRef.current !== null
      || wheelActiveRef.current
      || (dragRef.current.active && dragRef.current.moved);
    if (gesturing) notifyMapEngaged();
    setShellGesturing(gesturing);
  }, [notifyMapEngaged, setShellGesturing]);

  const scheduleWheelGestureEnd = useCallback(() => {
    if (wheelIdleTimerRef.current) clearTimeout(wheelIdleTimerRef.current);
    wheelIdleTimerRef.current = setTimeout(() => {
      wheelIdleTimerRef.current = null;
      wheelActiveRef.current = false;
      syncShellGesturing();
    }, 90);
  }, [syncShellGesturing]);

  const markWheelGesture = useCallback(() => {
    wheelActiveRef.current = true;
    syncShellGesturing();
    scheduleWheelGestureEnd();
  }, [syncShellGesturing, scheduleWheelGestureEnd]);

  // DOM transform applier — runs every layout pass so hover/tooltip re-renders
  // never reset an in-flight pan offset. Pinch mutates pinchLiveRef + this path
  // without React; wheel/button zoom still commit through setView.
  const applyDOMTransform = useCallback(() => {
    const pinchLive = pinchLiveRef.current;
    const drag = dragRef.current;
    const v = pinchLive ?? viewRef.current;
    const x = v.x + (!pinchLive && drag.active ? drag.dx : 0);
    const y = v.y + (!pinchLive && drag.active ? drag.dy : 0);
    const root = transformRef.current;
    if (!root) return;
    root.setAttribute("transform", `translate(${x} ${y}) scale(${v.k})`);
    // Keep pin/cluster counter-scale in sync during imperative pinch without
    // reconciling every Marker through React on each touchmove.
    const inv = `scale(${1 / v.k})`;
    root.querySelectorAll("[data-atlas-inv-scale]").forEach(el => {
      if (el.getAttribute("transform") !== inv) el.setAttribute("transform", inv);
    });
  }, []);

  useLayoutEffect(() => { applyDOMTransform(); });

  // Wheel zoom — RAF-coalesced setView. At zoom limits, hand the gesture
  // back to the page so scroll is not trapped over the map. In "Scroll page"
  // mode the map must not consume wheel either (hybrid trackpad / Surface).
  const wheelRAF = useRef<number>(0);
  const wheelBuf = useRef<{ k: number; mx: number; my: number } | null>(null);

  // A page scroll that drifts across the map must keep scrolling the page.
  // Without this, wheeling back up the page stopped dead at the map and
  // zoomed it instead. A wheel gesture belongs to the page when it started
  // outside the map; it stays the page's until the wheel rests. Pinch
  // (ctrl+wheel on trackpads) is always a map gesture.
  const pageWheelAtRef = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    const onWindowWheel = (e: WheelEvent) => {
      const svg = svgRef.current;
      if (svg && e.target instanceof Node && svg.contains(e.target)) return;
      pageWheelAtRef.current = e.timeStamp;
    };
    window.addEventListener("wheel", onWindowWheel, { passive: true, capture: true });
    return () => window.removeEventListener("wheel", onWindowWheel, { capture: true });
  }, []);

  const onWheel = useCallback((e: WheelEvent) => {
    if (!mapInteractive) return;
    if (!e.ctrlKey && e.timeStamp - pageWheelAtRef.current < PAGE_WHEEL_HANDOFF_MS) {
      pageWheelAtRef.current = e.timeStamp;
      return;
    }
    const factor = wheelZoomFactor(e.deltaY, e.deltaMode);
    if (!wheelDeltaConsumable(viewRef.current, factor)) {
      return;
    }
    e.preventDefault();
    markWheelGesture();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = ((e.clientX - rect.left) / rect.width) * width;
    const my = ((e.clientY - rect.top) / rect.height) * height;
    const prev = wheelBuf.current;
    wheelBuf.current = prev
      ? { k: prev.k * factor, mx, my }
      : { k: factor, mx, my };
    if (!wheelRAF.current) {
      wheelRAF.current = requestAnimationFrame(() => {
        wheelRAF.current = 0;
        const buf = wheelBuf.current;
        wheelBuf.current = null;
        if (!buf) return;
        commitView(v => zoomAtScreenPoint(v, buf.k, buf.mx, buf.my));
      });
    }
  }, [width, height, markWheelGesture, commitView, mapInteractive]);

  useEffect(() => {
    const node = svgRef.current;
    if (!node) return;
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [onWheel]);

  const startDragAt = useCallback((clientX: number, clientY: number) => {
    dragRef.current = {
      ...dragRef.current,
      active: true,
      startX: clientX,
      startY: clientY,
      dx: 0,
      dy: 0,
      moved: false,
    };
  }, []);

  const clearTouchActivationSuppression = useCallback(() => {
    suppressTouchActivationRef.current = false;
    if (suppressTouchActivationTimerRef.current) {
      clearTimeout(suppressTouchActivationTimerRef.current);
      suppressTouchActivationTimerRef.current = null;
    }
  }, []);

  const suppressNextTouchActivation = useCallback(() => {
    if (suppressTouchActivationTimerRef.current) {
      clearTimeout(suppressTouchActivationTimerRef.current);
    }
    suppressTouchActivationRef.current = true;
    suppressTouchActivationTimerRef.current = setTimeout(() => {
      suppressTouchActivationRef.current = false;
      suppressTouchActivationTimerRef.current = null;
    }, 450);
  }, []);

  const shouldSuppressTouchActivation = useCallback(() => {
    if (!suppressTouchActivationRef.current) return false;
    clearTouchActivationSuppression();
    return true;
  }, [clearTouchActivationSuppression]);

  useEffect(() => () => clearTouchActivationSuppression(), [clearTouchActivationSuppression]);

  const finishDrag = useCallback((): boolean => {
    if (!dragRef.current.active) return false;
    const { dx, dy, moved } = dragRef.current;
    dragRef.current.active = false;
    if (dx !== 0 || dy !== 0) {
      const next = clampView({
        ...viewRef.current,
        x: viewRef.current.x + dx,
        y: viewRef.current.y + dy,
      });
      viewRef.current = next;
      setView(next);
    }
    dragRef.current.dx = 0;
    dragRef.current.dy = 0;
    applyDOMTransform();
    return moved;
  }, [applyDOMTransform, clampView]);

  const startPinch = useCallback(() => {
    const rect = svgRef.current?.getBoundingClientRect();
    const pair = firstTwoPointers(activeTouchPointersRef.current);
    if (!rect || !pair) return;
    const [a, b] = pair;
    const center = svgPointFromClient(
      (a.clientX + b.clientX) / 2,
      (a.clientY + b.clientY) / 2,
      rect,
      width,
      height,
    );
    const v = viewRef.current;
    pinchRef.current = {
      startDistance: Math.max(1, pointerDistance(a, b)),
      startK: v.k,
      mapCenterX: (center.x - v.x) / v.k,
      mapCenterY: (center.y - v.y) / v.k,
    };
    dragRef.current.active = false;
    dragRef.current.dx = 0;
    dragRef.current.dy = 0;
    syncShellGesturing();
  }, [width, height, syncShellGesturing]);

  // Pan via Pointer Events + direct DOM mutation (no React re-renders during drag)
  const onPointerDown = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") {
      setClusterPicker(null);

      if (!mapInteractive) {
        return;
      }

      e.preventDefault();
      activeTouchPointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      if (activeTouchPointersRef.current.size === 1) {
        startDragAt(e.clientX, e.clientY);
      } else {
        startPinch();
      }
      return;
    }

    if (e.button !== 0 && e.pointerType === "mouse") return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setClusterPicker(null);
    startDragAt(e.clientX, e.clientY);
  }, [mapInteractive, startDragAt, startPinch]);

  const updateExplicitTouchPan = useCallback((e: React.PointerEvent<SVGSVGElement>): boolean => {
    if (!activeTouchPointersRef.current.has(e.pointerId)) return false;
    e.preventDefault();
    activeTouchPointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    const pair = firstTwoPointers(activeTouchPointersRef.current);
    if (pair && pinchRef.current) {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return true;
      const [a, b] = pair;
      const center = svgPointFromClient(
        (a.clientX + b.clientX) / 2,
        (a.clientY + b.clientY) / 2,
        rect,
        width,
        height,
      );
      const pinch = pinchRef.current;
      const nextK = clampZoom(pinch.startK * (pointerDistance(a, b) / pinch.startDistance));
      // Imperative path — same idea as one-finger pan (drag.dx): keep the live
      // transform in a ref, paint via DOM, commit to React once on release.
      pinchLiveRef.current = clampView({
        k: nextK,
        x: center.x - pinch.mapCenterX * nextK,
        y: center.y - pinch.mapCenterY * nextK,
      });
      applyDOMTransform();
      return true;
    }
    return false;
  }, [width, height, clampView, applyDOMTransform]);

  const endPinchGesture = useCallback(() => {
    if (!pinchRef.current && !pinchLiveRef.current) return;
    pinchRef.current = null;
    const live = pinchLiveRef.current;
    pinchLiveRef.current = null;
    if (live) {
      viewRef.current = live;
      setView(live);
    }
    applyDOMTransform();
  }, [applyDOMTransform]);

  const finishTouchPointer = useCallback((e: React.PointerEvent<SVGSVGElement>): boolean => {
    activeTouchPointersRef.current.delete(e.pointerId);

    if (!mapInteractive) {
      endPinchGesture();
      syncShellGesturing();
      return true;
    }

    if (activeTouchPointersRef.current.size >= 2) {
      startPinch();
      return true;
    }
    if (activeTouchPointersRef.current.size === 1 && pinchRef.current) {
      const remaining = [...activeTouchPointersRef.current.values()][0];
      endPinchGesture();
      syncShellGesturing();
      startDragAt(remaining.clientX, remaining.clientY);
      return true;
    }
    if (pinchRef.current) {
      endPinchGesture();
    }
    syncShellGesturing();
    return false;
  }, [mapInteractive, startDragAt, startPinch, syncShellGesturing, endPinchGesture]);

  // Cursor lat/lon overlay — RAF-coalesced direct-DOM update. Runs on every
  // pointer move (not just drag). No React renders. Skipped on coarse
  // pointers: touch never hovers usefully and the overlay would just steal a
  // getBoundingClientRect + projection-invert per touchmove frame.
  const coordRAF = useRef<number>(0);
  const coordBufRef = useRef<{ lon: number; lat: number } | null>(null);
  const updateCursorCoord = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (coarsePointer) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const localX = ((e.clientX - rect.left) / rect.width) * width;
    const localY = ((e.clientY - rect.top) / rect.height) * height;
    const v = viewRef.current;
    // Undo current pan/zoom to get map-space coords, then invert projection.
    const mapX = (localX - v.x) / v.k;
    const mapY = (localY - v.y) / v.k;
    const ll = projection.invert?.([mapX, mapY]);
    if (!ll) return;
    coordBufRef.current = { lon: ll[0], lat: ll[1] };
    if (!coordRAF.current) {
      coordRAF.current = requestAnimationFrame(() => {
        coordRAF.current = 0;
        const buf = coordBufRef.current;
        coordBufRef.current = null;
        const el = coordLabelRef.current;
        if (el && buf) {
          el.textContent = formatLatLon(buf.lat, buf.lon);
        }
      });
    }
  }, [coarsePointer, projection, width, height]);

  const onPointerMove = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") {
      if (!mapInteractive) return;
      if (updateExplicitTouchPan(e)) {
        return;
      }
    } else {
      updateCursorCoord(e);
    }

    if (!dragRef.current.active) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = width / rect.width;
    const sy = height / rect.height;
    const dx = (e.clientX - dragRef.current.startX) * sx;
    const dy = (e.clientY - dragRef.current.startY) * sy;
    dragRef.current.dx = dx;
    dragRef.current.dy = dy;
    if (!dragRef.current.moved && Math.abs(dx) + Math.abs(dy) > 4) {
      dragRef.current.moved = true;
      syncShellGesturing();
    }
    if (!dragRef.current.raf) {
      dragRef.current.raf = requestAnimationFrame(() => {
        dragRef.current.raf = 0;
        applyDOMTransform();
      });
    }
  }, [width, height, applyDOMTransform, updateCursorCoord, mapInteractive, updateExplicitTouchPan, syncShellGesturing]);

  const onPointerUp = useCallback((e?: React.PointerEvent<SVGSVGElement>) => {
    let touchTap: { clientX: number; clientY: number } | null = null;
    if (e?.pointerType === "touch") {
      if (!mapInteractive) return;
      const canDoubleTap =
        mapInteractive &&
        activeTouchPointersRef.current.size === 1 &&
        !pinchRef.current &&
        !dragRef.current.moved;
      if (finishTouchPointer(e)) return;
      if (canDoubleTap && activeTouchPointersRef.current.size === 0) {
        touchTap = { clientX: e.clientX, clientY: e.clientY };
      }
    } else if (!e) {
      activeTouchPointersRef.current.clear();
      const live = pinchLiveRef.current;
      pinchRef.current = null;
      pinchLiveRef.current = null;
      if (live) {
        viewRef.current = live;
        setView(live);
      }
    }

    const moved = finishDrag();
    if (e?.pointerType === "touch" && mapInteractive && moved) {
      suppressNextTouchActivation();
    }
    if (!pinchRef.current && activeTouchPointersRef.current.size === 0) {
      syncShellGesturing();
    }

    if (touchTap) {
      const now = performance.now();
      const prev = lastTouchTapRef.current;
      const close =
        prev &&
        now - prev.t < 320 &&
        Math.hypot(touchTap.clientX - prev.clientX, touchTap.clientY - prev.clientY) < 24;
      if (close) {
        lastTouchTapRef.current = null;
        const rect = svgRef.current?.getBoundingClientRect();
        if (rect) {
          const { x: mx, y: my } = svgPointFromClient(touchTap.clientX, touchTap.clientY, rect, width, height);
          setView(v => clampView(zoomAtScreenPoint(v, 1.9, mx, my)));
        }
      } else {
        lastTouchTapRef.current = { t: now, clientX: touchTap.clientX, clientY: touchTap.clientY };
      }
    }
  }, [finishDrag, finishTouchPointer, height, mapInteractive, suppressNextTouchActivation, width, syncShellGesturing, clampView]);

  const zoomBy = useCallback((f: number) => {
    commitView(v => {
      const nk = clampZoom(v.k * f);
      const cx = width / 2;
      const cy = height / 2;
      const factor = nk / v.k;
      return { k: nk, x: cx - (cx - v.x) * factor, y: cy - (cy - v.y) * factor };
    });
  }, [width, height, commitView]);

  const reset = useCallback(() => {
    setClusterPicker(null);
    if (pts.length === 0) {
      setView({ k: 1, x: 0, y: 0 });
      return;
    }
    commitView(
      fitMapViewToPoints(
        pts.map(p => ({ x: p.x, y: p.y })),
        width,
        height,
        48,
        fitOpts({ inset: 0.065 }),
      ),
    );
  }, [pts, width, height, commitView, fitOpts]);

  // Desktop parity with the touch double-tap: double-clicking empty map zooms in
  // ~1.7× centered on the cursor (same step as the zoom-in toolbar button).
  // Keyboard +/- uses 1.4× per keypress. Touch double-tap uses 1.9×. Double-clicks
  // that land on a pin or cluster are left to those elements' own activation, and
  // coarse pointers keep using the dedicated double-tap path in onPointerUp.
  const onDoubleClick = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (coarsePointer) return;
    const target = e.target as Element | null;
    if (target?.closest?.('[data-atlas-marker="true"], .map-cluster, [data-atlas-focus-target="true"]')) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const { x: mx, y: my } = svgPointFromClient(e.clientX, e.clientY, rect, width, height);
    commitView(v => zoomAtScreenPoint(v, 1.7, mx, my));
  }, [coarsePointer, width, height, commitView]);

  // Keyboard: +/- to zoom, 0 to reset, arrows pan the map when the SVG
  // itself owns focus. When focus is on a pin/cluster, that target's keydown
  // owns arrows for roving-tabindex navigation — bail out early here so we
  // don't both step a target AND pan the map. Also bail while the cluster
  // picker dialog is open so +/- does not zoom under the modal.
  useEffect(() => {
    const node = svgRef.current;
    if (!node) return;
    const handler = (e: KeyboardEvent) => {
      if (clusterPickerOpenRef.current) return;
      if (e.target !== node && !node.contains(e.target as Node)) return;
      if (isMarkerKeyboardTarget(e.target)) return;
      switch (e.key) {
        case "+": case "=": zoomBy(1.4); break;
        case "-": case "_": zoomBy(1 / 1.4); break;
        case "0": reset(); break;
        case "ArrowLeft":  commitView(v => ({ ...v, x: v.x + 30 })); break;
        case "ArrowRight": commitView(v => ({ ...v, x: v.x - 30 })); break;
        case "ArrowUp":    commitView(v => ({ ...v, y: v.y + 30 })); break;
        case "ArrowDown":  commitView(v => ({ ...v, y: v.y - 30 })); break;
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [zoomBy, reset, commitView]);

  const updateTooltip = useCallback((pt: { x: number; y: number }) => {
    setTooltipAnchor({ x: pt.x, y: pt.y });
  }, []);

  // Prefer live `view` so wheel/zoom ticks keep the scout peek pinned to the
  // place. During pan/pinch the shell's `data-gesturing` CSS hides the card
  // (imperative transform would otherwise leave it floating off-pin).
  const tooltipScreen = useMemo(() => {
    if (!tooltipAnchor || width < 1 || height < 1) return null;
    const screen = mapPointToScreen(tooltipAnchor, view);
    return {
      xPct: (screen.x / width) * 100,
      yPct: (screen.y / height) * 100,
    };
  }, [tooltipAnchor, view, width, height]);

  const openClusterPicker = useCallback((cluster: AtlasClusterItem<{ place: Place; x: number; y: number; id: string }>) => {
    setClusterPicker({ cluster });
  }, []);

  const clusterPickerScreen = useMemo(() => {
    if (!clusterPicker || width < 1 || height < 1) return null;
    const screen = mapPointToScreen(
      { x: clusterPicker.cluster.x, y: clusterPicker.cluster.y },
      view,
    );
    return {
      xPct: (screen.x / width) * 100,
      yPct: (screen.y / height) * 100,
    };
  }, [clusterPicker, view, width, height]);

  const activateCluster = useCallback((cluster: AtlasClusterItem<{ place: Place; x: number; y: number; id: string }>) => {
    const alreadyAtTouchLimit = coarsePointer && viewRef.current.k >= MAX_ZOOM * 0.94;
    if (alreadyAtTouchLimit || !canClusterSeparateAtZoom(cluster, MAX_ZOOM, clusterRadiusPx * 0.85)) {
      openClusterPicker(cluster);
      return;
    }

    const next = fitMapViewToCluster(cluster, width, height, {
      minK: Math.min(MAX_ZOOM, Math.max(viewRef.current.k * 1.45, MIN_ZOOM)),
      maxK: MAX_ZOOM,
      pad: coarsePointer ? 92 : 72,
      inset: 0.08,
      safeArea,
    });

    setClusterPicker(null);
    commitView(next);
    // Activating a cluster unmounts the focused cluster <g> as it separates
    // into individual pins. Without this, keyboard/AT users would be dropped to
    // <body> and lose arrow-key map navigation. Returning focus to the map SVG
    // keeps the roving-tabindex context alive (preventScroll avoids a jump).
    svgRef.current?.focus({ preventScroll: true });
  }, [width, height, coarsePointer, clusterRadiusPx, openClusterPicker, commitView, safeArea]);

  const topoLoading = topo === null && !topoError;
  const svgTouchAction = atlasTouchActionForMode(mapInteractive);
  const legendPanelId = coarsePointer ? "tc-map-mobile-legend" : "tc-map-desktop-legend";
  const legendToggleKind = coarsePointer ? "legend" : "key";
  const legendToggleLabel = `${legendOpen ? "Hide" : "Open"} map ${legendToggleKind}`;
  const closeLegend = useCallback(() => {
    const dialog = legendPanelRef.current;
    if (dialog?.open) dialog.close();
    setLegendOpen(false);
    let restored = false;
    const restoreFocus = () => {
      const target = legendToggleRef.current;
      const current = document.activeElement;
      if (!target || !target.isConnected) return;
      if (restored && current !== document.body && current !== target) return;
      try {
        target.focus({ preventScroll: true });
      } catch {
        target.focus();
      }
      restored = true;
    };
    window.requestAnimationFrame(restoreFocus);
    window.setTimeout(restoreFocus, 0);
    window.setTimeout(restoreFocus, 80);
  }, []);
  // Native modal isolation blocks pointer/AT access to the page behind the
  // legend; the explicit trap provides deterministic Tab wrapping in tests
  // and older engines.
  useFocusTrap(legendPanelRef, coarsePointer && legendOpen);
  useEffect(() => {
    if (!legendOpen || !coarsePointer) return;
    const dialog = legendPanelRef.current;
    if (!dialog || dialog.open) return;
    try {
      dialog.showModal();
    } catch {
      // Embedded/older engines may reject showModal; the panel still renders
      // and the focus trap keeps keyboard focus within it.
    }
  }, [legendOpen, coarsePointer]);
  useEffect(() => {
    if (!legendOpen || !coarsePointer) return;
    legendCloseBtnRef.current?.focus({ preventScroll: true });
  }, [legendOpen, coarsePointer]);
  useEffect(() => {
    if (!legendOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeLegend();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [legendOpen, closeLegend]);
  // On a short stage the Key (anchored above its button, bottom-right) would
  // grow up over the zoom / fit column. When the two would meet, open the Key
  // beside the column instead so every control stays visible and clickable;
  // the Key keeps its own scroll. Measured only while the Key is open.
  const showRetryBorders = Boolean(topoError && !topo);
  useLayoutEffect(() => {
    if (!legendOpen || coarsePointer) {
      setKeyPopoverInset(0);
      return;
    }
    const column = controlColumnRef.current;
    const popover = keyPopoverRef.current;
    if (!column || !popover) return;
    const columnBottom = column.offsetTop + column.offsetHeight;
    const collides = column.offsetHeight > 0 && popover.offsetTop < columnBottom + 8;
    setKeyPopoverInset(collides ? Math.round(column.offsetWidth) + 8 : 0);
  }, [legendOpen, coarsePointer, width, height, showScrollEscape, showRetryBorders]);
  const mapHasPins = pts.length > 0;
  const canZoomIn = view.k < MAX_ZOOM - 1e-3;
  const canZoomOut = view.k > MIN_ZOOM + 1e-3;
  const zoomInLabel = canZoomIn ? "Zoom in (+)" : "Maximum zoom reached";
  const zoomOutLabel = canZoomOut ? "Zoom out (-)" : "Minimum zoom reached";
  const fitAllLabel = "Fit every pin in view (keyboard: 0)";
  const mapAriaLabel = !mapHasPins
    ? "Atlas map of North America. No places match the current filters or search; adjust them to bring pins back."
    : (showScrollEscape
        ? "Atlas map of North America. One-finger drag pans the map; pinch zooms when map mode is active. Use the Scroll page control to let the browser scroll past the map. Tap any pin to open that place's full profile."
        : "Atlas map of North America. Scroll to zoom, drag to pan, double-click to zoom in. Click any pin to open that place's full profile.") +
      (featuredTrailPoints.length > 1 ? " Gold trail connects the current top-ranked places." : "");
  const syncActiveLeader = useCallback((id: string | null) => {
    const root = transformRef.current;
    if (!root) return;
    root.querySelectorAll(".map-pin-leader").forEach(el => {
      const active = id != null && el.getAttribute("data-leader-for") === id;
      el.classList.toggle("map-pin-leader--active", active);
    });
  }, []);

  const onMarkerHoverEnter = useCallback((id: string, x: number, y: number) => {
    cancelHoverClear();
    setHoverId(id);
    updateTooltip({ x, y });
    syncActiveLeader(id);
    if (keyboardPreviewIdRef.current) {
      tooltipInputRef.current = "keyboard";
      return;
    }
    tooltipInputRef.current = "pointer";
  }, [cancelHoverClear, updateTooltip, syncActiveLeader]);
  /** Keyboard focus shows the same compact peek as pointer hover. */
  const onMarkerFocusEnter = useCallback((id: string, x: number, y: number) => {
    cancelHoverClear();
    keyboardPreviewIdRef.current = id;
    tooltipInputRef.current = "keyboard";
    setHoverId(id);
    updateTooltip({ x, y });
    syncActiveLeader(id);
  }, [cancelHoverClear, updateTooltip, syncActiveLeader]);
  /** Blur ends the keyboard preview session, then clears like a pointer leave. */
  const onMarkerFocusLeave = useCallback(() => {
    keyboardPreviewIdRef.current = null;
    tooltipInputRef.current = "pointer";
    scheduleHoverClear();
  }, [scheduleHoverClear]);
  const renderMarker = (pt: RenderedClusterPoint) => {
    return (
      <Marker
        key={pt.place.id}
        pt={pt}
        k={view.k}
        isActive={pt.place.id === selectedId}
        isHover={pt.place.id === hoverId}
        featuredRank={featuredRankById.get(pt.place.id)}
        richEffects={richEffects}
        isRovingFocused={pt.place.id === effectiveFocusedMarkerId}
        onSelect={selectFromMap}
        onToggleBookmark={onToggleBookmark}
        onHoverEnter={onMarkerHoverEnter}
        onFocusEnter={onMarkerFocusEnter}
        onLeave={scheduleHoverClear}
        onFocusLeave={onMarkerFocusLeave}
        shouldSuppressTouchActivation={shouldSuppressTouchActivation}
        onArrow={onMarkerArrow}
        onHomeEnd={onMarkerHomeEnd}
        onFocusReceived={onMarkerFocusReceived}
      />
    );
  };

  return (
    <div
      ref={shellRef}
      className="relative w-full h-full rounded-2xl overflow-hidden border border-[rgba(91,113,144,0.55)] map-shell"
      data-legend-open={legendOpen ? "true" : "false"}
      data-gesturing="false"
    >
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{navAnnounce}</div>
      {topoLoading ? (
        <div
          className="tc-map-topology-loading"
          role="status"
          aria-live="polite"
        >
          Loading country & state outlines…
        </div>
      ) : null}
      {!topoLoading && !mapHasPins ? (
        <div
          className="tc-map-empty-overlay absolute inset-0 z-[3] flex items-center justify-center p-4 pointer-events-none"
          role="status"
        >
          <div className="tc-map-empty-overlay__card pointer-events-auto">
            <p className="tc-map-empty-overlay__title">No places on the map</p>
            <p className="tc-map-empty-overlay__hint">Nothing matches the current filters or search. Loosen one control to bring the atlas back.</p>
            {onEmptyRecovery ? (
              <button
                type="button"
                className="tc-map-empty-overlay__action"
                onClick={onEmptyRecovery}
              >
                {emptyRecoveryLabel}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <svg
        ref={svgRef}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="block max-w-full max-h-full w-full h-full select-none atlas-svg"
        style={{ touchAction: svgTouchAction }}
        shapeRendering="geometricPrecision"
        textRendering="geometricPrecision"
        role="application"
        aria-roledescription="Interactive map"
        tabIndex={0}
        aria-label={mapAriaLabel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onPointerEnter={() => { if (coordLabelRef.current) coordLabelRef.current.style.opacity = "1"; }}
        onPointerLeave={(e) => {
          // Ignore leave events when the pointer moves onto a marker or other
          // descendant — only finish when the cursor exits the SVG entirely.
          const related = e.relatedTarget;
          if (related instanceof Node && e.currentTarget.contains(related)) {
            if (coordLabelRef.current) coordLabelRef.current.style.opacity = "0";
            return;
          }
          // DOM updates during drag (hover cards, featured halos) can synthesize
          // leave events; keep the in-flight pan offset until pointerup.
          if (dragRef.current.active || activeTouchPointersRef.current.size > 0) return;
          onPointerUp();
          if (coordLabelRef.current) coordLabelRef.current.style.opacity = "0";
        }}
      >
        <defs>
          {/* Ocean — moonlit swell + depth (no bitmaps; GPU-friendly gradients) */}
          <radialGradient id="oceanGrad" cx="60%" cy="32%" r="90%">
            <stop offset="0" stopColor="#2c4060" />
            <stop offset="0.35" stopColor="#1a2844" />
            <stop offset="0.7" stopColor="#101c32" />
            <stop offset="1" stopColor="#050a14" />
          </radialGradient>
          <radialGradient id="oceanMoon" cx="78%" cy="18%" r="55%">
            <stop offset="0" stopColor="rgba(200, 232, 252, 0.14)" />
            <stop offset="0.4" stopColor="rgba(100, 150, 190, 0.06)" />
            <stop offset="1" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <radialGradient id="oceanWarm" cx="12%" cy="88%" r="45%">
            <stop offset="0" stopColor="rgba(240, 200, 140, 0.07)" />
            <stop offset="1" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <pattern id="oceanContours" width="104" height="76" patternUnits="userSpaceOnUse">
            <path
              d="M-24 42 C 8 18, 36 18, 64 38 S 118 54, 136 28"
              fill="none"
              stroke="rgba(174, 211, 236, 0.14)"
              strokeWidth="0.75"
            />
            <path
              d="M-18 65 C 14 42, 46 44, 78 62 S 126 76, 146 48"
              fill="none"
              stroke="rgba(240, 210, 156, 0.08)"
              strokeWidth="0.55"
            />
          </pattern>

          {/* Land — layered mineral tones (cool north → warm low-latitude hint) */}
          <linearGradient id="landGrad" x1="0.15" y1="0" x2="0.25" y2="1">
            <stop offset="0" stopColor="#546d92" />
            <stop offset="0.35" stopColor="#435c80" />
            <stop offset="0.72" stopColor="#3b5376" />
            <stop offset="1" stopColor="#35496a" />
          </linearGradient>

          {/* Hillshade-like cross-hatch — slightly richer on capable GPUs */}
          <pattern id="hillshade" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
            <line x1="0" y1="0" x2="20" y2="0" stroke="rgba(200,220,245,0.085)" strokeWidth="0.5" />
            <line x1="0" y1="10" x2="20" y2="10" stroke="rgba(255,224,180,0.055)" strokeWidth="0.4" />
          </pattern>
          <pattern id="hillshade2" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)">
            <line x1="0" y1="0" x2="26" y2="0" stroke="rgba(150,205,230,0.065)" strokeWidth="0.4" />
          </pattern>
          {/* Sparse paper grain on land — vector only, skips on low-power via opacity */}
          <pattern id="landGrain" width="8" height="8" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="2" r="0.35" fill="rgba(255,255,255,0.12)" />
            <circle cx="5" cy="5" r="0.28" fill="rgba(255,255,255,0.08)" />
            <circle cx="3" cy="7" r="0.22" fill="rgba(240,210,156,0.06)" />
          </pattern>

          {/* Inland water — a touch lighter than open ocean so lakes read as
              still water sitting on the land rather than holes in it. */}
          <linearGradient id="lakeGrad" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor="#24395a" />
            <stop offset="1" stopColor="#152640" />
          </linearGradient>

          {/* Vignette */}
          <radialGradient id="vignette" cx="50%" cy="50%" r="78%">
            <stop offset="0.5" stopColor="rgba(0,0,0,0)" />
            <stop offset="1" stopColor="rgba(0,0,0,0.58)" />
          </radialGradient>

          {/* Coastline halo (light glow on the seaward side of land) */}
          <filter id="coastalGlow" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="0.85" />
          </filter>

          {/* Clip NA country outlines so worldwide land fill stays on the atlas. */}
          {topo && focusPath.length > 8 ? (
            <clipPath id="tc-focus-land-clip">
              <path d={focusPath} />
            </clipPath>
          ) : null}
          {topo && landPath.length > 8 ? (
            <clipPath id="tc-land-holes-clip">
              <path d={landPath} />
            </clipPath>
          ) : null}
        </defs>

        {/* Ocean background + layered light (still just rects / gradients) */}
        <rect x="0" y="0" width={width} height={height} fill="url(#oceanGrad)" />
        <rect x="0" y="0" width={width} height={height} fill="url(#oceanMoon)" pointerEvents="none" />
        <rect x="0" y="0" width={width} height={height} fill="url(#oceanWarm)" pointerEvents="none" />
        <rect
          x="0"
          y="0"
          width={width}
          height={height}
          fill="url(#oceanContours)"
          opacity={richEffects ? 0.62 : 0.32}
          pointerEvents="none"
        />

        {/* Pan/zoom group (mutated directly during drag).
            `will-change: transform` hints the browser to promote this
            subtree onto its own compositor layer so pan/zoom are pure GPU
            operations — no repaint of the country paths per frame. */}
        <g
          ref={transformRef}
          style={{ willChange: "transform" }}
        >
          {/* Cartography group. When the atlas-data chunk hasn't landed yet
              this subtree renders with `opacity: 0` and no `d` attributes,
              so the browser does zero painting — the GPU-composited
              opacity transition then fades the whole layer in as soon as
              React sees the new topology. */}
          <g
            className="cartography"
            style={{
              opacity: topo ? 1 : 0,
              transition: topoFadeMs
                ? `opacity ${topoFadeMs}ms cubic-bezier(0.2, 0.8, 0.2, 1)`
                : "none",
            }}
          >
            {/* Sea-floor relief (bathymetry tint) under every land layer. */}
            {ReliefLayer ? (
              <ReliefLayer kind="ocean" width={width} height={height} view={settledView} rich={richEffects} coarsePointer={coarsePointer} fade={topoFadeMs > 0} />
            ) : null}

            {/* Distant countries — faint context silhouettes */}
            <path
              d={otherPath}
              fill="rgba(60,75,100,0.32)"
              stroke="rgba(155,178,205,0.18)"
              strokeWidth="0.4"
              vectorEffect="non-scaling-stroke"
            />

            {/* Continental-shelf halo — two wide non-scaling strokes under the
                land fill read as shallow water hugging the coast at every
                zoom. No filter; the inner half is covered by the land. */}
            <path
              d={focusPath}
              fill="none"
              stroke="rgba(120,186,222,0.06)"
              strokeWidth="13"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              data-atlas-shelf="outer"
            />
            {!coarsePointer ? (
              <path
                d={focusPath}
                fill="none"
                stroke="rgba(150,212,236,0.085)"
                strokeWidth="5"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                data-atlas-shelf="inner"
              />
            ) : null}

            {/* Coastline glow — holed land, clipped to NA so lakes and
                distant continents stay water/silhouette. Blur skipped on modest hardware. */}
            <path
              d={landPath.length > 8 ? landPath : focusPath}
              fill={richEffects ? "rgba(140,200,224,0.18)" : "rgba(140,200,224,0.12)"}
              filter={richEffects ? "url(#coastalGlow)" : undefined}
              clipPath={focusPath.length > 8 ? "url(#tc-focus-land-clip)" : undefined}
            />

            {/* Focus land fill uses Natural Earth land (lake holes) clipped to NA. */}
            <g clipPath={focusPath.length > 8 ? "url(#tc-focus-land-clip)" : undefined}>
              <path
                d={landPath.length > 8 ? landPath : focusPath}
                fill="url(#landGrad)"
                data-atlas-fill="land-with-holes"
              />

              {/* Stand-in texture until the real relief has painted (or if it
                  never loads). Phones get just one pattern fill. */}
              {!reliefReady ? (
                <>
                  <path d={landPath.length > 8 ? landPath : focusPath} fill="url(#hillshade)" opacity={richEffects ? 0.95 : 0.72} />
                  {!coarsePointer ? (
                    <>
                      <path d={landPath.length > 8 ? landPath : focusPath} fill="url(#hillshade2)" opacity={richEffects ? 0.82 : 0.55} />
                      <path d={landPath.length > 8 ? landPath : focusPath} fill="url(#landGrain)" opacity={richEffects ? 0.35 : 0.12} />
                    </>
                  ) : null}
                </>
              ) : null}

              {/* Shaded relief from real elevation. The images are opaque and
                  cover sea as well as land; the two clips (focus countries
                  here, land-with-lake-holes inside) cut them to exactly the
                  vector coastline, so raster and coast cannot disagree. */}
              {ReliefLayer ? (
                <g clipPath={landPath.length > 8 ? "url(#tc-land-holes-clip)" : undefined}>
                  <ReliefLayer kind="land" width={width} height={height} view={settledView} rich={richEffects} coarsePointer={coarsePointer} fade={topoFadeMs > 0} onReady={setReliefReady} />
                </g>
              ) : null}
            </g>

            {/* Hydrography — Natural Earth 1:50m lakes and rivers. Strokes are
                non-scaling so rivers stay hairline-crisp at every zoom; the
                regional tier fades in only once the map is close enough. */}
            {lakePath ? (
              <path
                className="map-hydro-lakes"
                d={lakePath}
                fill="url(#lakeGrad)"
                stroke="rgba(150, 206, 232, 0.42)"
                strokeWidth="0.7"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            ) : null}
            {riverPaths.trunk || riverPaths.major || riverPaths.regional ? (
              <g className="map-hydro-rivers" fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" aria-hidden>
                {richEffects && riverPaths.trunk ? (
                  <path
                    d={riverPaths.trunk}
                    stroke="rgba(110, 190, 235, 0.16)"
                    strokeWidth="4"
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null}
                {(["regional", "major", "trunk"] as const).map(tier => riverPaths[tier] ? (
                  <path
                    key={tier}
                    data-river-tier={tier}
                    d={riverPaths[tier]}
                    stroke={tier === "trunk" ? "rgba(140, 205, 240, 0.95)" : "rgba(128, 194, 232, 0.9)"}
                    strokeWidth={tier === "trunk" ? 1.45 : tier === "major" ? 1.05 : 0.75}
                    opacity={riverTierOpacity(tier, view.k)}
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null)}
              </g>
            ) : null}

            {/* Sunward rim on landmass — 1 extra path, no filter */}
            <path
              d={landPath.length > 8 ? landPath : focusPath}
              fill="none"
              stroke="rgba(255, 248, 235, 0.11)"
              strokeWidth="1.2"
              vectorEffect="non-scaling-stroke"
              opacity={richEffects ? 0.9 : 0.45}
              clipPath={focusPath.length > 8 ? "url(#tc-focus-land-clip)" : undefined}
            />

            <g className="map-signal-ribbons" pointerEvents="none" aria-hidden>
              {climateRibbons.map(ribbon => (
                <path
                  key={ribbon.id}
                  id={`${ribbonIdPrefix}-${ribbon.id}`}
                  d={ribbon.d}
                  fill="none"
                  stroke={ribbon.color}
                  strokeWidth={ribbon.width}
                  strokeDasharray={ribbon.dash}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  opacity={richEffects ? ribbon.opacity : ribbon.opacity * 0.55}
                />
              ))}
              {/* Corridor names ride the bands once the map is close enough to
                  read them; font size is divided by zoom so the lettering holds
                  a steady screen size inside the pan/zoom group. */}
              {view.k >= 1.05 && view.k <= 3 ? climateRibbons.map(ribbon => (
                <text
                  key={`${ribbon.id}-label`}
                  className="map-signal-ribbons__label"
                  fontSize={9.5 / view.k}
                  letterSpacing={`${0.9 / view.k}`}
                  fontStyle="italic"
                  fontFamily="var(--font-serif), Georgia, serif"
                  fill={ribbon.color.replace(/[\d.]+\)$/, "0.9)")}
                  opacity={Math.min(1, (view.k - 1.05) / 0.3) * Math.min(1, (3 - view.k) / 0.6)}
                  dy={-5 / view.k}
                >
                  <textPath href={`#${ribbonIdPrefix}-${ribbon.id}`} startOffset="50%" textAnchor="middle">
                    {ribbon.label}
                  </textPath>
                </text>
              )) : null}
            </g>
          </g>

          {/* Graticule (lat/lon grid with edge tick labels) */}
          <Graticule pathGen={pathGen} projection={projection} richEffects={richEffects} k={view.k} />

          {/* Borders — also fade with the cartography group */}
          <g
            style={{
              opacity: topo ? 1 : 0,
              transition: borderFadeMs
                ? `opacity ${borderFadeMs}ms cubic-bezier(0.2, 0.8, 0.2, 1) 80ms`
                : "none",
            }}
          >
            <path
              d={statePath ?? undefined}
              fill="none"
              stroke="rgba(170,193,220,0.32)"
              strokeWidth="0.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={countryPath ?? undefined}
              fill="none"
              stroke="rgba(210,228,245,0.7)"
              strokeWidth="1"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>

          {/* Country labels — big, quiet, sit under markers. Opacity falls
              off at high zoom so they don't compete with marker labels. */}
          <g pointerEvents="none" opacity={Math.max(0, Math.min(0.9, 1.15 - view.k * 0.42))}>
            {countryLabels.map(cl => {
              const seat = backgroundLabelPlacement.get(`country:${cl.id}`);
              // Clear seat: full strength. Partly behind pins (within the
              // cover budget): dimmed so the pins read first. Otherwise hidden.
              const seatOpacity = !seat || seat.clear ? 1 : seat.cover != null ? 0.72 : 0;
              const fontPx = (smallMapLettering ? COUNTRY_LABEL_FONT_PX * 0.88 : COUNTRY_LABEL_FONT_PX)
                * (seat?.variant ? COUNTRY_LABEL_TIGHT_SCALE : seat?.compact ? COUNTRY_LABEL_COMPACT_SCALE : 1);
              const lines = seat?.variant === "stacked" ? cl.label.split(" ") : [cl.label];
              const trackingEm = seat?.variant
                ? COUNTRY_LABEL_TIGHT_TRACKING_EM
                : seat?.compact ? COUNTRY_LABEL_COMPACT_TRACKING_EM : COUNTRY_LABEL_TRACKING_EM;
              return (
              <g
                key={cl.id}
                transform={`translate(${cl.x} ${cl.y})`}
                data-atlas-inv-scale-host=""
                data-country-label={cl.id}
                className="map-country-label"
                data-label-seat={seatOpacity === 0 ? "hidden" : seat && !seat.clear ? "partial" : "clear"}
                style={{ opacity: seatOpacity }}
              >
                <g data-atlas-inv-scale="" transform={`scale(${1 / view.k})`}>
                <text
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={fontPx}
                  letterSpacing={`${trackingEm}em`}
                  fontWeight={600}
                  fill="rgba(236,244,252,0.8)"
                  fontFamily="var(--font-sans), system-ui, sans-serif"
                  style={{ paintOrder: "stroke fill", stroke: "rgba(30,46,72,0.72)", strokeWidth: 3, strokeLinejoin: "round" }}
                >{lines.map((line, i) => (
                  <tspan
                    key={line}
                    x={seat?.dx ?? 0}
                    y={(seat?.dy ?? 0) + (i - (lines.length - 1) / 2) * fontPx * COUNTRY_LABEL_STACK_LEADING}
                  >{line}</tspan>
                ))}</text>
                </g>
              </g>
              );
            })}
          </g>

          {/* Physical geography lettering — seas in italic serif, mountain
              spines in spaced capitals — under the pins so places always win. */}
          <g className="map-physical-labels" pointerEvents="none" aria-hidden style={{ opacity: topo ? 1 : 0 }}>
            {physicalLabels.map(label => {
              // Phone-sized maps are too small for continent-scale lettering;
              // wait until the reader zooms in, then draw slightly smaller.
              const opacity = physicalLabelOpacity(
                smallMapLettering ? { minK: Math.max(label.minK, 0.95), maxK: label.maxK } : label,
                view.k,
              );
              if (opacity <= 0.02) return null;
              const seat = backgroundLabelPlacement.get(label.id);
              if (seat && !seat.clear) return null;
              const style = PHYSICAL_LABEL_STYLE[label.kind];
              const text = style.upper ? label.text.toUpperCase() : label.text;
              return (
                <g
                  key={label.id}
                  transform={`translate(${label.x} ${label.y})`}
                  opacity={opacity}
                  data-physical-label={label.kind}
                >
                  <g data-atlas-inv-scale="" transform={`scale(${1 / view.k})`}>
                    <text
                      x={seat?.dx || undefined}
                      y={seat?.dy || undefined}
                      transform={label.angle ? `rotate(${label.angle.toFixed(1)})` : undefined}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={smallMapLettering ? style.size * 0.88 : style.size}
                      fontStyle={style.italic ? "italic" : undefined}
                      fontWeight={style.weight}
                      letterSpacing={style.tracking}
                      fill={style.fill}
                      fontFamily={style.serif ? "var(--font-serif), Georgia, serif" : "var(--font-sans), system-ui, sans-serif"}
                      style={style.halo
                        ? { paintOrder: "stroke fill", stroke: style.halo, strokeWidth: 2.6, strokeLinejoin: "round" }
                        : undefined}
                    >{text}</text>
                  </g>
                </g>
              );
            })}
          </g>

          {/* Clustered pins (mobile / low zoom) */}
          <g>
            {clusterItems.map(cluster => {
              const focusId = atlasClusterFocusId(cluster.id);
              return (
              <ClusterMarker
                key={cluster.id}
                cluster={cluster}
                k={view.k}
                focusId={focusId}
                isRovingFocused={focusId === effectiveFocusedMarkerId}
                onActivate={activateCluster}
                shouldSuppressTouchActivation={shouldSuppressTouchActivation}
                onArrow={onMarkerArrow}
                onHomeEnd={onMarkerHomeEnd}
                onFocusReceived={onMarkerFocusReceived}
              />
              );
            })}
          </g>

          {/* Base pins first; the ranked trail then reads above the field without covering top-ranked / active pins. */}
          <g>
            {baseMarkerRenderOrder.map(renderMarker)}
          </g>

          {featuredTrailPath ? (
            <g className="map-rank-trail" data-tone={rankTrailTone} pointerEvents="none" aria-hidden>
              <path
                className="map-rank-trail__glow"
                d={featuredTrailPath}
                fill="none"
                stroke="rgba(255, 190, 92, 0.18)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              <path
                className="map-rank-trail__line"
                d={featuredTrailPath}
                fill="none"
                stroke="rgba(255, 225, 166, 0.78)"
                strokeWidth="2.2"
                strokeDasharray="7 9"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {richEffects && rankTrailTone === "full" ? (
                <path
                  className="map-rank-trail__pulse"
                  d={featuredTrailPath}
                  fill="none"
                  stroke="rgba(255, 250, 220, 0.92)"
                  strokeWidth="1.15"
                  strokeDasharray="1 18"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
              {featuredTrailPoints.map(pt => (
                <circle
                  key={`rank-node-${pt.id}`}
                  className="map-rank-trail__node"
                  cx={pt.x}
                  cy={pt.y}
                  r={3.1}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          ) : null}

          {/* Visual-only pin offsets keep dense touch targets usable while leader lines preserve exact geography. */}
          <g className="map-pin-leaders" pointerEvents="none" aria-hidden>
            {markerRenderOrder.filter(pt => pt.needsLeader).map(pt => (
              <g
                key={`leader-${pt.place.id}`}
                className="map-pin-leader"
                data-leader-for={pt.place.id}
              >
                <line
                  className="map-pin-leader__line"
                  x1={pt.anchorX}
                  y1={pt.anchorY}
                  x2={pt.x}
                  y2={pt.y}
                  stroke={pt.crowded ? "rgba(255,214,128,0.48)" : "rgba(220,235,248,0.38)"}
                  strokeWidth="1.1"
                  strokeDasharray={pt.crowded ? "3 3.5" : "2.5 3"}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  className="map-pin-leader__anchor"
                  cx={pt.anchorX}
                  cy={pt.anchorY}
                  r={Math.max(0.7, 2.0 / view.k)}
                  fill="rgba(245,250,255,0.72)"
                  stroke="rgba(8,14,24,0.7)"
                  strokeWidth="0.75"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
          </g>

          {/* Place-name cards ride above ordinary pins (same priority order), so
              background glyphs never paint over a name — but below the ranked,
              hovered and selected pins, so an expanded label can never swallow
              the hover or click of a neighbouring top pin. */}
          <g className="map-pin-labels">
            {markerRenderOrder.map(pt => {
              const labelMode = pinLabelModes.get(pt.place.id) ?? "hidden";
              if (labelMode === "hidden") return null;
              const screenX = pt.x * settledView.k + settledView.x;
              return (
                <MarkerLabel
                  key={pt.place.id}
                  pt={pt}
                  k={view.k}
                  labelMode={labelMode}
                  labelSide={screenX > width * 0.62 ? "left" : "right"}
                  isActive={pt.place.id === selectedId}
                  isHover={pt.place.id === hoverId}
                  featuredRank={featuredRankById.get(pt.place.id)}
                  onSelect={selectFromMap}
                  onToggleBookmark={onToggleBookmark}
                  onHoverEnter={onMarkerHoverEnter}
                  onLeave={scheduleHoverClear}
                  shouldSuppressTouchActivation={shouldSuppressTouchActivation}
                />
              );
            })}
          </g>

          {/* Ranked, hovered, and selected pins stay above the trail for clear hit targets and badges. */}
          <g>
            {topMarkerRenderOrder.map(renderMarker)}
          </g>
        </g>

        {/* Vignette (above geometry, below UI) */}
        <rect x="0" y="0" width={width} height={height} fill="url(#vignette)" pointerEvents="none" />

        {/* The compass + scale + zoom readout used to float in two opposite
            corners (and the compass overlapped the zoom controls). They now live
            together in one bottom-left cartography cluster — see `map-scale-stack`
            below — keeping the top-right and bottom-right corners clear. The
            projection credit moved into the on-demand map key. */}
      </svg>

      {/* Bottom-left cartography cluster — north arrow + scale bar grouped as one
          widget so the busy corners above stay clear. The north arrow is desktop
          only; coarse pointers keep just the scale bar plus the compact Key
          access. (The scale bar reports real distance, so a raw zoom multiplier
          would be redundant — we deliberately don't show one.) */}
      <div data-map-hud="" className="map-scale-stack absolute bottom-3 left-3 z-[3] flex flex-col items-start gap-2 pointer-events-none max-w-[min(calc(100vw-8rem),22rem)]">
        <div className="map-cartography-cluster">
          {!coarsePointer ? <MapCompassGlyph /> : null}
          <div className="flex flex-col gap-1 w-[104px] shrink-0">
            <div
              ref={scaleBarRef}
              className="text-[10px] font-mono-num tracking-wide text-[rgba(236,244,252,0.95)] tabular-nums leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]"
            >
              — mi
            </div>
            <div className="h-[10px] flex items-end gap-0">
              <div ref={scaleBarBarRef} className="h-[6px] border border-[rgba(170,193,220,0.75)] bg-[rgba(13,20,32,0.55)]" style={{ width: 100 }}>
                <div className="w-1/2 h-full bg-[rgba(230,242,252,0.55)]" />
              </div>
            </div>
          </div>
        </div>
        {coarsePointer ? (
          <button
            ref={legendToggleRef}
            type="button"
            className="map-control-pill map-key-toggle pointer-events-auto"
            aria-expanded={legendOpen}
            aria-controls={legendPanelId}
            aria-label={legendToggleLabel}
            title={legendToggleLabel}
            onClick={() => setLegendOpen(v => !v)}
          >
            <Info className="w-3.5 h-3.5" aria-hidden />
            <span>Key</span>
          </button>
        ) : null}
      </div>

      {atlasMapReadout ? (
        <aside
          data-map-hud=""
          className="map-atlas-readout map-chrome-panel"
          aria-label="Current map read"
          data-expanded={atlasReadoutExpanded ? "true" : "false"}
          data-density={coarsePointer ? "compact" : "full"}
          data-page-scroll={mapInteractive ? "false" : "true"}
          style={{ ["--map-readout-rgb" as string]: atlasMapReadout.accentRgb }}
        >
          <div className="map-atlas-readout__head">
            <span>Top ranked</span>
            <strong title={atlasMapReadout.headline}>
              {coarsePointer
                ? compactAtlasReadHeadline(atlasMapReadout.headline)
                : atlasMapReadout.headline}
            </strong>
            <button
              type="button"
              className="map-atlas-readout__expand"
              aria-expanded={atlasReadoutExpanded}
              aria-controls="tc-map-atlas-readout-grid"
              aria-label={atlasReadoutExpanded ? "Collapse atlas read details" : "Expand atlas read details"}
              title={atlasReadoutExpanded ? "Collapse atlas read details" : "Expand atlas read details"}
              onClick={() => setAtlasReadoutExpanded(v => !v)}
            >
              {atlasReadoutExpanded ? "Less" : "More"}
            </button>
          </div>
          <dl
            id="tc-map-atlas-readout-grid"
            className="map-atlas-readout__grid"
            aria-label={atlasMapReadout.ariaLabel}
            hidden={!atlasReadoutExpanded ? true : undefined}
          >
            {atlasMapReadout.items.map(item => (
              <div key={item.label} className="map-atlas-readout__item">
                <dt>{item.label}</dt>
                <dd>{item.value}<span>{item.detail}</span></dd>
              </div>
            ))}
          </dl>
        </aside>
      ) : null}

      {/* Cursor lat/lon readout — imperatively updated via ref on pointer move.
          Hidden on coarse pointers (touch never hovers usefully). */}
      {!coarsePointer ? (
        <div
          ref={coordLabelRef}
          className="tc-map-coord-readout absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-none z-[2] opacity-0 transition-opacity"
        >—</div>
      ) : null}

      {/* Zoom + interaction controls — all map-control affordances grouped in the
          top-right column. Scroll-escape toggle leads when touch can trap page
          scroll (coarse primary or hybrid fine+touch). */}
      <div ref={controlColumnRef} data-map-hud="" className="absolute top-3 right-3 flex flex-col items-end gap-1.5 z-[3]">
        {showScrollEscape ? (
          <button
            type="button"
            className="map-control-pill map-touch-mode-toggle pointer-events-auto"
            aria-pressed={mapInteractive}
            aria-label={mapInteractive ? "Switch map to page scrolling" : "Switch map to direct interaction"}
            title={mapInteractive ? "Let page scroll gestures pass through the map" : "Use one-finger pan and pinch zoom on the map"}
            onClick={() => setTouchMode(mode => mode === "map" ? "page" : "map")}
          >
            {mapInteractive ? "Scroll page" : "Use map"}
          </button>
        ) : null}
        <button type="button" className="map-btn" data-map-control="zoom-in" data-map-target="comfortable" onClick={() => zoomBy(1.7)} disabled={!canZoomIn} title={zoomInLabel} aria-label={zoomInLabel}>
          <Plus className="w-4 h-4" aria-hidden />
        </button>
        <button type="button" className="map-btn" data-map-control="zoom-out" data-map-target="comfortable" onClick={() => zoomBy(1 / 1.7)} disabled={!canZoomOut} title={zoomOutLabel} aria-label={zoomOutLabel}>
          <Minus className="w-4 h-4" aria-hidden />
        </button>
        <button
          type="button"
          className="map-btn"
          data-map-control="fit-all"
          data-map-target="comfortable"
          onClick={reset}
          title={fitAllLabel}
          aria-label={fitAllLabel}
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden />
        </button>
        {topoError && !topo ? (
          <button
            type="button"
            className="map-btn"
            data-map-control="retry-borders"
            data-map-target="comfortable"
            onClick={retryTopo}
            title="Map borders failed to load — retry"
            aria-label="Retry loading map borders"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden />
          </button>
        ) : null}
      </div>

      {/* Map key — tucked above the button so it does not sit on the atlas by default. */}
      {!coarsePointer ? (
        <div data-map-hud="" className="map-key-dock absolute bottom-3 right-3 z-[4] pointer-events-auto">
          <button
            ref={legendToggleRef}
            type="button"
            className="map-control-pill map-key-toggle"
            aria-expanded={legendOpen}
            aria-controls={legendPanelId}
            aria-label={legendToggleLabel}
            title={legendToggleLabel}
            onClick={() => setLegendOpen(v => !v)}
          >
            <Info className="w-3.5 h-3.5" aria-hidden />
            <span>Key</span>
          </button>
        </div>
      ) : null}

      {!coarsePointer && legendOpen ? (
      <div
        role="group"
        id={legendPanelId}
        aria-label="Map key"
        ref={keyPopoverRef}
        data-key-placement={keyPopoverInset > 0 ? "beside-controls" : "corner"}
        className="map-key-popover map-chrome-panel absolute bottom-16 right-3 z-[4] max-w-[18.5rem] px-3 py-2.5 pointer-events-auto text-[10px] leading-relaxed space-y-2.5"
        style={keyPopoverInset > 0
          ? { right: `calc(0.75rem + ${keyPopoverInset}px)`, maxWidth: `min(18.5rem, calc(100% - 1.5rem - ${keyPopoverInset}px))` }
          : undefined}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-[9px] uppercase tracking-wider text-[rgba(236,244,252,0.72)]">Map key</div>
          <button type="button" className="map-legend-close" onClick={closeLegend} aria-label="Close map key" title="Close map key">
            <X className="w-3.5 h-3.5" aria-hidden />
          </button>
        </div>
        <div className="grid gap-2 border-t border-[rgba(140,200,224,0.22)] pt-2 text-[11px] leading-relaxed">
          <MapLegendDot color="#ffc860" label="Orographic / orchard / chinook" />
          <MapLegendDot color="#8fd99a" label="Highland / sky-island / cloud" />
          <MapLegendDot color="#6ec8ea" label="Maritime / fog / rain-shadow" />
          <MapLegendDot color="#d4a8ff" label="Rare / sky-island / aurora" />
        </div>
        <div className="text-[9px] uppercase tracking-wider text-[rgba(236,244,252,0.72)]">Aura language</div>
        <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] leading-relaxed">
          <MapLegendDot color="#5ec4dc" label="Comfort" />
          <MapLegendDot color="#67b96f" label="Ease" />
          <MapLegendDot color="#e3a63b" label="Identity" />
          <MapLegendDot color="#ad8cff" label="Clarity" />
        </div>
        <div className="text-[9px] uppercase tracking-wider text-[rgba(236,244,252,0.72)]">How to read pins</div>
        <div className="map-key-lens-line text-[10px] leading-snug text-[rgba(245,250,255,0.92)] [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
          {featuredLabel
            ? `Fill = climate driver · aura = feel · gold = ${/comfortable/i.test(featuredLabel) ? "comfort leaders" : `top ${featuredLabel}`}.`
            : "Fill = climate driver · aura = feel · gold = current top-ranked leaders."}
        </div>
        <div className="text-[9px] uppercase tracking-wider text-[rgba(236,244,252,0.72)]">Pin shape · tier</div>
        <div className="flex items-center gap-2.5 text-[rgba(245,250,255,0.95)] [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
          <span className="inline-flex items-center justify-center w-[18px] h-[18px] shrink-0" aria-hidden>
            <span className="inline-block w-[11px] h-[11px] rotate-45 rounded-[1px] bg-[#ffc860] ring-2 ring-[rgba(255,252,245,0.9)] border border-[rgba(6,10,18,0.95)]" />
          </span>
          <span>Flagship — diamond with bright rim</span>
        </div>
        <div className="flex items-center gap-2.5 text-[rgba(245,250,255,0.95)] [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
          <span className="inline-flex items-center justify-center w-[18px] h-[18px] shrink-0" aria-hidden>
            <span className="inline-block w-[11px] h-[11px] rounded-[3px] bg-[#6ec8ea] border-2 border-[rgba(6,10,18,0.92)]" />
          </span>
          <span>Spotlight — filled rounded square</span>
        </div>
        <div className="flex items-center gap-2.5 text-[rgba(245,250,255,0.95)] [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
          <span className="inline-flex items-center justify-center w-[18px] h-[18px] shrink-0" aria-hidden>
            <span className="inline-block w-[10px] h-[10px] rounded-full bg-[rgba(8,14,24,0.75)] border-2 border-[#8fd99a] ring-1 ring-[rgba(255,252,245,0.55)]" />
          </span>
          <span>Index — open ring (driver colour on stroke)</span>
        </div>
        <details className="map-key-notes">
          <summary>Usage notes</summary>
          <div className="map-key-notes__body">
            <p>Click a pin to open its sheet. Scroll or double-click to zoom, use + / − or Fit (the 0 key) to frame every pin, and drag to pan.</p>
            <p>Names auto-hide when crowded: at most one label per map cell (tier wins ties). Zoom in or hover for full text.</p>
            <p>Gold halos and the connecting trail mark the current top-ranked leaders, matching the rank strip and cards.</p>
            <p>Thin colored aura: strongest place-feel signal, matching the card signature band.</p>
            <p>
              Pale ring: <span className="text-[rgba(255,236,210,0.95)]">US</span>
              {" · "}
              <span className="text-[rgba(190,230,255,0.95)]">Canada</span>
              {" · "}
              <span className="text-[rgba(255,220,150,0.95)]">Mexico</span>
              {" "}— fill stays the climate driver.
            </p>
            <p>Land shading is real relief: colour shows height only (dark teal lowlands, ochre uplands, pale summits), light falls from the upper left. Sea colour shows depth. Terrain: Mapzen / AWS Terrain Tiles (USGS 3DEP, SRTM, GMTED2010, ETOPO1 and others).</p>
            <p>Blue lines and fills are rivers and lakes (Natural Earth 1:50m). Soft coloured bands trace four climate corridors: the marine-layer coast, the Rocky Mountain rain shadow, the Gulf moisture corridor, and the Sierra Madre monsoon spine.</p>
            <p>Geospatial numbers are atlas screening analytics (terrain + climate + reference EO design goals). They are not live Sentinel, Landsat, or lidar products.</p>
            <p>Chart numbers use Daymet rolling {CLIMATE_NORMALS_PERIOD} climatology (not a WMO standard normal); 1991–2020 remains the official comparison period.</p>
            <p className="map-key-notes__credit">Projection: Albers equal-area conic, centered on North America (north is up).</p>
          </div>
        </details>
      </div>
      ) : null}

      {coarsePointer && legendOpen ? (
        <dialog
          ref={legendPanelRef}
          id="tc-map-mobile-legend"
          aria-modal="true"
          aria-label="Map legend"
          className="map-mobile-legend map-chrome-panel"
          onCancel={(event) => {
            event.preventDefault();
            closeLegend();
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] uppercase tracking-wider text-[rgba(236,244,252,0.72)]">Map legend</div>
            <button
              ref={legendCloseBtnRef}
              type="button"
              className="map-legend-close"
              onClick={closeLegend}
              aria-label="Close map legend"
              title="Close map legend"
            >
              <X className="w-3.5 h-3.5" aria-hidden />
            </button>
          </div>
          <div className="grid gap-2 text-[11px] leading-relaxed">
            <MapLegendDot color="#ffc860" label="Orographic / orchard / chinook" />
            <MapLegendDot color="#8fd99a" label="Highland / sky-island / cloud" />
            <MapLegendDot color="#6ec8ea" label="Maritime / fog / rain-shadow" />
            <MapLegendDot color="#d4a8ff" label="Rare / sky-island / aurora" />
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 border-t border-[rgba(140,200,224,0.24)] pt-2 text-[10px] leading-relaxed">
            <MapLegendDot color="#5ec4dc" label="Comfort aura" />
            <MapLegendDot color="#67b96f" label="Ease aura" />
            <MapLegendDot color="#e3a63b" label="Identity aura" />
            <MapLegendDot color="#ad8cff" label="Clarity aura" />
          </div>
          <div className="grid gap-1.5 border-t border-[rgba(140,200,224,0.24)] pt-2 text-[10px] text-[rgba(245,250,255,0.95)] [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
            <div className="map-key-lens-line">
              {featuredLabel
                ? `Fill = climate driver · aura = feel · gold = ${/comfortable/i.test(featuredLabel) ? "comfort leaders" : `top ${featuredLabel}`}.`
                : "Fill = climate driver · aura = feel · gold = current top-ranked leaders."}
            </div>
            <div>Diamond: flagship. Square: spotlight. Open ring: index.</div>
            <div>Gold halos and route line mark the current top-ranked leaders.</div>
            <div>Thin colored aura marks each place's strongest feel signal.</div>
            <div>Pale outer ring: US, Canada, or Mexico. Fill color stays the climate driver.</div>
            <div>Clusters show nearby pins. Tap one to zoom; tightly overlapping groups open a picker.</div>
            <div className="map-key-notes__credit">Projection: Albers equal-area conic, centered on North America (north is up).</div>
          </div>
        </dialog>
      ) : null}

      {clusterPicker && clusterPickerScreen ? (
        <AtlasMapClusterPicker
          cluster={clusterPicker.cluster}
          xPct={clusterPickerScreen.xPct}
          yPct={clusterPickerScreen.yPct}
          mapHeight={height}
          featuredRankById={featuredRankById}
          bookmarkIds={bookmarkIds}
          onToggleBookmark={onToggleBookmark}
          onClose={() => setClusterPicker(null)}
          onSelect={(id) => {
            setClusterPicker(null);
            selectionFromMapRef.current = true;
            onSelect(id);
          }}
        />
      ) : null}

      {hoverPlace && tooltipScreen && (
        <AtlasMapTooltip
          place={hoverPlace}
          xPct={tooltipScreen.xPct}
          yPct={tooltipScreen.yPct}
          mapWidth={width}
          featuredRank={featuredRankById.get(hoverPlace.id)}
          featuredLabel={featuredLabel}
        />
      )}
    </div>
  );
});

interface MarkerProps {
  pt: RenderedClusterPoint;
  k: number;
  isActive: boolean;
  isHover: boolean;
  featuredRank?: number;
  /** When false, skip pulsing ring animation (older tablets / reduced motion). */
  richEffects: boolean;
  /** Roving-tabindex: true when this is the marker that currently owns
   * Tab focus among all visible markers. */
  isRovingFocused: boolean;
  onSelect: (id: string) => void;
  onToggleBookmark?: (id: string) => void;
  /** Stable hover enter — Marker passes place id + geographic anchor. */
  onHoverEnter: (id: string, x: number, y: number) => void;
  /** Keyboard focus enter — compact peek only (no dwell promotion). */
  onFocusEnter: (id: string, x: number, y: number) => void;
  onLeave: () => void;
  /** Keyboard blur — ends the keyboard compact session, then clears preview. */
  onFocusLeave: () => void;
  shouldSuppressTouchActivation: () => boolean;
  /** Arrow-key step within the visible marker set. */
  onArrow: (id: string, direction: AtlasArrowDirection) => void;
  /** Home / End jump within the visible marker set. */
  onHomeEnd: (position: "home" | "end") => void;
  /** Notify parent when this marker receives focus (click, Tab) so the
   * roving state stays in sync with the actual DOM focus owner. */
  onFocusReceived: (id: string) => void;
}

const ClusterMarker = memo(function ClusterMarker({
  cluster,
  k,
  focusId,
  isRovingFocused,
  onActivate,
  shouldSuppressTouchActivation,
  onArrow,
  onHomeEnd,
  onFocusReceived,
}: {
  cluster: AtlasClusterItem<ClusterPoint>;
  k: number;
  focusId: string;
  isRovingFocused: boolean;
  onActivate: (cluster: AtlasClusterItem<ClusterPoint>) => void;
  shouldSuppressTouchActivation: () => boolean;
  onArrow: (id: string, direction: AtlasArrowDirection) => void;
  onHomeEnd: (position: "home" | "end") => void;
  onFocusReceived: (id: string) => void;
}) {
  const inv = 1 / k;
  const count = cluster.points.length;
  const visual = clusterVisualForCount(count);
  const label = `${count} nearby microclimates${clusterPlacePreview(cluster.points)}. Zoom or choose from this cluster.`;
  const labelFontSize = count >= 100 ? Math.max(11.5, visual.fontSize - 1.5) : visual.fontSize;
  const activate = useCallback((e: React.SyntheticEvent<SVGGElement>) => {
    e.stopPropagation();
    if (shouldSuppressTouchActivation()) return;
    e.currentTarget.focus({ preventScroll: true });
    onActivate(cluster);
  }, [cluster, onActivate, shouldSuppressTouchActivation]);
  const stopPan = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    e.stopPropagation();
  }, []);
  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    switch (e.key) {
      case "Enter":
      case " ":
        e.preventDefault();
        e.stopPropagation();
        onActivate(cluster);
        return;
      case "ArrowLeft":
        e.preventDefault();
        e.stopPropagation();
        onArrow(focusId, "left");
        return;
      case "ArrowRight":
        e.preventDefault();
        e.stopPropagation();
        onArrow(focusId, "right");
        return;
      case "ArrowUp":
        e.preventDefault();
        e.stopPropagation();
        onArrow(focusId, "up");
        return;
      case "ArrowDown":
        e.preventDefault();
        e.stopPropagation();
        onArrow(focusId, "down");
        return;
      case "Home":
        e.preventDefault();
        e.stopPropagation();
        onHomeEnd("home");
        return;
      case "End":
        e.preventDefault();
        e.stopPropagation();
        onHomeEnd("end");
        return;
      default:
        return;
    }
  }, [cluster, focusId, onActivate, onArrow, onHomeEnd]);

  return (
    <g
      transform={`translate(${cluster.x} ${cluster.y})`}
      role="button"
      tabIndex={isRovingFocused ? 0 : -1}
      aria-label={label}
      className="map-cluster"
      data-atlas-focus-target="true"
      data-atlas-focus-id={focusId}
      onPointerDown={stopPan}
      onClick={activate}
      onKeyDown={onKeyDown}
      onFocus={() => onFocusReceived(focusId)}
      data-cluster-size={visual.band}
    >
      <title>{label}</title>
      <g transform={`scale(${inv})`} data-atlas-inv-scale="">
        <circle
          className="map-cluster__outer"
          r={visual.outerR}
          fill="rgba(122,210,232,0.2)"
          stroke="rgba(170,228,244,0.42)"
          strokeWidth="1"
        />
        <circle
          className="map-cluster__inner"
          r={visual.innerR}
          fill="#113548"
          stroke="rgba(222,244,252,0.94)"
          strokeWidth="1.4"
        />
        <text
          textAnchor="middle"
          y={visual.textY}
          fontSize={labelFontSize}
          fontFamily="var(--font-mono),ui-monospace,monospace"
          fontWeight={700}
          fill="#f6fbff"
          letterSpacing={count >= 10 ? "-0.02em" : undefined}
        >
          {count}
        </text>
        <circle className="map-cluster__hit-area" r="30" fill="transparent" stroke="none" pointerEvents="all" aria-hidden />
      </g>
    </g>
  );
});

const Marker = memo(function Marker({
  pt, k, isActive, isHover, featuredRank, richEffects, isRovingFocused,
  onSelect, onToggleBookmark, onHoverEnter, onFocusEnter, onLeave, onFocusLeave, shouldSuppressTouchActivation, onArrow, onHomeEnd, onFocusReceived,
}: MarkerProps) {
  const { place, x, y, needsLeader, crowded, badgeDx, badgeDy, badgeFanned } = pt;
  const tone = ARCHETYPE_BY_ID[place.archetypes[0]]?.tone ?? "glacier";
  const color = TONE[tone];
  const signature = useMemo(() => getPlaceVisualSignature(place), [place]);

  const r = markerPinRadius(place, isActive, isHover);
  const badgeSeat = featuredRank
    ? (badgeDx != null && badgeDy != null
        ? { dx: badgeDx, dy: badgeDy }
        : defaultRankBadgeOffset(r))
    : null;

  const inv = 1 / k;
  const subLine = placeMapSecondaryLine(place);
  // Collision layout moves the glyph + hit target to the spread point; a leader
  // line preserves the true geographic anchor. Labels travel with the glyph so
  // dense top-ranked clusters (e.g. Mexico highland comfort leaders) stay
  // independently hoverable instead of stacking one oversized hit circle.
  const hitPad = crowded ? 5 : 10;
  const hitR = Math.max(r + hitPad, crowded ? 14 : 18);

  // Pin chrome LOD: keep glyphs clickable, drop decorative rings at continent scale.
  const showAura = k >= 1.0;
  const showCountryRing = k >= 1.0;
  const showOrbit = richEffects && k >= 1.15;

  const activate = useCallback(
    (e: React.SyntheticEvent) => {
      e.stopPropagation();
      if (shouldSuppressTouchActivation()) return;
      const mod = "altKey" in e || "metaKey" in e || "shiftKey" in e
        ? e as React.MouseEvent | React.KeyboardEvent
        : null;
      if (mod && onToggleBookmark && (mod.altKey || mod.metaKey || mod.shiftKey)) {
        onToggleBookmark(place.id);
        return;
      }
      onSelect(place.id);
    },
    [onSelect, onToggleBookmark, place.id, shouldSuppressTouchActivation],
  );

  const stopPan = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    e.stopPropagation();
  }, []);

  const handleHoverEnter = useCallback((event: React.PointerEvent) => {
    // Touch/pen activate the dossier on tap; hover peek is pointer-only.
    if (event.pointerType === "touch" || event.pointerType === "pen") return;
    onHoverEnter(place.id, x, y);
  }, [onHoverEnter, place.id, x, y]);

  const onMarkerKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      switch (e.key) {
        case "Enter":
        case " ":
          e.preventDefault();
          e.stopPropagation();
          if (onToggleBookmark && (e.altKey || e.metaKey || e.shiftKey)) {
            onToggleBookmark(place.id);
            return;
          }
          onSelect(place.id);
          return;
        case "p":
        case "P":
          if (!onToggleBookmark) return;
          e.preventDefault();
          e.stopPropagation();
          onToggleBookmark(place.id);
          return;
        case "ArrowLeft":
          e.preventDefault();
          e.stopPropagation();
          onArrow(place.id, "left");
          return;
        case "ArrowRight":
          e.preventDefault();
          e.stopPropagation();
          onArrow(place.id, "right");
          return;
        case "ArrowUp":
          e.preventDefault();
          e.stopPropagation();
          onArrow(place.id, "up");
          return;
        case "ArrowDown":
          e.preventDefault();
          e.stopPropagation();
          onArrow(place.id, "down");
          return;
        case "Home":
          e.preventDefault();
          e.stopPropagation();
          onHomeEnd("home");
          return;
        case "End":
          e.preventDefault();
          e.stopPropagation();
          onHomeEnd("end");
          return;
        default:
          return;
      }
    },
    [onSelect, onToggleBookmark, place.id, onArrow, onHomeEnd],
  );

  const onMarkerFocus = useCallback(() => {
    onFocusReceived(place.id);
    onFocusEnter(place.id, x, y);
  }, [onFocusReceived, place.id, onFocusEnter, x, y]);
  const onMarkerBlur = useCallback(() => {
    onFocusLeave();
  }, [onFocusLeave]);

  const pinHint = onToggleBookmark ? " Shift-click or press P to save it." : "";
  const ariaLabelBase =
    subLine.length > 0
      ? `${place.name}, ${subLine}. Open full profile.${pinHint}`
      : `Open full profile for ${place.name}.${pinHint}`;
  const ariaLabel = featuredRank ? `Current rank #${featuredRank}. ${ariaLabelBase}` : ariaLabelBase;
  const pinLod = showAura ? "full" : "glyph";

  return (
    <g
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={isRovingFocused ? 0 : -1}
      data-atlas-marker="true"
      data-atlas-focus-target="true"
      data-atlas-focus-id={place.id}
      data-marker-id={place.id}
      data-has-leader={needsLeader ? "true" : "false"}
      data-pin-crowded={crowded ? "true" : "false"}
      data-pin-lod={pinLod}
      aria-label={ariaLabel}
      className={`map-marker${featuredRank ? " map-marker--featured" : ""}${needsLeader ? " map-marker--offset-label" : ""}`}
      style={{ cursor: "pointer" }}
      onPointerDown={stopPan}
      onClick={activate}
      onPointerEnter={handleHoverEnter}
      onPointerLeave={onLeave}
      onKeyDown={onMarkerKeyDown}
      onFocus={onMarkerFocus}
      onBlur={onMarkerBlur}
    >
      <title>{ariaLabel}</title>
      <g transform={`scale(${inv})`} data-atlas-inv-scale="">
        {/* Hit target follows the collision-spread glyph; geo truth stays on the leader anchor. */}
        <circle r={hitR} fill="transparent" stroke="none" pointerEvents="all" />
        {featuredRank ? (
          <g className="map-rank-halo" aria-hidden pointerEvents="none">
            <circle
              r={r + 13}
              fill="none"
              stroke="rgba(255, 214, 128, 0.76)"
              strokeWidth={1.15}
              strokeDasharray="5 5"
              className={showOrbit ? "map-rank-halo__orbit" : undefined}
            />
            <circle r={r + 8.2} fill="rgba(255, 198, 96, 0.1)" stroke="rgba(255, 238, 190, 0.55)" strokeWidth={1.05} />
            <g
              className="map-rank-badge"
              data-badge-fanned={badgeFanned ? "true" : "false"}
              transform={`translate(${badgeSeat!.dx} ${badgeSeat!.dy})`}
            >
              <circle r="8.5" fill="rgba(255, 228, 166, 0.96)" stroke="rgba(8,14,24,0.92)" strokeWidth="1.15" />
              <text
                textAnchor="middle"
                y="3.2"
                fontSize="8.8"
                fontFamily="var(--font-mono),ui-monospace,monospace"
                fontWeight={800}
                fill="rgba(8,14,24,0.96)"
              >
                {featuredRank}
              </text>
            </g>
          </g>
        ) : null}
        {showAura ? (
          <circle
            className="map-marker__signature-aura"
            r={r + 6.6}
            fill="none"
            stroke={signature.mapAccentColor}
            strokeWidth={1.25}
            strokeDasharray={signature.mapDash === "none" ? undefined : signature.mapDash}
            strokeLinecap="round"
            opacity={isActive || isHover || featuredRank ? 0.94 : 0.58}
            style={{ color: signature.mapAccentColor }}
          />
        ) : null}
        {showCountryRing ? (
          <circle
            r={r + 3.65}
            fill="none"
            stroke={COUNTRY_RING_STROKE[place.country]}
            strokeWidth={1.55}
            opacity={0.93}
          />
        ) : null}
        {/* Cheap halo (no SVG filter — one translucent circle reads as glow). */}
        <circle r={r + 4} fill={color} opacity={0.12} />

        {/* Active pulse ring */}
        {isActive && (
          <circle
            r={r + 10}
            fill="none"
            stroke={color}
            strokeWidth={1.4}
            opacity={0.75}
            className={richEffects ? "pulse-dot" : undefined}
          />
        )}

        {/* Hover ring */}
        {isHover && !isActive && (
          <circle r={r + 5} fill="none" stroke="#f0d29c" strokeWidth={1.1} opacity={0.95} />
        )}

        {/* Tier glyph — shape encodes tier; fill encodes driver (see legend). */}
        {place.tier === "A" ? (
          <g transform="rotate(45)">
            <rect x={-(r + 2.2)} y={-(r + 2.2)} width={(r + 2.2) * 2} height={(r + 2.2) * 2} fill="none" stroke="rgba(255,252,245,0.92)" strokeWidth="2.2" rx={0.9} />
            <rect x={-r} y={-r} width={r * 2} height={r * 2} fill={color} stroke="rgba(6,10,18,0.95)" strokeWidth="1.65" rx={0.65} />
            <rect x={-r * 0.36} y={-r * 0.36} width={r * 0.72} height={r * 0.72} fill="rgba(6,10,18,0.48)" rx={0.35} />
          </g>
        ) : place.tier === "B" ? (
          <>
            <rect
              x={-r}
              y={-r}
              width={r * 2}
              height={r * 2}
              rx={r * 0.32}
              ry={r * 0.32}
              fill={color}
              stroke="rgba(6,10,18,0.95)"
              strokeWidth="1.45"
            />
            <line x1={-r * 0.52} y1={0} x2={r * 0.52} y2={0} stroke="rgba(6,10,18,0.38)" strokeWidth={Math.max(0.9, r * 0.14)} strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle r={r + 1.35} fill="none" stroke="rgba(255,252,245,0.72)" strokeWidth="1.2" />
            <circle r={r} fill="rgba(8,14,24,0.72)" stroke={color} strokeWidth="2.5" />
          </>
        )}

        {/* Specular fleck on top of glyph — cheap highlight, skipped on low-power */}
        {richEffects && (
          <ellipse
            cx={-r * 0.22}
            cy={-r * 0.5}
            rx={r * 0.38}
            ry={r * 0.2}
            fill="rgba(255, 252, 245, 0.26)"
            transform="rotate(-28)"
            pointerEvents="none"
          />
        )}

        {/* Hit target on top so touch/stylus picks the marker, not the map pan layer beneath. */}
        <circle r={Math.max(hitR, crowded ? hitR : r + 18)} fill="transparent" stroke="none" pointerEvents="all" aria-hidden />
      </g>
    </g>
  );
}, (prev, next) =>
  prev.onSelect === next.onSelect &&
  prev.onToggleBookmark === next.onToggleBookmark &&
  prev.onHoverEnter === next.onHoverEnter &&
  prev.onFocusEnter === next.onFocusEnter &&
  prev.onLeave === next.onLeave &&
  prev.onFocusLeave === next.onFocusLeave &&
  prev.isActive === next.isActive &&
  prev.isHover === next.isHover &&
  prev.featuredRank === next.featuredRank &&
  prev.k === next.k &&
  prev.richEffects === next.richEffects &&
  prev.isRovingFocused === next.isRovingFocused &&
  prev.shouldSuppressTouchActivation === next.shouldSuppressTouchActivation &&
  prev.onArrow === next.onArrow &&
  prev.onHomeEnd === next.onHomeEnd &&
  prev.onFocusReceived === next.onFocusReceived &&
  prev.pt.x === next.pt.x &&
  prev.pt.y === next.pt.y &&
  prev.pt.anchorX === next.pt.anchorX &&
  prev.pt.anchorY === next.pt.anchorY &&
  prev.pt.needsLeader === next.pt.needsLeader &&
  prev.pt.crowded === next.pt.crowded &&
  prev.pt.badgeDx === next.pt.badgeDx &&
  prev.pt.badgeDy === next.pt.badgeDy &&
  prev.pt.badgeFanned === next.pt.badgeFanned &&
  prev.pt.place === next.pt.place
);

/** Lettering for physical labels, in screen pixels (counter-scaled with zoom). */
const PHYSICAL_LABEL_STYLE: Record<PhysicalLabelKind, {
  size: number;
  weight: number;
  tracking: string;
  fill: string;
  italic: boolean;
  serif: boolean;
  upper: boolean;
  halo?: string;
}> = {
  ocean: { size: 13, weight: 400, tracking: "0.32em", fill: "rgba(160, 208, 238, 0.62)", italic: true, serif: true, upper: true },
  sea: { size: 11.5, weight: 400, tracking: "0.14em", fill: "rgba(166, 212, 240, 0.74)", italic: true, serif: true, upper: false, halo: "rgba(14, 24, 44, 0.5)" },
  lake: { size: 9.5, weight: 400, tracking: "0.06em", fill: "rgba(176, 218, 242, 0.72)", italic: true, serif: true, upper: false, halo: "rgba(14, 26, 46, 0.7)" },
  range: { size: 8.4, weight: 650, tracking: "0.34em", fill: "rgba(240, 218, 182, 0.56)", italic: false, serif: false, upper: true, halo: "rgba(10, 18, 32, 0.62)" },
  region: { size: 11, weight: 400, tracking: "0.12em", fill: "rgba(214, 228, 244, 0.46)", italic: true, serif: true, upper: false, halo: "rgba(10, 18, 32, 0.55)" },
};


const NO_HUD_RECTS: readonly MapScreenRect[] = [];

function sameView(a: MapViewState, b: MapViewState): boolean {
  return a.k === b.k && a.x === b.x && a.y === b.y;
}

function sameScreenRects(a: readonly MapScreenRect[], b: readonly MapScreenRect[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((r, i) => {
    const o = b[i]!;
    return r.left === o.left && r.right === o.right && r.top === o.top && r.bottom === o.bottom;
  });
}

/** Pin glyph radius in screen px (before the counter-scale). */
function markerPinRadius(place: Place, isActive: boolean, isHover: boolean): number {
  const baseSize = place.tier === "A" ? 7.2 : place.tier === "B" ? 5.4 : 4.35;
  return isActive ? baseSize + 1.8 : isHover ? baseSize + 1.2 : baseSize;
}

interface MarkerLabelProps {
  pt: RenderedClusterPoint;
  k: number;
  labelMode: Exclude<MapPinLabelMode, "hidden">;
  /** Side of the pin to draw the label on. Flips to "left" when the marker
   * sits in the right band of the visible viewport so the label never clips
   * past the SVG edge at high zoom. */
  labelSide: "left" | "right";
  isActive: boolean;
  isHover: boolean;
  featuredRank?: number;
  onSelect: (id: string) => void;
  onToggleBookmark?: (id: string) => void;
  onHoverEnter: (id: string, x: number, y: number) => void;
  onLeave: () => void;
  shouldSuppressTouchActivation: () => boolean;
}

/**
 * Place-name card for a pin. Lives in its own layer above every pin so a
 * neighbouring glyph can never paint over a name; it follows the same
 * collision-spread position and counter-scale as its marker. Ranked, hovered,
 * and selected labels are clickable and open their own place.
 */
const MarkerLabel = memo(function MarkerLabel({
  pt, k, labelMode, labelSide, isActive, isHover, featuredRank,
  onSelect, onToggleBookmark, onHoverEnter, onLeave, shouldSuppressTouchActivation,
}: MarkerLabelProps) {
  const { place, x, y } = pt;
  const signature = useMemo(() => getPlaceVisualSignature(place), [place]);
  const r = markerPinRadius(place, isActive, isHover);
  const inv = 1 / k;
  const subLine = placeMapSecondaryLine(place);
  const emphasized = Boolean(featuredRank) || isActive || isHover;

  const titleLimit =
    labelMode === "compact"
      ? 16
      : isActive || isHover
        ? 120
        : k >= 1.65
          ? 56
          : Math.max(12, Math.min(30, Math.floor(11 + k * 11)));
  const titleDisp = truncateMapTitle(place.name, Math.max(1, titleLimit));
  const showSub =
    labelMode === "full" &&
    (isActive || isHover || k >= 1.45) &&
    subLine.length > 0;
  // The feel/strength signature line is reserved for emphasized pins so a
  // zoomed-in field of background labels stays two lines tall.
  const showSignatureLine = showSub && emphasized && (isActive || isHover || k >= 1.25);
  const labelW = Math.min(
    320,
    Math.max(
      titleDisp.length * 6.15 + 18,
      showSub ? subLine.length * 5.2 + 18 : 0,
      showSignatureLine ? signature.mapLabel.length * 5.2 + 32 : 0,
    )
  );
  const labelH = showSignatureLine ? 48 : showSub ? 34 : 18;

  const activate = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (shouldSuppressTouchActivation()) return;
      if (onToggleBookmark && (e.altKey || e.metaKey || e.shiftKey)) {
        onToggleBookmark(place.id);
        return;
      }
      onSelect(place.id);
    },
    [onSelect, onToggleBookmark, place.id, shouldSuppressTouchActivation],
  );
  const stopPan = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    e.stopPropagation();
  }, []);
  const handleHoverEnter = useCallback((event: React.PointerEvent) => {
    if (event.pointerType === "touch" || event.pointerType === "pen") return;
    onHoverEnter(place.id, x, y);
  }, [onHoverEnter, place.id, x, y]);

  const interactive = emphasized;
  return (
    <g
      transform={`translate(${x} ${y})`}
      className="map-marker-label-host"
      data-label-for={place.id}
      data-label-state={isActive ? "active" : isHover ? "hover" : featuredRank ? "featured" : "idle"}
      aria-hidden
    >
      <g transform={`scale(${inv})`} data-atlas-inv-scale="">
        {(() => {
          // Label sits to the right of the pin by default. When `labelSide`
          // is "left", the entire group is shifted by -(labelW + r + 6) so
          // its right edge lands just before the pin — never past the SVG
          // edge at high zoom.
          const labelDx = labelSide === "right" ? r + 6 : -(r + 6) - labelW;
          const labelPointerEvents = interactive ? "auto" : "none";
          return (
            <g
              transform={`translate(${labelDx} ${showSub ? 2 : 4})`}
              pointerEvents={labelPointerEvents}
              className="map-marker-label"
              style={interactive ? { cursor: "pointer" } : undefined}
              onPointerDown={interactive ? stopPan : undefined}
              onClick={interactive ? activate : undefined}
              onPointerEnter={interactive ? handleHoverEnter : undefined}
              onPointerLeave={interactive ? onLeave : undefined}
            >
              <rect
                x={-2}
                y={showSignatureLine ? -16 : showSub ? -15 : -11}
                rx={4}
                ry={4}
                width={labelW}
                height={labelH}
                fill="rgba(8,14,24,0.94)"
                stroke={isActive ? "rgba(240,210,156,0.85)" : "rgba(170,193,220,0.62)"}
                strokeWidth={isActive ? 1.05 : 0.85}
              />
              <rect
                x={-2}
                y={showSignatureLine ? -16 : showSub ? -15 : -11}
                rx={4}
                ry={4}
                width={3.5}
                height={labelH}
                fill={signature.mapAccentColor}
                opacity={0.88}
              />
              <text
                x={4}
                y={showSignatureLine ? -5 : showSub ? -4 : 1}
                fontSize={labelMode === "compact" ? 10.5 : 11.5}
                fill="#f4f8fc"
                fontFamily="var(--font-sans),system-ui,sans-serif"
                fontWeight={600}
                style={{ paintOrder: "stroke fill", stroke: "rgba(6,10,18,0.88)", strokeWidth: 2.5, strokeLinejoin: "round" }}
              >{titleDisp}</text>
              {showSub ? (
                <text
                  x={4}
                  y={9}
                  fontSize={9.5}
                  fill="rgba(200,218,238,0.95)"
                  fontFamily="var(--font-sans),system-ui,sans-serif"
                  fontWeight={500}
                  style={{ paintOrder: "stroke fill", stroke: "rgba(6,10,18,0.82)", strokeWidth: 2, strokeLinejoin: "round" }}
                >{subLine}</text>
              ) : null}
              {showSignatureLine ? (
                <>
                  <circle cx={6} cy={22} r={2.2} fill={signature.mapAccentColor} />
                  <text
                    x={13}
                    y={25}
                    fontSize={8.8}
                    fill="rgba(236,244,252,0.88)"
                    fontFamily="var(--font-sans),system-ui,sans-serif"
                    fontWeight={650}
                    style={{ paintOrder: "stroke fill", stroke: "rgba(6,10,18,0.82)", strokeWidth: 1.7, strokeLinejoin: "round" }}
                  >{signature.mapLabel}</text>
                </>
              ) : null}
            </g>
          );
        })()}
      </g>
    </g>
  );
});

/** Driver hues — saturated so diamonds / rings / squares read at a glance on dark land. */
const TONE: Record<string, string> = {
  glacier: "#6ec8ea",
  sage: "#8fd99a",
  ochre: "#ffc860",
  ember: "#ff8a5c",
  ice: "#b8ecff",
  aurora: "#d4a8ff",
};

/** Thin outer ring — encodes country at a glance (driver colour stays fill). */
const COUNTRY_RING_STROKE: Record<Place["country"], string> = {
  USA: "rgba(240, 205, 168, 0.98)",
  Canada: "rgba(168, 218, 252, 0.98)",
  Mexico: "rgba(255, 214, 138, 0.98)",
};

const Graticule = memo(function Graticule({ pathGen, projection, richEffects, k }: { pathGen: ReturnType<typeof geoPath>; projection: GeoProjection; richEffects: boolean; k: number }) {
  const { lines, latLabels, lonLabels } = useMemo(() => {
    const out: string[] = [];
    // Longitudes (meridians)
    for (let lon = -170; lon <= -40; lon += 10) {
      const coords: [number, number][] = [];
      for (let lat = 15; lat <= 75; lat += 2) coords.push([lon, lat]);
      const d = pathGen({ type: "LineString", coordinates: coords } as never);
      if (d) out.push(d);
    }
    // Latitudes (parallels)
    for (let lat = 15; lat <= 75; lat += 10) {
      const coords: [number, number][] = [];
      for (let lon = -170; lon <= -40; lon += 2) coords.push([lon, lat]);
      const d = pathGen({ type: "LineString", coordinates: coords } as never);
      if (d) out.push(d);
    }

    // Tick labels — small degree markers at the edges of the focus area,
    // projected once and positioned in SVG user units. These sit inside the
    // pan/zoom group and so will move with the map.
    const latList: Array<{ text: string; x: number; y: number }> = [];
    for (const lat of [30, 45, 60]) {
      const xy = projection([-125, lat]); // left edge of continental US
      if (xy) latList.push({ text: `${lat}°N`, x: xy[0], y: xy[1] });
    }
    const lonList: Array<{ text: string; x: number; y: number }> = [];
    for (const lon of [-120, -100, -80]) {
      const xy = projection([lon, 22]); // bottom edge ~MX gulf
      if (xy) lonList.push({ text: `${Math.abs(lon)}°W`, x: xy[0], y: xy[1] });
    }
    return { lines: out, latLabels: latList, lonLabels: lonList };
  }, [pathGen, projection]);

  const gridStroke = richEffects ? "rgba(175,200,228,0.14)" : "rgba(170,193,220,0.075)";
  const tickFill = richEffects ? "rgba(185,205,230,0.5)" : "rgba(170,193,220,0.38)";

  return (
    <g>
      {lines.map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke={gridStroke}
          strokeWidth="0.5"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {/* Degree ticks are counter-scaled like pins so they stay small
          instrument marks instead of ballooning when the map zooms in. */}
      <g pointerEvents="none" className="map-graticule-ticks">
        {latLabels.map(l => (
          <g key={l.text} transform={`translate(${l.x} ${l.y})`}>
            <g data-atlas-inv-scale="" transform={`scale(${1 / k})`}>
              <text
                x={-5}
                y={3}
                textAnchor="end"
                fontSize={9}
                fill={tickFill}
                fontFamily="var(--font-mono),ui-monospace,monospace"
                letterSpacing="0.04em"
              >{l.text}</text>
            </g>
          </g>
        ))}
        {lonLabels.map(l => (
          <g key={l.text} transform={`translate(${l.x} ${l.y})`}>
            <g data-atlas-inv-scale="" transform={`scale(${1 / k})`}>
              <text
                y={13}
                textAnchor="middle"
                fontSize={9}
                fill={tickFill}
                fontFamily="var(--font-mono),ui-monospace,monospace"
                letterSpacing="0.04em"
              >{l.text}</text>
            </g>
          </g>
        ))}
      </g>
    </g>
  );
});
