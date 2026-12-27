import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { geoPath } from "d3-geo";
import type { GeoProjection } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { FeatureCollection, Geometry } from "geojson";
import { Info, Maximize2, Minus, Plus, RotateCw, X } from "lucide-react";
import type { Place } from "../types";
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
import { ATLAS_SCALE_PER_WIDTH, atlasScreenProjection } from "../lib/atlas-map-projection";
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
import { tapRadii } from "../lib/atlas-map-tap-area";
import { separateClustersFromPins } from "../lib/atlas-map-cluster-separation";
import { placeMapSecondaryLine, placeMapTitle } from "../lib/atlas-map-label";
import {
  PIN_LABEL_GAP_PX,
  pinLabelRect,
  pinLabelWidth,
  placePinLabels,
  rectsIntersect,
  type MapPinLabel,
  type MapScreenRect,
} from "../lib/atlas-map-label-visibility";
import {
  mapColorMix,
  inkOn,
  DEFAULT_MAP_COLOR_MODE,
  isHomeColorMode,
  loadMapColorMode,
  mapColorScale,
  placeMapClass,
  placeMapColor,
  saveMapColorMode,
  type MapColorMode,
} from "../lib/atlas-map-color";
import { getCachedAtlasMapDetail, getCachedFineCoast, loadAtlasMapDetail, loadFineCoast, type AtlasMapDetail } from "../lib/atlas-map-detail";
import { FINE_COAST_FROM_SCALE, placeReferenceLabels, STATE_NAMES_FROM_SCALE } from "../lib/atlas-map-reference";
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
import { AtlasMapClusterPicker } from "./atlas-map/AtlasMapClusterPicker";
import { MapColorLegend } from "./atlas-map/MapColorLegend";
import { MapKeyBody } from "./atlas-map/MapKeyBody";
import { MapLeaders } from "./atlas-map/MapLeaders";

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
  /** Names the climate period when the figures are a future estimate. */
  outlookLabel?: string;
  onEmptyRecovery?: () => void;
  emptyRecoveryLabel?: string;
  bookmarkIds?: ReadonlySet<string>;
  /** The reader's home base, in the climate the map shows. Marked on the map even when a filter leaves it out. */
  homeBase?: Place | null;
  onToggleBookmark?: (id: string) => void;
  onMapEngaged?: () => void;
  width?: number;
  height?: number;
}

/**
 * Pins stand where the place is. Places closer than this on screen share one
 * numbered group at every zoom, and only the few pins that never join a group
 * (ranked and open ones) may step aside, by at most the offset below.
 */
const MOBILE_CLUSTER_RADIUS_PX = 38;
const DESKTOP_CLUSTER_RADIUS_PX = 26;
const MARKER_CULL_MIN_ZOOM = 1.7;
const MOBILE_PIN_MIN_SPACING_PX = 34;
const DESKTOP_PIN_MIN_SPACING_PX = 24;
const PIN_MAX_OFFSET_PX = 14;
/** Zoom buttons no wider than this (px from the right edge, usual text size) are clear of a phone's first view as it is. */
const PHONE_CONTROLS_CLEAR = 62;
/** A phone's first view frames the mainland; Fit still shows every place. */
const MAINLAND = { west: -130, south: 14, north: 57 } as const;
const CLUSTER_VISUAL_BANDS = [
  { max: 3, band: "small", outerR: 13.5, innerR: 10.5, ringW: 3.4, fontSize: 11, textY: 3.9 },
  { max: 8, band: "standard", outerR: 15.5, innerR: 12.5, ringW: 3.8, fontSize: 12, textY: 4.3 },
  { max: 24, band: "dense", outerR: 18, innerR: 15, ringW: 4.2, fontSize: 13, textY: 4.6 },
  { max: Number.POSITIVE_INFINITY, band: "mass", outerR: 21, innerR: 18, ringW: 4.8, fontSize: 14.5, textY: 5.1 },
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
const COUNTRY_LABEL_MAX_COVER = 0.1;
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
interface MapBounds { minX: number; maxX: number; minY: number; maxY: number }

/** The part of the map on the stage, plus a margin in screen pixels, in map units. */
function seenBounds(view: { k: number; x: number; y: number }, width: number, height: number, pad: number): MapBounds {
  return {
    minX: (-view.x - pad) / view.k,
    maxX: (width - view.x + pad) / view.k,
    minY: (-view.y - pad) / view.k,
    maxY: (height - view.y + pad) / view.k,
  };
}

function isInBounds(p: { x: number; y: number }, b: MapBounds): boolean {
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}

type RenderedClusterPoint = ClusterPoint & {
  anchorX: number;
  anchorY: number;
  offsetPx: number;
  needsLeader: boolean;
  crowded: boolean;
};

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
  outlookLabel,
  onEmptyRecovery,
  emptyRecoveryLabel = "Reset the atlas",
  bookmarkIds,
  homeBase = null,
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
  const [chosenColorMode, setColorMode] = useState<MapColorMode>(loadMapColorMode);
  // The differences from home need a home: without one the pins go back to the first scale.
  const colorMode = isHomeColorMode(chosenColorMode) && !homeBase ? DEFAULT_MAP_COLOR_MODE : chosenColorMode;
  const homeId = homeBase?.id;
  const changeColorMode = useCallback((mode: MapColorMode) => {
    setColorMode(mode);
    saveMapColorMode(mode);
  }, []);
  // The one legend colour the reader asked to see; the rest of the pins step back.
  // It belongs to one scale: under another, the same position means something else.
  const [picked, setPicked] = useState<{ mode: MapColorMode; index: number } | null>(null);
  const setOnlyClass = useCallback((index: number | null) => setPicked(index == null ? null : { mode: colorMode, index }), [colorMode]);
  const pickedClass = picked?.mode === colorMode ? picked.index : null;
  const classCounts = useMemo(() => {
    const counts = mapColorScale(colorMode).classes.map(() => 0);
    for (const { index, count } of mapColorMix(places, colorMode, homeBase)) if (index != null) counts[index] = count;
    return counts;
  }, [places, colorMode, homeBase]);
  // Filters can leave the picked colour without places; fading every pin would then say nothing.
  const onlyClass = pickedClass != null && classCounts[pickedClass] ? pickedClass : null;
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
  // The Key button shares the colour legend's row on a phone; from a tablet up it has its own corner,
  // so the legend stays narrow enough to leave the pins uncovered.
  // Same on a phone held sideways, where the map is short.
  const keyInLegend = width < 560 || (coarsePointer && height < 400);
  // On a phone the colour legend runs along the bottom of the stage; the fit
  // keeps pins above it.
  const [legendInset, setLegendInset] = useState(0);
  // The zoom buttons grow with the reader's text size; then the fit keeps the east coast out from under them.
  const [controlInset, setControlInset] = useState(0);
  const safeArea = useMemo<MapSafeArea>(() => {
    const base = atlasSafeAreaForChrome(compactMapChrome);
    if (legendInset > 0) return { top: 52, right: controlInset > PHONE_CONTROLS_CLEAR ? controlInset : 20, bottom: legendInset, left: 16 };
    // On a wide stage the list and the legend have the left side to themselves.
    return !compactMapChrome && width >= 860 ? { ...base, left: 276 } : base;
  }, [compactMapChrome, legendInset, controlInset, width]);

  useEffect(() => {
    if (!showScrollEscape) {
      setTouchMode(ATLAS_DEFAULT_TOUCH_MODE);
    }
    if (!compactMapChrome) {
      setLegendOpen(false);
    }
  }, [showScrollEscape, compactMapChrome]);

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
  /** Map chrome footprints (viewport px) that background pin labels avoid. */
  const [hudRects, setHudRects] = useState<readonly MapScreenRect[]>(NO_HUD_RECTS);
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

  // Pixels across the projection's unit: how close the map is, whatever its size.
  const mapScale = width * ATLAS_SCALE_PER_WIDTH * settledView.k;
  // State lines and cities wait for an idle moment, or on phones for a zoom. Opening a
  // profile zooms the map behind it: nothing for the map loads then, so it never
  // competes with the profile the reader is waiting for.
  const profileOpen = selectedId != null;
  const [detail, setDetail] = useState<AtlasMapDetail | null>(getCachedAtlasMapDetail);
  const wantDetail = Boolean(topo) && !detail && !profileOpen && (!coarsePointer || mapScale > 900);
  useEffect(() => {
    if (!wantDetail) return;
    let cancelled = false;
    const id = window.setTimeout(() => {
      loadAtlasMapDetail()
        .then(d => { if (!cancelled) setDetail(d); })
        .catch(() => { /* the map keeps its country names and lines */ });
    }, mapScale > 900 ? 0 : 1500);
    return () => { cancelled = true; window.clearTimeout(id); };
  }, [wantDetail, mapScale]);
  const [loadedCoast, setLoadedCoast] = useState(getCachedFineCoast);
  const closeUp = mapScale >= FINE_COAST_FROM_SCALE;
  const wantCoast = Boolean(topo) && !loadedCoast && !profileOpen && closeUp;
  useEffect(() => {
    if (!wantCoast) return;
    let cancelled = false;
    loadFineCoast()
      .then(c => { if (!cancelled) setLoadedCoast(c); })
      .catch(() => { /* the coarser outline stays */ });
    return () => { cancelled = true; };
  }, [wantCoast]);
  const fineCoast = closeUp ? loadedCoast : null;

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
    const outline = fineCoast ?? topo?.countries;
    if (!outline) return null;
    return feature(outline, outline.objects.countries) as unknown as FeatureCollection<Geometry, { name: string }>;
  }, [topo, fineCoast]);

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
  // Coast and land borders are drawn apart: a shore is not a frontier.
  const outlineMesh = useCallback((coast: boolean) => {
    const outline = fineCoast ?? topo?.countries;
    if (!outline) return null;
    return mesh(outline, outline.objects.countries, (a, b) => {
      if ((a === b) !== coast) return false;
      const an = (a as unknown as { properties?: { name?: string } }).properties?.name;
      const bn = (b as unknown as { properties?: { name?: string } }).properties?.name;
      const focus = ["United States of America", "Canada", "Mexico"];
      return focus.includes(an ?? "") || focus.includes(bn ?? "");
    });
  }, [topo, fineCoast]);

  const focusPath = useMemo(
    () => focusCountries.map(f => pathGen(f) ?? "").join(" "),
    [focusCountries, pathGen]
  );
  const landPath = useMemo(() => {
    if (!topo) return "";
    // The fine outline has no lake holes; the lakes are drawn over it.
    return fineCoast ? focusPath : pathGen(atlasLandFeatureCollection(topo)) ?? "";
  }, [topo, fineCoast, focusPath, pathGen]);
  const otherPath = useMemo(
    () => otherCountries.map(f => pathGen(f) ?? "").join(" "),
    [otherCountries, pathGen]
  );
  const statePath = useMemo(
    () => stateMeshGeo ? pathGen(stateMeshGeo as never) : null,
    [stateMeshGeo, pathGen]
  );
  const [coastPath, borderPath] = useMemo(
    () => [true, false].map(coast => {
      const lines = outlineMesh(coast);
      return lines ? pathGen(lines as never) ?? undefined : undefined;
    }),
    [outlineMesh, pathGen]
  );
  const provincePath = useMemo(() => (detail ? pathGen(detail.lines) : null), [detail, pathGen]);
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

  const { clampView, commitView, fitOpts, safeAreaRef } = useAtlasMapViewCommit({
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
    const mainland = pts.filter(({ place: p }) => p.lon > MAINLAND.west && p.lat > MAINLAND.south && p.lat < MAINLAND.north);
    const framed = width < 560 && mainland.length > pts.length * 0.8 ? mainland : pts;
    const fitted = clampView(
      fitMapViewToPoints(
        framed.map(p => ({ x: p.x, y: p.y })),
        width,
        height,
        48,
        fitOpts({ inset: 0.065 }),
      ),
    );
    // The first frame already groups and names pins for this view.
    setView(fitted);
    setSettledView(fitted);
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

  const clusterSourcePoints = useMemo(
    () => pts.map(pt => ({ ...pt, id: pt.place.id })),
    [pts],
  );

  const protectedClusterIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedId) ids.add(selectedId);
    if (homeId) ids.add(homeId);
    for (const id of featuredRankById.keys()) ids.add(id);
    return ids;
  }, [selectedId, homeId, featuredRankById]);
  /** What sets a pin's size: its rank, 0 for the home base, nothing for the rest. */
  const pinRank = useCallback((id: string) => featuredRankById.get(id) ?? (id === homeId ? 0 : undefined), [featuredRankById, homeId]);

  const clusterRadiusPx = coarsePointer ? MOBILE_CLUSTER_RADIUS_PX : DESKTOP_CLUSTER_RADIUS_PX;
  const mapEngagedRef = useRef(false);
  const notifyMapEngaged = useCallback(() => {
    if (mapEngagedRef.current) return;
    mapEngagedRef.current = true;
    onMapEngaged?.();
  }, [onMapEngaged]);
  const renderItems = useMemo(
    () => clusterMapPoints(clusterSourcePoints, {
      enabled: true,
      view: settledView,
      radiusPx: clusterRadiusPx,
      protectedIds: protectedClusterIds,
    }),
    [clusterSourcePoints, settledView, clusterRadiusPx, protectedClusterIds],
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
    if (settledView.k < MARKER_CULL_MIN_ZOOM) return markerPointsAll;
    const seen = seenBounds(settledView, width, height, coarsePointer ? 80 : 120);
    const currentHoverId = hoverIdRef.current;
    return markerPointsAll.filter(pt => {
      if (pt.place.id === selectedId || pt.place.id === currentHoverId) return true;
      return isInBounds(pt, seen);
    });
  }, [markerPointsAll, coarsePointer, settledView, width, height, selectedId]);

  // Home keeps a seat among the pins when the filters leave it out, so nothing is drawn over it.
  const homeSpot = useMemo<ClusterPoint | null>(() => {
    if (!homeBase || places.length === 0 || places.some(p => p.id === homeBase.id)) return null;
    const xy = projection([homeBase.lon, homeBase.lat]);
    return xy ? { place: homeBase, id: homeBase.id, x: xy[0], y: xy[1] } : null;
  }, [homeBase, places, projection]);

  const basePinLayout = useMemo(() => {
    const points = homeSpot ? [...markerPoints, homeSpot] : markerPoints;
    const layout = layoutAtlasMapPins(
      points.map(pt => ({
        ...pt,
        priority: pt.place.id === homeId ? 60 : pinLayoutPriority(pt.place, selectedId, featuredRankById.get(pt.place.id)),
        locked: pt.place.id === selectedId,
      })),
      {
        enabled: points.length > 1,
        view: settledView,
        minSpacingPx: coarsePointer ? MOBILE_PIN_MIN_SPACING_PX : DESKTOP_PIN_MIN_SPACING_PX,
        maxOffsetPx: PIN_MAX_OFFSET_PX,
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
  }, [markerPoints, homeSpot, settledView, coarsePointer, selectedId, homeId, featuredRankById]);

  // A group's centre can land on a pin or on another group and hide its
  // number. A group has no true position of its own, so it slides clear and
  // the pin keeps its seat. Settled-view work only.
  const seatedClusters = useMemo(() => {
    if (rawClusterItems.length === 0) return rawClusterItems;
    const pins = basePinLayout.map(pt => ({
      x: pt.x,
      y: pt.y,
      r: markerPinRadius(pinRank(pt.place.id), pt.place.id === selectedId, false, settledView.k) + 1.5,
    }));
    const moved = separateClustersFromPins(
      rawClusterItems.map(cluster => ({
        id: cluster.id,
        x: cluster.x,
        y: cluster.y,
        r: clusterVisualForCount(cluster.points.length).innerR,
      })),
      pins,
      settledView.k,
      { gapPx: 2, maxOffsetPx: coarsePointer ? 34 : 30, partPairs: true },
    );
    if (moved.size === 0) return rawClusterItems;
    return rawClusterItems.map(cluster => {
      const seat = moved.get(cluster.id);
      return seat ? { ...cluster, x: seat.x, y: seat.y } : cluster;
    });
  }, [rawClusterItems, basePinLayout, pinRank, selectedId, settledView.k, coarsePointer]);
  const clusterItems = useMemo(() => {
    const seen = seenBounds(settledView, width, height, coarsePointer ? 80 : 120);
    return seatedClusters.filter(c => isInBounds(c, seen));
  }, [seatedClusters, settledView, width, height, coarsePointer]);

  const laidOutMarkerPoints: RenderedClusterPoint[] = useMemo(
    () => homeSpot ? basePinLayout.filter(pt => pt.place.id !== homeSpot.id) : basePinLayout,
    [basePinLayout, homeSpot],
  );
  const homeSeat = homeSpot && basePinLayout.find(pt => pt.place.id === homeSpot.id);

  // Everything already on the map that lettering must keep clear of.
  const mapMarks = useMemo(() => [
    ...basePinLayout.map(pt => ({
      id: pt.place.id, x: pt.x, y: pt.y,
      r: markerPinRadius(pinRank(pt.place.id), pt.place.id === selectedId, false, settledView.k) + 2,
    })),
    ...clusterItems.map(c => ({ id: c.id, x: c.x, y: c.y, r: clusterVisualForCount(c.points.length).innerR + 2 })),
  ].map(m => ({ ...m, x: m.x * settledView.k + settledView.x, y: m.y * settledView.k + settledView.y })),
  [basePinLayout, clusterItems, settledView, pinRank, selectedId]);

  // Tap areas share the gap between neighbours, so a click on something drawn always opens it.
  const tapRadiusById = useMemo(() => {
    const clusterIds = new Set(clusterItems.map(c => c.id));
    return tapRadii(mapMarks.map(m => ({ ...m, want: clusterIds.has(m.id) ? 30 : coarsePointer ? 22 : 18 })));
  }, [mapMarks, clusterItems, coarsePointer]);

  const pinLabels = useMemo(
    () => placePinLabels(laidOutMarkerPoints, settledView, selectedId, {
      viewportWidth: width,
      viewportHeight: height,
      featuredRankById,
      homeId,
      reservedRects: hudRects,
      marks: mapMarks,
    }),
    [laidOutMarkerPoints, settledView, selectedId, homeId, width, height, featuredRankById, hudRects, mapMarks]
  );

  const referenceSpots = useMemo(() => {
    const project = <T extends { name: string; lon: number; lat: number }>(list: readonly T[]) => list.flatMap(item => {
      const xy = projection([item.lon, item.lat]);
      return xy ? [{ ...item, x: xy[0], y: xy[1] }] : [];
    });
    return detail ? { states: project(detail.states), cities: project(detail.cities) } : null;
  }, [detail, projection]);
  const referenceLabels = useMemo(() => {
    if (!referenceSpots || mapScale < STATE_NAMES_FROM_SCALE) return null;
    const { k, x, y } = settledView;
    const blocked: MapScreenRect[] = [
      ...hudRects,
      ...mapMarks.map(m => ({ left: m.x - m.r, right: m.x + m.r, top: m.y - m.r, bottom: m.y + m.r })),
    ];
    for (const pt of laidOutMarkerPoints) {
      const label = pinLabels.get(pt.place.id);
      if (label) blocked.push(pinLabelRect(pt.place, pt.x * k + x, pt.y * k + y, label));
    }
    for (const label of physicalLabels) {
      if (physicalLabelOpacity(label, k) < 0.2) continue;
      const style = PHYSICAL_LABEL_STYLE[label.kind];
      const half = estimateMapLabelWidth(label.text, style.size, Number.parseFloat(style.tracking), style.upper ? 0.66 : 0.5) / 2;
      const rad = (label.angle * Math.PI) / 180;
      const halfW = Math.abs(half * Math.cos(rad)) + 5;
      const halfH = Math.abs(half * Math.sin(rad)) + 7;
      const [cx, cy] = [label.x * k + x, label.y * k + y];
      blocked.push({ left: cx - halfW, right: cx + halfW, top: cy - halfH, bottom: cy + halfH });
    }
    return placeReferenceLabels(referenceSpots.states, referenceSpots.cities, settledView, { width, height, scale: mapScale }, blocked);
  }, [referenceSpots, mapScale, settledView, hudRects, mapMarks, laidOutMarkerPoints, pinLabels, physicalLabels, width, height]);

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

  const isTopMarker = (pt: RenderedClusterPoint) => pt.place.id === selectedId || pt.place.id === homeId || featuredRankById.has(pt.place.id);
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
      obstacles.push({ x: pt.x, y: pt.y, r: featured ? 14 : 11, solidR: featured ? 11 : 8 });
    }
    // Names beside pins count too: a row of small discs along the lettering.
    for (const pt of markerRenderOrder) {
      const label = pinLabels.get(pt.place.id);
      if (!label) continue;
      const box = pinLabelRect(pt.place, 0, 0, label);
      for (let dx = box.left + 7; dx < box.right; dx += 14) obstacles.push({ x: pt.x + dx / k, y: pt.y, r: 8 });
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
  }, [settledView, width, height, clusterItems, markerRenderOrder, pinLabels, featuredRankById, countryLabels, physicalLabels, projection, smallMapLettering, hudRects]);

  // Level region names (basins, plains) have one seat; they give way to a pin's name.
  const pinNameBoxes = useMemo(() => laidOutMarkerPoints.flatMap(pt => {
    const label = pinLabels.get(pt.place.id);
    return label ? [pinLabelRect(pt.place, pt.x * settledView.k + settledView.x, pt.y * settledView.k + settledView.y, label)] : [];
  }), [laidOutMarkerPoints, pinLabels, settledView]);
  const underPinName = (label: (typeof physicalLabels)[number]) => {
    if (Math.abs(label.angle) > 10) return false;
    const style = PHYSICAL_LABEL_STYLE[label.kind];
    const half = estimateMapLabelWidth(label.text, style.size, Number.parseFloat(style.tracking) || 0, style.upper ? 0.66 : 0.5) / 2;
    const [x, y] = [label.x * settledView.k + settledView.x, label.y * settledView.k + settledView.y];
    return pinNameBoxes.some(box => rectsIntersect(box, { left: x - half, right: x + half, top: y - 7, bottom: y + 7 }));
  };

  const leaders = useMemo(() => {
    const byId = new Map(places.map(p => [p.id, p]));
    return [...featuredRankById.keys()].map(id => byId.get(id)).filter((p): p is Place => Boolean(p));
  }, [places, featuredRankById]);
  // Phones have the ranked cards right under the map, and no room for a list.
  const showLeaders = !compactMapChrome && height >= 400 && leaders.length > 1;

  // Measure the HUD (zoom column, scale bar, legend, key, and the stage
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
    const legend = width < 560 || keyInLegend ? shell.querySelector<HTMLElement>(".map-legend") : null;
    const legendTop = legend?.getBoundingClientRect().top;
    const inset = legendTop != null && legendTop > svgRect.top
      ? Math.ceil(((svgRect.bottom - legendTop) * sy + 14) / 8) * 8
      : 0;
    setLegendInset(prev => (prev === inset ? prev : inset));
    const zoom = controlColumnRef.current?.querySelector("[data-map-control='zoom-in']")?.getBoundingClientRect();
    const right = zoom && zoom.width > 0 ? Math.ceil((svgRect.right - zoom.left) * sx) : 0;
    setControlInset(prev => (prev === right ? prev : right));
  }, [width, height, keyInLegend]);
  useLayoutEffect(() => {
    measureHud();
  }, [measureHud, legendOpen, colorMode, onlyClass, showLeaders]);
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measureHud());
    (shell.parentElement ?? shell).querySelectorAll<HTMLElement>("[data-map-hud]").forEach(el => ro.observe(el));
    return () => ro.disconnect();
  }, [measureHud, showLeaders, keyInLegend, showScrollEscape]);

  // Roving-tabindex layout points — pins and clusters in one list so Tab
  // hits a single entry and arrows walk both. Screen coords drive Up/Down.
  // Only what is on the stage: focus must never land on something out of sight.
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
    return [...clusters, ...pins].filter(p => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height);
  }, [markerRenderOrder, clusterItems, settledView, width, height]);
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
      // The middle of the open map, not of the part under the list.
      const area = safeAreaRef.current;
      const cx = (area.left + width - area.right) / 2;
      const cy = (area.top + height - area.bottom) / 2;
      const factor = nk / v.k;
      return { k: nk, x: cx - (cx - v.x) * factor, y: cy - (cy - v.y) * factor };
    });
  }, [width, height, commitView, safeAreaRef]);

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
        {
          ...fitOpts({ inset: 0.065 }),
          // "Every pin in view": none of them behind the buttons on the right.
          safeArea: { ...safeAreaRef.current, right: Math.max(safeAreaRef.current.right, 68) },
        },
      ),
    );
  }, [pts, width, height, commitView, fitOpts, safeAreaRef]);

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
    const atMaxZoom = viewRef.current.k >= MAX_ZOOM * 0.94;
    if (atMaxZoom || !canClusterSeparateAtZoom(cluster, MAX_ZOOM, clusterRadiusPx)) {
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
      (leaders.length > 1 ? ` Pins 1 to ${leaders.length} are the current top-ranked places.` : "");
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
  const pointAtLeader = useCallback((id: string) => {
    const pt = pts.find(p => p.place.id === id);
    if (!pt) return;
    // A place outside the view shows its figures at the edge it lies beyond.
    const { k, x, y } = settledView;
    const within = (v: number, size: number) => Math.min(size - 24, Math.max(24, v));
    onMarkerHoverEnter(id, (within(pt.x * k + x, width) - x) / k, (within(pt.y * k + y, height) - y) / k);
  }, [pts, settledView, width, height, onMarkerHoverEnter]);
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
  const isDimmed = (pt: RenderedClusterPoint) =>
    onlyClass != null && pt.place.id !== selectedId && pt.place.id !== hoverId && pt.place.id !== homeId && placeMapClass(pt.place, colorMode, homeBase) !== onlyClass;
  const renderMarker = (pt: RenderedClusterPoint) => {
    return (
      <Marker
        key={pt.place.id}
        pt={pt}
        k={view.k}
        hitR={tapRadiusById.get(pt.place.id) ?? 18}
        color={placeMapColor(pt.place, colorMode, homeBase)}
        isHome={pt.place.id === homeId}
        dim={isDimmed(pt)}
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


          {/* Soft shadow that lifts pins and groups off the terrain */}
          <radialGradient id="pinShadow">
            <stop offset="0.55" stopColor="#040811" stopOpacity="0.62" />
            <stop offset="1" stopColor="#040811" stopOpacity="0" />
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
              {/* A slate wash quiets the relief so the pin colours read first. */}
              <path d={landPath.length > 8 ? landPath : focusPath} fill="#1c2f47" opacity={0.5} />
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

          </g>

          {/* Graticule (lat/lon grid with edge tick labels) */}
          <Graticule ticks={!compactMapChrome} pathGen={pathGen} projection={projection} richEffects={richEffects} k={view.k} />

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
              d={[statePath, provincePath].filter(Boolean).join(" ") || undefined}
              fill="none"
              stroke="rgba(226,238,250,0.34)"
              strokeWidth={mapScale > 1200 ? 0.9 : 0.6}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <path
              data-atlas-line="coast"
              d={coastPath}
              fill="none"
              stroke="rgba(178,216,236,0.58)"
              strokeWidth="0.9"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <path
              data-atlas-line="border"
              d={borderPath}
              fill="none"
              stroke="rgba(246,238,220,0.66)"
              strokeWidth="1.15"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>

          {/* Country labels — big, quiet, sit under markers. Opacity falls
              off at high zoom so they don't compete with marker labels. */}
          <g pointerEvents="none" opacity={Math.max(0, Math.min(0.9, (STATE_NAMES_FROM_SCALE + 120 - width * ATLAS_SCALE_PER_WIDTH * view.k) / 300))}>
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
              if (seat ? !seat.clear : underPinName(label)) return null;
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

          {/* States, provinces and the larger cities, for finding one's way close in. */}
          {referenceLabels ? (
            <g className="map-reference" pointerEvents="none" aria-hidden>
              {[...referenceLabels.states, ...referenceLabels.cities].map(spot => (
                <g key={`${spot.name}|${spot.x}`} transform={`translate(${spot.x} ${spot.y})`}>
                  <g data-atlas-inv-scale="" transform={`scale(${1 / view.k})`}>
                    {spot.people ? <circle r={2} /> : null}
                    <text x={spot.dx} y={spot.dy} textAnchor={spot.anchor} dominantBaseline="middle" data-kind={spot.people ? "city" : "state"}>
                      {spot.name}
                    </text>
                  </g>
                </g>
              ))}
            </g>
          ) : null}

          {/* Groups of places too close to draw apart */}
          <g>
            {clusterItems.map(cluster => {
              const focusId = atlasClusterFocusId(cluster.id);
              return (
              <ClusterMarker
                key={cluster.id}
                cluster={cluster}
                k={view.k}
                hitR={tapRadiusById.get(cluster.id) ?? 30}
                mode={colorMode}
                home={homeBase}
                onlyClass={onlyClass}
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

          <g>
            {markerRenderOrder.filter(pt => !isTopMarker(pt)).map(renderMarker)}
          </g>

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

          {/* Home stays on the map when the filters leave it out: a mark to read the rest against. */}
          {homeSeat ? (
            <g transform={`translate(${homeSeat.x} ${homeSeat.y})`} pointerEvents="none" data-map-home-only="" role="img" aria-label={`Your home base, ${homeBase!.name}, is not among the places shown`}>
              <g transform={`scale(${1 / view.k})`} data-atlas-inv-scale="">
                <circle r={9.5} fill="#0b1424" stroke="#ffffff" strokeWidth={1.4} strokeDasharray="3 2" />
                <path d={HOME_GLYPH} fill="#ffffff" />
              </g>
            </g>
          ) : null}

          {/* Place-name cards ride above ordinary pins (same priority order), so
              background glyphs never paint over a name — but below the ranked,
              hovered and selected pins, so an expanded label can never swallow
              the hover or click of a neighbouring top pin. */}
          <g className="map-pin-labels">
            {markerRenderOrder.map(pt => {
              const label = pinLabels.get(pt.place.id);
              if (!label) return null;
              return (
                <MarkerLabel
                  key={pt.place.id}
                  pt={pt}
                  k={view.k}
                  label={label}
                  dim={isDimmed(pt)}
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

          {/* Ranked and open pins stay on top so nothing covers their numbers. */}
          <g>
            {markerRenderOrder.filter(isTopMarker).map(renderMarker)}
          </g>
        </g>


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
      <div data-map-hud="" style={legendInset > 0 ? { bottom: legendInset } : undefined}
        className="map-scale-stack absolute bottom-3 left-3 z-[3] flex flex-col items-start gap-2 pointer-events-none max-w-[min(calc(100vw-8rem),22rem)]">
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
      </div>

      {showLeaders ? (
        <MapLeaders
          places={leaders}
          mode={colorMode}
          home={homeBase}
          rankingLabel={featuredLabel}
          onSelect={selectFromMap}
          onPoint={pointAtLeader}
          onLeave={scheduleHoverClear}
        />
      ) : null}

      {mapHasPins ? (
        <MapColorLegend mode={colorMode} onChange={changeColorMode} outlookLabel={outlookLabel} counts={classCounts} only={onlyClass} onOnly={setOnlyClass} hasHome={Boolean(homeBase)}>
          {keyInLegend ? (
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
        </MapColorLegend>
      ) : null}

      {/* Cursor lat/lon readout — imperatively updated via ref on pointer move.
          Hidden on coarse pointers (touch never hovers usefully). */}
      {!coarsePointer ? (
        <div
          ref={coordLabelRef}
          className="tc-map-coord-readout absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-none z-[2] opacity-0 transition-opacity"
        />
      ) : null}

      {/* Zoom + interaction controls — all map-control affordances grouped in the
          top-right column. The column is as wide as its widest button, so only the buttons
          themselves take taps: pins lie beside them. Scroll-escape toggle leads when touch can trap page
          scroll (coarse primary or hybrid fine+touch). */}
      <div ref={controlColumnRef} data-map-hud="" className="absolute top-3 right-3 flex flex-col items-end gap-1.5 z-[3] pointer-events-none *:pointer-events-auto">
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
      {!keyInLegend ? (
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
        className="map-key-popover map-chrome-panel absolute bottom-16 right-3 z-[4] max-w-[21rem] px-3 py-2.5 pointer-events-auto space-y-2"
        style={keyPopoverInset > 0
          ? { right: `calc(0.75rem + ${keyPopoverInset}px)`, maxWidth: `min(21rem, calc(100% - 1.5rem - ${keyPopoverInset}px))` }
          : undefined}
      >
        <div className="flex items-center justify-between gap-2">
          <h2>Map key</h2>
          <button type="button" className="map-legend-close" onClick={closeLegend} aria-label="Close map key" title="Close map key">
            <X className="w-3.5 h-3.5" aria-hidden />
          </button>
        </div>
        <MapKeyBody mode={colorMode} rankingLabel={featuredLabel} outlookLabel={outlookLabel} homeName={homeBase?.name} touch={false} />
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
            <h2>Map key</h2>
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
          <MapKeyBody mode={colorMode} rankingLabel={featuredLabel} outlookLabel={outlookLabel} homeName={homeBase?.name} touch />
        </dialog>
      ) : null}

      {clusterPicker && clusterPickerScreen ? (
        <AtlasMapClusterPicker
          cluster={clusterPicker.cluster}
          xPct={clusterPickerScreen.xPct}
          yPct={clusterPickerScreen.yPct}
          mapHeight={height}
          featuredRankById={featuredRankById}
          colorMode={colorMode}
          home={homeBase}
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
          colorMode={colorMode}
          home={homeBase}
        />
      )}
    </div>
  );
});

interface MarkerProps {
  pt: RenderedClusterPoint;
  k: number;
  /** Radius of the invisible tap area, in screen pixels. */
  hitR: number;
  color: string;
  /** The reader picked out another colour in the legend. */
  dim: boolean;
  isActive: boolean;
  isHover: boolean;
  /** The reader\'s home base. */
  isHome: boolean;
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
  hitR,
  mode,
  home,
  onlyClass,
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
  hitR: number;
  mode: MapColorMode;
  home: Place | null;
  onlyClass: number | null;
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
  const mix = useMemo(() => mapColorMix(cluster.points.map(pt => pt.place), mode, home), [cluster, mode, home]);
  const matching = onlyClass == null ? count : mix.find(share => share.index === onlyClass)?.count ?? 0;
  const label = `${count} places close together${clusterPlacePreview(cluster.points)}. ${
    onlyClass == null ? "" : `${matching} in the chosen color. `}Zoom in on them.`;
  // A group without a match keeps its ring and says no number: its full count would read as matches.
  const shown = matching || "";
  const labelFontSize = matching >= 100 ? Math.max(11, visual.fontSize - 1.5) : visual.fontSize;
  const ringR = visual.innerR - visual.ringW / 2;
  // A hairline between two colours, in the ring's own 0–100 measure.
  const gap = mix.length > 1 ? 160 / (2 * Math.PI * ringR) : 0;
  let start = 0;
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
      data-dim={matching === 0 ? "true" : undefined}
    >
      <title>{label}</title>
      <g transform={`scale(${inv})`} data-atlas-inv-scale="">
        <circle cy={1.5} r={visual.innerR + 6} fill="url(#pinShadow)" />
        <circle className="map-cluster__outer" r={visual.outerR} fill="none" />
        <circle className="map-cluster__inner" r={visual.innerR + 1} />
        <g transform="rotate(-90)">
          {mix.map(share => {
            const length = (share.count / count) * 100;
            const from = start;
            start += length;
            return (
              <circle
                key={share.index ?? "none"}
                className="map-cluster__share"
                data-dim={onlyClass != null && matching > 0 && share.index !== onlyClass ? "true" : undefined}
                r={ringR}
                fill="none"
                stroke={share.color}
                strokeWidth={visual.ringW}
                pathLength={100}
                strokeDasharray={`${Math.max(0.5, length - gap)} 100`}
                strokeDashoffset={-(from + gap / 2)}
              />
            );
          })}
        </g>
        <text
          textAnchor="middle"
          y={visual.textY}
          fontSize={labelFontSize}
          fontFamily="var(--font-sans),system-ui,sans-serif"
          fontWeight={700}
          fill="#ffffff"
          letterSpacing={matching >= 10 ? "-0.02em" : undefined}
        >
          {shown}
        </text>
        <circle className="map-cluster__hit-area" r={hitR} fill="transparent" stroke="none" pointerEvents="all" aria-hidden />
      </g>
    </g>
  );
});

const Marker = memo(function Marker({
  pt, k, hitR, color, dim, isActive, isHover, isHome, featuredRank, richEffects, isRovingFocused,
  onSelect, onToggleBookmark, onHoverEnter, onFocusEnter, onLeave, onFocusLeave, shouldSuppressTouchActivation, onArrow, onHomeEnd, onFocusReceived,
}: MarkerProps) {
  const { place, x, y, needsLeader, crowded } = pt;
  const r = markerPinRadius(featuredRank ?? (isHome ? 0 : undefined), isActive, isHover, k);

  const inv = 1 / k;
  const subLine = placeMapSecondaryLine(place);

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
  const ariaLabel = `${isHome ? "Your home base. " : ""}${featuredRank ? `Current rank #${featuredRank}. ` : ""}${ariaLabelBase}`;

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
      data-dim={dim ? "true" : undefined}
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
        <circle cy={1.5} r={r + 5.5} fill="url(#pinShadow)" />
        {isActive || isHover ? (
          <PinShape
            r={r + 5}
            ranked={Boolean(featuredRank)}
            fill="none"
            stroke="#ffd98a"
            strokeWidth={isActive ? 2.4 : 1.6}
            className={isActive && richEffects ? "pulse-dot" : undefined}
          />
        ) : null}
        {/* Rim, then a dark hairline, then the colour: a pale dot still reads as a dot. */}
        <PinShape r={r + 1} ranked={Boolean(featuredRank)} fill={featuredRank ? "#ffd98a" : "#ffffff"} stroke="rgba(7,11,20,0.55)" strokeWidth={0.8} />
        <PinShape
          r={r - 0.9}
          ranked={Boolean(featuredRank)}
          className="map-marker__dot"
          fill={color}
          stroke="rgba(7,11,20,0.6)"
          strokeWidth={0.9}
        />
        {featuredRank ? (
          <text
            className="map-marker__rank"
            textAnchor="middle"
            y="4"
            fontSize="11.5"
            fontFamily="var(--font-sans),system-ui,sans-serif"
            fontWeight={800}
            fill={inkOn(color)}
          >
            {featuredRank}
          </text>
        ) : null}
        {/* The house stands in the pin, or on its corner when the pin carries a rank. */}
        {isHome ? (
          featuredRank ? (
            <g transform={`translate(${r + 1} ${-r - 1})`}>
              <circle r={6.5} fill="#0b1424" stroke="#ffffff" strokeWidth={1.2} />
              <path d={HOME_GLYPH} transform="scale(0.62)" fill="#ffffff" />
            </g>
          ) : <path d={HOME_GLYPH} fill={inkOn(color)} className="map-marker__home" />
        ) : null}

        {/* Hit target on top so touch/stylus picks the marker, not the map pan layer beneath. */}
        <circle r={hitR} fill="transparent" stroke="none" pointerEvents="all" aria-hidden />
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
  prev.color === next.color &&
  prev.dim === next.dim &&
  prev.isActive === next.isActive &&
  prev.isHover === next.isHover &&
  prev.isHome === next.isHome &&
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
  prev.hitR === next.hitR &&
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

/** Ranked pins are square so their number never reads as a group's count. */
function PinShape({ r, ranked, ...paint }: { r: number; ranked: boolean } & React.SVGProps<SVGElement>) {
  const props = paint as Record<string, unknown>;
  return ranked
    ? <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={r * 0.36} {...props} />
    : <circle r={r} {...props} />;
}

/** A plain house, centred on the pin. */
const HOME_GLYPH = "M0 -5.4 L5.8 -0.2 H4.1 V4.6 H1.3 V1.4 H-1.3 V4.6 H-4.1 V-0.2 H-5.8 Z";

/** Pin radius in screen px (before the counter-scale). Dots grow a little as the map comes closer. */
function markerPinRadius(rank: number | undefined, isActive: boolean, isHover: boolean, k: number): number {
  const base = rank != null ? 9.5 : 5.2 + Math.min(1.8, Math.max(0, Math.log2(k)) * 0.6);
  return base + (isActive ? 1.5 : isHover ? 1 : 0);
}

interface MarkerLabelProps {
  pt: RenderedClusterPoint;
  k: number;
  label: MapPinLabel;
  dim: boolean;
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
 * A place's name beside its pin, lettered straight on the map like any other
 * map name. Names of ranked and open places open the place when clicked. They
 * sit in their own layer above every pin, so no pin is drawn across a name.
 */
const MarkerLabel = memo(function MarkerLabel({
  pt, k, label, dim, isActive, isHover, featuredRank,
  onSelect, onToggleBookmark, onHoverEnter, onLeave, shouldSuppressTouchActivation,
}: MarkerLabelProps) {
  const { place, x, y } = pt;
  const interactive = Boolean(featuredRank) || isActive;
  const right = label.side === "right";
  const width = pinLabelWidth(place, label.mode);
  const halfH = label.mode === "full" ? 17 : 10;
  const textX = right ? PIN_LABEL_GAP_PX : -PIN_LABEL_GAP_PX;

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

  return (
    <g
      transform={`translate(${x} ${y})`}
      className="map-marker-label-host"
      data-label-for={place.id}
      data-label-state={isActive ? "active" : isHover ? "hover" : featuredRank ? "featured" : "idle"}
      aria-hidden
    >
      <g transform={`scale(${1 / k})`} data-atlas-inv-scale="">
        <g
          className="map-marker-label"
          data-dim={dim ? "true" : undefined}
          pointerEvents={interactive ? "auto" : "none"}
          style={interactive ? { cursor: "pointer" } : undefined}
          onPointerDown={interactive ? stopPan : undefined}
          onClick={interactive ? activate : undefined}
          onPointerEnter={interactive ? handleHoverEnter : undefined}
          onPointerLeave={interactive ? onLeave : undefined}
        >
          {interactive ? (
            <rect x={right ? PIN_LABEL_GAP_PX : -PIN_LABEL_GAP_PX - width} y={-halfH} width={width} height={halfH * 2} fill="transparent" />
          ) : null}
          <text x={textX} y={label.mode === "full" ? -3 : 4} textAnchor={right ? "start" : "end"}>{placeMapTitle(place.name)}</text>
          {label.mode === "full" ? (
            <text x={textX} y={11} textAnchor={right ? "start" : "end"} data-line="region">{placeMapSecondaryLine(place)}</text>
          ) : null}
        </g>
      </g>
    </g>
  );
});

const Graticule = memo(function Graticule({ ticks, pathGen, projection, richEffects, k }: { ticks: boolean; pathGen: ReturnType<typeof geoPath>; projection: GeoProjection; richEffects: boolean; k: number }) {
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
    for (const lat of [30, 45]) {
      const xy = projection([-133, lat]); // open Pacific, clear of the coastal pins
      if (xy) latList.push({ text: `${lat}°N`, x: xy[0], y: xy[1] });
    }
    const lonList: Array<{ text: string; x: number; y: number }> = [];
    for (const lon of [-120, -80]) {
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
      {ticks ? <g pointerEvents="none" className="map-graticule-ticks">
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
      </g> : null}
    </g>
  );
});
