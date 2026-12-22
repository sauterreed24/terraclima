import { memo, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Download } from "lucide-react";
import type { Place } from "../../types";
import { PLACES_BY_ID, resolvePlaceId } from "../../data/places";
import { loadPersistedRanking } from "../../lib/app-ranking-preference";
import { parseAppSearch } from "../../lib/app-url";
import { downloadBlobFile } from "../../lib/download-blob";
import { loadHomeBaseId } from "../../lib/home-base";
import type { ExportContext, ShortlistExportFile } from "../../lib/shortlist-export";
import { useFocusTrap } from "../../hooks/use-focus-trap";

type ExportFormatId = "markdown" | "json" | "csv" | "geojson" | "ics" | "link";
type ExportStatus = "idle" | "preparing" | "ready" | "failed" | "linked" | "shared" | "link-failed";
type MenuPlacement = "down" | "up";

const FORMATS: ReadonlyArray<{
  id: ExportFormatId;
  label: string;
  hint: string;
}> = [
  {
    id: "markdown",
    label: "Visit plan",
    hint: "Best months, data gaps and what to check, as text",
  },
  { id: "json", label: "JSON", hint: "Climate figures and scores per place, for scripts" },
  { id: "csv", label: "CSV", hint: "Climate figures and scores, as a table for spreadsheets" },
  { id: "geojson", label: "GeoJSON", hint: "Map points for GIS and mapping tools" },
  { id: "ics", label: "Calendar (.ics)", hint: "Best months to visit, as calendar events" },
  { id: "link", label: "Link to these places", hint: "Offers them to another device or person" },
];
const MENU_NAV_KEYS = new Set(["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"]);

/**
 * What the export should know about the reader's session: the ranking they
 * have active (URL first, then the saved preference) and their home base.
 * Read at click time from the same sources the app shell uses, so the menu
 * needs no extra props.
 */
function readExportSession(): Pick<ExportContext, "home" | "ranking"> {
  const search = typeof window === "undefined" ? "" : window.location.search;
  const homeId = resolvePlaceId(loadHomeBaseId());
  return {
    ranking: parseAppSearch(search).ranking ?? loadPersistedRanking(),
    home: homeId ? PLACES_BY_ID[homeId] ?? null : null,
  };
}

async function buildShortlistExport(format: ExportFormatId, places: readonly Place[]): Promise<ShortlistExportFile> {
  const exports = await import("../../lib/shortlist-export");
  switch (format) {
    case "markdown": return exports.exportShortlistAsMarkdown(places);
    case "json": return exports.exportShortlistAsJSON(places, readExportSession());
    case "csv": return exports.exportShortlistAsCSV(places, readExportSession());
    case "geojson": return exports.exportShortlistAsGeoJSON(places, readExportSession());
    case "ics": return exports.exportShortlistAsICS(places);
    case "link": throw new Error("A link is not a file");
  }
}

interface Props {
  places: readonly Place[];
  className?: string;
}

export const ShortlistExportMenu = memo(function ShortlistExportMenu({ places, className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<{ side: MenuPlacement; maxHeight?: number }>({ side: "down" });
  const [status, setStatus] = useState<ExportStatus>("idle");
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(true);
  const statusResetRef = useRef<number | null>(null);
  const pointerActivatedFormatRef = useRef<ExportFormatId | null>(null);
  const menuId = useId();
  useFocusTrap(panelRef, open, true);

  const close = useCallback((opts: { restoreFocus?: boolean } = {}) => {
    setOpen(false);
    if (opts.restoreFocus === false) return;
    window.setTimeout(() => {
      try { triggerRef.current?.focus({ preventScroll: true }); } catch { /* noop */ }
    }, 0);
  }, []);
  const setExportStatus = useCallback((next: ExportStatus) => {
    if (mountedRef.current) setStatus(next);
  }, []);
  const resetLater = useCallback(() => {
    if (statusResetRef.current !== null) window.clearTimeout(statusResetRef.current);
    statusResetRef.current = window.setTimeout(() => {
      setExportStatus("idle");
      statusResetRef.current = null;
    }, 2600);
  }, [setExportStatus]);
  const focusTriggerSoon = useCallback(() => {
    const focusTrigger = () => {
      if (!mountedRef.current) return;
      const trigger = triggerRef.current;
      if (!trigger || trigger.disabled) return;
      try { trigger.focus({ preventScroll: true }); } catch { /* noop */ }
    };
    window.setTimeout(focusTrigger, 0);
    window.setTimeout(focusTrigger, 80);
    window.setTimeout(focusTrigger, 240);
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => window.requestAnimationFrame(focusTrigger));
    }
  }, []);

  const linkModuleRef = useRef<typeof import("../../lib/shared-saved-places") | null>(null);
  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus({ preventScroll: true });
    if (!linkModuleRef.current) {
      void import("../../lib/shared-saved-places").then(m => { linkModuleRef.current = m; }).catch(() => {});
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      close({ restoreFocus: false });
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [open, close]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (statusResetRef.current !== null) window.clearTimeout(statusResetRef.current);
    };
  }, []);

  const disabled = places.length === 0;
  const statusMessage =
    status === "preparing" ? "Preparing export..."
      : status === "ready" ? "Download started."
        : status === "failed" ? "The download did not start. Try another format or browser."
          : status === "linked" ? "Link copied. Opening it offers to add these places."
            : status === "shared" ? "Link shared. Opening it offers to add these places."
            : status === "link-failed" ? "The link could not be copied. Try a download instead."
              : "";
  const triggerLabel = disabled
    ? "Save a place to export it"
    : status === "preparing"
      ? "Exporting saved places"
      : "Export saved places";
  const choosePlacement = useCallback((): { side: MenuPlacement; maxHeight?: number } => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return { side: "down" };
    const rect = trigger.getBoundingClientRect();
    // Each item is two lines (~60 px) plus the panel's padding.
    const estimatedPanelHeight = FORMATS.length * 60 + 28;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const up = spaceBelow < estimatedPanelHeight && spaceAbove > spaceBelow;
    // Leave room for the gap to the button; a taller menu scrolls inside itself.
    return { side: up ? "up" : "down", maxHeight: Math.max(120, Math.floor((up ? spaceAbove : spaceBelow) - 16)) };
  }, []);
  const onMenuKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!MENU_NAV_KEYS.has(event.key)) return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      .filter(item => !item.disabled);
    if (items.length === 0) return;

    event.preventDefault();
    event.stopPropagation();

    const activeIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    const currentIndex = activeIndex >= 0 ? activeIndex : 0;
    let nextIndex = currentIndex;
    if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = items.length - 1;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + items.length) % items.length;
    else nextIndex = (currentIndex + 1) % items.length;

    const next = items[nextIndex];
    next?.focus({ preventScroll: true });
    next?.scrollIntoView?.({ block: "nearest" });
  }, []);

  const onExport = useCallback(
    (format: ExportFormatId) => {
      const exportPlaces = [...places];
      close();
      if (format === "link") {
        const ids = exportPlaces.map(p => p.id);
        // Loaded when the menu opened, so the share or copy starts within this click.
        const linkModule = linkModuleRef.current;
        (linkModule ? linkModule.shareSavedPlacesLink(ids) : import("../../lib/shared-saved-places").then(m => m.shareSavedPlacesLink(ids)))
          .then(outcome => {
            if (outcome !== "dismissed") setExportStatus(outcome === "failed" ? "link-failed" : outcome === "shared" ? "shared" : "linked");
          })
          .catch(() => setExportStatus("link-failed"))
          .finally(() => { focusTriggerSoon(); resetLater(); });
        return;
      }
      setExportStatus("preparing");
      if (statusResetRef.current !== null) {
        window.clearTimeout(statusResetRef.current);
        statusResetRef.current = null;
      }
      void buildShortlistExport(format, exportPlaces).then(file => {
        window.setTimeout(() => {
          try {
            downloadBlobFile(file.body, file.filename, file.mimeType);
            setExportStatus("ready");
          } catch {
            // Some embedded browser surfaces block synthetic downloads. Keep that visible.
            setExportStatus("failed");
          }
          focusTriggerSoon();
          resetLater();
        }, 0);
      }).catch(() => {
        setExportStatus("failed");
        focusTriggerSoon();
        resetLater();
      });
    },
    [places, close, focusTriggerSoon, resetLater, setExportStatus],
  );
  const markPointerActivated = useCallback((format: ExportFormatId) => {
    pointerActivatedFormatRef.current = format;
    window.setTimeout(() => {
      if (pointerActivatedFormatRef.current === format) {
        pointerActivatedFormatRef.current = null;
      }
    }, 0);
  }, []);
  const onFormatPointerDown = useCallback((event: ReactPointerEvent<HTMLButtonElement>, format: ExportFormatId) => {
    // A finger may be starting to scroll the menu: touch and pen wait for the click.
    if (event.button !== 0 || event.pointerType === "touch" || event.pointerType === "pen") return;
    event.preventDefault();
    event.stopPropagation();
    markPointerActivated(format);
    onExport(format);
  }, [markPointerActivated, onExport]);
  const onFormatClick = useCallback((format: ExportFormatId) => {
    if (pointerActivatedFormatRef.current === format) {
      pointerActivatedFormatRef.current = null;
      return;
    }
    onExport(format);
  }, [onExport]);
  const onFormatKeyDown = useCallback((event: ReactKeyboardEvent<HTMLButtonElement>, format: ExportFormatId) => {
    if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") return;
    event.preventDefault();
    event.stopPropagation();
    onExport(format);
  }, [onExport]);

  return (
    <div ref={rootRef} className={`tc-shortlist-export relative ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        className="btn-ghost tc-shortlist-export__trigger !text-xs !py-1 !px-2"
        aria-label={triggerLabel}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-haspopup="menu"
        disabled={disabled || status === "preparing"}
        title={triggerLabel}
        onClick={() => {
          if (!open) setPlacement(choosePlacement());
          setOpen(v => !v);
        }}
      >
        <Download className="w-3.5 h-3.5" aria-hidden />
        {status === "preparing" ? "Exporting" : "Export"}
      </button>
      {statusMessage ? (
        <span className="tc-shortlist-export__status" data-status={status} role="status" aria-live="polite">
          {statusMessage}
        </span>
      ) : null}
      {open ? (
        <div
          ref={panelRef}
          id={menuId}
          role="menu"
          aria-label="Export format for saved places"
          tabIndex={-1}
          className={`tc-shortlist-export__panel tc-shortlist-export__panel--${placement.side} tc-surface-glass panel-thin absolute right-0 sm:right-auto sm:left-0 z-20 min-w-[12.5rem] max-w-[calc(100vw-2rem)] p-2 flex flex-col gap-0.5 tc-shortlist-export__panel--open`}
          style={{ maxHeight: placement.maxHeight, overflowY: "auto" }}
          onKeyDown={onMenuKeyDown}
        >
          {FORMATS.map(fmt => (
            <button
              key={fmt.id}
              ref={fmt.id === "markdown" ? firstItemRef : undefined}
              type="button"
              role="menuitem"
              className="tc-shortlist-export__item shrink-0 text-left rounded-md px-2 py-1.5 hover:bg-[var(--tc-surface-muted)]"
              aria-label={`${fmt.label}: ${fmt.hint}`}
              title={`${fmt.label}: ${fmt.hint}`}
              onPointerDown={event => onFormatPointerDown(event, fmt.id)}
              onClick={() => onFormatClick(fmt.id)}
              onKeyDown={event => onFormatKeyDown(event, fmt.id)}
            >
              <span className="block text-sm text-frost font-medium">{fmt.label}</span>
              <span className="block text-[10px] text-stone-readable leading-snug">{fmt.hint}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
});
