import type { KeyboardEvent } from "react";
import { Home } from "lucide-react";
import { PLACES, getPlaceSearchFields, normalizeSearchText } from "../data/places";
import { SEARCH_TIER, parseSearchQuery, searchPlaces } from "../lib/place-search";
import { missingCitiesFor, standInFor } from "../lib/search-help";
import type { Place } from "../types";

/** The town inside the zone that a search matched, when the place's own name, town and region did not. */
function matchedTown(place: Place, query: string): string {
  const words = parseSearchQuery(query).tokens.map(t => ` ${t.text}`);
  if (words.every(w => getPlaceSearchFields(place).ownLocality.includes(w))) return "";
  return (place.settlementsWithinZone ?? []).find(s => words.some(w => normalizeSearchText(s.name).includes(w)))?.name ?? "";
}

/**
 * "Find home base": the places the typed town could mean, each a button that makes it home. Every
 * atlas place counts (a home base ignores filters), matched by name or region only, best first. For a
 * large city the atlas lacks, a stand-in with a similar climate comes first and says so.
 */
export default function HomeBasePicks({ query, onPick }: { query: string; onPick: (id: string) => void }) {
  const cities = missingCitiesFor(query);
  const standIns = cities.map(city => ({ city, place: standInFor(city) }));
  const picks = [...searchPlaces(PLACES, query).rankByPlace]
    // A misspelled city ("pheonix") is answered by its stand-in; the look-alikes would only mislead.
    .filter(([place, rank]) => (rank < (SEARCH_TIER.locality + 1) * 100 || (rank >= SEARCH_TIER.fuzzy * 100 && cities.length === 0))
      && !standIns.some(s => s.place === place))
    .sort((a, b) => a[1] - b[1])
    .slice(0, 3 - standIns.length)
    .map(([place, rank]) => ({ place, town: Math.floor(rank / 100) === SEARCH_TIER.locality ? matchedTown(place, query) : "" }));

  // The status box stays mounted, so screen readers hear the line when it comes.
  const none = standIns.length + picks.length === 0;
  const status = (
    <p className={none ? "!mt-2 px-3 text-xs leading-snug text-stone-readable" : "sr-only"} role="status">
      {none ? "No atlas place by that name or region. Try the nearest town or your state." : ""}
    </p>
  );
  const button = "btn-ghost !text-xs !py-1.5 !justify-start text-left min-h-11 lg:min-h-0";
  // Enter in the search box lands on the first button; while that key is still held down it must not choose.
  const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Enter" && event.repeat) event.preventDefault(); };
  const icon = <Home className="w-3.5 h-3.5 shrink-0 text-[rgba(61,143,85,0.9)]" aria-hidden />;
  return (<>
    {status}
    {none ? null : <div
      role="group"
      data-home-picks={query}
      aria-label="Make one of these places your home base"
      className="!mt-2 flex flex-wrap gap-2">
      {standIns.map(({ city, place }) => (
        <div key={city.name + city.region} className="w-full flex flex-wrap gap-2">
          <p className="w-full px-3 text-xs leading-snug text-frost">
            {city.name}, {city.region} isn’t in the atlas. {place.name} has a similar climate.
          </p>
          <button type="button" className={button} onKeyDown={onKeyDown} onClick={() => onPick(place.id)}>
            {icon}
            <span>Use {place.name} as a stand-in <span className="text-stone">· {place.region}</span></span>
          </button>
        </div>
      ))}
      {picks.map(({ place, town }) => (
        <button key={place.id} type="button" className={button} onKeyDown={onKeyDown} onClick={() => onPick(place.id)}>
          {icon}
          <span>Make {place.name} home <span className="text-stone">· {place.region}{town ? `, includes ${town}` : ""}</span></span>
        </button>
      ))}
    </div>}
  </>);
}
