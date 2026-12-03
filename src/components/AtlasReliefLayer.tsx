import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ATLAS_SCALE_PER_WIDTH } from "../lib/atlas-map-projection";
import {
  reliefImageRect,
  reliefTierFor,
  reliefTilesForView,
  type ReliefLayerKind,
  type ReliefTileRef,
} from "../lib/atlas-map-relief";
import { getReliefManifest, reliefImageUrl } from "../lib/atlas-map-relief-assets";

/**
 * Shaded relief under the atlas map: real elevation, rendered ahead of time
 * into an image pyramid (`scripts/terrain/build-relief.ts`) and placed here as
 * plain SVG `<image>` elements in the map's own coordinate space, so they pan
 * and zoom with the vector layers for free.
 *
 * Loading rules
 *   - The overview image is always mounted. It is the base everything else
 *     fades in over, so there is never a hole.
 *   - Finer tiles are chosen from the SETTLED view only (the parent passes
 *     `settledView`), never mid-gesture.
 *   - When the wanted tiles change, tiles already on screen stay mounted
 *     underneath until every new tile has loaded (or failed) and faded in.
 *   - A tile that fails to load is simply left out: the coarser image under
 *     it shows through. Nothing here can block pins, labels or the keyboard.
 *
 * This file and everything it imports form a lazy chunk; the map imports it
 * dynamically after the borders have landed.
 */

const FADE_MS = 280;
/** Most outgoing tiles kept mounted while their replacements load. */
const RETAIN_MAX = 48;

type Status = "ok" | "err";

export interface AtlasReliefLayerProps {
  kind: ReliefLayerKind;
  width: number;
  height: number;
  /** Settled pan/zoom: screen = svg · k + (x, y). */
  view: { k: number; x: number; y: number };
  /** Full visual effects allowed (not reduced motion / save-data / low-power). */
  rich: boolean;
  coarsePointer: boolean;
  /** Crossfade new images in; false under reduced motion. */
  fade: boolean;
  /** Called once the overview image has painted (true) or failed (false). */
  onReady?: (ready: boolean) => void;
}

function readSaveData(): boolean {
  if (typeof navigator === "undefined") return false;
  return Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
}

interface Shown {
  wanted: ReliefTileRef[];
  /** Outgoing tiles, kept under the wanted ones until those are in. */
  retained: ReliefTileRef[];
  leaving: boolean;
}

export const AtlasReliefLayer = memo(function AtlasReliefLayer({
  kind,
  width,
  height,
  view,
  rich,
  coarsePointer,
  fade,
  onReady,
}: AtlasReliefLayerProps) {
  const manifest = getReliefManifest();
  const layer = manifest[kind];
  const finestLevel = layer.levels.length > 0 ? layer.levels[layer.levels.length - 1]!.level : 0;

  const { level, tiles } = useMemo(() => {
    const tier = reliefTierFor({
      rich,
      coarsePointer,
      saveData: readSaveData(),
      devicePixelRatio: typeof window === "undefined" ? 1 : window.devicePixelRatio,
      finestLevel,
    });
    return reliefTilesForView(
      manifest,
      kind,
      { width, height, k: view.k, x: view.x, y: view.y, scalePerWidth: ATLAS_SCALE_PER_WIDTH },
      tier,
    );
  }, [manifest, kind, width, height, view.k, view.x, view.y, rich, coarsePointer, finestLevel]);

  const [status, setStatus] = useState<Record<string, Status>>({});
  const [shown, setShown] = useState<Shown>({ wanted: tiles, retained: [], leaving: false });

  // New wanted set (derived state, adjusted during render): carry over the
  // loaded tiles that are no longer wanted so the view never drops to a hole.
  if (shown.wanted !== tiles) {
    const wantedKeys = new Set(tiles.map(t => t.key));
    const carried = new Map<string, ReliefTileRef>();
    for (const t of [...shown.retained, ...shown.wanted]) {
      if (!wantedKeys.has(t.key) && status[t.key] === "ok") carried.set(t.key, t);
    }
    setShown({ wanted: tiles, retained: [...carried.values()].slice(-RETAIN_MAX), leaving: false });
  }

  const allSettled = tiles.every(t => status[t.key] !== undefined);
  const hasRetained = shown.retained.length > 0;
  const leaving = shown.leaving;
  useEffect(() => {
    if (!allSettled || !hasRetained) return;
    // First wait for the new tiles' fade-in, then fade the old ones out
    // (visible only when nothing replaced them, i.e. back to the overview),
    // then unmount them.
    const id = setTimeout(() => {
      if (!leaving && fade) {
        setShown(s => ({ ...s, leaving: true }));
        return;
      }
      setShown(s => ({ ...s, retained: [], leaving: false }));
      setStatus(prev => {
        const keep: Record<string, Status> = {};
        for (const t of tiles) if (prev[t.key]) keep[t.key] = prev[t.key]!;
        if (prev[layer.overview.file]) keep[layer.overview.file] = prev[layer.overview.file]!;
        return keep;
      });
    }, fade ? FADE_MS + 40 : 0);
    return () => clearTimeout(id);
  }, [allSettled, hasRetained, leaving, fade, tiles, layer.overview.file]);

  const mark = useCallback((key: string, value: Status) => {
    setStatus(prev => (prev[key] === value ? prev : { ...prev, [key]: value }));
  }, []);

  const overviewUrl = reliefImageUrl(layer.overview.file);
  const overviewStatus = status[layer.overview.file];
  useEffect(() => {
    if (overviewStatus) onReady?.(overviewStatus === "ok");
  }, [overviewStatus, onReady]);
  useEffect(() => {
    // A manifest that names an overview the build did not ship counts as a failed load.
    if (!overviewUrl) onReady?.(false);
  }, [overviewUrl, onReady]);

  const transition = fade ? `opacity ${FADE_MS}ms linear` : undefined;
  const renderTile = (tile: ReliefTileRef, visible: boolean) => {
    const url = reliefImageUrl(tile.file);
    if (!url) return null;
    const rect = reliefImageRect(tile.bounds, width, height, ATLAS_SCALE_PER_WIDTH);
    return (
      <image
        key={tile.key}
        href={url}
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        preserveAspectRatio="none"
        data-relief-tile={tile.key}
        style={{ opacity: visible && status[tile.key] === "ok" ? 1 : 0, transition }}
        onLoad={() => mark(tile.key, "ok")}
        onError={() => mark(tile.key, "err")}
      />
    );
  };

  const overviewRect = reliefImageRect(layer.overview.bounds, width, height, ATLAS_SCALE_PER_WIDTH);
  // Coarser beneath finer, whatever order they were requested in.
  const retained = [...shown.retained].sort((a, b) => a.level - b.level);

  return (
    <g className="map-relief" data-relief={kind} data-relief-level={level} pointerEvents="none" aria-hidden>
      {overviewUrl ? (
        <image
          href={overviewUrl}
          x={overviewRect.x}
          y={overviewRect.y}
          width={overviewRect.width}
          height={overviewRect.height}
          preserveAspectRatio="none"
          data-relief-tile={`${kind}-overview`}
          style={{ opacity: overviewStatus === "ok" ? 1 : 0, transition }}
          onLoad={() => mark(layer.overview.file, "ok")}
          onError={() => mark(layer.overview.file, "err")}
        />
      ) : null}
      {/* One keyed list, so a tile that moves between "outgoing" and "wanted" keeps its element. */}
      {[
        ...retained.map(tile => renderTile(tile, !shown.leaving)),
        ...shown.wanted.map(tile => renderTile(tile, true)),
      ]}
    </g>
  );
});

export default AtlasReliefLayer;
