import { useChartWidth } from "./use-chart-width";
import type { Place } from "../../types";
import { MONTHS } from "../../types";
import { useId } from "react";
import { isEasyMonth, monthlyUsabilityScore, SEASONAL_USABILITY } from "../../lib/climate-metrics";

interface Props { place: Place }

/**
 * Twelve cells, one per month, coloured by the same outdoor-comfort score that
 * names the easiest months lower on the page, and green only when the month
 * counts as easy, so the chart and the number of easy months always agree. The
 * best month has a thin ring.
 */
export function ComfortMatrix({ place }: Props) {
  const [svgRef, W] = useChartWidth();
  const glowId = `comfort-glow-${useId().replace(/:/g, "")}`;
  const scores = MONTHS.map((_, i) => comfortCellScore(place, i));
  // Capped months can tie; the score before the cap then says which is best.
  const peakIdx = scores.reduce((best, v, i, arr) =>
    v > arr[best]! || (v === arr[best]! && monthlyUsabilityScore(place, i) > monthlyUsabilityScore(place, best)) ? i : best, 0);
  const stressIdx = scores.reduce((best, v, i, arr) => (v < arr[best]! ? i : best), 0);
  const matrixLabel = scores[stressIdx]! >= SEASONAL_USABILITY.pleasantMonthScore
    ? `Comfort by month. Comfortable all year: every month scores at least ${Math.round(scores[stressIdx]!)} of 100, best in ${MONTHS[peakIdx]}.`
    : `Comfort by month. Most comfortable in ${MONTHS[peakIdx]} (${Math.round(scores[peakIdx]!)} of 100), least in ${MONTHS[stressIdx]} (${Math.round(scores[stressIdx]!)} of 100).`;

  const H = 56;
  const PAD_L = 6, PAD_R = 6;
  const cellW = (W - PAD_L - PAD_R) / 12;
  const gap = 3;
  const barW = cellW - gap;
  const barH = 26;
  const top = 10;

  return (
    <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={matrixLabel}>
      <defs>
        <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {scores.map((s, i) => {
        const x = PAD_L + i * cellW;
        const fill = colorFor(s);
        const isPeak = i === peakIdx && s >= SEASONAL_USABILITY.usableMonthScore;
        return (
          <g key={i}>
            <rect
              x={x}
              y={top}
              width={barW}
              height={barH}
              rx="6"
              fill={fill}
              opacity={isPeak ? 0.95 : 0.82}
              filter={isPeak ? `url(#${glowId})` : undefined}
            />
            {isPeak && (
              <rect
                x={x - 0.5}
                y={top - 0.5}
                width={barW + 1}
                height={barH + 1}
                rx="6.5"
                fill="none"
                stroke="var(--color-ice)"
                strokeOpacity="0.55"
                strokeWidth="0.8"
              />
            )}
            <text
              x={x + barW / 2}
              y={top + barH + 13}
              fontSize="10"
              fill={isPeak ? "var(--color-ice)" : "var(--color-stone-readable)"}
              textAnchor="middle"
              fontFamily="Inter"
              fontWeight={isPeak ? 600 : 400}
            >
              {MONTHS[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Outdoor comfort of a month, 0–100. A month whose afternoons are too hot or
 * too cold to count as easy is never shown as one, whatever its nights are like.
 */
function comfortCellScore(place: Place, month: number): number {
  const score = monthlyUsabilityScore(place, month);
  return isEasyMonth(place, month) ? score : Math.min(score, SEASONAL_USABILITY.pleasantMonthScore - 1);
}

function colorFor(score: number): string {
  if (score >= 88) return "#7ea182";
  if (score >= SEASONAL_USABILITY.pleasantMonthScore) return "#b9cdb4";
  if (score >= SEASONAL_USABILITY.usableMonthScore) return "#e6c990";
  if (score >= 38) return "#d48c66";
  return "#8b3f22";
}
