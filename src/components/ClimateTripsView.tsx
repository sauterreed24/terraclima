import { jumpToSection } from "../lib/jump-to-section";
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { ROOMY_SCREEN, useMediaQuery } from "../hooks/use-media-query";
import { useOpenedCards } from "../hooks/use-opened-cards";
import { FoldButton } from "./chrome/FoldButton";
import { ArrowLeftRight, Compass, ExternalLink, Leaf, Map as MapIcon, Route, ShieldAlert, Sprout, Telescope } from "lucide-react";
import { CLIMATE_TRIP_THEMES, type ClimateTripTheme } from "../data/climate-trip-themes";
import { PLACES, PLACES_BY_ID } from "../data/places";
import { loadAllProfileExtras, withProfileExtras } from "../data/profile-extras/registry";
import { climateStoryPendingLength, getClimateTourismProfile, type ClimateTourismProfile } from "../lib/climate-tourism";
import { COMPARE_LIMIT } from "../lib/app-url";
import { formatMonthRuns, RANKING_MONTH_NAMES } from "../lib/ranking-calendar";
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
  // The page ran to 17,500 px on a phone, so there the long reads of each card open on request.
  const wide = useMediaQuery(ROOMY_SCREEN);
  const [opened, setOpen] = useOpenedCards("trips");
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
      })).map(row => ({
        ...row,
        /** Pleasant stops in each month of the year. */
        counts: RANKING_MONTH_NAMES.map((_, m) => pleasantStops(row.rows, m).length),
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
        <div className="flex items-center gap-2 text-xs text-stone-readable">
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
          Fog belts, rain shadows, sky islands, orchard valleys, cold-air pools, volcanic soils, and places that feel like another country. Each trip lists its stops, their weather in the month you choose, and how many of them are pleasant in each month, from climate averages. Nothing here can be booked, and it is not a forecast.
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
          {monthRows.map(({ theme, rows, counts, pleasant }) => {
            const about = (
              <>
                <p className="text-sm text-frost leading-relaxed mb-3">{prose(theme.description)}</p>
                <dl className="climate-trip-card__notes">
                  <div><dt>Good for</dt><dd>{theme.bestFor.join(", ")}</dd></div>
                  <div><dt>When to go</dt><dd>{prose(theme.seasonHint)}</dd></div>
                </dl>
              </>
            );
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
                <h2 className="font-atlas text-xl text-ice leading-tight">{theme.title}</h2>
                <p className="text-sm text-stone-readable mt-0.5 mb-2">{prose(theme.subtitle)}</p>
                {top ? (
                  <div className="climate-trip-card__lead-cue" aria-label={`Top stop for ${theme.title}`} role="group">
                    <span>Top stop</span>
                    <strong>{top.place.name}</strong>
                    <small title={SCORE_DEFINITIONS.visitAppeal.definition}>
                      {SCORE_DEFINITIONS.visitAppeal.label} {top.profile.scores.tourismAppeal}/100
                    </small>
                  </div>
                ) : null}
                <TripMonths title={theme.title} counts={counts} total={rows.length} month={month} />
                <TripStops
                  title={theme.title}
                  places={rows.map(row => row.place)}
                  pleasant={pleasant}
                  month={month}
                  expanded={opened.has(`stops-${theme.id}`)}
                  onExpand={open => setOpen(`stops-${theme.id}`, open)}
                  onOpenPlace={onOpenPlace}
                  onPreloadPlaceDetail={onPreloadPlaceDetail}
                />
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
                {wide ? about : (
                  <details
                    className="climate-trip-pick-card__more"
                    open={opened.has(`about-${theme.id}`)}
                    onToggle={e => setOpen(`about-${theme.id}`, e.currentTarget.open)}
                  >
                    <summary>About this trip<span className="sr-only">: {theme.title}</span></summary>
                    {about}
                  </details>
                )}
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
              wide={wide}
              opened={opened.has(`stop-${row.place.id}`)}
              onOpened={open => setOpen(`stop-${row.place.id}`, open)}
              storyPending={notesVersion === 0 ? climateStoryPendingLength(withProfileExtras(row.place)) : 0}
              onOpenPlace={onOpenPlace}
              onPreloadPlaceDetail={onPreloadPlaceDetail}
            />
          ))}
        </div>
      </section>

      <section className="panel-thin p-4" aria-labelledby="seasonal-windows-heading">
        <div className="flex items-center gap-2 text-[10px] text-stone mb-2">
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
/** How many of the stops are pleasant in each month, and when that is highest. */
function TripMonths({ title, counts, total, month }: { title: string; counts: readonly number[]; total: number; month: number }) {
  const most = Math.max(...counts);
  const best = formatMonthRuns(counts.flatMap((n, m) => (n === most ? [m] : [])));
  return (
    <div className="climate-trip-card__month">
      <strong>Pleasant in {RANKING_MONTH_NAMES[month]}: {counts[month]} of {total} stops</strong>
      <div
        className="climate-trip-months"
        role="img"
        aria-label={`Pleasant stops of ${title} by month: ${counts.map((n, m) => `${RANKING_MONTH_NAMES[m]} ${n}`).join(", ")}`}
      >
        {counts.map((n, m) => (
          <span key={RANKING_MONTH_NAMES[m]} data-chosen={m === month || undefined}>
            <i style={{ height: `${Math.round((n / total) * 100)}%` }} />
            <b>{RANKING_MONTH_NAMES[m]![0]}</b>
          </span>
        ))}
      </div>
      <p>Highest in <strong>{best}</strong>, with {most} of {total}.</p>
    </div>
  );
}

/** Stops listed before "Show all". */
const FOLDED_STOPS = 4;

/** Every stop of a trip with the chosen month's averages, the pleasant ones first. Each name opens its profile. */
function TripStops({ title, places, pleasant, month, expanded, onExpand, onOpenPlace, onPreloadPlaceDetail }: {
  title: string;
  places: readonly Place[];
  pleasant: readonly Place[];
  month: number;
  expanded: boolean;
  onExpand: (open: boolean) => void;
  onOpenPlace: Props["onOpenPlace"];
  onPreloadPlaceDetail?: () => void;
}) {
  const { temp, dist } = useUnits();
  const listId = useId();
  const pleasantIds = new Set(pleasant.map(place => place.id));
  const stops = [...pleasant, ...places.filter(place => !pleasantIds.has(place.id))];
  const folds = stops.length > FOLDED_STOPS + 1;
  const shown = folds && !expanded ? stops.slice(0, FOLDED_STOPS) : stops;
  return (
    <>
      <table id={listId} className="climate-trip-stops">
        <caption className="sr-only">Stops of {title}: averages for {RANKING_MONTH_NAMES[month]}, pleasant stops first</caption>
        <thead>
          <tr>
            <th scope="col">Stop in {RANKING_MONTH_NAMES[month]}</th>
            <th scope="col">Day</th>
            <th scope="col">Night</th>
            <th scope="col">{places.some(({ climate }) => (climate.snowCm?.[month] ?? 0) > 0) ? "Rain, melted snow" : "Rain"}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ id, name, climate }) => {
            const isPleasant = pleasantIds.has(id);
            const openLabel = `Open the ${name} profile (stop of ${title})`;
            return (
              <tr key={id} data-pleasant={isPleasant || undefined}>
                <th scope="row">
                  <button
                    type="button"
                    onPointerEnter={onPreloadPlaceDetail}
                    onFocus={onPreloadPlaceDetail}
                    onPointerDown={onPreloadPlaceDetail}
                    onClick={e => onOpenPlace(id, { trigger: e.currentTarget })}
                    aria-label={openLabel}
                    title={openLabel}
                  >
                    {name}
                  </button>
                  {isPleasant ? <span className="sr-only"> (pleasant)</span> : null}
                </th>
                <td>{fmtTemp(climate.tempHighC[month], temp)}</td>
                <td>{fmtTemp(climate.tempLowC[month], temp)}</td>
                <td>{fmtPrecip(climate.precipMm[month]!, dist)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {folds ? (
        <FoldButton
          className="climate-trip-stops__more"
          expanded={expanded}
          onToggle={() => onExpand(!expanded)}
          controls={listId}
          noun="stops"
          count={stops.length}
          of={`stops of ${title}`}
        />
      ) : null}
    </>
  );
}

function TourismPickCard({
  row,
  wide,
  opened,
  onOpened,
  storyPending,
  onOpenPlace,
  onPreloadPlaceDetail,
}: {
  row: ProfileRow;
  wide: boolean;
  /** Its "More" is open. */
  opened: boolean;
  onOpened: (open: boolean) => void;
  /** Characters of the climate story still to come (0 once the texts are in, or failed to load). */
  storyPending: number;
  onOpenPlace: (id: string, opts?: { trigger?: HTMLElement | null }) => void;
  onPreloadPlaceDetail?: () => void;
}) {
  const prose = useProse();
  const { place, profile } = row;
  const firstDay = profile.itinerary.days[0];
  const openProfileLabel = `Open the ${place.name} profile (recommended stops)`;
  // On a phone the card keeps the summary, the months and the main risk; the rest, in full, is under "More".
  const lead = wide ? profile.climateStory : place.summaryShort;
  const { whyDistinct } = withProfileExtras(place);
  const bestMonths = <InfoLine icon={<Compass className="w-3.5 h-3.5" aria-hidden />} label={profile.bestVisitWindow.label} value={profile.bestVisitWindow.range} />;
  const topRisk = <InfoLine icon={<ShieldAlert className="w-3.5 h-3.5" aria-hidden />} label="Top risk" value={profile.riskRead.topRisks[0]} />;
  const growing = (
    <>
      <InfoLine icon={<Sprout className="w-3.5 h-3.5" aria-hidden />} label="Grow there" value={profile.growThere.bestFits.slice(0, 3).join(", ")} />
      <InfoLine icon={<Leaf className="w-3.5 h-3.5" aria-hidden />} label="Wildlife" value={profile.wildlifeAndHabitat.cues[0]} />
    </>
  );
  // Visit appeal is in the chip above; the old "Live here" tile was a second living score next to the profile's Live-here fit.
  const landScore = <ScoreMini label={SCORE_DEFINITIONS.longTermLand.label} definition={SCORE_DEFINITIONS.longTermLand.definition} value={profile.scores.climateLandOptionality} />;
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
        {prose(lead)}
        {wide && storyPending > 0 ? <span aria-hidden style={{ visibility: "hidden" }}> {STORY_FILLER.slice(0, storyPending)}</span> : null}
      </p>

      {wide ? landScore : null}

      <div className="grid gap-2 text-[12px] text-stone-readable">
        {bestMonths}
        {wide ? growing : null}
        {topRisk}
      </div>

      <details className="climate-trip-pick-card__more" open={opened} onToggle={e => onOpened(e.currentTarget.open)}>
        <summary>
          {wide ? "Mood, soil, lodging and three days in brief" : "More: climate, garden, wildlife, soil, lodging"}
          <span className="sr-only">: {place.name}</span>
        </summary>
        {wide ? null : <p className="text-sm text-frost leading-relaxed">{whyDistinct ? prose(whyDistinct) : storyPending > 0 ? "Loading the climate notes…" : null}</p>}
        {wide ? null : <div className="grid gap-2 text-[12px] text-stone-readable">{landScore}{growing}</div>}
        <div className="panel-thin p-3">
          <div className="text-[10px] text-stone mb-1">Vibe</div>
          <div className="font-atlas text-sm text-ice">{profile.vibe.label}</div>
          <p className="text-[12px] text-frost leading-snug mt-1">{prose(profile.vibe.description)}</p>
        </div>

        <div className="grid gap-2">
          <div className="text-[12px] text-stone-readable">
            <span className="text-stone text-[10px]">Soil</span>
            <div>{prose(profile.soilRead.bullets[0])}</div>
          </div>
          <div className="text-[12px] text-stone-readable">
            <span className="text-stone text-[10px]">Where to look for lodging</span>
            <div>{prose(profile.lodgingRead.searchCues[0])}</div>
          </div>
          <div className="text-[12px] text-stone-readable">
            <span className="text-stone text-[10px]">Three days, in brief</span>
            <div>{firstDay.title}: {prose(firstDay.climateLens)}</div>
          </div>
        </div>
      </details>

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
      <div className="text-[10px] text-stone leading-tight">{label}</div>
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
        <span className="text-stone text-[10px]">{label}</span>
        <div className="text-frost leading-snug">{value ? prose(value) : "No data; check locally."}</div>
      </div>
    </div>
  );
}
