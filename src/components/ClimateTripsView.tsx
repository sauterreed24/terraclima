import { jumpToSection } from "../lib/jump-to-section";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeftRight, Compass, ExternalLink, Leaf, Map as MapIcon, Route, ShieldAlert, Sprout, Telescope } from "lucide-react";
import { CLIMATE_TRIP_THEMES, type ClimateTripTheme } from "../data/climate-trip-themes";
import { PLACES, PLACES_BY_ID } from "../data/places";
import { loadAllProfileExtras, withProfileExtras } from "../data/profile-extras/registry";
import { climateStoryPendingLength, getClimateTourismProfile, type ClimateTourismProfile } from "../lib/climate-tourism";
import { COMPARE_LIMIT } from "../lib/app-url";
import { RANKING_MONTH_NAMES } from "../lib/ranking-calendar";
import { rankPlaces } from "../lib/scoring";
import { fmtPrecip, fmtTemp, useProse, useUnits } from "../lib/units";
import { SCORE_DEFINITIONS } from "../lib/livability-score";

interface Props {
  onOpenPlace: (id: string, opts?: { trigger?: HTMLElement | null }) => void;
  onPickTripTheme: (id: string) => void;
  /** The ranking of every place for a month (0 = January). */
  onBestInMonth: (month: number) => void;
  /** Month chosen in "best months" (0 = January). Kept by the app, so Back returns to it. */
  month: number;
  onMonthChange: (month: number) => void;
  onComparePlaces: (ids: string[], opts?: { trigger?: HTMLElement | null }) => void;
  onPreloadPlaceDetail?: () => void;
  onPreloadCompare?: () => void;
  activeThemeId?: string;
}

type Place = (typeof PLACES)[number];

type ProfileRow = {
  place: (typeof PLACES)[number];
  profile: ClimateTourismProfile;
};

function themePlaces(theme: ClimateTripTheme): ProfileRow[] {
  return theme.placeIds
    .map(id => PLACES_BY_ID[id])
    .filter((place): place is (typeof PLACES)[number] => place != null)
    .map(place => ({ place, profile: getClimateTourismProfile(withProfileExtras(place)) }));
}

function rowsForTheme(theme: ClimateTripTheme, rowsById: Map<string, ProfileRow>): ProfileRow[] {
  return theme.placeIds
    .map(id => rowsById.get(id))
    .filter((row): row is ProfileRow => row != null)
    .sort((a, b) => b.profile.scores.tourismAppeal - a.profile.scores.tourismAppeal);
}

/** "Best this month" score from which a stop counts as pleasant: mild or warm days, little snow. Rain only lowers it: Highlands, NC passes in June with 7 in. */
const PLEASANT_MONTH_SCORE = 80;

/** Stops with pleasant weather in a month (0–11), best first, on the same score as the Atlas's "Best in February". */
function pleasantStops(rows: ProfileRow[], month: number) {
  return rankPlaces("best-this-month", rows.map(row => row.place), new Date(2025, month, 1))
    .filter(result => result.score >= PLEASANT_MONTH_SCORE)
    .map(result => result.place);
}

function scoreTone(score: number): "glacier" | "sage" | "ochre" | "ember" {
  if (score >= 85) return "glacier";
  if (score >= 70) return "sage";
  if (score >= 50) return "ochre";
  return "ember";
}

export function ClimateTripsView({ onOpenPlace, onPickTripTheme, onBestInMonth, month, onMonthChange, onComparePlaces, onPreloadPlaceDetail, onPreloadCompare, activeThemeId }: Props) {
  const prose = useProse();
  // Risk and soil notes travel with the profile files (usually cached by the idle warm-up). Draw at
  // once from first-load data (scores and order are the same either way) and add the notes as they
  // arrive; a failed file is asked for again on the next visit.
  const [notesVersion, setNotesVersion] = useState(0);
  useEffect(() => {
    let live = true;
    void loadAllProfileExtras().then(() => {
      if (live) setNotesVersion(v => v + 1);
    });
    return () => {
      live = false;
    };
  }, []);
  const allProfiles = useMemo<ProfileRow[]>(
    () =>
      PLACES
        .map(place => ({ place, profile: getClimateTourismProfile(withProfileExtras(place)) }))
        .sort((a, b) => b.profile.scores.tourismAppeal - a.profile.scores.tourismAppeal),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute once the notes have arrived
    [notesVersion],
  );
  const rowsById = useMemo(() => new Map(allProfiles.map(row => [row.place.id, row])), [allProfiles]);
  const tourismPicks = useMemo(() => allProfiles.slice(0, 9), [allProfiles]);
  const themeRows = useMemo(
    () =>
      CLIMATE_TRIP_THEMES.map(theme => ({
        theme,
        rows: rowsForTheme(theme, rowsById),
      })),
    [rowsById],
  );
  const monthName = RANKING_MONTH_NAMES[month]!;
  /** Trips with the most pleasant stops in the chosen month come first. */
  const monthRows = useMemo(
    () =>
      themeRows
        .map(row => ({ ...row, pleasant: pleasantStops(row.rows, month) }))
        .sort((a, b) => b.pleasant.length - a.pleasant.length),
    [themeRows, month],
  );
  const themeRowsById = useMemo(
    () => new Map(themeRows.map(({ theme, rows }) => [theme.id, rows])),
    [themeRows],
  );

  const compareTheme = useCallback((theme: ClimateTripTheme, trigger?: HTMLElement | null) => {
    const ids = (themeRowsById.get(theme.id) ?? themePlaces(theme))
      .slice(0, COMPARE_LIMIT)
      .map(row => row.place.id);
    onComparePlaces(ids, { trigger });
  }, [onComparePlaces, themeRowsById]);
  const topTourismPick = tourismPicks[0];

  return (
    <div className="space-y-7">
      <section className="panel panel-hero p-4 sm:p-5 anim-fade-in" aria-labelledby="climate-trips-title">
        <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-stone-readable">
          <Route className="w-3.5 h-3.5 text-ochre-500" aria-hidden />
          Travel
        </div>
        <h1 id="climate-trips-title" className="font-atlas text-3xl md:text-4xl text-ice text-depth-hero mt-1">
          Climate Trips
        </h1>
        <p className="text-lg md:text-xl text-frost mt-1 font-atlas tracking-tight">
          Trips built around a kind of climate.
        </p>
        <p className="text-sm text-frost leading-relaxed mt-3 max-w-3xl">
          Fog belts, rain shadows, sky islands, orchard valleys, cold-air pools, volcanic soils, and places that feel like another country. Each trip lists its stops and the best months to go, from climate averages. Nothing here can be booked, and it is not a forecast.
        </p>
        <div className="climate-trip-hero-actions" aria-label="Jump to a section of Trips">
          <a
            href="#trip-styles-heading"
            onClick={jumpToSection}
            className="btn-primary !text-xs"
            aria-label={`Jump to ${CLIMATE_TRIP_THEMES.length} climate trip styles`}
          >
            <Compass className="w-3.5 h-3.5" aria-hidden />
            Trip styles
          </a>
          <a
            href="#tourism-picks-heading"
            onClick={jumpToSection}
            className="btn-ghost !text-xs"
            aria-label={`Jump to ${tourismPicks.length} recommended stops`}
          >
            <MapIcon className="w-3.5 h-3.5" aria-hidden />
            Recommended stops
          </a>
          <a
            href="#seasonal-windows-heading"
            onClick={jumpToSection}
            className="btn-ghost !text-xs"
            aria-label="Jump to best months to visit"
          >
            <Telescope className="w-3.5 h-3.5" aria-hidden />
            Best months
          </a>
        </div>
        <div className="climate-trip-hero-facts" aria-label="Trips in numbers">
          <span>{CLIMATE_TRIP_THEMES.length} trip styles</span>
          <span>{tourismPicks.length} recommended stops</span>
          {topTourismPick ? (
            <span>Top pick: {topTourismPick.place.name} {topTourismPick.profile.scores.tourismAppeal}/100</span>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="trip-styles-heading" className="space-y-3">
        <div className="tc-section-heading pt-1">
          <div className="tc-section-heading__line opacity-80" aria-hidden />
          <span id="trip-styles-heading" className="tc-section-heading__label">Start with a trip style</span>
          <div className="tc-section-heading__line opacity-80" aria-hidden />
        </div>
        <div className="climate-trip-month">
          <label htmlFor="trip-month" className="rank-menu__field">
            <span className="rank-menu__label">When are you going?</span>
            <span className="rank-menu__select-wrap">
              <select id="trip-month" className="rank-menu__select" value={month} onChange={e => onMonthChange(Number(e.currentTarget.value))}>
                {RANKING_MONTH_NAMES.map((name, i) => <option key={name} value={i}>{name}</option>)}
              </select>
            </span>
          </label>
          <a
            className="btn-ghost !text-xs"
            href={`?r=best-this-month&m=${month + 1}`}
            onClick={e => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onBestInMonth(month);
            }}
          >
            <MapIcon className="w-3.5 h-3.5" aria-hidden />
            All places, best in {monthName}
          </a>
          <p className="text-xs text-stone-readable">
            Trips with the most pleasant stops in {monthName} come first. Pleasant means mild or warm days and little or no snow in an average {monthName}. A wet month can still count, so check the rain. It is not a forecast.
          </p>
        </div>
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
          {monthRows.map(({ theme, rows, pleasant }) => {
            const active = theme.id === activeThemeId;
            const top = rows[0];
            const filterLabel = active ? `Clear trip filter for ${theme.title}` : `Show on map: only the stops of ${theme.title}`;
            const compareLabel = `Compare top stops for ${theme.title}`;
            return (
              <article
                key={theme.id}
                className={`panel collection-curation-card climate-trip-card p-4 anim-fade-in ${active ? "glow-glacier tc-curated-card--active" : ""}`}
                data-tone={theme.tone}
              >
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="min-w-0">
                    <div className="text-xs uppercase tracking-wider text-stone">{prose(theme.subtitle)}</div>
                    <h2 className="font-atlas text-xl text-ice leading-tight">{theme.title}</h2>
                    <div className="text-[11px] text-stone mt-0.5">{theme.placeIds.length} stops</div>
                  </div>
                  {top ? (
                    <span
                      className="chip shrink-0"
                      data-tone={scoreTone(top.profile.scores.tourismAppeal)}
                      title={`${SCORE_DEFINITIONS.visitAppeal.definition} This is the score of the top stop, ${top.place.name}.`}
                    >
                      {SCORE_DEFINITIONS.visitAppeal.label} {top.profile.scores.tourismAppeal}/100
                    </span>
                  ) : null}
                </div>
                {top ? (
                  <div className="climate-trip-card__lead-cue" aria-label={`Top stop for ${theme.title}`}>
                    <span>Top stop</span>
                    <strong>{top.place.name}</strong>
                  </div>
                ) : null}
                <MonthRead stops={pleasant} total={rows.length} month={month} />
                <div className="climate-trip-card__actions">
                  <button
                    type="button"
                    onClick={() => onPickTripTheme(theme.id)}
                    className={active ? "btn-primary !text-xs" : "btn-ghost !text-xs"}
                    aria-pressed={active}
                    aria-label={filterLabel}
                    title={filterLabel}
                  >
                    <MapIcon className="w-3.5 h-3.5" aria-hidden />
                    {active ? "Clear trip filter" : "Show on map"}
                  </button>
                  <button
                    type="button"
                    onClick={e => compareTheme(theme, e.currentTarget)}
                    onPointerEnter={onPreloadCompare}
                    onFocus={onPreloadCompare}
                    onPointerDown={onPreloadCompare}
                    className="btn-ghost !text-xs"
                    aria-label={compareLabel}
                    title={compareLabel}
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden />
                    Compare top stops
                  </button>
                </div>
                <p className="text-sm text-frost leading-relaxed mb-3">{prose(theme.description)}</p>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {theme.bestFor.slice(0, 4).map(item => (
                    <span key={item} className="chip" data-tone={theme.tone}>{item}</span>
                  ))}
                </div>
                <div className="panel-thin p-3 mb-3">
                  <div className="text-[10px] uppercase tracking-wider text-stone mb-1">When to go</div>
                  <p className="text-[12px] text-frost leading-snug">{prose(theme.seasonHint)}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="tourism-picks-heading" className="space-y-3">
        <div className="tc-section-heading pt-1">
          <div className="tc-section-heading__line opacity-80" aria-hidden />
          <span id="tourism-picks-heading" className="tc-section-heading__label">Recommended stops</span>
          <div className="tc-section-heading__line opacity-80" aria-hidden />
        </div>
        <div className="grid xl:grid-cols-3 md:grid-cols-2 gap-3">
          {tourismPicks.map(row => (
            <TourismPickCard
              key={row.place.id}
              row={row}
              storyPending={notesVersion === 0 ? climateStoryPendingLength(withProfileExtras(row.place)) : 0}
              onOpenPlace={onOpenPlace}
              onPreloadPlaceDetail={onPreloadPlaceDetail}
            />
          ))}
        </div>
      </section>

      <section className="panel-thin p-4" aria-labelledby="seasonal-windows-heading">
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-stone mb-2">
          <Telescope className="w-3.5 h-3.5" aria-hidden />
          From monthly averages
        </div>
        <h2 id="seasonal-windows-heading" className="font-atlas text-lg text-ice">Best months to visit</h2>
        <div className="grid md:grid-cols-3 gap-2 mt-3">
          {tourismPicks.slice(0, 6).map(({ place, profile }) => {
            const openProfileLabel = `Open the ${place.name} profile (best months)`;
            return (
              <button
                key={place.id}
                type="button"
                onPointerEnter={onPreloadPlaceDetail}
                onFocus={onPreloadPlaceDetail}
                onPointerDown={onPreloadPlaceDetail}
                onClick={e => onOpenPlace(place.id, { trigger: e.currentTarget })}
                className="panel-thin climate-trip-season-button p-3 text-left reveal-row"
                aria-label={openProfileLabel}
                title={openProfileLabel}
              >
                <div className="font-atlas text-sm text-ice">{place.name}</div>
                <div className="text-[12px] text-stone-readable mt-1">{profile.bestVisitWindow.label}: <span className="text-frost">{profile.bestVisitWindow.range}</span></div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** Unseen words that hold the room of text still loading, so the card does not grow when it arrives. */
const STORY_FILLER = "how the land here shapes its own weather, still loading, ".repeat(6);
/** Which of a trip's stops are pleasant in the chosen month, with that month's averages for the best three. */
function MonthRead({ stops, total, month }: { stops: Place[]; total: number; month: number }) {
  const { temp, dist } = useUnits();
  return (
    <div className="climate-trip-card__month">
      <strong>Pleasant in {RANKING_MONTH_NAMES[month]}: {stops.length} of {total} stops</strong>
      {stops.length > 0 ? (
        <ul>
          {stops.slice(0, 3).map(({ id, name, climate }) => (
            <li key={id}>
              {name}: {fmtTemp(climate.tempHighC[month], temp)} days, {fmtTemp(climate.tempLowC[month], temp)} nights, {fmtPrecip(climate.precipMm[month]!, dist)} rain
            </li>
          ))}
          {stops.length > 3 ? <li>Also {stops.slice(3).map(({ name, climate }) => `${name} (${fmtPrecip(climate.precipMm[month]!, dist)} rain)`).join("; ")}</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

function TourismPickCard({
  row,
  storyPending,
  onOpenPlace,
  onPreloadPlaceDetail,
}: {
  row: ProfileRow;
  /** Characters of the climate story still to come (0 once the texts are in, or failed to load). */
  storyPending: number;
  onOpenPlace: (id: string, opts?: { trigger?: HTMLElement | null }) => void;
  onPreloadPlaceDetail?: () => void;
}) {
  const prose = useProse();
  const { place, profile } = row;
  const firstDay = profile.itinerary.days[0];
  const openProfileLabel = `Open the ${place.name} profile (recommended stops)`;
  return (
    <article className="panel climate-trip-card climate-trip-pick-card p-4 anim-fade-in space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-stone">{place.region}, {place.country}</div>
          <h3 className="font-atlas text-xl text-ice leading-tight">{place.name}</h3>
        </div>
        <span className="chip shrink-0" data-tone={scoreTone(profile.scores.tourismAppeal)} title={SCORE_DEFINITIONS.visitAppeal.definition}>
          {SCORE_DEFINITIONS.visitAppeal.label} {profile.scores.tourismAppeal}/100
        </span>
      </div>

      <p className="text-sm text-frost leading-relaxed">
        {prose(profile.climateStory)}
        {storyPending > 0 ? <span aria-hidden style={{ visibility: "hidden" }}> {STORY_FILLER.slice(0, storyPending)}</span> : null}
      </p>

      {/* Visit appeal is in the chip above; the old "Live here" tile was a
          second living score next to the profile's Live-here fit. */}
      <div className="grid grid-cols-1 gap-2">
        <ScoreMini label={SCORE_DEFINITIONS.longTermLand.label} definition={SCORE_DEFINITIONS.longTermLand.definition} value={profile.scores.climateLandOptionality} />
      </div>

      <div className="grid gap-2 text-[12px] text-stone-readable">
        <InfoLine icon={<Compass className="w-3.5 h-3.5" aria-hidden />} label={profile.bestVisitWindow.label} value={profile.bestVisitWindow.range} />
        <InfoLine icon={<Sprout className="w-3.5 h-3.5" aria-hidden />} label="Grow there" value={profile.growThere.bestFits.slice(0, 3).join(", ")} />
        <InfoLine icon={<Leaf className="w-3.5 h-3.5" aria-hidden />} label="Wildlife" value={profile.wildlifeAndHabitat.cues[0]} />
        <InfoLine icon={<ShieldAlert className="w-3.5 h-3.5" aria-hidden />} label="Top risk" value={profile.riskRead.topRisks[0]} />
      </div>

      <div className="panel-thin p-3">
        <div className="text-[10px] uppercase tracking-wider text-stone mb-1">Vibe</div>
        <div className="font-atlas text-sm text-ice">{profile.vibe.label}</div>
        <p className="text-[12px] text-frost leading-snug mt-1">{prose(profile.vibe.description)}</p>
      </div>

      <div className="grid gap-2">
        <div className="text-[12px] text-stone-readable">
          <span className="text-stone uppercase tracking-wide text-[10px]">Soil</span>
          <div>{prose(profile.soilRead.bullets[0])}</div>
        </div>
        <div className="text-[12px] text-stone-readable">
          <span className="text-stone uppercase tracking-wide text-[10px]">Where to look for lodging</span>
          <div>{prose(profile.lodgingRead.searchCues[0])}</div>
        </div>
        <div className="text-[12px] text-stone-readable">
          <span className="text-stone uppercase tracking-wide text-[10px]">Three days, in brief</span>
          <div>{firstDay.title}: {prose(firstDay.climateLens)}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          onPointerEnter={onPreloadPlaceDetail}
          onFocus={onPreloadPlaceDetail}
          onPointerDown={onPreloadPlaceDetail}
          onClick={e => onOpenPlace(place.id, { trigger: e.currentTarget })}
          className="btn-primary !text-xs"
          aria-label={openProfileLabel}
          title={openProfileLabel}
        >
          <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          Open profile
        </button>
      </div>
    </article>
  );
}

function ScoreMini({ label, definition, value }: { label: string; definition: string; value: number }) {
  return (
    <div className="panel-thin p-2 flex items-baseline justify-between gap-2" title={definition}>
      <div className="text-[10px] uppercase tracking-wide text-stone leading-tight">{label}</div>
      <div className="font-mono-num text-lg text-ice">{value}<span className="text-xs text-stone">/100</span></div>
    </div>
  );
}

function InfoLine({ icon, label, value }: { icon: ReactNode; label: string; value: string | undefined }) {
  const prose = useProse();
  return (
    <div className="flex items-start gap-2 min-w-0">
      <span className="text-ochre-500 mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <span className="text-stone uppercase tracking-wide text-[10px]">{label}</span>
        <div className="text-frost leading-snug">{value ? prose(value) : "No data; check locally."}</div>
      </div>
    </div>
  );
}
