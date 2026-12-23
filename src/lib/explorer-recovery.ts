/**
 * Shared zero-result recovery actions for the Explorer hero strip and grid empty state.
 */
import { countLiveFinderConstraintSignals } from "./lifestyle-bundles";
import { LIVE_FIT_LIMIT_KEYS, LIVE_FIT_LIMIT_LABELS, LIVE_FIT_PRESET_BY_ID } from "./live-fit";
import {
  applyFilters,
  createEmptyFilterState,
  hasNonSearchExplorerFilters,
  type FilterState,
} from "./scoring";
import type { Place } from "../types";

export type ExplorerRecoveryAction = {
  key: string;
  label: string;
  detail: string;
  onClick: () => void;
  primary?: boolean;
};

type FilterUpdate = (filters: FilterState) => FilterState;

/** One filter whose removal brings places back, and how many. */
export type SingleRemoval = {
  name: string;
  count: number;
  group: "live" | "geography";
  remove: FilterUpdate;
};

/**
 * With nothing left in the list, find the single filter (one must-have, one
 * limit, the country or the climate type) whose removal alone restores the most
 * places. Null when no single removal helps.
 */
export function findBestSingleRemoval(pool: Place[], filters: FilterState): SingleRemoval | null {
  const candidates: Omit<SingleRemoval, "count">[] = [];
  for (const id of filters.fitPresets ?? []) {
    candidates.push({
      name: LIVE_FIT_PRESET_BY_ID[id].label,
      group: "live",
      remove: f => ({ ...f, fitPresets: new Set([...(f.fitPresets ?? [])].filter(other => other !== id)) }),
    });
  }
  for (const key of LIVE_FIT_LIMIT_KEYS) {
    if (filters[key] == null) continue;
    candidates.push({ name: LIVE_FIT_LIMIT_LABELS[key], group: "live", remove: f => ({ ...f, [key]: undefined }) });
  }
  if (filters.countries.size > 0) {
    candidates.push({ name: "the country filter", group: "geography", remove: f => ({ ...f, countries: new Set() }) });
  }
  if (filters.archetypes.size > 0) {
    candidates.push({ name: "the climate type filter", group: "geography", remove: f => ({ ...f, archetypes: new Set() }) });
  }
  if (candidates.length === 0) return null;
  // No candidate touches the search, and searching is the slow part: do it once, not per candidate.
  const found = applyFilters(pool, { ...createEmptyFilterState(), search: filters.search });
  const rest: FilterState = { ...filters, search: "" };
  let best: SingleRemoval | null = null;
  for (const candidate of candidates) {
    const count = applyFilters(found, candidate.remove(rest)).length;
    if (count > (best?.count ?? 0)) best = { ...candidate, count };
  }
  return best;
}

export function buildExplorerRecoveryActions({
  filters,
  searchTerm,
  onClearSearch,
  onRelaxLiveFinder,
  onClearGeography,
  onClearAll,
  bestRemoval = null,
  onRemoveOne,
}: {
  filters: FilterState;
  searchTerm: string;
  onClearSearch: () => void;
  onRelaxLiveFinder: () => void;
  onClearGeography: () => void;
  onClearAll: () => void;
  bestRemoval?: SingleRemoval | null;
  onRemoveOne?: (remove: FilterUpdate) => void;
}): ExplorerRecoveryAction[] {
  const liveSignalCount = countLiveFinderConstraintSignals(filters);
  const geographyCount = filters.countries.size + filters.archetypes.size;
  const hasOtherFilters = hasNonSearchExplorerFilters(filters);
  const searchOnly = searchTerm.length > 0 && !hasOtherFilters;
  const filtersOnly = searchTerm.length === 0 && hasOtherFilters;
  const recoveryActions: ExplorerRecoveryAction[] = [];

  if (bestRemoval && onRemoveOne) {
    recoveryActions.push({
      key: "one",
      label: `Remove ${bestRemoval.name} (brings back ${bestRemoval.count})`,
      detail: "Everything else you set stays.",
      onClick: () => onRemoveOne(bestRemoval.remove),
      primary: true,
    });
  }
  // The single removal already covers a group when nothing else in it would stay set.
  const covered = (group: SingleRemoval["group"], size: number) =>
    recoveryActions[0]?.key === "one" && bestRemoval?.group === group && size === 1;
  const noBest = recoveryActions.length === 0;

  if (searchTerm.length > 0) {
    recoveryActions.push({
      key: "search",
      label: "Clear search",
      detail: `Remove “${searchTerm}” and keep your filters.`,
      onClick: onClearSearch,
      primary: noBest && searchOnly,
    });
  }
  if (liveSignalCount > 0 && !covered("live", liveSignalCount)) {
    recoveryActions.push({
      key: "live",
      label: "Clear must-haves",
      detail: `Remove ${liveSignalCount} must-have${liveSignalCount === 1 ? "" : "s"} or limit${liveSignalCount === 1 ? "" : "s"}. Search, country and climate type stay.`,
      onClick: onRelaxLiveFinder,
      primary: noBest && filtersOnly && geographyCount === 0,
    });
  }
  if (geographyCount > 0 && !covered("geography", Number(filters.countries.size > 0) + Number(filters.archetypes.size > 0))) {
    recoveryActions.push({
      key: "geography",
      label: "Clear country / climate type",
      detail: `Remove ${geographyCount} country or climate-type filter${geographyCount === 1 ? "" : "s"}. Search and must-haves stay.`,
      onClick: onClearGeography,
      primary: noBest && filtersOnly && liveSignalCount === 0,
    });
  }
  recoveryActions.push({
    key: "all",
    label: "Reset the atlas",
    detail: "Clear the search and every filter and show all places.",
    onClick: onClearAll,
    primary: !recoveryActions.some(action => action.primary),
  });
  return recoveryActions;
}

/** Shown with "no matches" while part of the searchable text is still missing (slow or failed download). */
export const SEARCH_TEXT_MISSING = "Some place descriptions have not loaded yet, so this search may be missing places.";
