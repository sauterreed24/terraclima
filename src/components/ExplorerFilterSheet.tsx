import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal, X } from "lucide-react";
import { FilterBar, type LensScope } from "./FilterBar";
import { ClimateScenarioControl } from "./chrome/ClimateScenarioControl";
import { useElementIsolation } from "../hooks/use-element-isolation";
import { useFocusTrap } from "../hooks/use-focus-trap";
import { scenarioMeta } from "../lib/climate-projection";
import { describeUnitFreeLimits, LIVE_FIT_PRESET_BY_ID } from "../lib/live-fit";
import { countActiveExplorerFilterSignals, type FilterState, type RankingProfile } from "../lib/scoring";
import { fmtTemp, useUnits } from "../lib/units";
import type { ScenarioId } from "../types";

export type ExplorerFilterSheetHandle = {
  open: (trigger?: HTMLElement | null) => void;
  /**
   * Close the sheet. Focus goes back to the button that opened it, or `then` runs in its place once the
   * page behind can take focus again. False when the sheet was not open: `then` is not called.
   */
  close: (then?: () => void) => boolean;
};

type Props = {
  searchInputId?: string;
  filters: FilterState;
  setFilters: Dispatch<SetStateAction<FilterState>>;
  ranking: RankingProfile;
  setRanking: (r: RankingProfile) => void;
  /** Full Explorer reset — forwarded to FilterBar Clear all. */
  onClearAll?: () => void;
  /** Shown below filters in the sheet (e.g. atlas footprint stats). */
  footer?: ReactNode;
  /** When a place profile opens, the sheet closes so the drawer is unobstructed. */
  detailOpen?: boolean;
  scenario?: ScenarioId;
  onScenarioChange?: (next: ScenarioId) => void;
  lensScope?: LensScope | null;
  onOpenChange?: (open: boolean) => void;
  projecting?: boolean;
  /** 0–11 month the month ranking reads, and its setter (month selector beside "Rank by"). */
  rankingMonth?: number;
  onRankingMonthChange?: (monthIndex: number) => void;
  rankingNotice?: { message: string; onUndo: () => void } | null;
  searchPrompt?: string | null;
  searchPromptExtra?: ReactNode;
  /** Live count of places matching the current filters, for the "Show n places" button. */
  resultCount?: number;
  resultsPending?: boolean;
  /** "Show n places": closes the sheet and goes to the list. */
  onShowResults?: () => void;
  /**
   * When set, the Filters button renders here (the phone search row) instead of
   * floating at the bottom of the screen, where it covered the search field.
   */
  triggerDock?: HTMLElement | null;
  /** Enter in the sheet's search box: open the first ranked result. */
  onSearchSubmit?: (input: HTMLInputElement) => void;
};

const RISK_SUMMARY_LABELS = {
  "very-low": "very low",
  low: "low",
  moderate: "moderate",
  elevated: "elevated",
  high: "high",
  "very-high": "very high",
} as const;

function summarizeActiveExplorerLens(
  filters: FilterState,
  scenario: ScenarioId | undefined,
  temp: ReturnType<typeof useUnits>["temp"],
): string | null {
  const parts: string[] = [];
  const search = filters.search?.trim();
  if (search) parts.push(`search "${search}"`);
  if (filters.countries.size > 0) parts.push(`countries ${[...filters.countries].join(", ")}`);
  if (filters.archetypes.size > 0) {
    parts.push(`${filters.archetypes.size} climate type${filters.archetypes.size === 1 ? "" : "s"}`);
  }
  if ((filters.fitPresets?.size ?? 0) > 0) {
    const labels = [...(filters.fitPresets ?? [])]
      .map(id => LIVE_FIT_PRESET_BY_ID[id]?.shortLabel ?? id)
      .slice(0, 3);
    const more = (filters.fitPresets?.size ?? 0) - labels.length;
    parts.push(`must-haves ${labels.join(", ")}${more > 0 ? ` + ${more} more` : ""}`);
  }
  if (filters.maxSummerHighC != null) parts.push(`summer at or below ${fmtTemp(filters.maxSummerHighC, temp)}`);
  if (filters.minWinterLowC != null) parts.push(`winter at or above ${fmtTemp(filters.minWinterLowC, temp)}`);
  if (filters.minGrowability != null) parts.push(`growability ${filters.minGrowability}+`);
  if (filters.maxFireRisk != null) parts.push(`fire ${RISK_SUMMARY_LABELS[filters.maxFireRisk]} or lower`);
  if (filters.maxOverallRisk != null) parts.push(`risk ${RISK_SUMMARY_LABELS[filters.maxOverallRisk]} or lower`);
  parts.push(...describeUnitFreeLimits(filters).map(limit => limit.text));
  if (scenario && scenario !== "now") parts.push(`climate layer ${scenarioMeta(scenario).short}`);

  if (parts.length === 0) return null;
  return `Active filters: ${parts.join("; ")}.`;
}

export const ExplorerFilterSheet = memo(
  forwardRef<ExplorerFilterSheetHandle, Props>(function ExplorerFilterSheet(
    { searchInputId, filters, setFilters, ranking, setRanking, onClearAll, footer, detailOpen, scenario, onScenarioChange, lensScope, onOpenChange, projecting, rankingMonth, onRankingMonthChange, onSearchSubmit, rankingNotice, searchPrompt, searchPromptExtra, resultCount, resultsPending, onShowResults, triggerDock },
    ref,
  ) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const triggerShellRef = useRef<HTMLSpanElement>(null);
    const triggerButtonRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const externalTriggerRef = useRef<HTMLElement | null>(null);
    const afterCloseRef = useRef<(() => void) | null>(null);
    const wasOpenRef = useRef(false);
    const [open, setOpen] = useState(false);
    const { temp } = useUnits();

    useElementIsolation(triggerShellRef, open);
    useFocusTrap(panelRef, open);

    useEffect(() => {
      const d = dialogRef.current;
      if (!d) return;
      const sync = () => {
        setOpen(d.open);
        onOpenChange?.(d.open);
      };
      d.addEventListener("toggle", sync);
      sync();
      return () => {
        d.removeEventListener("toggle", sync);
        if (d.open) onOpenChange?.(false);
      };
    }, [onOpenChange]);

    useEffect(() => {
      if (!open) return;
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }, [open]);

    useEffect(() => {
      if (open) {
        wasOpenRef.current = true;
        return;
      }
      if (!wasOpenRef.current) return;
      wasOpenRef.current = false;
      const externalTrigger = externalTriggerRef.current;
      externalTriggerRef.current = null;
      const afterClose = afterCloseRef.current;
      afterCloseRef.current = null;
      if (afterClose) {
        const id = window.setTimeout(afterClose, 0);
        return () => window.clearTimeout(id);
      }
      const target = externalTrigger?.isConnected ? externalTrigger : triggerButtonRef.current;
      const focusTrigger = () => {
        try {
          target?.focus({ preventScroll: true });
        } catch {
          /* noop */
        }
      };
      const timeoutId = window.setTimeout(focusTrigger, 0);
      const rafId = window.requestAnimationFrame(focusTrigger);
      return () => {
        window.clearTimeout(timeoutId);
        window.cancelAnimationFrame(rafId);
      };
    }, [open]);

    const close = useCallback(() => {
      dialogRef.current?.close();
    }, []);

    useEffect(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const closeFromBackdrop = (event: MouseEvent) => {
        if (event.target === dialog) close();
      };
      dialog.addEventListener("click", closeFromBackdrop);
      return () => dialog.removeEventListener("click", closeFromBackdrop);
    }, [close]);

    const focusInitialControl = useCallback(() => {
      const root = panelRef.current;
      if (!root) return;
      const target =
        root.querySelector<HTMLElement>('input:not([disabled]):not([type="hidden"])') ??
        closeButtonRef.current ??
        root.querySelector<HTMLElement>("button:not([disabled])");
      try {
        target?.focus({ preventScroll: true });
      } catch {
        /* noop */
      }
    }, []);

    const openSheet = useCallback((trigger?: HTMLElement | null) => {
      externalTriggerRef.current =
        trigger?.isConnected && trigger !== document.body ? trigger : null;
      dialogRef.current?.showModal();
    }, []);

    useImperativeHandle(ref, () => ({
      open: openSheet,
      close: then => {
        if (!dialogRef.current?.open) return false;
        afterCloseRef.current = then ?? null;
        close();
        return true;
      },
    }), [openSheet, close]);

    useEffect(() => {
      if (detailOpen) close();
    }, [detailOpen, close]);

    useEffect(() => {
      if (!open) return;
      let alive = true;
      let innerRaf = 0;
      let focusRetry = 0;
      const focus = () => {
        if (!alive) return;
        focusInitialControl();
      };
      const outerRaf = window.requestAnimationFrame(() => {
        focus();
        innerRaf = window.requestAnimationFrame(focus);
      });
      focusRetry = window.setTimeout(focus, 160);
      return () => {
        alive = false;
        window.cancelAnimationFrame(outerRaf);
        window.cancelAnimationFrame(innerRaf);
        window.clearTimeout(focusRetry);
      };
    }, [focusInitialControl, open]);

    const chips = useMemo(() => countActiveExplorerFilterSignals(filters), [filters]);
    const signalCount = chips + (scenario && scenario !== "now" ? 1 : 0);
    const triggerSummary = useMemo(
      () => summarizeActiveExplorerLens(filters, scenario, temp),
      [filters, scenario, temp],
    );
    // "Find home base": the sheet asks that one question, without the filters around it.
    const askingHome = Boolean(searchPrompt);
    const triggerLabel =
      signalCount > 0
        ? `Open filters and ranking (${signalCount} active ${signalCount === 1 ? "filter" : "filters"})`
        : "Open filters and ranking";

    const trigger = (
        <span ref={triggerShellRef} data-filter-sheet-trigger-shell data-docked={triggerDock ? "" : undefined}>
          <button
            ref={triggerButtonRef}
            type="button"
            onClick={() => openSheet(triggerButtonRef.current)}
            className="tc-filter-sheet-trigger"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls="tc-explorer-filter-sheet"
            aria-label={triggerLabel}
            aria-describedby={triggerSummary ? "tc-explorer-filter-sheet-trigger-summary" : undefined}
            title={triggerSummary ?? "Open filters and ranking"}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden />
            <span className="tc-filter-sheet-trigger__label">Filters</span>
            {triggerSummary ? (
              <span id="tc-explorer-filter-sheet-trigger-summary" className="sr-only">
                {triggerSummary}
              </span>
            ) : null}
            {signalCount > 0 ? (
              <span className="tc-filter-sheet-trigger__badge" aria-hidden>
                {signalCount > 9 ? "9+" : signalCount}
              </span>
            ) : null}
          </button>
        </span>
    );

    return (
      <>
        {triggerDock ? createPortal(trigger, triggerDock) : trigger}

        <dialog
          ref={dialogRef}
          id="tc-explorer-filter-sheet"
          aria-modal="true"
          className="tc-filter-sheet-dialog tc-glass-dialog-motion"
          aria-labelledby="tc-explorer-filter-sheet-title"
        >
          <div ref={panelRef} className="relative z-10 tc-filter-sheet-dialog__inner">
            <div className="tc-filter-sheet-dialog__head">
              <h2 id="tc-explorer-filter-sheet-title" className="font-atlas text-lg text-ice m-0">
                {askingHome ? "Find your home base" : "Filters & ranking"}
              </h2>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={close}
                className="btn-ghost !p-2 rounded-lg"
                aria-label={askingHome ? "Close" : "Close filters"}
                title={askingHome ? "Close" : "Close filters"}
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>
            {onScenarioChange && !askingHome ? (
              <ClimateScenarioControl
                scenario={scenario ?? "now"}
                onChange={onScenarioChange}
                projecting={projecting}
              />
            ) : null}
            <FilterBar
              variant="sheet"
              searchInputId={searchInputId}
              filters={filters}
              setFilters={setFilters}
              ranking={ranking}
              setRanking={setRanking}
              onClearAll={onClearAll}
              scenario={scenario}
              onScenarioChange={onScenarioChange}
              lensScope={lensScope}
              rankingMonth={rankingMonth}
              onRankingMonthChange={onRankingMonthChange}
              onSearchSubmit={onSearchSubmit}
              rankingNotice={rankingNotice}
              searchPrompt={searchPrompt}
              searchPromptExtra={searchPromptExtra}
            />
            {footer && !askingHome ? <div className="mt-3 space-y-0">{footer}</div> : null}
            {resultCount != null && !askingHome ? (
              <div
                data-filter-sheet-apply
                className="tc-surface-elevated sticky bottom-[-1.2rem] z-[3] -mx-[1.1rem] -mb-[1.2rem] mt-3 border-t tc-border-warm px-[1.1rem] pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
              >
                <button
                  type="button"
                  onClick={resultCount > 0 && onShowResults ? onShowResults : close}
                  className="btn-primary min-h-[46px] w-full justify-center !text-sm"
                  aria-busy={resultsPending || undefined}
                >
                  <span aria-live="polite" aria-atomic="true">
                    {resultCount === 0
                      ? "No places match. Show the list"
                      : `Show ${resultCount} ${resultCount === 1 ? "place" : "places"}`}
                  </span>
                </button>
              </div>
            ) : null}
          </div>
        </dialog>
      </>
    );
  }),
);

ExplorerFilterSheet.displayName = "ExplorerFilterSheet";
