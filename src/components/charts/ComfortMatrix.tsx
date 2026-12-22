import type { Place } from "../../types";
import { MONTHS } from "../../types";
import { useId } from "react";

interface Props { place: Place }

/**
 * Month × comfort matrix: a 12-cell horizontal band with each month colored
 * by a composite 0–4 comfort score. Palette stops are pinned to atlas tones;
 * the highest-scoring month gets a thin halo so the seasonal "sweet spot" is
 * instantly legible. Not a scientific index — a glanceable seasonal read.
 */
export function ComfortMatrix({ place }: Props) {
  const glowId = `comfort-glow-${useId().replace(/:/g, "")}`;
  // Raw scores keep the "ideal band" bonus above the 4-point cap, so the
  // highlighted month is the genuinely best one rather than the first month
  // that reaches the cap.
  const raw = MONTHS.map((_, i) => scoreMonth(place, i));
  const scores = raw.map(v => Math.min(4, v));
  const peakIdx = raw.reduce((best, v, i, arr) => (v > arr[best] ? i : best), 0);
  const stressIdx = raw.reduce((best, v, i, arr) => (v < arr[best] ? i : best), 0);
  const matrixLabel = scores[stressIdx]! >= 3.4
    ? `Monthly comfort matrix. Comfortable year-round; every month scores at least ${scores[stressIdx]!.toFixed(1)} of 4, best in ${MONTHS[peakIdx]}.`
    : `Monthly comfort matrix. Most comfortable ${MONTHS[peakIdx]} (score ${scores[peakIdx]!.toFixed(1)} of 4); ` +
      `most stressed ${MONTHS[stressIdx]} (score ${scores[stressIdx]!.toFixed(1)} of 4).`;

  const W = 560, H = 56;
  const PAD_L = 6, PAD_R = 6;
  const cellW = (W - PAD_L - PAD_R) / 12;
  const gap = 3;
  const barW = cellW - gap;
  const barH = 26;
  const top = 10;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={matrixLabel}>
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
        const isPeak = i === peakIdx && s >= 3.0;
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

function scoreMonth(p: Place, i: number): number {
  const hi = p.climate.tempHighC[i];
  const lo = p.climate.tempLowC[i];
  const hum = p.climate.humidity?.[i] ?? 65;

  let s = 4;
  // Above 32°C a month is not an easy one anywhere in the app, so its cell must
  // not read "very good": 32°C lands exactly on that line.
  if (hi > 30) s -= Math.min(2.5, (hi - 30) * 0.6);
  if (hi > 35) s -= 1;
  // Cold days and hard-frost nights both cost comfort; a 0°C-high month with
  // −13°C nights should read "stressed", not "very good".
  if (hi < 10) s -= Math.min(2.5, (10 - hi) * 0.18);
  if (lo < -5) s -= Math.min(1.5, (-5 - lo) * 0.1);
  if (lo < -15) s -= 1;
  if (hum > 80 && hi > 25) s -= 1;
  if (hum < 20 && hi > 30) s -= 0.5;
  if (hi >= 18 && hi <= 26 && lo >= 8 && lo <= 16) s += 0.4;

  return Math.max(0, s);
}

function colorFor(s: number): string {
  if (s >= 3.4) return "#7ea182";
  if (s >= 2.8) return "#b9cdb4";
  if (s >= 2.2) return "#e6c990";
  if (s >= 1.5) return "#d48c66";
  return "#8b3f22";
}
