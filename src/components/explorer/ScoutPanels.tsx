// Explorer panels that appear only on request: the scout tools ("Summary
// panels") and the 2050 re-ranking summary. Split out of App.tsx so they load
// on first use instead of riding in the first download.
import type { ComparePlacesHandler, OpenPlaceHandler, SignatureLeader } from "../../App";
import { memo, useMemo } from "react";
import { ArrowLeftRight, BookmarkCheck, BookOpen, Compass, ShieldAlert, Target } from "lucide-react";
import { scoreLivability, LIVABILITY_WEIGHTS, type FilterState, type LivabilityResult, type RankingProfile, type RankingResult } from "../../lib/scoring";
import { assessLiveFit } from "../../lib/live-fit";
import { scenarioMeta } from "../../lib/climate-projection";
import { type ExplorerScoutBrief } from "../../lib/explorer-scout-brief";
import { type ScenarioReshuffleSummary, type ScenarioReshuffleRow } from "../../lib/scenario-reshuffle";
import { getPlaceVisualSignature } from "../../lib/place-visual-signature";
import { summarizeContextStressRows, type ContextScenarioId, type ContextStressRow } from "../../lib/context-scenarios";
import { fmtDelta, toFixedClean, useProse, useUnits } from "../../lib/units";
import { COMPARE_LIMIT } from "../../lib/app-url";
import { outlook2050 } from "../../lib/profile-stats";

/** Hero discovery paths — ranking lenses, archetype screens, or a pinned trip. */

export const ClimateSignalRail = memo(function ClimateSignalRail({
  rows,
  rankingLabel,
  onOpenPlace,
}: {
  rows: readonly SignatureLeader[];
  rankingLabel: string;
  onOpenPlace: OpenPlaceHandler;
}) {
  const prose = useProse();
  const visibleRows = rows.slice(0, 5);
  const leader = visibleRows[0];
  if (!leader) return null;

  return (
    <section
      className="climate-signal-rail"
      style={{ ["--signature-rgb" as string]: leader.signature.mapAccentRgb }}
      aria-label={`Top places for ${rankingLabel}`}
      aria-describedby="climate-signal-rail-scroll-hint"
    >
      <p id="climate-signal-rail-scroll-hint" className="sr-only">
        Swipe or scroll sideways to see more top places.
      </p>
      <div className="climate-signal-rail__head">
        <span>Top places</span>
        <strong>{rankingLabel}</strong>
      </div>
      <div className="climate-signal-rail__beam" aria-hidden="true">
        {visibleRows.map(row => (
          <span
            key={row.place.id}
            style={{ ["--signature-rgb" as string]: row.signature.mapAccentRgb }}
          />
        ))}
      </div>
      <div className="climate-signal-rail__grid">
        {visibleRows.map((row, i) => {
          const openLabel = `Open ${row.place.name}, rank ${i + 1} by ${rankingLabel}`;
          return (
            <button
              key={row.place.id}
              type="button"
              onClick={event => onOpenPlace(row.place.id, { trigger: event.currentTarget })}
              className="climate-signal-rail__chip"
              style={{ ["--signature-rgb" as string]: row.signature.mapAccentRgb }}
              aria-label={openLabel}
              title={openLabel}
            >
              <span className="climate-signal-rail__rank" aria-hidden>{i + 1}</span>
              <span className="climate-signal-rail__copy">
                <span className="climate-signal-rail__place" title={row.place.name}>{row.place.name}</span>
                <span className="climate-signal-rail__note" title={row.note ? prose(row.note) : prose(row.signature.primaryBlurb)}>
                  {row.note ? prose(row.note) : row.signature.primaryLabel}
                </span>
              </span>
              <span className="climate-signal-rail__score font-mono-num" aria-hidden>{Math.round(row.score)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
});


export const ExplorerHeroDetailPanels = memo(function ExplorerHeroDetailPanels({
  signatureLeaders,
  ranking,
  rankingLabel,
  filters,
  scoutBrief,
  contextStressRows,
  onOpenPlace,
  onCompareLeaders,
  onCompareContextLeaders,
  onPreloadCompare,
  onSaveScoutFinalists,
  onApplyContextScenario,
  bookmarkIds,
  onToggleBookmark,
  showDesktopScoutBoard,
  includeSignalRail = false,
  includeScoutBrief = true,
  livabilityTopTen = [],
  livabilityPending = false,
}: {
  signatureLeaders: SignatureLeader[];
  ranking: RankingProfile;
  rankingLabel: string;
  filters: FilterState;
  scoutBrief: ExplorerScoutBrief | null;
  contextStressRows: ContextStressRow[];
  onOpenPlace: OpenPlaceHandler;
  onCompareLeaders: ComparePlacesHandler;
  onCompareContextLeaders: ComparePlacesHandler;
  onPreloadCompare: () => void;
  onSaveScoutFinalists: (ids: readonly string[]) => void;
  onApplyContextScenario: (id: ContextScenarioId) => void;
  bookmarkIds: Set<string>;
  onToggleBookmark: (id: string) => void;
  showDesktopScoutBoard: boolean;
  includeSignalRail?: boolean;
  includeScoutBrief?: boolean;
  livabilityTopTen?: RankingResult[];
  livabilityPending?: boolean;
}) {
  const desktopScoutBoard = includeScoutBrief && scoutBrief && showDesktopScoutBoard ? (
    <DesktopScoutBoard
      brief={scoutBrief}
      onOpenPlace={onOpenPlace}
      onCompareLeaders={onCompareLeaders}
      onPreloadCompare={onPreloadCompare}
      onSaveScoutFinalists={onSaveScoutFinalists}
      bookmarkIds={bookmarkIds}
      onToggleBookmark={onToggleBookmark}
    />
  ) : null;
  const signalRail = includeSignalRail && signatureLeaders.length > 0 ? (
    <ClimateSignalRail
      rows={signatureLeaders}
      rankingLabel={rankingLabel}
      onOpenPlace={onOpenPlace}
    />
  ) : null;
  const livingCompass = signatureLeaders.length > 0 ? (
    <LivingCompassWorkbench
      rows={signatureLeaders}
      ranking={ranking}
      rankingLabel={rankingLabel}
      filters={filters}
      scoutBrief={scoutBrief}
      onOpenPlace={onOpenPlace}
    />
  ) : null;
  const livabilityRail = showDesktopScoutBoard && livabilityTopTen.length > 0 ? (
    <LivabilityTopTenRail
      rows={livabilityTopTen}
      onOpenPlace={onOpenPlace}
      variant="detailed"
      pending={livabilityPending}
    />
  ) : null;
  return (
    <>
      {desktopScoutBoard}
      {signalRail}
      {livingCompass}
      {livabilityRail}

      {includeScoutBrief && scoutBrief && !showDesktopScoutBoard ? (
        <ScoutBriefPanel
          brief={scoutBrief}
          onOpenPlace={onOpenPlace}
          onCompareLeaders={onCompareLeaders}
          onPreloadCompare={onPreloadCompare}
          onSaveScoutFinalists={onSaveScoutFinalists}
        />
      ) : null}

      {contextStressRows.length > 1 ? (
        <ContextStressPanel
          rows={contextStressRows}
          onOpenPlace={onOpenPlace}
          onCompareContextLeaders={onCompareContextLeaders}
          onPreloadCompare={onPreloadCompare}
          onApplyContextScenario={onApplyContextScenario}
        />
      ) : null}
    </>
  );
});

export const LivabilityTopTenRail = memo(function LivabilityTopTenRail({
  rows,
  onOpenPlace,
  variant = "compact",
  pending = false,
}: {
  rows: RankingResult[];
  onOpenPlace: OpenPlaceHandler;
  variant?: "detailed" | "compact";
  pending?: boolean;
}) {
  const prose = useProse();
  if (rows.length === 0) return null;
  const detailed = variant === "detailed";

  return (
    <div
      className={`hero-top-ten px-3 py-2.5 sm:px-4 space-y-2.5${detailed ? " min-[1400px]:py-3 min-[1400px]:space-y-3" : ""}`}
      aria-busy={pending || undefined}
      data-pending={pending || undefined}
    >
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-wider text-sage-700">
          {detailed ? "Livability · top ten" : "Livability · top ten"}
        </div>
        {detailed ? (
          <>
            <p className="hidden min-[1400px]:block text-xs text-stone-readable mt-1 leading-relaxed max-w-3xl">
              The same filtered places as the map and cards. This row is <span className="font-medium text-frost">always</span> sorted by the livability score below, whatever you picked in Rank by.
            </p>
            <div className="mt-2 hidden min-[1400px]:flex flex-wrap items-center gap-1.5 text-[10px] text-stone-readable" aria-label="What the livability score is made of">
              <span className="livability-weight-pill" title="How many months sit in a comfortable temperature range, whether nights cool off, sky and dampness, and an editorial comfort rating.">Felt comfort {Math.round(LIVABILITY_WEIGHTS.thermalComfort * 100)}%</span>
              <span className="livability-weight-pill" title="Cloud and sunshine, wind exposure, humid or very dry air, smoke and air quality, and sun intensity.">Atmosphere {Math.round(LIVABILITY_WEIGHTS.atmosphericEase * 100)}%</span>
              <span className="livability-weight-pill" title="Nine hazards, scored as 60% their average and 40% the worst one, so a single severe hazard still counts.">Hazard cushion {Math.round(LIVABILITY_WEIGHTS.hazardCushion * 100)}%</span>
              <span className="livability-weight-pill">Resilience {Math.round(LIVABILITY_WEIGHTS.resilience * 100)}%</span>
              <span className="livability-weight-pill">Growability {Math.round(LIVABILITY_WEIGHTS.growability * 100)}%</span>
              <span className="livability-weight-pill" title={prose("Full marks at 700–1,500 mm of rain and snow a year. Very dry (under 300 mm) and very wet (over 2,500 mm) both score lower.")}>Precip moderation {Math.round(LIVABILITY_WEIGHTS.precipModeration * 100)}%</span>
              <span className="livability-weight-pill" title="Editorial ratings for housing cost, distance to services and everyday hassle.">Lived friction {Math.round(LIVABILITY_WEIGHTS.livedFriction * 100)}%</span>
              <span className="livability-weight-pill" title="A combined score for how the place feels: comfort, ease of daily life, character, and how well it is documented.">Place feel {Math.round(LIVABILITY_WEIGHTS.placeFeel * 100)}%</span>
            </div>
            <p className="hidden min-[1400px]:block mt-1.5 text-[10px] text-stone-readable/85 italic">
              An editorial score for narrowing a list. It is not a property appraisal and not medical advice about heat.
            </p>
          </>
        ) : null}
      </div>
      <div
        className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 snap-x snap-mandatory scroll-smooth [scrollbar-width:thin]"
        aria-label="Top ten places by livability score in the current list"
      >
        {rows.map((row, i) => {
          const openLabel = `Livability rank ${i + 1}. ${row.place.name}, ${row.place.koppen}. Open place profile.`;
          return (
            <button
              key={row.place.id}
              type="button"
              onClick={event => onOpenPlace(row.place.id, { trigger: event.currentTarget })}
              aria-label={openLabel}
              title={openLabel}
              className="hero-top-ten__chip snap-start shrink-0 px-3 py-2"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-atlas text-lg text-ice/90 tabular-nums leading-none" aria-hidden>{i + 1}</span>
                <span className="text-[10px] uppercase tracking-wider text-stone-readable truncate">{row.place.country === "USA" ? "US" : row.place.country === "Canada" ? "CA" : "MX"}</span>
              </div>
              <div className="font-atlas text-sm text-ice leading-tight mt-1 truncate" title={row.place.name}>{row.place.name}</div>
              <div className="text-[11px] text-stone-readable mt-0.5 truncate">{row.place.koppen}</div>
              <div className="text-[10px] text-stone-readable mt-1 font-mono-num tabular-nums">
                Blend <span className="text-frost">{Math.round(row.score)}</span>
              </div>
              {row.note ? (
                <div className="text-[10px] text-stone-readable mt-0.5 leading-snug line-clamp-2" title={prose(row.note)}>{prose(row.note)}</div>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
});

function scenarioRankMoveLabel(row: ScenarioReshuffleRow): string {
  if (row.currentRank == null) return "not in today's top four";
  if (row.rankDelta == null || row.rankDelta === 0) return `holds #${row.currentRank}`;
  return row.rankDelta > 0 ? `up ${row.rankDelta} from #${row.currentRank}` : `down ${Math.abs(row.rankDelta)} from #${row.currentRank}`;
}

function scenarioScoreLabel(row: ScenarioReshuffleRow): string {
  const projected = Math.round(row.projectedScore);
  if (row.currentScore == null || row.scoreDelta == null) return `${projected} ranking score`;
  const delta = Math.round(row.scoreDelta);
  // Authored-score lenses (most-unique, hidden gems, …) stay flat under
  // projection — omit a noisy "+0" that reads like a climate miss.
  if (delta === 0) return `${projected} ranking score (same as today)`;
  const signed = delta > 0 ? `+${delta}` : `${delta}`;
  return `${projected} ranking score · ${signed} vs today`;
}

export const ScenarioRemapPanel = memo(function ScenarioRemapPanel({
  summary,
  rankingLabel,
  onOpenPlace,
}: {
  summary: ScenarioReshuffleSummary;
  rankingLabel: string;
  onOpenPlace: OpenPlaceHandler;
}) {
  const { temp } = useUnits();
  const prose = useProse();
  const meta = scenarioMeta(summary.scenario);
  const leaderLine = summary.leaderChanged
    ? `${summary.projectedLeaderName ?? "A new leader"} overtakes ${summary.baselineLeaderName ?? "the present-day leader"}.`
    : `${summary.projectedLeaderName ?? "The leader"} still leads; the scores are recalculated from the projected climate.`;
  const churnLine = summary.newTopCount === 0
    ? "The projected top four are the same places as today; the chips show how much each one changes."
    : `${summary.newTopCount} of the projected top four ${summary.newTopCount === 1 ? "is" : "are"} not in today's top four.`;
  const newTopFact = summary.newTopCount === 1 ? "1 new top-four place" : `${summary.newTopCount} new top-four places`;

  return (
    <section className="scenario-remap panel-thin" aria-labelledby="scenario-remap-title">
      <div className="scenario-remap__head">
        <div className="min-w-0">
          <h2 id="scenario-remap-title" className="scenario-remap__eyebrow">
            {meta.short} ranking
          </h2>
          <p className="scenario-remap__headline">
            {rankingLabel} re-ranked on projected 2041–2060 climate ({meta.short}).
          </p>
          <p className="scenario-remap__copy">
            {leaderLine} {churnLine} The score chip compares each place's ranking score under the projection with today's. The summer, winter and precipitation chips show the projected change from the 1996–2025 averages. Projections are illustrative, not forecasts.
          </p>
        </div>
        <div className="scenario-remap__facts" aria-label={`${meta.short} ranking summary`}>
          <span>{meta.label}</span>
          <span>{summary.leaderChanged ? "new #1" : "leader holds"}</span>
          <span>{newTopFact}</span>
        </div>
      </div>

      <div className="scenario-remap__rows" aria-label={`${meta.short} projected top four`}>
        {summary.rows.map(row => {
          const openLabel = `Open ${row.place.name}, projected ${meta.short} rank ${row.projectedRank}`;
          return (
            <button
              key={row.place.id}
              type="button"
              className="scenario-remap__row"
              onClick={event => onOpenPlace(row.place.id, { trigger: event.currentTarget })}
              aria-label={openLabel}
              title={prose(outlook2050(row.place) ?? "")}
            >
              <span className="scenario-remap__rank" aria-hidden>{row.projectedRank}</span>
              <span className="scenario-remap__main">
                <span className="scenario-remap__place">{row.place.name}</span>
                <span className="scenario-remap__move">{scenarioRankMoveLabel(row)}</span>
                <span className="scenario-remap__score">{scenarioScoreLabel(row)}</span>
              </span>
              <span className="scenario-remap__deltas" aria-label={`${row.place.name} projected changes`}>
                <span>Summer {fmtDelta(row.summerHighDeltaC, temp, { digits: 1 })}</span>
                <span>Winter {fmtDelta(row.winterLowDeltaC, temp, { digits: 1 })}</span>
                <span>Precip {row.precipDeltaPct > 0 && toFixedClean(row.precipDeltaPct) !== "0" ? "+" : ""}{toFixedClean(row.precipDeltaPct)}%</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
});

type LivabilityComponentKey = LivabilityResult["components"][number]["key"];

const COMPASS_AXIS_KEYS: Array<{ key: LivabilityComponentKey; label: string }> = [
  { key: "thermalComfort", label: "Comfort" },
  { key: "atmosphericEase", label: "Air" },
  { key: "hazardCushion", label: "Risk" },
  { key: "resilience", label: "Resilience" },
  { key: "growability", label: "Land" },
  { key: "placeFeel", label: "Feel" },
];

function livabilityComponentValue(result: LivabilityResult, key: LivabilityComponentKey): number {
  return result.components.find(component => component.key === key)?.value ?? 0;
}

function radarPoint(index: number, total: number, value: number, radius = 42): string {
  const angle = -Math.PI / 2 + (index / total) * Math.PI * 2;
  const scaled = radius * Math.max(0, Math.min(100, value)) / 100;
  const x = 50 + Math.cos(angle) * scaled;
  const y = 50 + Math.sin(angle) * scaled;
  return `${x.toFixed(1)},${y.toFixed(1)}`;
}

function radarPolygon(values: readonly number[]): string {
  return values.map((value, index) => radarPoint(index, values.length, value)).join(" ");
}

function scoreTone(score: number): "great" | "good" | "mixed" | "hard" {
  if (score >= 84) return "great";
  if (score >= 72) return "good";
  if (score >= 58) return "mixed";
  return "hard";
}

const LivingCompassWorkbench = memo(function LivingCompassWorkbench({
  rows,
  ranking,
  rankingLabel,
  filters,
  scoutBrief,
  onOpenPlace,
}: {
  rows: SignatureLeader[];
  ranking: RankingProfile;
  rankingLabel: string;
  filters: FilterState;
  scoutBrief: ExplorerScoutBrief | null;
  onOpenPlace: OpenPlaceHandler;
}) {
  const prose = useProse();
  const leader = scoutBrief?.leader ?? rows[0] ?? null;
  const leaderSignature = useMemo(() => {
    if (!leader) return null;
    return rows.find(row => row.place.id === leader.place.id)?.signature ?? getPlaceVisualSignature(leader.place);
  }, [leader, rows]);
  const leaderLivability = useMemo(() => leader ? scoreLivability(leader.place) : null, [leader]);
  const leaderLiveFit = useMemo(() => leader ? assessLiveFit(leader.place, filters) : null, [leader, filters]);
  const leaderDecision = useMemo(
    () => leader ? scoutBrief?.decisionRows.find(row => row.place.id === leader.place.id) ?? null : null,
    [leader, scoutBrief],
  );
  const axes = useMemo(() => {
    if (!leaderLivability) return [];
    return COMPASS_AXIS_KEYS.map(axis => ({
      ...axis,
      value: Math.round(livabilityComponentValue(leaderLivability, axis.key)),
    }));
  }, [leaderLivability]);
  const rankRows = useMemo(() => rows.map(row => ({
    ...row,
    liveFit: assessLiveFit(row.place, filters),
    decision: scoutBrief?.decisionRows.find(decision => decision.place.id === row.place.id) ?? null,
  })), [rows, filters, scoutBrief]);

  if (!leader || !leaderSignature || !leaderLivability || !leaderLiveFit) return null;

  const radarValues = axes.map(axis => axis.value);
  const leaderReason = leaderLiveFit.reasons[0] ?? leader.note ?? `Scores ${Math.round(leader.score)}/100 on the current ranking.`;
  const leaderWatch = leaderDecision?.watch ?? leaderLiveFit.cautions[0] ?? `Verify ${leaderSignature.verify.shortLabel.toLowerCase()} before deciding.`;
  const leaderBestFor = leaderDecision?.bestFor ?? leaderReason;

  return (
    <section
      className="living-compass"
      style={{ ["--signature-rgb" as string]: leaderSignature.mapAccentRgb }}
      aria-labelledby="living-compass-title"
    >
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {ranking === "live-fit"
          ? `Top live-here fit: ${leader.place.name}, score ${leaderLiveFit.score} out of 100.`
          : `Top match for ${rankingLabel}: ${leader.place.name}, ranking score ${Math.round(leader.score)}.`}
      </p>
      <div className="living-compass__leader">
        <div className="living-compass__leader-copy">
          <div id="living-compass-title" className="living-compass__eyebrow">Would I live here?</div>
          <h2 className="living-compass__place">{leader.place.name}</h2>
          <p className="living-compass__best-for">{prose(leaderBestFor)}</p>
          <div className="living-compass__meta-row" aria-label={`${leader.place.name} live-here summary`}>
            <span>{leaderSignature.primaryLabel}</span>
            <span>{leaderSignature.feelBand} feel {leaderSignature.feelScore}</span>
            <span>{leader.place.country === "USA" ? "US" : leader.place.country === "Canada" ? "CA" : "MX"} · {leader.place.koppen}</span>
          </div>
        </div>

        <div
          className="living-compass__score-ring"
          data-tone={scoreTone(leaderLiveFit.score)}
          style={{ ["--score" as string]: `${leaderLiveFit.score}%` }}
          aria-label={`Live-here fit ${leaderLiveFit.score} out of 100`}
        >
          <span>{leaderLiveFit.score}</span>
          <small>fit</small>
        </div>
      </div>

      <div className="living-compass__body">
        <div className="living-compass__radar-panel">
          <svg className="living-compass__radar" viewBox="0 0 100 100" aria-hidden="true">
            {[25, 50, 75, 100].map(value => (
              <polygon key={value} points={radarPolygon(axes.map(() => value))} />
            ))}
            {axes.map((_axis, index) => {
              const [x, y] = radarPoint(index, axes.length, 100).split(",").map(Number);
              return <line key={index} x1="50" y1="50" x2={x} y2={y} />;
            })}
            <polygon className="living-compass__radar-fill" points={radarPolygon(radarValues)} />
            <circle cx="50" cy="50" r="2.2" />
          </svg>
          <div className="living-compass__axis-list">
            {axes.map(axis => (
              <div key={axis.key} className="living-compass__axis">
                <span>{axis.label}</span>
                <span className="font-mono-num">{axis.value}</span>
                <i aria-hidden><b style={{ width: `${axis.value}%` }} /></i>
              </div>
            ))}
          </div>
        </div>

        <div className="living-compass__watch">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span><strong>Watch:</strong> {prose(leaderWatch)}</span>
        </div>
      </div>

      <div className="living-compass__shortlist">
        <div className="living-compass__shortlist-head">
          <div className="living-compass__eyebrow">Top five</div>
          <p>Ranked by <span>{rankingLabel}</span>.</p>
        </div>

        <div
          className="living-compass__rank-list"
          aria-label={`Top five places by ${rankingLabel}`}
        >
          {rankRows.map((row, i) => {
            const openLabel = `Rank ${i + 1}. ${row.place.name}. Score ${Math.round(row.score)}. Open place profile.`;
            return (
              <button
                key={row.place.id}
                type="button"
                className="living-compass__rank-row"
                style={{ ["--signature-rgb" as string]: row.signature.mapAccentRgb }}
                onClick={event => onOpenPlace(row.place.id, { trigger: event.currentTarget })}
                aria-label={openLabel}
                title={openLabel}
              >
                <span className="living-compass__rank-number" aria-hidden>{i + 1}</span>
                <span className="living-compass__rank-main">
                  <span className="living-compass__rank-name" title={row.place.name}>{row.place.name}</span>
                  <span className="living-compass__rank-note" title={row.note ? prose(row.note) : undefined}>
                    {row.note ? prose(row.note) : row.signature.primaryLabel}
                  </span>
                  <span className="living-compass__rank-caveat">
                    Watch {prose(row.decision?.watch ?? row.signature.verify.shortLabel)}
                  </span>
                </span>
                <span className="living-compass__rank-meter" aria-hidden>
                  <span className="font-mono-num">{row.liveFit.score}</span>
                  <i><b style={{ width: `${row.liveFit.score}%` }} /></i>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
});


const ContextStressPanel = memo(function ContextStressPanel({
  rows,
  onOpenPlace,
  onCompareContextLeaders,
  onPreloadCompare,
  onApplyContextScenario,
}: {
  rows: ContextStressRow[];
  onOpenPlace: OpenPlaceHandler;
  onCompareContextLeaders: ComparePlacesHandler;
  onPreloadCompare: () => void;
  onApplyContextScenario: (id: ContextScenarioId) => void;
}) {
  const prose = useProse();
  const leaderSummary = useMemo(() => summarizeContextStressRows(rows, COMPARE_LIMIT), [rows]);
  return (
    <section className="context-stress" aria-labelledby="context-stress-title">
      <div className="context-stress__head">
        <div className="min-w-0">
          <div id="context-stress-title" className="context-stress__eyebrow">
            Same list, other priorities
          </div>
          <p className="context-stress__summary">
            The current list re-ranked for other priorities. See whether the top place holds up or a different one takes over.
            {leaderSummary ? (
              <span className="context-stress__split">{leaderSummary.summary}</span>
            ) : null}
          </p>
        </div>
        <div className="context-stress__head-actions">
          <div className="context-stress__count" aria-label={`${rows.length} priorities`}>
            {rows.length} reads
          </div>
          {leaderSummary && leaderSummary.compareIds.length >= 2 ? (
            <button
              type="button"
              className="btn-ghost !text-xs !py-1.5"
              onPointerEnter={onPreloadCompare}
              onFocus={onPreloadCompare}
              onPointerDown={onPreloadCompare}
              onClick={event => onCompareContextLeaders(leaderSummary.compareIds, { trigger: event.currentTarget })}
              aria-label={`Compare the top picks across priorities: ${leaderSummary.compareIds.length} places`}
              title={leaderSummary.summary}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[rgba(26,143,168,0.9)]" aria-hidden />
              Compare top picks
            </button>
          ) : null}
        </div>
      </div>

      <p id="context-stress-scroll-hint" className="sr-only">
        Swipe or scroll sideways for more priorities. Apply one to re-rank the list.
      </p>
      <div
        className="context-stress__rail"
        aria-label="Top place for each priority"
        aria-describedby="context-stress-scroll-hint"
      >
        {rows.map(row => {
          const openLabel = `Open ${row.leader.place.name} from ${row.label}`;
          return (
          <div key={row.id} className="context-stress__card" data-current={row.id === "current" ? "true" : undefined}>
            <div className="context-stress__card-head">
              <div className="min-w-0">
                <div className="context-stress__label">{row.label}</div>
                <div className="context-stress__shift">{row.shiftLabel}</div>
              </div>
              <span className="context-stress__score" aria-label={`Score ${Math.round(row.leader.score)}`}>
                {Math.round(row.leader.score)}
              </span>
            </div>

            <button
              type="button"
              className="context-stress__leader"
              onClick={event => onOpenPlace(row.leader.place.id, { trigger: event.currentTarget })}
              aria-label={`${row.label}: open ${row.leader.place.name}, score ${Math.round(row.leader.score)}`}
              title={prose(row.description)}
            >
              <span className="context-stress__leader-name">{row.leader.place.name}</span>
              <span className="context-stress__leader-note">
                {row.leader.note ? prose(row.leader.note) : row.leader.place.koppen}
              </span>
            </button>

            <div className="context-stress__stats" aria-label={`${row.label} key scores`}>
              <span>Fit {row.decision.liveFitScore}</span>
              <span>Comfort {row.decision.comfortScore}</span>
              <span>Feel {row.decision.placeFeelScore}</span>
              <span>Easy {row.decision.easyMonths} mo</span>
              <span>Risk {row.decision.riskLoad}</span>
            </div>

            <div className="context-stress__watch">
              <span>Watch:</span> {prose(row.decision.watch)}
            </div>

            <div className="context-stress__actions">
              <button
                type="button"
                className="btn-ghost !text-xs !py-1.5"
                onClick={event => onOpenPlace(row.leader.place.id, { trigger: event.currentTarget })}
                aria-label={openLabel}
                title={openLabel}
              >
                <Target className="w-3.5 h-3.5 text-[rgba(26,143,168,0.9)]" aria-hidden />
                Open
              </button>
              {row.scenario ? (
                <button
                  type="button"
                  className="btn-primary !text-xs !py-1.5"
                  onClick={() => onApplyContextScenario(row.scenario!.id)}
                  aria-label={`Re-rank the list by ${row.label}`}
                  title={prose(row.description)}
                >
                  Apply
                </button>
              ) : null}
            </div>
          </div>
          );
        })}
      </div>
    </section>
  );
});

const ScoutBriefPanel = memo(function ScoutBriefPanel({
  brief,
  onOpenPlace,
  onCompareLeaders,
  onPreloadCompare,
  onSaveScoutFinalists,
}: {
  brief: ExplorerScoutBrief;
  onOpenPlace: OpenPlaceHandler;
  onCompareLeaders: ComparePlacesHandler;
  onPreloadCompare: () => void;
  onSaveScoutFinalists: (ids: readonly string[]) => void;
}) {
  const prose = useProse();
  const canSaveFinalists = brief.compareIds.length >= 2;
  const openLeaderLabel = `Open the top pick, ${brief.leader.place.name}`;
  const compareLeadersLabel = `Compare the top ${brief.compareIds.length} places from the summary`;
  const saveFinalistsLabel = `Save the top ${brief.compareIds.length} places to your saved places`;
  return (
    <section id="explorer-scout-brief" tabIndex={-1} className="scout-brief" aria-labelledby="explorer-scout-brief-title">
      <div className="scout-brief__head">
        <div className="min-w-0">
          <div id="explorer-scout-brief-title" className="scout-brief__eyebrow">
            Top-picks summary
          </div>
          <p className="scout-brief__summary">{prose(brief.summary)}</p>
        </div>
        <div className="scout-brief__actions">
          <button
            type="button"
            className="btn-ghost !text-xs !py-1.5"
            onClick={event => onOpenPlace(brief.leader.place.id, { trigger: event.currentTarget })}
            aria-label={openLeaderLabel}
            title={openLeaderLabel}
          >
            <Target className="w-3.5 h-3.5 text-[rgba(26,143,168,0.9)]" aria-hidden />
            Open top pick
          </button>
          {brief.compareIds.length >= 2 ? (
            <button
              type="button"
              className="btn-primary !text-xs !py-1.5"
              onPointerEnter={onPreloadCompare}
              onFocus={onPreloadCompare}
              onPointerDown={onPreloadCompare}
              onClick={event => onCompareLeaders(brief.compareIds, { trigger: event.currentTarget })}
              aria-label={compareLeadersLabel}
              title={compareLeadersLabel}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden />
              Compare top places
            </button>
          ) : null}
          {canSaveFinalists ? (
            <button
              type="button"
              className="btn-ghost !text-xs !py-1.5"
              onClick={() => onSaveScoutFinalists(brief.compareIds)}
              aria-label={saveFinalistsLabel}
              title={saveFinalistsLabel}
            >
              <BookmarkCheck className="w-3.5 h-3.5 text-ochre-700" aria-hidden />
              Save top picks
            </button>
          ) : null}
        </div>
      </div>

      <div className="scout-brief__body">
        <div className="scout-brief__lead-stack">
          <button
            type="button"
            className="scout-brief__leader"
            onClick={event => onOpenPlace(brief.leader.place.id, { trigger: event.currentTarget })}
            aria-label={`Open ${brief.leader.place.name}, current best match`}
            title={`Open ${brief.leader.place.name}, current best match`}
          >
            <span className="scout-brief__leader-rank" aria-hidden>1</span>
            <span className="min-w-0">
              <span className="scout-brief__leader-kicker">Best current match</span>
              <span className="scout-brief__leader-name">{brief.leader.place.name}</span>
              <span className="scout-brief__leader-note">{prose(brief.fitLine)}</span>
            </span>
            <span className="scout-brief__score" aria-label={`Score ${Math.round(brief.leader.score)}`}>
              {Math.round(brief.leader.score)}
            </span>
          </button>
          <div className="scout-brief__advisor" aria-label="Bottom line">
            <div className="scout-brief__advisor-head">
              <span className="scout-brief__advisor-title">Bottom line</span>
              <span className="scout-brief__advisor-confidence">{prose(brief.advisorRead.confidence)}</span>
            </div>
            <p><span>Read</span> {prose(brief.advisorRead.verdict)}</p>
            <p><span>Why</span> {prose(brief.advisorRead.why)}</p>
            <p><span>Check</span> {prose(brief.advisorRead.checkFirst)}</p>
            <p><span>Next</span> {prose(brief.advisorRead.nextAction)}</p>
          </div>
          <div className="scout-brief__visit-plan" role="group" aria-label="Visit plan">
            <div className="scout-brief__visit-plan-head">
              <span className="scout-brief__visit-plan-title">Visit plan</span>
              <span className="scout-brief__visit-plan-copy">Where to go first, what to check on the ground, and which tradeoff to weigh.</span>
            </div>
            <div className="scout-brief__visit-plan-list">
              {brief.scoutPlan.map((step, index) => {
                const Icon = step.kind === "field-check" ? Compass : step.kind === "tradeoff" ? ArrowLeftRight : Target;
                const labelClass = step.kind === "field-check" ? "scout-brief__field-check-label" : "scout-brief__next-step-label";
                const actionClass = step.kind === "field-check" ? "scout-brief__field-check-action" : "scout-brief__next-step-action";
                const detailClass = step.kind === "field-check" ? "scout-brief__field-check-detail" : "scout-brief__next-step-detail";
                const toneClass = step.kind === "field-check" ? "scout-brief__field-check" : "scout-brief__next-step";
                const action = prose(step.action);
                const detail = prose(step.detail);
                return (
                  <button
                    key={`${step.kind}-${step.place.id}-${index}`}
                    type="button"
                    className={`${toneClass} scout-brief__visit-plan-step`}
                    onClick={event => onOpenPlace(step.place.id, { trigger: event.currentTarget })}
                    title={detail}
                    aria-label={`Visit plan step ${index + 1}. ${step.label}: ${action} ${detail} Open place profile.`}
                  >
                    <span className="scout-brief__visit-plan-index" aria-hidden>{index + 1}</span>
                    <span className="min-w-0">
                      <span className={labelClass}><Icon className="w-3.5 h-3.5" aria-hidden />{step.label}</span>
                      <span className={actionClass}>{action}</span>
                      <span className={detailClass}>{detail}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="scout-brief__audience" aria-label="Who these places suit, and who should think twice">
            <div>
              <span className="scout-brief__audience-label">Best for</span>{" "}
              <p>{prose(brief.audienceRead.love)}</p>
            </div>
            <div>
              <span className="scout-brief__audience-label">Think twice if</span>{" "}
              <p>{prose(brief.audienceRead.pause)}</p>
            </div>
          </div>
        </div>

        <div className="scout-brief__metrics" aria-label="Climate and risk summary for the top places">
          {brief.metrics.map(metric => (
            <div key={metric.label} className="scout-brief__metric" title={metric.detail}>
              <span className="scout-brief__metric-label">{metric.label}</span>
              <span className="scout-brief__metric-value">{prose(metric.value)}</span>
            </div>
          ))}
        </div>

        <div className="scout-brief__signals" aria-label="Which top place is best at what">
          <div className="scout-brief__signals-head">
            <span className="scout-brief__signals-title">Best at what</span>
            <span className="scout-brief__signals-line">{prose(brief.decisionLine)}</span>
          </div>
          <div className="scout-brief__signal-grid">
            {brief.decisionSignals.map(signal => (
              <button
                key={signal.label}
                type="button"
                className="scout-brief__signal"
                onClick={event => onOpenPlace(signal.place.id, { trigger: event.currentTarget })}
                title={prose(signal.detail)}
                aria-label={`${signal.label}: ${signal.place.name}, ${signal.value}. Open place profile.`}
              >
                <span className="scout-brief__signal-label">{signal.label}</span>
                <span className="scout-brief__signal-place">{signal.place.name}</span>
                <span className="scout-brief__signal-value">{signal.value}</span>
              </button>
            ))}
          </div>
        </div>

        {brief.decisionRows.length > 0 ? (
          <div className="scout-brief__matrix" aria-label="Top places side by side">
            <div className="scout-brief__matrix-head">
              <span className="scout-brief__matrix-title">Side by side</span>
              <span className="scout-brief__matrix-line">Each top place with its fit, comfort, risk and land scores, and the first thing to check.</span>
            </div>
            <div className="scout-brief__matrix-grid">
              {brief.decisionRows.map(row => (
                <button
                  key={row.place.id}
                  type="button"
                  className="scout-brief__matrix-row"
                  onClick={event => onOpenPlace(row.place.id, { trigger: event.currentTarget })}
                  title={prose(row.decisionCue)}
                  aria-label={`Rank ${row.rank}. ${row.place.name}. ${row.decisionCue} Open place profile.`}
                >
                  <span className="scout-brief__matrix-rank" aria-hidden>{row.rank}</span>
                  <span className="scout-brief__matrix-main">
                    <span className="scout-brief__matrix-name">{row.place.name}</span>
                    <span className="scout-brief__matrix-fit">{prose(row.bestFor)}</span>
                  </span>
                  <span className="scout-brief__matrix-stats" aria-hidden>
                    <span>Fit {row.liveFitScore}</span>
                    <span>Comfort {row.comfortScore}</span>
                    <span>Feel {row.placeFeelScore}</span>
                    <span>Easy {row.easyMonths} mo</span>
                    <span>Risk {row.riskLoad}</span>
                    <span>Land {row.growability}</span>
                  </span>
                  <span className="scout-brief__matrix-watch">Watch: {prose(row.watch)}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="scout-brief__caution">
          <ShieldAlert className="w-3.5 h-3.5 text-ember-700 shrink-0" aria-hidden />
          <span>{prose(brief.cautionLine)}</span>
        </div>
      </div>
    </section>
  );
});

const DesktopScoutBoard = memo(function DesktopScoutBoard({
  brief,
  onOpenPlace,
  onCompareLeaders,
  onPreloadCompare,
  onSaveScoutFinalists,
  bookmarkIds,
  onToggleBookmark,
}: {
  brief: ExplorerScoutBrief;
  onOpenPlace: OpenPlaceHandler;
  onCompareLeaders: ComparePlacesHandler;
  onPreloadCompare: () => void;
  onSaveScoutFinalists: (ids: readonly string[]) => void;
  bookmarkIds: Set<string>;
  onToggleBookmark: (id: string) => void;
}) {
  const prose = useProse();
  const leaderPinned = bookmarkIds.has(brief.leader.place.id);
  const canSaveFinalists = brief.compareIds.length >= 2;
  const leaderOpenLabel = `Open the top pick, ${brief.leader.place.name}`;
  const dossierLabel = `Open the profile for ${brief.leader.place.name}`;
  const compareLabel = `Compare the top ${brief.compareIds.length} places from the summary`;
  const saveFinalistsLabel = `Save the top ${brief.compareIds.length} places to your saved places`;
  const pinLabel = leaderPinned
    ? `Remove ${brief.leader.place.name} from your saved places`
    : `Save ${brief.leader.place.name} to your saved places`;
  return (
    <section
      id="explorer-scout-brief"
      tabIndex={-1}
      className="desktop-scout-board"
      aria-label="Top-picks summary"
    >
      <div className="desktop-scout-board__leader">
        <div>
          <div className="desktop-scout-board__eyebrow">Top-picks summary</div>
          <button
            type="button"
            className="desktop-scout-board__leader-button"
            onClick={event => onOpenPlace(brief.leader.place.id, { trigger: event.currentTarget })}
            aria-label={leaderOpenLabel}
            title={leaderOpenLabel}
          >
            <span className="desktop-scout-board__place">{brief.leader.place.name}</span>
            <span className="desktop-scout-board__note">{prose(brief.fitLine)}</span>
          </button>
          <div className="desktop-scout-board__actions" aria-label={`Summary actions for ${brief.leader.place.name}`}>
            <button
              type="button"
              className="desktop-scout-board__action"
              onClick={event => onOpenPlace(brief.leader.place.id, { trigger: event.currentTarget })}
              aria-label={dossierLabel}
              title={dossierLabel}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden />
              Profile
            </button>
            <button
              type="button"
              className="desktop-scout-board__action"
              onPointerEnter={onPreloadCompare}
              onFocus={onPreloadCompare}
              onPointerDown={onPreloadCompare}
              onClick={event => onCompareLeaders(brief.compareIds, { trigger: event.currentTarget })}
              aria-label={compareLabel}
              title={compareLabel}
              disabled={brief.compareIds.length < 2}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden />
              Compare {brief.compareIds.length}
            </button>
            <button
              type="button"
              className="desktop-scout-board__action"
              onClick={() => onSaveScoutFinalists(brief.compareIds)}
              aria-label={saveFinalistsLabel}
              title={saveFinalistsLabel}
              disabled={!canSaveFinalists}
            >
              <BookmarkCheck className="w-3.5 h-3.5" aria-hidden />
              Save {brief.compareIds.length}
            </button>
            <button
              type="button"
              className="desktop-scout-board__action"
              data-active={leaderPinned}
              aria-pressed={leaderPinned}
              onClick={() => onToggleBookmark(brief.leader.place.id)}
              aria-label={pinLabel}
              title={pinLabel}
            >
              <BookmarkCheck className="w-3.5 h-3.5" aria-hidden />
              {leaderPinned ? "Saved" : "Save"}
            </button>
          </div>
          <div className="desktop-scout-board__advisor" aria-label="Bottom line">
            <div className="desktop-scout-board__advisor-title">Bottom line</div>
            <p><span>Read</span> {prose(brief.advisorRead.verdict)}</p>
            <p><span>Why</span> {prose(brief.advisorRead.why)}</p>
            <p><span>Check</span> {prose(brief.advisorRead.checkFirst)}</p>
            <p><span>Next</span> {prose(brief.advisorRead.nextAction)}</p>
            <p><span>Confidence</span> {prose(brief.advisorRead.confidence)}</p>
          </div>
          <div className="desktop-scout-board__visit-plan" role="group" aria-label="Visit plan">
            <div className="desktop-scout-board__visit-plan-title">Visit plan</div>
            {brief.scoutPlan.slice(0, 3).map((step, index) => {
              const Icon = step.kind === "field-check" ? Compass : step.kind === "tradeoff" ? ArrowLeftRight : Target;
              const labelClass = step.kind === "field-check" ? "desktop-scout-board__field-check-label" : "desktop-scout-board__next-step-label";
              const actionClass = step.kind === "field-check" ? "desktop-scout-board__field-check-action" : "desktop-scout-board__next-step-action";
              const toneClass = step.kind === "field-check" ? "desktop-scout-board__field-check" : "desktop-scout-board__next-step";
              const action = prose(step.action);
              const detail = prose(step.detail);
              return (
                <button
                  key={`${step.kind}-${step.place.id}-${index}`}
                  type="button"
                  className={`${toneClass} desktop-scout-board__visit-plan-step`}
                  onClick={event => onOpenPlace(step.place.id, { trigger: event.currentTarget })}
                  title={detail}
                  aria-label={`Visit plan step ${index + 1}. ${step.label}: ${action} ${detail} Open place profile.`}
                >
                  <span className="desktop-scout-board__visit-plan-index" aria-hidden>{index + 1}</span>
                  <span className="min-w-0">
                    <span className={labelClass}><Icon className="w-3 h-3" aria-hidden />{step.label}</span>
                    <span className={actionClass}>{action}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="desktop-scout-board__audience" aria-label="Who these places suit, and who should think twice">
            <p><span>Best for</span> {prose(brief.audienceRead.love)}</p>
            <p><span>Think twice if</span> {prose(brief.audienceRead.pause)}</p>
          </div>
        </div>
        <div className="desktop-scout-board__score" aria-label={`Score ${Math.round(brief.leader.score)}`}>
          {Math.round(brief.leader.score)}
        </div>
      </div>

      <div className="desktop-scout-board__metrics" aria-label="Climate and risk summary for the top places">
        {brief.metrics.slice(0, 4).map(metric => (
          <div key={metric.label} className="desktop-scout-board__metric" title={metric.detail}>
            <span className="desktop-scout-board__metric-label">{metric.label}</span>
            <span className="desktop-scout-board__metric-value">{prose(metric.value)}</span>
          </div>
        ))}
      </div>

      <div className="desktop-scout-board__evidence" aria-label="Top places in detail">
        <div className="desktop-scout-board__signals" aria-label="Which top place is best at what">
          {brief.decisionSignals.slice(0, 3).map(signal => (
            <button
              key={signal.label}
              type="button"
              className="desktop-scout-board__signal"
              onClick={event => onOpenPlace(signal.place.id, { trigger: event.currentTarget })}
              title={prose(signal.detail)}
              aria-label={`${signal.label}: ${signal.place.name}, ${signal.value}. Open place profile.`}
            >
              <span className="desktop-scout-board__signal-label">{signal.label}</span>
              <span className="desktop-scout-board__signal-place">{signal.place.name}</span>
              <span className="desktop-scout-board__signal-value">{signal.value}</span>
            </button>
          ))}
        </div>

        <div className="desktop-scout-board__matrix" aria-label="Top places side by side">
        <div className="desktop-scout-board__matrix-title">Side by side</div>
        {brief.decisionRows.slice(0, 3).map(row => (
          <button
            key={row.place.id}
            type="button"
            className="desktop-scout-board__matrix-row"
            onClick={event => onOpenPlace(row.place.id, { trigger: event.currentTarget })}
            title={prose(row.decisionCue)}
            aria-label={`Open ${row.place.name}, rank ${row.rank}`}
          >
            <span className="desktop-scout-board__matrix-rank" aria-hidden>{row.rank}</span>
            <span className="desktop-scout-board__matrix-name">{row.place.name}</span>
            <span className="desktop-scout-board__matrix-stats">
              Fit {row.liveFitScore} · comfort {row.comfortScore} · feel {row.placeFeelScore} · risk {row.riskLoad}
            </span>
            <span className="desktop-scout-board__matrix-watch">Watch: {prose(row.watch)}</span>
          </button>
        ))}
        </div>
      </div>

      <div className="desktop-scout-board__caution">
        <ShieldAlert className="w-3.5 h-3.5 text-ember-700 shrink-0" aria-hidden />
        <span>{prose(brief.cautionLine)}</span>
      </div>
    </section>
  );
});

