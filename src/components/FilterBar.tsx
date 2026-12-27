import { memo, useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction, type ReactNode, type SyntheticEvent } from "react";
import { ARCHETYPE_LABELS, type Country, type MicroclimateArchetype, type RiskLevel, type ScenarioId } from "../types";
import {
  applyLifestyleBundle,
  countLiveFinderConstraintSignals,
  isBundleActive,
  LIFESTYLE_BUNDLE_GROUPS,
  LIFESTYLE_BUNDLES,
  type LifestyleBundle,
} from "../lib/lifestyle-bundles";
import { createEmptyFilterState, hasActiveExplorerFilters, type FilterState } from "../lib/scoring";
import { ARCHETYPES } from "../data/archetypes";
import type { RankingProfile } from "../lib/scoring";
import { MOST_COMFORTABLE_LENS_DESCRIPTION, RANKING_OPTIONS, rankingOptionLabel } from "../lib/ranking-options";
import { RANKING_MONTH_NAMES } from "../lib/ranking-calendar";
import {
  LIVE_FIT_GROWABILITY_FLOORS,
  LIVE_FIT_HARDINESS_FLOORS,
  LIVE_FIT_LIMIT_KEYS,
  LIVE_FIT_LIMIT_LABELS,
  LIVE_FIT_LIVED_CEILINGS,
  LIVE_FIT_PRESETS,
  LIVE_FIT_PRESET_BY_ID,
  LIVE_FIT_RISK_CEILINGS,
  LIVE_FIT_SUMMER_CAPS_C,
  LIVE_FIT_WINTER_FLOORS_C,
  liveFitLimits,
  type LiveFitLimitKey,
  type LiveFitLimits,
  type LiveFitPresetId,
} from "../lib/live-fit";
import { scenarioMeta } from "../lib/climate-projection";
import {
  Check,
  Compass,
  Home,
  Search,
  X,
} from "lucide-react";
import { fmtTemp, useProse, useUnits, type UnitState } from "../lib/units";

export { RANKING_OPTIONS } from "../lib/ranking-options";
export { LIFESTYLE_BUNDLES, applyLifestyleBundle, isBundleActive } from "../lib/lifestyle-bundles";

const COUNTRY_LABELS: Record<Country, string> = {
  USA: "U.S.",
  Canada: "Canada",
  Mexico: "Mexico",
};

const COUNTRY_FILTER_LABELS: Record<Country, string> = {
  USA: "United States",
  Canada: "Canada",
  Mexico: "Mexico",
};

function countryFilterActionLabel(country: Country, active: boolean): string {
  return active
    ? `Remove ${COUNTRY_FILTER_LABELS[country]} country filter`
    : `Filter to ${COUNTRY_FILTER_LABELS[country]} places`;
}

function compactList(labels: readonly string[], limit = 3): string {
  if (labels.length <= limit) return labels.join(" + ");
  return `${labels.slice(0, limit).join(" + ")} + ${labels.length - limit} more`;
}

function bundleScopeFull(bundle: LifestyleBundle): string | null {
  const parts: string[] = [];
  if (bundle.countries?.length) {
    parts.push(`Region: ${bundle.countries.map(country => COUNTRY_LABELS[country]).join(" + ")}`);
  }
  if (bundle.archetypes?.length) {
    parts.push(`Terrain: ${bundle.archetypes.map(archetype => ARCHETYPE_LABELS[archetype]).join(" + ")}`);
  }
  return parts.length ? parts.join(" \u00b7 ") : null;
}

function bundleScopeCompact(bundle: LifestyleBundle): string | undefined {
  const parts: string[] = [];
  if (bundle.countries?.length) {
    parts.push(bundle.countries.map(country => COUNTRY_LABELS[country]).join(" + "));
  }
  if (bundle.archetypes?.length) {
    parts.push(compactList(bundle.archetypes.map(archetype => ARCHETYPE_LABELS[archetype])));
  }
  return parts.length ? parts.join(" \u00b7 ") : undefined;
}

/** Short name of one active limit ("Summer <= 79°F"), for the filter chips and the goal summary. */
function limitChipLabel(limits: LiveFitLimits, key: LiveFitLimitKey, temp: UnitState["temp"]): string {
  switch (key) {
    case "maxSummerHighC": return `Summer <= ${fmtTemp(limits[key]!, temp)}`;
    case "minWinterLowC": return `Winter >= ${fmtTemp(limits[key]!, temp)}`;
    case "minGrowability": return `Garden ${limits[key]}+`;
    case "minHardinessZone": return `Zone ${limits[key]}+`;
    case "maxFireRisk": return `Fire <= ${RISK_LABELS[limits[key]!]}`;
    case "maxSmokeRisk": return `Smoke <= ${RISK_LABELS[limits[key]!]}`;
    case "maxOverallRisk": return `Risk <= ${RISK_LABELS[limits[key]!]}`;
    case "maxHousingPressure": return `Housing <= ${limits[key]}`;
    case "maxRemoteness": return `Remoteness <= ${limits[key]}`;
  }
}

const LIMIT_CHIP_TONES: Record<LiveFitLimitKey, string> = {
  maxSummerHighC: "glacier",
  minWinterLowC: "ice",
  minGrowability: "sage",
  minHardinessZone: "sage",
  maxFireRisk: "ember",
  maxSmokeRisk: "ember",
  maxOverallRisk: "ochre",
  maxHousingPressure: "ochre",
  maxRemoteness: "ochre",
};

function bundleAppliedSummaryParts(bundle: LifestyleBundle, temp: UnitState["temp"]): string[] {
  const parts = [
    `Rank: ${rankingOptionLabel(bundle.ranking)}`,
    ...bundle.presets.map(preset => `Fit: ${LIVE_FIT_PRESET_BY_ID[preset]?.shortLabel ?? preset}`),
  ];
  const scope = bundleScopeFull(bundle);
  if (scope) parts.push(scope);
  for (const key of LIVE_FIT_LIMIT_KEYS) {
    if (bundle[key] != null) parts.push(limitChipLabel(bundle, key, temp));
  }
  return parts;
}

function compactRiskLabel(level: RiskLevel): string {
  if (level === "moderate") return "mod.";
  if (level === "very-high") return "very high";
  return level;
}

function bundleAppliedRead(bundle: LifestyleBundle, temp: UnitState["temp"]): {
  full: string;
  rank: string;
  signals: string;
  scope?: string;
} {
  const signalParts = bundle.presets.map(preset => LIVE_FIT_PRESET_BY_ID[preset]?.shortLabel ?? preset);
  if (bundle.maxSummerHighC != null) signalParts.push(`summer <= ${fmtTemp(bundle.maxSummerHighC, temp)}`);
  if (bundle.minWinterLowC != null) signalParts.push(`winter ${fmtTemp(bundle.minWinterLowC, temp)}+`);
  if (bundle.minGrowability != null) signalParts.push(`growability ${bundle.minGrowability}+`);
  if (bundle.maxFireRisk) signalParts.push(`${compactRiskLabel(bundle.maxFireRisk)} fire`);
  if (bundle.maxOverallRisk) signalParts.push(`${compactRiskLabel(bundle.maxOverallRisk)} risk`);

  return {
    full: bundleAppliedSummaryParts(bundle, temp).join(" \u00b7 "),
    rank: rankingOptionLabel(bundle.ranking),
    signals: signalParts.length > 0 ? signalParts.join(" \u00b7 ") : "ranking only",
    scope: bundleScopeCompact(bundle),
  };
}

interface Props {
  searchInputId?: string;
  filters: FilterState;
  setFilters: Dispatch<SetStateAction<FilterState>>;
  ranking: RankingProfile;
  setRanking: (r: RankingProfile) => void;
  /**
   * Full Explorer reset (filters + curated collection + auto live-fit ranking).
   * When omitted, Clear all only empties FilterState — prefer wiring App.clearAllFilters.
   */
  onClearAll?: () => void;
  /** Taller archetype scroller inside the mobile filter dialog. */
  variant?: "dock" | "sheet";
  /**
   * Shown beside "Rank by" after the ranking was switched automatically, with
   * an Undo that puts the previous ranking back.
   */
  rankingNotice?: { message: string; onUndo: () => void } | null;
  /** One-line prompt under the search box (e.g. how to find a home base). */
  searchPrompt?: string | null;
  /** Shown under the search tip while it is open (the "Make X home" buttons). */
  searchPromptExtra?: ReactNode;
  /** Desktop: help for the typed search, under the box so it is on screen wherever the page is scrolled. */
  searchSuggestions?: ReactNode;
  onDismissSearchPrompt?: () => void;
  /** Enter in the search box with a non-empty query: open the first ranked result. */
  onSearchSubmit?: (input: HTMLInputElement) => void;
  /** ArrowDown in the search box: move focus to the first result. Returns true when focus moved. */
  onSearchArrowDown?: () => boolean;
  /** 0–11 month the `best-this-month` ranking reads; names the label ("Best in February"). */
  rankingMonth?: number;
  /** Shows the month selector beside "Rank by" while the month ranking is active. */
  onRankingMonthChange?: (monthIndex: number) => void;
  scenario?: ScenarioId;
  onScenarioChange?: (next: ScenarioId) => void;
  /** A pinned collection or trip that limits the list, shown in the lens receipt. */
  lensScope?: LensScope | null;
}

export interface LensScope {
  kind: "collection" | "trip";
  title: string;
  count: number;
  onClear: () => void;
}

export const FilterBar = memo(function FilterBar({
  searchInputId,
  filters,
  setFilters,
  ranking,
  setRanking,
  onClearAll,
  variant = "dock",
  scenario = "now",
  onScenarioChange,
  lensScope,
  rankingMonth,
  onRankingMonthChange,
  onSearchSubmit,
  onSearchArrowDown,
  rankingNotice,
  searchPrompt,
  searchPromptExtra,
  searchSuggestions,
  onDismissSearchPrompt,
}: Props) {
  const prose = useProse();
  const { temp } = useUnits();
  const searchFieldId = searchInputId ?? "tc-atlas-filter-search";
  const rankingSelectId = `${searchFieldId}-ranking`;
  const fitFinderTitleId = `${searchFieldId}-fit-finder-title`;
  const liveControlBaseId = `${searchFieldId}-live`;
  const searchPlaceholder = variant === "sheet" ? "Search places" : "Search places or regions";
  const rankingLabel = rankingOptionLabel(ranking, rankingMonth);
  const activeBundle = LIFESTYLE_BUNDLES.find(bundle => isBundleActive(bundle, ranking, filters)) ?? null;
  const toggleCountry = useCallback((c: Country) => {
    setFilters(f => {
      const ns = new Set(f.countries);
      if (ns.has(c)) ns.delete(c); else ns.add(c);
      return { ...f, countries: ns };
    });
  }, [setFilters]);
  const toggleArchetype = useCallback((a: MicroclimateArchetype) => {
    setFilters(f => {
      const ns = new Set(f.archetypes);
      if (ns.has(a)) ns.delete(a); else ns.add(a);
      return { ...f, archetypes: ns };
    });
  }, [setFilters]);
  const toggleFitPreset = useCallback((id: LiveFitPresetId) => {
    setFilters(f => {
      const ns = new Set(f.fitPresets ?? []);
      if (ns.has(id)) ns.delete(id); else ns.add(id);
      return { ...f, fitPresets: ns };
    });
  }, [setFilters]);
  const setLimit = useCallback((limit: LiveFitLimits) => {
    setFilters(f => ({ ...f, ...limit }));
  }, [setFilters]);
  const applyBundle = useCallback((bundle: LifestyleBundle) => {
    applyLifestyleBundle(bundle, setRanking, setFilters);
  }, [setFilters, setRanking]);

  const hasAny = hasActiveExplorerFilters(filters);
  const liveSignalCount = countLiveFinderConstraintSignals(filters);
  const countryCount = filters.countries.size;
  const archetypeCount = filters.archetypes.size;
  const [liveOpen, setLiveOpen] = useState(liveSignalCount > 0);
  const [countryOpen, setCountryOpen] = useState(countryCount > 0);
  const [archetypeOpen, setArchetypeOpen] = useState(archetypeCount > 0);
  const [fitOpen, setFitOpen] = useState(Boolean(activeBundle));
  // Auto-open when a group gains active filters; never force-lock open so users
  // can still collapse a busy dock to reclaim vertical room.
  useEffect(() => {
    if (liveSignalCount > 0) setLiveOpen(true);
  }, [liveSignalCount]);
  useEffect(() => {
    if (countryCount > 0) setCountryOpen(true);
  }, [countryCount]);
  useEffect(() => {
    if (archetypeCount > 0) setArchetypeOpen(true);
  }, [archetypeCount]);
  useEffect(() => {
    if (activeBundle) setFitOpen(true);
  }, [activeBundle]);
  const onDetailsToggle = useCallback((setter: Dispatch<SetStateAction<boolean>>) => {
    return (event: SyntheticEvent<HTMLDetailsElement>) => {
      setter(event.currentTarget.open);
    };
  }, []);
  const clearAll = useCallback(() => {
    if (onClearAll) {
      onClearAll();
      return;
    }
    setFilters(createEmptyFilterState());
  }, [onClearAll, setFilters]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const hasSearch = (filters.search ?? "").length > 0;
  /** The phone sheet's "Find your home base" step: the search box and its choices, nothing else. */
  const askingHome = variant === "sheet" && Boolean(searchPrompt);
  const clearSearch = useCallback(() => {
    setFilters(f => ({ ...f, search: "" }));
    searchInputRef.current?.focus();
  }, [setFilters]);
  const clearArchetypesLabel =
    filters.archetypes.size === 1
      ? "Clear 1 climate type filter"
      : `Clear ${filters.archetypes.size} climate type filters`;

  return (
    <div className="panel contour-bg atlas-filter-dock p-3 space-y-3">
      <label
        htmlFor={searchFieldId}
        className="tc-filter-search-field flex items-center gap-2.5 px-3 py-2.5 rounded-xl tc-surface-elevated border tc-border-warm focus-within:border-[var(--tc-focus-ring)] focus-within:ring-1 focus-within:ring-[var(--tc-focus-ring)] transition-[border-color,box-shadow] min-h-[2.75rem]"
      >
        <Search className="w-4 h-4 text-stone shrink-0" aria-hidden />
        <input
          id={searchFieldId}
          ref={searchInputRef}
          value={filters.search ?? ""}
          onChange={e => setFilters(f => ({ ...f, search: e.target.value }))}
          onKeyDown={event => {
            // Enter opens the top result; ArrowDown steps into the result list.
            // Both skip IME composition so a candidate pick is not hijacked.
            if (!event.nativeEvent.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
              if (event.key === "Enter" && askingHome) {
                // Enter goes on to the choices; it must not open a profile from the middle of this step.
                event.preventDefault();
                if (!event.repeat) focusHomePicks(event.currentTarget);
                return;
              }
              if (event.key === "Enter" && onSearchSubmit && event.currentTarget.value.trim().length > 0) {
                event.preventDefault();
                onSearchSubmit(event.currentTarget);
                return;
              }
              if (event.key === "ArrowDown" && onSearchArrowDown) {
                if (onSearchArrowDown()) event.preventDefault();
                return;
              }
            }
            if (event.key !== "Escape" || event.currentTarget.value.length === 0) return;
            event.preventDefault();
            event.stopPropagation();
            clearSearch();
          }}
          placeholder={askingHome ? "Your town, city or state" : searchPlaceholder}
          aria-label={askingHome ? "Your town, city or state" : "Search places by name, region, climate type or Köppen code"}
          enterKeyHint={onSearchSubmit ? "go" : "search"}
          aria-describedby={
            [searchPrompt ? `${searchFieldId}-prompt` : null, onSearchSubmit && !askingHome ? `${searchFieldId}-keys` : null]
              .filter(Boolean)
              .join(" ") || undefined
          }
          autoComplete="off"
          className="bg-transparent text-[15px] text-ice placeholder:text-stone/65 outline-none flex-1 min-w-0"
        />
        {/* In-field × clears the search text only (the universal convention), not
            every filter — clearing all lives in the lens receipt below. Shown
            only when there is a query to clear, and returns focus to the input. */}
        {hasSearch && (
          <button
            type="button"
            onClick={clearSearch}
            aria-label="Clear search"
            className="text-stone hover:text-ice flex items-center justify-center min-w-9 min-h-9 sm:min-w-9 sm:min-h-9 [@media(pointer:coarse)]:min-w-11 [@media(pointer:coarse)]:min-h-11 rounded-lg hover:bg-[rgba(94,196,220,0.1)] -mr-1"
            title="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </label>
      {searchPrompt ? (
        <p
          id={`${searchFieldId}-prompt`}
          role="status"
          data-search-prompt
          className="panel-thin !mt-2 flex items-center gap-2 px-3 py-2 text-xs leading-snug text-frost"
        >
          <Home className="h-3.5 w-3.5 shrink-0 text-stone" aria-hidden />
          <span className="min-w-0 flex-1">{searchPrompt}</span>
          {onDismissSearchPrompt ? (
            <button
              type="button"
              onClick={onDismissSearchPrompt}
              aria-label="Dismiss the home base tip"
              title="Dismiss"
              className="-my-1 -mr-1.5 flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg text-stone hover:text-ice [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          ) : null}
        </p>
      ) : null}
      {searchPrompt ? searchPromptExtra : null}
      {askingHome ? null : <>
      {searchSuggestions}
      {onSearchSubmit ? (
        <p id={`${searchFieldId}-keys`} className="sr-only">
          Press Enter to open the place you named, or to go to the list{onSearchArrowDown ? ", or the Down arrow to move to the first result" : ""}.
        </p>
      ) : null}

      <LensReceipt
        rankingLabel={rankingLabel}
        filters={filters}
        temp={temp}
        activeBundle={activeBundle}
        hasAny={hasAny}
        onClearAll={clearAll}
        setFilters={setFilters}
        ranking={ranking}
        scenario={scenario}
        onScenarioChange={onScenarioChange}
        hideClearAll={variant === "sheet"}
        lensScope={lensScope}
      />

      {variant === "sheet" ? (
        <div className="tc-filter-sheet-rank-bar">
          <RankByControl
            rankingSelectId={rankingSelectId}
            ranking={ranking}
            rankingLabel={rankingLabel}
            setRanking={setRanking}
            rankingMonth={rankingMonth}
            onRankingMonthChange={onRankingMonthChange}
          />
          {hasAny ? (
            <button
              type="button"
              className="lens-receipt__clear"
              onClick={clearAll}
              aria-label="Clear all filters"
              title="Clear all filters"
            >
              Clear all
            </button>
          ) : null}
        </div>
      ) : (
        <RankByControl
          rankingSelectId={rankingSelectId}
          ranking={ranking}
          rankingLabel={rankingLabel}
          setRanking={setRanking}
          rankingMonth={rankingMonth}
          onRankingMonthChange={onRankingMonthChange}
        />
      )}

      {rankingNotice ? (
        <p
          role="status"
          data-ranking-notice
          className="panel-thin flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-xs leading-snug text-frost"
        >
          <span className="min-w-0 flex-1 basis-40">{rankingNotice.message}</span>
          <button
            type="button"
            onClick={rankingNotice.onUndo}
            className="btn-ghost shrink-0 !px-2.5 !py-1 !text-xs [@media(pointer:coarse)]:min-h-11"
            aria-label="Undo the ranking switch"
          >
            Undo
          </button>
        </p>
      ) : null}

      <details
        className="tc-filter-sheet-details"
        open={fitOpen}
        onToggle={onDetailsToggle(setFitOpen)}
      >
        <summary className="tc-filter-sheet-details__summary">
          Goals{activeBundle ? ` · ${activeBundle.label}` : ""}
        </summary>
        <FitFinderPanel
          searchFieldId={searchFieldId}
          fitFinderTitleId={fitFinderTitleId}
          ranking={ranking}
          filters={filters}
          activeBundle={activeBundle}
          temp={temp}
          applyBundle={applyBundle}
        />
      </details>

      <details
        className="tc-filter-sheet-details"
        open={liveOpen}
        onToggle={onDetailsToggle(setLiveOpen)}
      >
        <summary className="tc-filter-sheet-details__summary">
          Must-haves{liveSignalCount > 0 ? ` · ${liveSignalCount} set` : ""}
        </summary>
        <LiveFinderPanel
          filters={filters}
          temp={temp}
          liveControlBaseId={liveControlBaseId}
          setFilters={setFilters}
          toggleFitPreset={toggleFitPreset}
          setLimit={setLimit}
        />
      </details>

      <details
        className="tc-filter-sheet-details"
        open={countryOpen}
        onToggle={onDetailsToggle(setCountryOpen)}
      >
        <summary className="tc-filter-sheet-details__summary">
          Country{countryCount > 0 ? ` · ${countryCount}` : ""}
        </summary>
        <div className="flex flex-wrap gap-1.5">
          {(["USA", "Mexico", "Canada"] as Country[]).map(c => {
            const isActive = filters.countries.has(c);
            const actionLabel = countryFilterActionLabel(c, isActive);
            return (
              <button
                key={c}
                type="button"
                onClick={() => toggleCountry(c)}
                className="chip chip-btn"
                data-tone={isActive ? "ochre" : undefined}
                data-active={isActive}
                aria-pressed={isActive}
                aria-label={actionLabel}
                title={actionLabel}
              >
                {isActive ? <Check className="w-3 h-3 -ml-0.5 mr-0.5" aria-hidden /> : null}
                {c}
              </button>
            );
          })}
        </div>
      </details>

      <details
        className="tc-filter-sheet-details"
        open={archetypeOpen}
        onToggle={onDetailsToggle(setArchetypeOpen)}
      >
        <summary className="tc-filter-sheet-details__summary">
          <span>Climate type{archetypeCount > 0 ? ` · ${archetypeCount}` : ""}</span>
          {archetypeCount > 0 ? (
            <button
              type="button"
              onClick={event => {
                event.preventDefault();
                event.stopPropagation();
                setFilters(f => ({ ...f, archetypes: new Set() }));
              }}
              className="tc-filter-sheet-details__clear"
              aria-label={clearArchetypesLabel}
              title={clearArchetypesLabel}
            >
              clear · {archetypeCount}
            </button>
          ) : null}
        </summary>
        <div
          className={`flex flex-wrap gap-1.5 overflow-y-auto pr-1 no-scrollbar ${
            variant === "sheet" ? "max-h-[min(52dvh,22rem)]" : "max-h-56"
          }`}
        >
          {ARCHETYPES.map(a => {
            const isActive = filters.archetypes.has(a.id);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => toggleArchetype(a.id)}
                className="chip chip-btn"
                data-tone={isActive ? a.tone : undefined}
                data-active={isActive}
                aria-pressed={isActive}
                title={prose(a.blurb)}
              >
                {isActive ? <Check className="w-3 h-3 -ml-0.5 mr-0.5" aria-hidden /> : null}
                {a.label}
              </button>
            );
          })}
        </div>
      </details>
      </>}
    </div>
  );
});

/** Move to the first choice for the typed place, waiting a moment for it when Enter came first. */
function focusHomePicks(input: HTMLInputElement) {
  const query = input.value;
  let tries = 0;
  const look = () => {
    // Typing on, or leaving the box, takes the request back.
    if (input.value !== query || document.activeElement !== input) return;
    const picks = document.querySelector<HTMLElement>("[data-home-picks]");
    if (picks?.dataset.homePicks === query) picks.querySelector("button")?.focus();
    else if (tries++ < 40) window.setTimeout(look, 50);
  };
  look();
}

function RankByControl({
  rankingSelectId,
  ranking,
  rankingLabel,
  setRanking,
  rankingMonth,
  onRankingMonthChange,
}: {
  rankingSelectId: string;
  ranking: RankingProfile;
  rankingLabel: string;
  setRanking: (r: RankingProfile) => void;
  rankingMonth?: number;
  onRankingMonthChange?: (monthIndex: number) => void;
}) {
  const monthSelectId = `${rankingSelectId}-month`;
  const showMonth = ranking === "best-this-month" && rankingMonth != null && onRankingMonthChange != null;
  return (
    <div className="rank-menu">
      <label htmlFor={rankingSelectId} className="rank-menu__field">
        <span className="rank-menu__label">Rank by</span>
        <span className="rank-menu__select-wrap">
          <select
            id={rankingSelectId}
            value={ranking}
            onChange={event => setRanking(event.currentTarget.value as RankingProfile)}
            className="rank-menu__select"
            aria-describedby={`${rankingSelectId}-hint`}
          >
            {RANKING_OPTIONS.map(opt => (
              <option key={opt.id} value={opt.id}>{rankingOptionLabel(opt.id, rankingMonth)}</option>
            ))}
          </select>
        </span>
      </label>
      {showMonth ? (
        <label htmlFor={monthSelectId} className="rank-menu__field" data-rank-month>
          <span className="rank-menu__label">Month</span>
          <span className="rank-menu__select-wrap">
            <select
              id={monthSelectId}
              value={rankingMonth}
              onChange={event => onRankingMonthChange(Number(event.currentTarget.value))}
              className="rank-menu__select"
              aria-label="Month to rank by"
              title="Rank by typical weather in this month (climate normals, not a forecast)"
            >
              {RANKING_MONTH_NAMES.map((name, index) => (
                <option key={name} value={index}>{name}</option>
              ))}
            </select>
          </span>
        </label>
      ) : null}
      <p id={`${rankingSelectId}-hint`} className="rank-menu__hint">
        The list and map are ordered by {rankingLabel}.
      </p>
    </div>
  );
}

function FitFinderPanel({
  searchFieldId,
  fitFinderTitleId,
  ranking,
  filters,
  activeBundle,
  temp,
  applyBundle,
}: {
  searchFieldId: string;
  fitFinderTitleId: string;
  ranking: RankingProfile;
  filters: FilterState;
  activeBundle: LifestyleBundle | null;
  temp: UnitState["temp"];
  applyBundle: (bundle: LifestyleBundle) => void;
}) {
  return (
    <section className="fit-finder-panel" aria-labelledby={fitFinderTitleId}>
      <div className="fit-finder-panel__head">
        <div>
          <div id={fitFinderTitleId} className="fit-finder-panel__eyebrow">Start from a goal</div>
          <p className="fit-finder-panel__intro">
            Pick what you want from a climate. Each goal sets a ranking and a few must-haves, which you can then adjust.
          </p>
        </div>
        {activeBundle ? (
          <span className="fit-finder-panel__active" data-tone={activeBundle.tone}>
            {activeBundle.cue}
          </span>
        ) : null}
      </div>
      <div className="fit-finder-panel__grid" aria-label="Goals">
        {LIFESTYLE_BUNDLE_GROUPS.map(group => {
          const groupBundles = LIFESTYLE_BUNDLES.filter(bundle => bundle.group === group.id);
          if (groupBundles.length === 0) return null;
          const groupTitleId = `${searchFieldId}-fit-group-${group.id}`;
          return (
            <div key={group.id} className="fit-finder-panel__lane" role="group" aria-labelledby={groupTitleId}>
              <div className="fit-finder-panel__lane-head">
                <span id={groupTitleId} className="fit-finder-panel__lane-title">{group.label}</span>
                <span className="fit-finder-panel__lane-cue">{group.cue}</span>
              </div>
              <div className="fit-finder-panel__lane-grid">
                {groupBundles.map(bundle => {
                  const isActive = isBundleActive(bundle, ranking, filters);
                  const descId = `${searchFieldId}-fit-${bundle.id}-desc`;
                  const appliesId = `${searchFieldId}-fit-${bundle.id}-applies`;
                  const appliedRead = bundleAppliedRead(bundle, temp);
                  const actionLabel = isActive
                    ? `${bundle.label} goal is applied`
                    : `Apply the ${bundle.label} goal`;
                  return (
                    <button
                      key={bundle.id}
                      type="button"
                      className="fit-finder-panel__path"
                      data-tone={bundle.tone}
                      data-active={isActive}
                      aria-pressed={isActive}
                      aria-label={actionLabel}
                      aria-describedby={`${descId} ${appliesId}`}
                      title={actionLabel}
                      onClick={() => applyBundle(bundle)}
                    >
                      <span className="fit-finder-panel__path-top">
                        <span className="fit-finder-panel__path-label">{bundle.label}</span>
                        {isActive ? <Check className="fit-finder-panel__check" aria-hidden /> : null}
                      </span>
                      <span className="fit-finder-panel__cue">{bundle.cue}</span>
                      <span id={descId} className="fit-finder-panel__desc">{bundle.description}</span>
                      <span
                        id={appliesId}
                        className="fit-finder-panel__applies"
                        aria-label={`${bundle.label} sets: ${appliedRead.full}`}
                        title={appliedRead.full}
                      >
                        <span className="fit-finder-panel__applies-row">
                          <span className="fit-finder-panel__applies-kicker">Rank</span>
                          <span className="fit-finder-panel__applies-copy">{appliedRead.rank}</span>
                        </span>
                        <span className="fit-finder-panel__applies-row">
                          <span className="fit-finder-panel__applies-kicker">Filters</span>
                          <span className="fit-finder-panel__applies-copy">{appliedRead.signals}</span>
                        </span>
                        {appliedRead.scope ? (
                          <span className="fit-finder-panel__applies-row">
                            <span className="fit-finder-panel__applies-kicker">Scope</span>
                            <span className="fit-finder-panel__applies-copy">{appliedRead.scope}</span>
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function LiveFinderPanel({
  filters,
  temp,
  liveControlBaseId,
  setFilters,
  toggleFitPreset,
  setLimit,
}: {
  filters: FilterState;
  temp: UnitState["temp"];
  liveControlBaseId: string;
  setFilters: Dispatch<SetStateAction<FilterState>>;
  toggleFitPreset: (id: LiveFitPresetId) => void;
  setLimit: (limit: LiveFitLimits) => void;
}) {
  const prose = useProse();
  return (
    <div className="tc-accent-panel p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs text-stone-readable">Turn on what you need</div>
          <div className="text-[11px] text-stone-readable leading-snug">Keep only places that meet every item you turn on. Cards then show a live-here fit score.</div>
        </div>
        {(filters.fitPresets?.size ?? 0) > 0 ? (
          <button
            type="button"
            onClick={() => setFilters(f => ({ ...f, fitPresets: new Set() }))}
            className="text-stone hover:text-ice normal-case text-[11px] tracking-normal shrink-0"
            aria-label="Clear the must-have chips"
            title="Clear the must-have chips (limits below stay)"
          >
            Clear chips
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {LIVE_FIT_PRESETS.map(preset => {
          const isActive = filters.fitPresets?.has(preset.id) ?? false;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => toggleFitPreset(preset.id)}
              className="chip chip-btn"
              data-tone={isActive ? "glacier" : undefined}
              data-active={isActive}
              aria-pressed={isActive}
              title={prose(preset.description)}
            >
              {isActive ? <Check className="w-3 h-3 -ml-0.5 mr-0.5" aria-hidden /> : null}
              {preset.label}
            </button>
          );
        })}
      </div>
      <div className="live-filter-controls">
        <LimitSelect
          id={`${liveControlBaseId}-summer-cap`}
          label={LIVE_FIT_LIMIT_LABELS.maxSummerHighC}
          hint="June–August average."
          value={filters.maxSummerHighC}
          values={LIVE_FIT_SUMMER_CAPS_C}
          optionLabel={value => `<= ${fmtTemp(value, temp)}`}
          onPick={maxSummerHighC => setLimit({ maxSummerHighC })}
        />
        <LimitSelect
          id={`${liveControlBaseId}-winter-floor`}
          label={LIVE_FIT_LIMIT_LABELS.minWinterLowC}
          hint="December–February average."
          value={filters.minWinterLowC}
          values={LIVE_FIT_WINTER_FLOORS_C}
          optionLabel={value => `>= ${fmtTemp(value, temp)}`}
          onPick={minWinterLowC => setLimit({ minWinterLowC })}
        />
        <LimitSelect
          id={`${liveControlBaseId}-garden-floor`}
          label={LIVE_FIT_LIMIT_LABELS.minGrowability}
          hint="0–100, higher is easier to garden."
          value={filters.minGrowability}
          values={LIVE_FIT_GROWABILITY_FLOORS}
          optionLabel={value => `${value}+`}
          onPick={minGrowability => setLimit({ minGrowability })}
        />
        <LimitSelect
          id={`${liveControlBaseId}-zone-floor`}
          label={LIVE_FIT_LIMIT_LABELS.minHardinessZone}
          hint="Coldest zone you accept, as mapped today. Canada uses its own scale. No zone: left out."
          value={filters.minHardinessZone}
          values={LIVE_FIT_HARDINESS_FLOORS}
          optionLabel={value => `${value} or warmer`}
          onPick={minHardinessZone => setLimit({ minHardinessZone })}
        />
        <LimitSelect
          id={`${liveControlBaseId}-fire-ceiling`}
          label={LIVE_FIT_LIMIT_LABELS.maxFireRisk}
          value={filters.maxFireRisk}
          values={LIVE_FIT_RISK_CEILINGS}
          optionLabel={value => RISK_LABELS[value]}
          onPick={maxFireRisk => setLimit({ maxFireRisk })}
        />
        <LimitSelect
          id={`${liveControlBaseId}-smoke-ceiling`}
          label={LIVE_FIT_LIMIT_LABELS.maxSmokeRisk}
          value={filters.maxSmokeRisk}
          values={LIVE_FIT_RISK_CEILINGS}
          optionLabel={value => RISK_LABELS[value]}
          onPick={maxSmokeRisk => setLimit({ maxSmokeRisk })}
        />
        <LimitSelect
          id={`${liveControlBaseId}-risk-ceiling`}
          label={LIVE_FIT_LIMIT_LABELS.maxOverallRisk}
          hint={overallRiskHint(filters.maxOverallRisk)}
          value={filters.maxOverallRisk}
          values={LIVE_FIT_RISK_CEILINGS}
          optionLabel={value => RISK_LABELS[value]}
          onPick={maxOverallRisk => setLimit({ maxOverallRisk })}
        />
        <LimitSelect
          id={`${liveControlBaseId}-housing-ceiling`}
          label={LIVE_FIT_LIMIT_LABELS.maxHousingPressure}
          hint="0–100, lower is easier. Most US figures use census data; the rest are our estimates. No figure: left out."
          value={filters.maxHousingPressure}
          values={LIVE_FIT_LIVED_CEILINGS}
          optionLabel={value => `${value} or less`}
          onPick={maxHousingPressure => setLimit({ maxHousingPressure })}
        />
        <LimitSelect
          id={`${liveControlBaseId}-remoteness-ceiling`}
          label={LIVE_FIT_LIMIT_LABELS.maxRemoteness}
          hint="0–100, lower is nearer to a hospital, airport and shops. Our estimate. No figure: left out."
          value={filters.maxRemoteness}
          values={LIVE_FIT_LIVED_CEILINGS}
          optionLabel={value => `${value} or less`}
          onPick={maxRemoteness => setLimit({ maxRemoteness })}
        />
      </div>
    </div>
  );
}

function clearLiveFinderConstraints(f: FilterState): FilterState {
  return {
    ...f,
    fitPresets: new Set(),
    ...liveFitLimits(),
  };
}

/** What the overall-risk ceiling checks; the rule matches withinOverallRisk in live-fit.ts. */
function overallRiskHint(level: RiskLevel | undefined): string {
  if (!level) return "Average of nine hazards, with a cap on the worst one.";
  return level === "elevated"
    ? "No single hazard rated very high."
    : "Average of nine hazards, and none rated high.";
}

function LensReceipt({
  rankingLabel,
  filters,
  temp,
  activeBundle,
  hasAny,
  onClearAll,
  setFilters,
  ranking,
  scenario = "now",
  onScenarioChange,
  hideClearAll = false,
  lensScope = null,
}: {
  rankingLabel: string;
  filters: FilterState;
  temp: UnitState["temp"];
  activeBundle: LifestyleBundle | null;
  hasAny: boolean;
  onClearAll: () => void;
  setFilters: Dispatch<SetStateAction<FilterState>>;
  ranking: RankingProfile;
  scenario?: ScenarioId;
  onScenarioChange?: (next: ScenarioId) => void;
  hideClearAll?: boolean;
  lensScope?: LensScope | null;
}) {
  const liveSignalCount = countLiveFinderConstraintSignals(filters);
  const chips: { key: string; label: string; tone?: string; onDismiss?: () => void }[] = [];
  const search = filters.search?.trim();
  const sortedByLiveFit = ranking === "live-fit";

  if (activeBundle) {
    chips.push({
      key: "bundle",
      label: activeBundle.label,
      tone: activeBundle.tone,
      onDismiss: () => setFilters(f => clearLiveFinderConstraints(f)),
    });
  }
  if (search) {
    chips.push({
      key: "search",
      label: `Search: ${search}`,
      tone: "glacier",
      onDismiss: () => setFilters(f => ({ ...f, search: "" })),
    });
  }
  if (filters.countries.size > 0) {
    chips.push({
      key: "countries",
      label: [...filters.countries].join(", "),
      tone: "ochre",
      onDismiss: () => setFilters(f => ({ ...f, countries: new Set() })),
    });
  }
  if (filters.archetypes.size > 0) {
    chips.push({
      key: "archetypes",
      label: `${filters.archetypes.size} climate type${filters.archetypes.size === 1 ? "" : "s"}`,
      tone: "ice",
      onDismiss: () => setFilters(f => ({ ...f, archetypes: new Set() })),
    });
  }
  for (const id of filters.fitPresets ?? []) {
    chips.push({
      key: `preset-${id}`,
      label: LIVE_FIT_PRESET_BY_ID[id]?.label ?? id,
      tone: "sage",
      onDismiss: () => setFilters(f => ({ ...f, fitPresets: new Set([...(f.fitPresets ?? [])].filter(preset => preset !== id)) })),
    });
  }
  for (const key of LIVE_FIT_LIMIT_KEYS) {
    if (filters[key] == null) continue;
    chips.push({
      key,
      label: limitChipLabel(filters, key, temp),
      tone: LIMIT_CHIP_TONES[key],
      onDismiss: () => setFilters(f => ({ ...f, [key]: undefined })),
    });
  }
  if (scenario !== "now" && onScenarioChange) {
    chips.push({
      key: "scenario",
      label: scenarioMeta(scenario).short,
      tone: "aurora",
      onDismiss: () => onScenarioChange("now"),
    });
  }

  if (lensScope) {
    chips.unshift({
      key: "scope",
      label: lensScope.title,
      tone: "ochre",
      onDismiss: lensScope.onClear,
    });
  }

  const scopeLine = lensScope
    ? `Showing only the ${lensScope.title} ${lensScope.kind} (${lensScope.count} place${lensScope.count === 1 ? "" : "s"}).`
    : null;
  const lensLine = scopeLine
    ? scopeLine
    : activeBundle
    ? activeBundle.description
    : scenario !== "now"
      ? `${scenarioMeta(scenario).label}: ranks and card figures use projected climate, not recent normals.`
      : liveSignalCount > 0
      ? sortedByLiveFit
        ? `${liveSignalCount} must-have${liveSignalCount === 1 ? "" : "s"} set. Sorted by live-here fit.`
        : `${liveSignalCount} must-have${liveSignalCount === 1 ? "" : "s"} set. Rank by Live-here fit to sort by how well each place meets them.`
      : filters.search?.trim()
        ? "Search results, best match first."
      : hasAny
        ? "Filtered list, in the order of the ranking above."
        : ranking === "most-comfortable"
          ? MOST_COMFORTABLE_LENS_DESCRIPTION
          : "All places, no filters.";

  return (
    <section className="lens-receipt" aria-label="Current ranking and filters">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {`${rankingLabel}. ${lensLine}`}
      </div>
      <div className="lens-receipt__head">
        <span className="lens-receipt__icon" aria-hidden>
          <Compass className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <div className="lens-receipt__eyebrow">Ranked by</div>
          <div className="lens-receipt__title">{rankingLabel}</div>
        </div>
        {hasAny && !hideClearAll ? (
          <button
            type="button"
            className="lens-receipt__clear"
            onClick={onClearAll}
            aria-label="Clear all filters"
            title="Clear all filters"
          >
            Clear all
          </button>
        ) : null}
      </div>
      <p className="lens-receipt__line">{lensLine}</p>
      <div className="lens-receipt__chips" aria-label="Active filters">
        {chips.length > 0 ? (
          chips.slice(0, 7).map(chip => {
            const removeLabel = `Remove filter: ${chip.label}`;
            return chip.onDismiss ? (
              <button
                key={chip.key}
                type="button"
                className="lens-receipt__chip lens-receipt__chip--dismiss"
                data-tone={chip.tone}
                onClick={chip.onDismiss}
                aria-label={removeLabel}
                title={removeLabel}
              >
                <span className="truncate">{chip.label}</span>
                <X className="w-3 h-3 shrink-0 opacity-70" aria-hidden />
              </button>
            ) : (
              <span key={chip.key} className="lens-receipt__chip" data-tone={chip.tone}>
                {chip.label}
              </span>
            );
          })
        ) : (
          <span className="lens-receipt__chip" data-tone="glacier">
            No filters
          </span>
        )}
        {chips.length > 7 ? (
          <span
            className="lens-receipt__chip lens-receipt__chip--overflow"
            data-tone="glacier"
            title={chips.slice(7).map(chip => chip.label).join(", ")}
          >
            +{chips.length - 7} more
          </span>
        ) : null}
      </div>
    </section>
  );
}

function LimitSelect<T extends string | number>({
  id,
  label,
  hint,
  value,
  values,
  optionLabel,
  onPick,
}: {
  id: string;
  label: string;
  hint?: string;
  value: T | undefined;
  values: readonly T[];
  optionLabel: (value: T) => string;
  onPick: (value: T | undefined) => void;
}) {
  return (
    <label htmlFor={id} className="live-select-row content-start">
      <span className="live-select-row__label">{label}</span>
      <span className="live-select-row__select-wrap">
        <select
          id={id}
          value={value ?? ""}
          aria-label={label}
          aria-describedby={hint ? `${id}-hint` : undefined}
          title={hint ? `${label}. ${hint}` : label}
          onChange={event => {
            const next = event.currentTarget.value;
            onPick(values.find(option => String(option) === next));
          }}
          className="live-select-row__select"
        >
          <option value="">Any</option>
          {values.map(option => (
            <option key={option} value={option}>{optionLabel(option)}</option>
          ))}
        </select>
      </span>
      {hint ? <span id={`${id}-hint`} className="text-[10px] leading-snug text-stone-readable">{hint}</span> : null}
    </label>
  );
}

const RISK_LABELS: Record<RiskLevel, string> = {
  "very-low": "Very low",
  low: "Low",
  moderate: "Moderate",
  elevated: "Elevated",
  high: "High",
  "very-high": "Very high",
};
