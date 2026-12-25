import { useMemo } from "react";
import { PLACE_COUNTS, deferredSearchProseVersion } from "../data/places";
import { scrollDetailRootToSection } from "../lib/detail-scroll-spy";
import type { LiveFitPresetId } from "../lib/live-fit";
import { SEARCH_TIER, searchNamesPlace, searchPlaces, searchTierOfRank, suggestPlaceSearches } from "../lib/place-search";
import { applyFilters, type FilterState } from "../lib/scoring";
import { englishFor, likenessPlace, missingCitiesFor, nearestPlaces, PRESET_LABELS, searchWish, type SearchLimits } from "../lib/search-help";
import { fmtTemp, useUnits } from "../lib/units";
import type { Place } from "../types";
import { PD } from "./place-detail/place-detail-nav";

type Pick = { label: string; go: (trigger: HTMLElement) => void };
type Row = { lead: string; picks: Pick[]; main?: boolean };

/** Scroll a profile that is still opening to its climate twins, and move the keyboard there. */
function showClimateTwins(tries = 40): void {
  window.setTimeout(() => {
    const twins = document.getElementById(PD.similar);
    if (!twins) {
      if (tries > 0) showClimateTwins(tries - 1);
      return;
    }
    scrollDetailRootToSection(PD.similar, { behavior: "auto" });
    twins.tabIndex = -1;
    // The opening profile focuses its Close button up to half a second in, now far above the screen.
    window.setTimeout(() => {
      if (document.activeElement?.matches("body, [data-place-detail-close]")) twins.focus({ preventScroll: true });
    }, 700);
  }, 150);
}

const shortName = (place: Place) => place.name.replace(/\s*\(.*\)$/, "");
/** More names than this ("san") are a list to read, not a place to open. */
const MAX_NAMED = 3;
/**
 * The places the query names, best first, among those the other filters let through: names it spells or
 * starts, when there are only a few, or else the one Enter would open ("flagstaff az", a town in a place).
 */
function namedPlaces(pool: readonly Place[], q: string, filters: FilterState, resultCount: number): Place[] {
  if (q.length < 3) return [];
  const found = [...searchPlaces(pool, q).rankByPlace].sort((a, b) => a[1] - b[1]);
  const named = found.filter(([, rank]) => searchTierOfRank(rank) <= SEARCH_TIER.nameStart).map(([place]) => place);
  if (named.length > MAX_NAMED) return [];
  if (named.length > 0) return applyFilters(named, filters);
  const best = applyFilters(found.map(([place]) => place), filters)[0];
  return best && searchNamesPlace(q, best, resultCount === 1) ? [best] : [];
}
const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;

/**
 * The line under the Explorer search: close spellings, the places nearest a city
 * the atlas lacks, and the must-have a wish ("no snow") really asks for. The
 * hidden status line stays mounted so screen readers hear the change.
 */
export default function SearchSuggestions({ query, pool, filters, resultCount, onPick, onOpenPlace, onUseWish, onShowResults, homeBaseSearch = false, className = "" }: {
  query: string;
  pool: readonly Place[];
  /** The filters in force, search included: must-have offers are counted against them. */
  filters: FilterState;
  /** Places left in the list after search and every other filter. */
  resultCount: number;
  onPick: (text: string) => void;
  onOpenPlace: (id: string, trigger: HTMLElement) => void;
  /** Turn these must-haves and limits on and leave only `search` as text. */
  onUseWish: (wish: { presets: LiveFitPresetId[]; limits: SearchLimits; search: string }) => void;
  /** Phones: the list is far below the search box. Scrolls to it. */
  onShowResults?: () => void;
  /** The search is for the reader's home base, which has its own buttons: only fix the spelling here. */
  homeBaseSearch?: boolean;
  className?: string;
}) {
  const q = query.trim();
  const { temp } = useUnits();
  // Experience and chapter text join search after first paint; re-read then.
  const proseVersion = deferredSearchProseVersion();
  const rows = useMemo<Row[]>(() => {
    if (q === "") return [];
    const cities = homeBaseSearch ? [] : missingCitiesFor(q);
    if (cities.length > 0) {
      return cities.map(city => ({
        lead: `${city.name}, ${city.region} isn’t one of our ${PLACE_COUNTS.total} places. Nearest:`,
        picks: nearestPlaces(city).map(({ place, miles }) => ({
          label: `${shortName(place)} · ${miles} mi`,
          go: trigger => onOpenPlace(place.id, trigger),
        })),
      }));
    }

    const like = homeBaseSearch ? null : likenessPlace(q);
    if (like) {
      return [{
        lead: "Each profile lists places with a similar climate, and ones that are drier, warmer or cooler.",
        picks: [{
          label: `See places like ${shortName(like)}`,
          go: trigger => { onOpenPlace(like.id, trigger); showClimateTwins(); },
        }],
      }];
    }

    const wish = homeBaseSearch ? null : searchWish(q);
    if (wish) {
      // Every wish at once if places meet them all, then without the other words, then the first alone.
      const { presets, limits, rest } = wish;
      const offers = presets.length + Object.keys(limits).length === 0 ? [] : [
        { presets, limits, search: rest },
        { presets, limits, search: "" },
        ...(Object.keys(limits).length > 0 ? [{ presets: [], limits, search: "" }] : [{ presets: presets.slice(0, 1), limits, search: "" }]),
      ];
      const offer = offers
        .map(o => ({
          ...o,
          count: applyFilters([...pool], { ...filters, ...o.limits, search: o.search, fitPresets: new Set([...(filters.fitPresets ?? []), ...o.presets]) }).length,
        }))
        .find(o => o.count > 0);
      const names = offer ? [
        offer.limits.minWinterLowC == null ? "" : `Average winter low above ${fmtTemp(offer.limits.minWinterLowC, temp)}`,
        offer.limits.maxSummerHighC == null ? "" : `Average summer high under ${fmtTemp(offer.limits.maxSummerHighC, temp)}`,
        offer.limits.maxHousingPressure == null ? "" : `Housing pressure ${offer.limits.maxHousingPressure} or less`,
        ...offer.presets.map(id => PRESET_LABELS[id]),
      ].filter(Boolean).join(" + ") : "";
      return [{
        lead: offer
          ? resultCount === 0 ? "No profile has all of those words. These places fit by their climate figures:" : "Search only matches words. To go by the climate figures instead:"
          : "Search only matches words.",
        // With no results this is the way on, so it is the button that stands out.
        main: resultCount === 0,
        picks: offer ? [{
          label: `${names}${offer.search ? ` in “${offer.search}”` : ""} · ${places(offer.count)}`,
          go: () => onUseWish(offer),
        }] : [],
      }];
    }

    const english = englishFor(q);
    if (english) {
      return [{ lead: "The profiles are in English.", picks: [{ label: `Search “${english}”`, go: () => onPick(english) }] }];
    }

    const close = searchPlaces(pool, q).mode === "fuzzy";
    if (!close && resultCount > 0) {
      const named = homeBaseSearch ? [] : namedPlaces(pool, q, filters, resultCount);
      return named.length === 0 ? [] : [{
        lead: "",
        main: onShowResults != null,
        picks: named.map(place => ({ label: `Open ${shortName(place)}, ${place.region}`, go: trigger => onOpenPlace(place.id, trigger) })),
      }];
    }
    const names = suggestPlaceSearches(q, pool, 3).map(s => s.text).filter(text => text.toLowerCase() !== q.toLowerCase());
    const lead = close && resultCount > 0
      ? `No exact match for “${q}”. Showing close matches.`
      : names.length > 0 ? `No places match “${q}”.` : "";
    return lead ? [{ lead, picks: names.map(text => ({ label: `Did you mean ${text}?`, go: () => onPick(text) })) }] : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- proseVersion: same query, more search text; the callbacks only run on click
  }, [q, pool, filters, resultCount, proseVersion, temp, homeBaseSearch, onShowResults]);

  // Phones: a named place opens in one tap, so the list button steps back, and goes when it would hold nothing more.
  const opens = rows.length === 1 && rows[0]!.lead === "" ? rows[0]!.picks.length : 0;

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {rows.map(row => [row.lead, ...row.picks.map(p => p.label)].join(" ")).join(" ").trim()}
      </p>
      {rows.length > 0 ? (
        <div role="group" aria-label="Search suggestions" data-search-suggestions className={`flex flex-col gap-2 ${className}`}>
          {rows.map(row => (
            <div key={row.lead || "named"} className="flex flex-wrap items-center gap-2 text-xs text-stone-readable">
              {row.lead ? <span aria-hidden="true">{row.lead}</span> : null}
              {row.picks.map(pick => (
                <button
                  key={pick.label}
                  type="button"
                  className={`${row.main ? "btn-primary" : "btn-ghost"} !text-xs !py-1.5 min-h-11 lg:min-h-9 !whitespace-normal text-left`}
                  onClick={event => pick.go(event.currentTarget)}
                >
                  {pick.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}
      {onShowResults && resultCount > opens ? (
        <button type="button" className={`${opens > 0 ? "btn-ghost" : "btn-primary"} !text-sm min-h-11 w-full justify-center`} onClick={onShowResults}>
          {resultCount === 1 ? "1 place matches. Show it" : `${resultCount} places match. Show them`}
        </button>
      ) : null}
    </>
  );
}
