import { useMemo } from "react";
import { LayoutGrid } from "lucide-react";
import type { Place } from "../../types";
import { buildAtAGlanceTiles } from "../../lib/place-at-a-glance";
import { ScoreDetails } from "./place-detail-ui";
import { useUnits, fmtPrecip, fmtDelta, useProse } from "../../lib/units";

export function PlaceAtAGlance({ place, anchorId }: { place: Place; anchorId: string }) {
  const { temp, dist } = useUnits();
  const prose = useProse();
  const tiles = useMemo(
    () =>
      buildAtAGlanceTiles(
        place,
        mm => fmtPrecip(mm, dist),
        dC => fmtDelta(dC, temp, { digits: 0, signed: false }),
        temp,
      ),
    [place, dist, temp],
  );

  if (tiles.length === 0) return null;

  return (
    <ScoreDetails id={anchorId} title="At a glance" icon={<LayoutGrid className="w-4 h-4 shrink-0" style={{ color: "var(--color-glacier-500)" }} aria-hidden />} preview="Climate class, rain, growing season">
      <p className="text-[12px] text-stone-readable leading-relaxed mb-3.5 max-w-2xl">
        Use this as the profile&apos;s map legend: depth, place feel, climate class, confidence, water year, growing season, and the summer day-to-night swing, all computed from the same structured fields as the charts.
      </p>
      <div className="atlas-snapshot-wrap">
        <div className="atlas-snapshot-grid">
          {tiles.map((t, i) => (
            <div key={`${t.label}-${i}`} className="atlas-snapshot-tile" data-tone={t.tone}>
              <div className="atlas-snapshot-tile__label">{t.label}</div>
              <div className="atlas-snapshot-tile__value">{t.value}</div>
              {t.hint ? <div className="atlas-snapshot-tile__hint">{prose(t.hint)}</div> : null}
            </div>
          ))}
        </div>
      </div>
    </ScoreDetails>
  );
}
