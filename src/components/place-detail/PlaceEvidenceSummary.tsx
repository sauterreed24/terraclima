import { citationKindLabel } from "./place-detail-ui";
import { useEffect, useId, useState } from "react";
import { BookOpen, ChevronDown, Download, ShieldCheck } from "lucide-react";
import type { Place } from "../../types";
import type { PlaceResearchReceipt } from "../../lib/research/contracts";
import {
  buildPlaceEvidenceSummary,
  evidenceClassMeta,
  type EvidenceClass,
} from "../../lib/evidence-summary";
import { CLIMATE_V2_OVERLAY_BY_ID } from "../../data/generated/climate-v2";
import { climateDataBasis } from "../../lib/climate-data-basis";
import { CLIMATE_NORMALS_PERIOD } from "../../lib/atlas-metadata";
import { researchReviewedOn } from "../../lib/profile-stats";
import { loadResearchReceipts } from "../../data/generated/research";
import { groupClaimsByScope, sourcesForClaim } from "../../lib/research/claim-scope";
import { safeExternalHref } from "../../lib/safe-url";
import { downloadBlobFile } from "../../lib/download-blob";
import { fmtDelta, toFixedClean, useProse, useUnits } from "../../lib/units";

/** One line a reader can paste into a report: what the figures are, where they come from, when they were read. */
function citationText(place: Place, reviewedOn: string | null | undefined): string {
  // The reader's own date: in the evening the UTC day is already tomorrow.
  const now = new Date();
  const accessed = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  const url = `${window.location.origin}${window.location.pathname}?p=${encodeURIComponent(place.id)}`;
  return [
    `Terraclima, “${[place.name, place.region].filter(Boolean).join(", ")}”, climate averages ${CLIMATE_NORMALS_PERIOD}`,
    `Daymet V4 R1 daily weather, 1 km grid, https://doi.org/10.3334/ORNLDAAC/2129 (${climateDataBasis(place).label})`,
    ...(reviewedOn ? [`Reviewed ${reviewedOn}`] : []),
    `${url}, accessed ${accessed}`,
  ].join(". ") + ".";
}

/**
 * Compact “How to read this profile” disclosure for the dossier.
 * Answers what is measured, derived, editorial, projected, or screening-grade
 * without becoming another dashboard.
 */
export function PlaceEvidenceSummary({
  place,
  anchorId,
  allSections = null,
  printing = false,
}: {
  place: Place;
  anchorId?: string;
  /** Set by the profile's Open all / Close all control; a new object is a new press. */
  allSections?: { open: boolean } | null;
  printing?: boolean;
}) {
  const summary = buildPlaceEvidenceSummary(place);
  const [receipt, setReceipt] = useState<PlaceResearchReceipt | null>(null);
  const claimGroups = receipt ? groupClaimsByScope(receipt) : [];
  // The date ships with the atlas, so it shows before the sources are opened.
  const reviewedOn = receipt?.reviewedOn ?? researchReviewedOn(place);
  const prose = useProse();
  const { temp } = useUnits();
  const panelId = useId();
  const [openByReader, setOpen] = useState(false);
  const [seenAll, setSeenAll] = useState(allSections);
  if (allSections !== seenAll) {
    setSeenAll(allSections);
    if (allSections) setOpen(allSections.open);
  }
  const open = printing || openByReader;

  // The claim-by-claim sources for all places are one 2.5 MB file (≈120 KB
  // gzip). Fetch it only when the reader opens this panel, not on every profile.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadResearchReceipts().then(byId => {
      if (!cancelled) setReceipt(byId[place.id] ?? null);
    }).catch(() => {
      // Offline or a failed download: the panel reads fine without the
      // claim-by-claim sources; they load the next time it opens.
    });
    return () => {
      cancelled = true;
    };
  }, [place.id, open]);

  const exportDossierData = async () => {
    let researchReceipt = receipt;
    if (!researchReceipt) {
      try {
        researchReceipt = (await loadResearchReceipts())[place.id] ?? null;
      } catch {
        researchReceipt = null;
      }
    }
    downloadBlobFile(
      JSON.stringify({ place, researchReceipt: researchReceipt ?? null }, null, 2),
      `${place.id}-profile.json`,
      "application/json",
    );
  };

  return (
    <section
      id={anchorId}
      className="tc-evidence-summary anim-fade-in"
      aria-label="Evidence and how to read this profile"
    >
      <button
        type="button"
        className="tc-evidence-summary__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(v => !v)}
      >
        <span className="tc-evidence-summary__toggle-lead">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span>
            <span className="tc-evidence-summary__eyebrow">Evidence</span>
            <span className="tc-evidence-summary__title">How to read this profile</span>
          </span>
        </span>
        <span className="tc-evidence-summary__toggle-meta">
          <span className="tc-evidence-summary__pill" data-tone="ice" title="How well the written profile is sourced">
            Sources: {summary.confidence}
          </span>
          <span
            className="tc-evidence-summary__pill"
            data-tone={place.climateDataConfidence === "high" ? "ice" : "ochre"}
            title={climateDataBasis(place).detail}
          >
            Climate data: {place.climateDataConfidence ?? "pending"}
          </span>
          <span className="tc-evidence-summary__pill" data-tone="sage">
            Coverage: {summary.completenessLabel}
          </span>
          {reviewedOn ? (
            <span className="tc-evidence-summary__pill" data-tone="ice" title={`Research receipt last reviewed ${reviewedOn}`}>
              Reviewed {reviewedOn}
            </span>
          ) : null}
          <ChevronDown
            className="w-4 h-4 tc-evidence-summary__chevron"
            data-open={open}
            aria-hidden
          />
        </span>
      </button>

      <p className="tc-evidence-summary__lede">{summary.howToRead}</p>
      <button type="button" className="btn-ghost !text-xs mt-2 min-h-11" onClick={() => { void exportDossierData(); }}>
        <Download className="w-3 h-3" aria-hidden />
        Download this profile's data (JSON)
      </button>

      {open ? (
        <div id={panelId} className="tc-evidence-summary__panel">
          <div className="tc-evidence-summary__grid">
            <div>
              <div className="tc-evidence-summary__label">Confidence vs completeness</div>
              <p className="tc-evidence-summary__body">
                Editorial confidence ({place.editorialConfidence ?? summary.confidence}) judges narrative
                source strength
                {summary.confidenceNotes ? `: ${prose(summary.confidenceNotes)}` : "."}
                {" "}
                Climate-data confidence ({place.climateDataConfidence ?? "pending"}) reflects grid
                validation status — grid-only places cannot inherit high climate confidence from citation count.
                {" "}{climateDataBasis(place).detail}
                Completeness ({summary.completenessLabel}) only describes optional field coverage
                — {summary.completenessNote}
              </p>
            </div>
            <div>
              <div className="tc-evidence-summary__label">Normals period</div>
              <p className="tc-evidence-summary__body">
                Charts use Recent · {summary.normalsPeriod} rolling climatology (not a WMO standard normal).
                Official {`1991–2020`} WMO normals remain the comparison/reference from the same Daymet source.
              </p>
              {(() => {
                const shift = CLIMATE_V2_OVERLAY_BY_ID[place.id]?.recentShift;
                if (!shift) return null;
                const pct = (n: number) => `${Math.round(n) > 0 ? "+" : ""}${toFixedClean(n, 0)}%`;
                // The one place a tenth of a degree is kept: a shift between two
                // 30-year averages is usually under one degree, so whole degrees
                // would print "+0°" for a real change.
                const deg = (c: number) => fmtDelta(c, temp, { digits: 1, signed: true });
                const { jjaHighDeltaC: high, janLowDeltaC: low, annualPrecipDeltaPct: rain } = shift;
                const known = [
                  high !== null && `summer high ${deg(high)}`,
                  low !== null && `January low ${deg(low)}`,
                  rain !== null && `annual precip ${pct(rain)}`,
                ].filter(Boolean);
                return (
                  <p className="tc-evidence-summary__body mt-2">
                    {known.length > 0 && `vs 1991–2020: ${known.join(", ")}. `}
                    {known.length < 3 &&
                      `${known.length ? "Other changes" : "Changes"} since 1991–2020 are not shown: a fault in the climate grid would look like change.`}
                  </p>
                );
              })()}
            </div>
          </div>

          <div>
            <div className="tc-evidence-summary__label">Cite these figures</div>
            <p className="tc-evidence-summary__body select-all break-words">{citationText(place, reviewedOn)}</p>
          </div>

          <div className="tc-evidence-summary__classes" role="list" aria-label="Evidence classes in this profile">
            {summary.classesPresent.map(cls => (
              <EvidenceClassRow key={cls} cls={cls} note={summary.classNotes[cls]} />
            ))}
          </div>

          {summary.missingFields.length > 0 ? (
            <div className="tc-evidence-summary__missing">
              <div className="tc-evidence-summary__label">Absent optional fields</div>
              <ul>
                {summary.missingFields.map(field => (
                  <li key={field.id}>
                    <strong>{field.label}.</strong> {field.note}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="tc-evidence-summary__sources">
            <div className="tc-evidence-summary__label flex items-center gap-1.5">
              <BookOpen className="w-3 h-3" aria-hidden />
              Sources by type ({summary.urlCitationCount} with URLs · {summary.citationCount} total)
            </div>
            <ul className="tc-evidence-summary__source-groups">
              {summary.sourceGroups.map(group => (
                <li key={group.kind}>
                  <div className="tc-evidence-summary__source-kind">
                    <span className="chip" data-tone="ice">
                      {citationKindLabel(group.kind)}
                    </span>
                    <span>
                      {group.citations.length} · {group.urlCount} URL
                      {group.urlCount === 1 ? "" : "s"}
                    </span>
                  </div>
                  <ul className="tc-evidence-summary__source-list">
                    {group.citations.map((c, i) => {
                      const href = safeExternalHref(c.url);
                      return (
                        <li key={`${group.kind}-${i}`}>
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="tc-detail-source-link underline decoration-[rgba(140,200,224,0.55)] decoration-dotted hover:text-ice"
                            >
                              {c.label}
                            </a>
                          ) : (
                            c.label
                          )}
                          {c.note ? <span className="text-stone italic"> ({prose(c.note)})</span> : null}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          </div>

          {receipt ? (
            <div className="tc-evidence-summary__sources">
              <div className="tc-evidence-summary__label flex items-center gap-1.5">
                <ShieldCheck className="w-3 h-3" aria-hidden />
                Claim-mapped sources by scope · reviewed {receipt.reviewedOn}
              </div>
              <ul className="tc-evidence-summary__source-groups">
                {claimGroups.map(group => (
                  <li key={group.scope}>
                    <div className="tc-evidence-summary__source-kind">
                      <span className="chip" data-tone="glacier">
                        {group.scope}
                      </span>
                      <span>{group.claims.length} claim{group.claims.length === 1 ? "" : "s"}</span>
                    </div>
                    <ul className="tc-evidence-summary__source-list">
                      {group.claims.map(claim => {
                        const claimSources = sourcesForClaim(receipt, claim);
                        return (
                          <li key={claim.id}>
                            {prose(claim.note ?? claim.calculationOrReasoning ?? "Structured field claim, checked against cited sources.")}
                            {claimSources.length > 0 ? (
                              <span className="text-stone">
                                {" — "}
                                {claimSources.map((source, i) => {
                                  const href = safeExternalHref(source.url);
                                  return (
                                    <span key={source.id}>
                                      {i > 0 ? " · " : ""}
                                      {href ? (
                                        <a
                                          href={href}
                                          target="_blank"
                                          rel="noreferrer noopener"
                                          className="tc-detail-source-link underline decoration-dotted hover:text-frost"
                                        >
                                          {source.publisher}
                                        </a>
                                      ) : (
                                        source.publisher
                                      )}
                                    </span>
                                  );
                                })}
                              </span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
              {receipt.unresolved.length > 0 ? (
                <p className="tc-evidence-summary__footnote mt-2">
                  {receipt.unresolved.length} field{receipt.unresolved.length === 1 ? "" : "s"} flagged for
                  follow-up research ({receipt.unresolved.map(u => u.issue).join("; ")}); treat those claims as
                  provisional.
                </p>
              ) : null}
            </div>
          ) : null}

          <p className="tc-evidence-summary__footnote">
            Rankings and fit scores are decision aids for comparison, not objective rankings of
            places as lived experience. Section-level citations support the profile; they do not
            claim every sentence is station-sourced.
          </p>
        </div>
      ) : null}
    </section>
  );
}

function EvidenceClassRow({ cls, note }: { cls: EvidenceClass; note?: string }) {
  const meta = evidenceClassMeta(cls);
  return (
    <div className="tc-evidence-summary__class" role="listitem" data-evidence-class={cls}>
      <span className="tc-evidence-chip" data-evidence-class={cls}>
        {meta.shortLabel}
      </span>
      <span className="tc-evidence-summary__class-copy">
        <span className="tc-evidence-summary__class-title">{meta.plainLabel}</span>
        <span className="tc-evidence-summary__class-desc">{note ?? meta.description}</span>
      </span>
    </div>
  );
}

/** Small reusable label for score / projection / derived sections. */
export function EvidenceClassLabel({
  cls,
  className = "",
}: {
  cls: EvidenceClass;
  className?: string;
}) {
  const meta = evidenceClassMeta(cls);
  return (
    <span
      className={`tc-evidence-chip ${className}`.trim()}
      data-evidence-class={cls}
      title={meta.description}
    >
      {meta.shortLabel}
    </span>
  );
}
