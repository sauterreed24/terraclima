import { useMemo } from "react";
import { PLACE_COUNTS, deferredSearchProseVersion } from "../data/places";
import { scrollDetailRootToSection } from "../lib/detail-scroll-spy";
import type { LiveFitPresetId } from "../lib/live-fit";
import { searchPlaces, suggestPlaceSearches } from "../lib/place-search";
import { applyFilters, type FilterState } from "../lib/scoring";
import { englishFor, likenessPlace, missingCitiesFor, nearestPlaces, PRESET_LABELS, searchWish, type SearchLimits } from "../lib/search-help";
import { fmtTemp, useUnits } from "../lib/units";
import type { Place } from "../types";
import { PD } from "./place-detail/place-detail-nav";

type Pick = { label: string; go: (trigger: HTMLElement) => void };
type Row = { lead: string; picks: Pick[] };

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
const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;

/**
 * The line under the Explorer search: close spellings, the places nearest a city
 * the atlas lacks, and the must-have a wish ("no snow") really asks for. The
 * hidden status line stays mounted so screen readers hear the change.
 */
export default function SearchSuggestions({ query, pool, filters, resultCount, onPick, onOpenPlace, onUseWish, onShowResults, className = "" }: {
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
  className?: string;
}) {
  const q = query.trim();
  const { temp } = useUnits();
  // Experience and chapter text join search after first paint; re-read then.
  const proseVersion = deferredSearchProseVersion();
  const rows = useMemo<Row[]>(() => {
    if (q === "") return [];
    const cities = missingCitiesFor(q);
    if (cities.length > 0) {
      return cities.map(city => ({
        lead: `${city.name}, ${city.region} isn’t one of our ${PLACE_COUNTS.total} places. Nearest:`,
        picks: nearestPlaces(city).map(({ place, miles }) => ({
          label: `${shortName(place)} · ${miles} mi`,
          go: trigger => onOpenPlace(place.id, trigger),
        })),
      }));
    }

    const like = likenessPlace(q);
    if (like) {
      return [{
        lead: "Each profile lists places with a similar climate, and ones that are drier, warmer or cooler.",
        picks: [{
          label: `See places like ${shortName(like)}`,
          go: trigger => { onOpenPlace(like.id, trigger); showClimateTwins(); },
        }],
      }];
    }

    const wish = searchWish(q);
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
        lead: `Search only matches words.${offer ? " To go by the figures instead:" : ""}`,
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
    if (!close && resultCount > 0) return [];
    const names = suggestPlaceSearches(q, pool, 3).map(s => s.text).filter(text => text.toLowerCase() !== q.toLowerCase());
    const lead = close && resultCount > 0
      ? `No exact match for “${q}”. Showing close matches.`
      : names.length > 0 ? `No places match “${q}”.` : "";
    return lead ? [{ lead, picks: names.map(text => ({ label: `Did you mean ${text}?`, go: () => onPick(text) })) }] : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- proseVersion: same query, more search text; the callbacks only run on click
  }, [q, pool, filters, resultCount, proseVersion, temp]);

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {rows.map(row => [row.lead, ...row.picks.map(p => p.label)].join(" ")).join(" ")}
      </p>
      {onShowResults && resultCount > 0 ? (
        <button type="button" className="btn-primary !text-sm min-h-11 w-full justify-center" onClick={onShowResults}>
          {resultCount === 1 ? "1 place matches. Show it" : `${resultCount} places match. Show them`}
        </button>
      ) : null}
      {rows.length > 0 ? (
        <div role="group" aria-label="Search suggestions" data-search-suggestions className={`flex flex-col gap-2 ${className}`}>
          {rows.map(row => (
            <div key={row.lead} className="flex flex-wrap items-center gap-2 text-xs text-stone-readable">
              <span aria-hidden="true">{row.lead}</span>
              {row.picks.map(pick => (
                <button
                  key={pick.label}
                  type="button"
                  className="btn-ghost !text-xs !py-1.5 min-h-11 lg:min-h-0"
                  onClick={event => pick.go(event.currentTarget)}
                >
                  {pick.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
