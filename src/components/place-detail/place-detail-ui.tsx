/**
 * Shared low-level UI primitives used across the place-detail dossier
 * sections. Extracted from PlaceDetail.tsx during the dossier refactor so
 * per-section files (PlaceResidencyBrief, PlaceComfortPrecision, etc.) can
 * import the same `Section` / `KeyValue` / `LabelRow` / `Legend` /
 * `ScorePill` building blocks instead of redefining them or threading
 * markup-shape decisions through every section.
 */
import type { ReactNode } from "react";
import { useMediaQuery } from "../../hooks/use-media-query";

/**
 * Phone-width drawer: secondary sections start collapsed to keep the profile
 * scannable. Screens only: narrow paper has nothing to press.
 */
export const PHONE_PROFILE_QUERY = "screen and (max-width: 640px)";

export function Section({
  anchorId,
  title,
  icon,
  children,
  collapse,
  preview,
  className,
}: {
  anchorId?: string;
  title?: string;
  icon?: ReactNode;
  children: ReactNode;
  /**
   * Start as a closed Show/Hide row (the same `<details>` as the score
   * sections, which the reading nav and `#pd-*` links know how to open):
   * "always" for reference reading, "phone" for sections short and central
   * enough to stay open where there is room.
   */
  collapse?: "always" | "phone";
  /** What a closed row holds, in a few words. */
  preview?: string;
  className?: string;
}) {
  const phone = useMediaQuery(PHONE_PROFILE_QUERY);
  if ((collapse === "always" || (collapse === "phone" && phone)) && anchorId && title) {
    return <ScoreDetails id={anchorId} title={title} icon={icon} preview={preview}>{children}</ScoreDetails>;
  }
  return (
    <section id={anchorId} className={`detail-doc-section anim-fade-in${className ? ` ${className}` : ""}`}>
      {title && (
        <h3 className="font-atlas text-[1.15rem] md:text-lg text-ice mb-3.5 flex items-center gap-2 tracking-tight border-b border-[rgba(200,170,140,0.35)] pb-2">
          {icon}{title}
        </h3>
      )}
      {children}
    </section>
  );
}

/**
 * A section that starts closed, as one row: its title, a few words on what is
 * inside (hidden on phones, where the row has no space for them) and Show/Hide.
 */
export function ScoreDetails({
  id,
  title,
  icon,
  preview,
  children,
}: {
  id: string;
  title: string;
  icon?: ReactNode;
  preview?: string;
  children: ReactNode;
}) {
  return (
    <details id={id} className="place-score-details detail-doc-section anim-fade-in scroll-mt-28">
      <summary className="place-score-details__summary">
        {icon}
        <h3 className="place-score-details__title">{title}</h3>
        {preview ? <span className="place-score-details__preview">{preview}</span> : null}
      </summary>
      <div className="place-score-details__body">{children}</div>
    </details>
  );
}

/**
 * Act divider used to separate the dossier into readable zones — e.g. the
 * humanistic "lived read" from the measurement-heavy "data lab" and the
 * land/agriculture sections. Keeps the long dossier legible without forcing a
 * structural reorder of every section.
 */
export function ZoneDivider({
  eyebrow,
  title,
  blurb,
  icon,
}: {
  eyebrow: string;
  title: string;
  blurb?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="detail-zone-divider" role="separator" aria-label={title}>
      <div className="detail-zone-divider__rule" aria-hidden />
      <div className="detail-zone-divider__body">
        <span className="detail-zone-divider__eyebrow">{icon}{eyebrow}</span>
        <div className="detail-zone-divider__title">{title}</div>
        {blurb ? <p className="detail-zone-divider__blurb">{blurb}</p> : null}
      </div>
    </div>
  );
}

export function KeyValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-sm border-b last:border-0 border-[rgba(200,160,120,0.28)]">
      <span className="text-stone">{label}</span>
      <span className="text-frost text-right font-mono-num">{value}</span>
    </div>
  );
}

export function LabelRow({ label }: { label: string }) {
  return <div className="text-[10px] text-stone mb-1">{label}</div>;
}

export function Legend({ color, text }: { color: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: color }} />
      <span className="text-stone">{text}</span>
    </span>
  );
}

export function ScorePill({
  label,
  value,
  tone,
  definition,
}: {
  label: string;
  value: number;
  tone: "glacier" | "sage" | "ochre" | "ember";
  /** One plain sentence: what goes into the score, its scale and direction. */
  definition?: string;
}) {
  const c: Record<string, string> = { glacier: "#8cc8e0", sage: "#c6dcbd", ochre: "#f0d29c", ember: "#d37c5b" };
  return (
    <div className="panel-thin p-3" title={definition}>
      <div className="text-[10px] text-stone">{label}</div>
      <div className="flex items-baseline gap-2">
        <span className="score-pill__value font-mono-num text-xl" data-tone={tone}>{value}</span>
        <span className="text-xs text-stone">/ 100</span>
      </div>
      <div
        className="h-1 rounded-full bg-[rgba(71,90,122,0.4)] mt-2 overflow-hidden"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={`${value} out of 100`}
      >
        <div className="h-full rounded-full" style={{ width: `${value}%`, background: c[tone] }} />
      </div>
    </div>
  );
}

/** A source kind as people write it: abbreviations in capitals, words not. */
export function citationKindLabel(kind: string): string {
  if (/^(noaa|prism|usda|usgs|fema|epa|eccc|smn|inegi|inecc|era5|cmip6)$/.test(kind)) return kind.toUpperCase();
  if (kind === "nasa-nex") return "NASA NEX";
  if (kind === "worldclim") return "WorldClim";
  if (kind === "soilgrids") return "SoilGrids";
  if (kind === "oss-data") return "Open data";
  if (kind === "sentinel-2") return "Sentinel-2";
  return titleCaseLocal(kind.replace(/-/g, " "));
}

/** Capitalize the first character. Local helper for inline category labels. */
export function titleCaseLocal(s: string): string {
  return s.slice(0, 1).toUpperCase() + s.slice(1);
}
