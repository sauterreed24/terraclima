import { useEffect, useState } from "react";
import { useUnits, type DistUnit } from "../../lib/units";
import {
  describeSection,
  fmtSectionDistance as fmtDistance,
  fmtSectionElev as fmtElev,
  loadTerrainSection,
  sectionScale,
  type TerrainSection,
} from "../../lib/place-terrain-sections";

const W = 320;
const H = 96;
const PAD_TOP = 8;
const PAD_BOTTOM = 14;

function Line({ values, lo, hi, startLabel, endLabel, halfKm, dist }: {
  values: readonly number[];
  lo: number;
  hi: number;
  startLabel: string;
  endLabel: string;
  halfKm: number;
  dist: DistUnit;
}) {
  const span = hi - lo;
  const x = (i: number) => (i / (values.length - 1)) * W;
  const y = (v: number) => PAD_TOP + (1 - (v - lo) / span) * (H - PAD_TOP - PAD_BOTTOM);
  const line = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const mid = Math.round((values.length - 1) / 2);
  const peakRight = values.indexOf(Math.max(...values)) > mid;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto text-frost" aria-hidden="true" focusable="false">
      <path d={`${line}L${W},${H - PAD_BOTTOM}L0,${H - PAD_BOTTOM}Z`} fill="currentColor" fillOpacity={0.14} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" />
      <line x1={x(mid)} x2={x(mid)} y1={PAD_TOP - 4} y2={H - PAD_BOTTOM} stroke="currentColor" strokeOpacity={0.5} strokeDasharray="2 2" />
      <circle cx={x(mid)} cy={y(values[mid]!)} r={2.8} fill="currentColor" />
      {/* Scale: the top of the shared vertical axis, on the side away from this line's peak. */}
      <text x={peakRight ? 2 : W - 2} y={PAD_TOP + 1} fontSize={8} fill="currentColor" fillOpacity={0.7} textAnchor={peakRight ? "start" : "end"}>{fmtElev(hi, dist)}</text>
      <text x={2} y={H - 3} fontSize={8.5} fill="currentColor" fillOpacity={0.75}>{startLabel} {fmtDistance(halfKm, dist)}</text>
      <text x={W / 2} y={H - 3} fontSize={8.5} fill="currentColor" fillOpacity={0.75} textAnchor="middle">here</text>
      <text x={W - 2} y={H - 3} fontSize={8.5} fill="currentColor" fillOpacity={0.75} textAnchor="end">{fmtDistance(halfKm, dist)} {endLabel}</text>
    </svg>
  );
}

/**
 * Two cross-sections of the ground through a place, drawn from elevation
 * data: a rain shadow, basin or gorge shows as a shape instead of a sentence.
 * Renders nothing until its small file arrives, and nothing if it fails.
 */
export function PlaceTerrainSections({ placeId }: { placeId: string }) {
  const { dist } = useUnits();
  const [section, setSection] = useState<TerrainSection | null>(null);
  useEffect(() => {
    let live = true;
    setSection(null);
    void loadTerrainSection(placeId).then(s => {
      if (live) setSection(s);
    });
    return () => {
      live = false;
    };
  }, [placeId]);
  if (!section) return null;
  // One vertical scale for both lines, so their heights compare directly.
  const { lo, hi } = sectionScale([...section.we, ...section.sn]);
  return (
    <figure className="mt-3 panel-thin p-3" data-place-terrain-sections>
      <div className="text-[10px] uppercase tracking-wider text-stone-readable mb-1">The ground around it</div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <div className="text-[11px] text-stone-readable">West to east</div>
          <Line values={section.we} lo={lo} hi={hi} startLabel="W" endLabel="E" halfKm={section.halfKm} dist={dist} />
        </div>
        <div>
          <div className="text-[11px] text-stone-readable">South to north</div>
          <Line values={section.sn} lo={lo} hi={hi} startLabel="S" endLabel="N" halfKm={section.halfKm} dist={dist} />
        </div>
      </div>
      <figcaption className="text-[11px] text-stone-readable leading-snug mt-2">
        {describeSection("West to east", section.we, section, dist, "west", "east")}{" "}
        {describeSection("South to north", section.sn, section, dist, "south", "north")}{" "}
        Ground height from elevation data every {fmtElev(section.stepKm * 1000, dist)}; both lines share one vertical scale, exaggerated to show shape (never less than {fmtElev(150, dist)} tall, so flat ground draws flat). Sea and any ground below sea level read as sea level, except at places that are themselves below it.
      </figcaption>
    </figure>
  );
}
