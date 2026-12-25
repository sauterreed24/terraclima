import { useMemo } from "react";
import { ChevronDown, ChevronRight, Plane, Home, UserMinus, ThermometerSun, GitCompare, Landmark, Mountain } from "lucide-react";
import type { Place } from "../../types";
import { PLACES_BY_ID } from "../../data/places";
import { composePlaceExperience } from "../../lib/place-overview";
import { fmtTemp, useProse, useUnits } from "../../lib/units";

/**
 * Overview spotlight — the humanistic lead of every place dossier. Answers
 * "what does this place actually feel like?" first (the immersive read, who it
 * fits, the four seasons), then why: mechanism, nearby contrast, and a short
 * history whose later paragraphs fold.
 */
export function PlaceOverviewSpotlight({
  place,
  anchorId,
  seasonsAnchorId,
  whyAnchorId,
  historyAnchorId,
  onOpenPlace,
  contrastAnchorId,
}: {
  place: Place;
  anchorId: string;
  seasonsAnchorId: string;
  whyAnchorId: string;
  historyAnchorId: string;
  onOpenPlace?: (id: string, options?: { trigger?: HTMLElement | null }) => void;
  /** Set when the profile has no Local contrast section, so older links to it land here. */
  contrastAnchorId?: string;
}) {
  const prose = useProse();
  const { temp } = useUnits();
  const exp = useMemo(() => composePlaceExperience(place), [place]);
  const [historyLead, ...historyRest] = exp.historyParagraphs;

  return (
    <section id={anchorId} className="place-overview detail-doc-section anim-fade-in" aria-labelledby={`${anchorId}-title`}>
      <div className="place-overview__head">
        {/* The profile header, just above, already opens with the place's one-line summary. */}
        <h3 id={`${anchorId}-title`} className="place-overview__lede">
          What it actually feels like
        </h3>
      </div>

      {/* Empty only when the profile file failed to download. */}
      {exp.immersive ? <p className="place-overview__immersive">{prose(exp.immersive)}</p> : null}

      <div className="place-overview__feel">
        <ThermometerSun className="w-4 h-4 shrink-0" aria-hidden="true" />
        <p>{prose(exp.feelLine)}</p>
      </div>

      <div className="place-overview__fit">
        <div className="place-overview__fit-card" data-kind="travel">
          <div className="place-overview__fit-label"><Plane className="w-3.5 h-3.5" aria-hidden="true" /> Why people visit</div>
          <p>{prose(exp.travelerFit)}</p>
        </div>
        <div className="place-overview__fit-card" data-kind="resident">
          <div className="place-overview__fit-label"><Home className="w-3.5 h-3.5" aria-hidden="true" /> Who lives here happily</div>
          <p>{prose(exp.residentFit)}</p>
        </div>
        <div className="place-overview__fit-card" data-kind="caution">
          <div className="place-overview__fit-label"><UserMinus className="w-3.5 h-3.5" aria-hidden="true" /> Who might not</div>
          <p>{prose(exp.wouldNotFit)}</p>
        </div>
      </div>

      <p className="place-overview__texture">{prose(exp.texture)}</p>

      <div id={seasonsAnchorId} className="place-overview__seasons scroll-mt-28" aria-label="Season-by-season feel">
        <div className="place-overview__seasons-label">The year, season by season</div>
        <div className="place-overview__season-grid">
          {exp.seasons.map(season => (
            <article key={season.key} className="place-overview__season" data-tone={season.tone}>
              <header className="place-overview__season-head">
                <span className="place-overview__season-glyph" aria-hidden>{season.glyph}</span>
                <div className="min-w-0">
                  <div className="place-overview__season-name">{season.label}</div>
                  <div className="place-overview__season-months">{season.monthsLabel}</div>
                </div>
                <div className="place-overview__season-temps" aria-label={`Typical high ${fmtTemp(season.highC, temp)}, low ${fmtTemp(season.lowC, temp)}`}>
                  <span className="font-mono-num place-overview__season-high">{fmtTemp(season.highC, temp)}</span>
                  <span className="font-mono-num place-overview__season-low">{fmtTemp(season.lowC, temp)}</span>
                </div>
              </header>
              <div className="place-overview__season-headline">{season.headline}</div>
              <p className="place-overview__season-detail">{prose(season.detail)}</p>
            </article>
          ))}
        </div>
      </div>

      <div id={whyAnchorId} className="place-overview__essay scroll-mt-28">
        <article className="place-overview__essay-card" data-kind="why">
          <h3 className="place-overview__block-title">
            <Mountain className="w-3.5 h-3.5" aria-hidden="true" />
            Why it feels different
          </h3>
          {exp.whyDifferent ? <p>{prose(exp.whyDifferent)}</p> : null}
          <p className="place-overview__drivers">{prose(exp.whyDrivers)}</p>
        </article>
        {exp.contrastItems.length > 0 ? <article id={contrastAnchorId} className="place-overview__essay-card scroll-mt-28" data-kind="contrast">
          <h3 className="place-overview__block-title">
            <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
            Nearby contrast
          </h3>
          <ul className="place-overview__contrast-list">
            {exp.contrastItems.map((item, i) => (
              <li key={`${i}:${item.label}`}>
                {item.placeId && onOpenPlace ? (
                  <button
                    type="button"
                    className="place-overview__contrast-label place-overview__contrast-link"
                    title={`Open the ${PLACES_BY_ID[item.placeId]?.name ?? item.label} profile`}
                    onClick={event => onOpenPlace(item.placeId!, { trigger: event.currentTarget })}
                  >
                    {prose(item.label)}
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </button>
                ) : (
                  <div className="place-overview__contrast-label">{prose(item.label)}</div>
                )}
                <p>{prose(item.note)}</p>
              </li>
            ))}
          </ul>
        </article> : null}
      </div>

      <article id={historyAnchorId} className="place-overview__history scroll-mt-28" aria-labelledby={`${anchorId}-history`}>
        <h3 id={`${anchorId}-history`} className="place-overview__block-title">
          <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
          A short history
        </h3>
        <p className="place-overview__history-lead">{prose(historyLead ?? "")}</p>
        {historyRest.length > 0 ? (
          <details className="place-overview__history-more">
            <summary>
              The rest of the history
              <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            </summary>
            {historyRest.map((para, i) => <p key={i}>{prose(para)}</p>)}
          </details>
        ) : null}
      </article>
    </section>
  );
}
