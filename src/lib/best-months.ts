/**
 * Derive planning-oriented "best months" windows for a Place from its
 * existing monthly climate signals — no new data required.
 *
 * This module is the single source of truth for month-window intelligence;
 * both the detail panel (full list) and the place card (top-1 chip) import
 * from here so there is no drift.
 */

import type { Place } from "../types";
import type { RankingProfile } from "./scoring";
import { HOT_MONTH_HIGH_C, visitMonthScore } from "./climate-metrics";
import type { TempUnit } from "./units";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export interface BestWindow {
  /** Stable identifier — used as React key and for selective filtering. */
  id: "garden" | "outdoor" | "snow" | "dry" | "crisp" | "heat" | "cold";
  label: string;
  glyph: string;
  range: string;
  note?: string;
  /**
   * Positive windows (things you'd want the place for) get `kind: "good"`.
   * "Avoid if…" windows get `kind: "caution"`.
   */
  kind: "good" | "caution";
}

/**
 * Compute ordered windows. Positive windows first so the top-1 consumer
 * (PlaceCard) can safely just pick `windows.find(w => w.kind === "good")`.
 */
/**
 * When the active ranking profile directly highlights one of the
 * best-month windows, the card chip resonates — slight brightness / glow
 * treatment so the user sees the numeric reason the place ranked high.
 *
 * `null` means the profile has no single resonant window.
 */
export function resonantWindowFor(profile: RankingProfile): BestWindow["id"] | null {
  switch (profile) {
    case "best-growability": return "garden";
    case "driest-air": return "crisp";
    case "driest-growing-season": return "dry";
    case "lowest-evaporative-demand": return "garden";
    case "best-shoulder-seasons": return "outdoor";
    case "mediterranean-like": return "dry";
    case "strongest-geospatial-signal": return "outdoor";
    default: return null;
  }
}

/** Visit score a month needs before it counts as comfortable outdoors. */
const OUTDOOR_MONTH_SCORE = 70;
/** A month further than this below the place's own best is not one of its good months. */
const OUTDOOR_SCORE_SPREAD = 15;
/** Monthly rain that makes even a mild month a wet one to visit (about 6 in). */
const HEAVY_RAIN_MM = 150;
/** Above this high, vegetables need shade and extra water (about 95°F). */
const GARDEN_HEAT_HIGH_C = 35;

export function computeBestMonths(place: Place, displayTemp: TempUnit = "F"): BestWindow[] {
  const highs = place.climate.tempHighC;
  const lows = place.climate.tempLowC;
  const precip = place.climate.precipMm;
  const snow = place.climate.snowCm;
  const humidity = place.climate.humidity;

  const windows: BestWindow[] = [];

  const gardenMask = highs.map((h, i) => h >= 15 && lows[i] >= 4);
  const gardenRange = formatMonthMask(gardenMask);
  if (gardenRange) {
    windows.push({
      id: "garden",
      kind: "good",
      label: "Gardening window",
      glyph: "\u{1F331}",
      range: gardenRange,
      note: highs.some((h, i) => gardenMask[i] && h > GARDEN_HEAT_HIGH_C)
        ? "Nights above frost and days warm enough for most annual vegetables. The hottest months need shade and extra water."
        : "Nights above frost and days warm enough for most annual vegetables.",
    });
  }

  // The same score as the "Best this month" ranking, never a hot month. Where
  // no month reaches the line (the Arctic, the hottest coasts), the window names
  // the months that come closest and says so.
  const scores = highs.map((_, i) => visitMonthScore(place, i));
  const best = Math.max(...scores);
  const comfortMask = scores.map((score, i) =>
    highs[i] <= HOT_MONTH_HIGH_C && score >= Math.max(OUTDOOR_MONTH_SCORE, best - OUTDOOR_SCORE_SPREAD));
  const mild = comfortMask.some(Boolean);
  const comfortRange = formatMonthMask(mild ? comfortMask : scores.map(score => score >= best - 5));
  const wet = comfortMask.some((on, i) => on && precip[i] >= HEAVY_RAIN_MM);
  if (comfortRange) {
    windows.push({
      id: "outdoor",
      kind: "good",
      label: mild ? "Outdoor comfort" : "Mildest months",
      glyph: "\u{1F97E}",
      range: comfortRange,
      note: mild
        ? wet ? "Walkable temperatures, though some of these months are very wet." : "Walkable temperatures without a heavy-rain month."
        : "No month here is both mild and dry; these come closest.",
    });
  }

  if (snow) {
    const snowMask = snow.map(v => v >= 15);
    const snowRange = formatMonthMask(snowMask);
    if (snowRange) {
      windows.push({
        id: "snow",
        kind: "good",
        label: "Snow-on-ground window",
        glyph: "\u2744",
        range: snowRange,
        note: "Months with meaningful snow accumulation.",
      });
    }
  }

  // The driest third of the year, but only months mild enough to travel in:
  // in continental climates the driest months are midwinter, and a frozen
  // January is not a "road trip" window just because it is dry. Nor is a
  // desert June: months that carry the heat caution below are left out.
  const p33 = quantile(precip, 0.33);
  const dryMask = precip.map((v, i) => v <= p33 && highs[i] >= 10 && highs[i] <= HOT_MONTH_HIGH_C);
  const dryRange = formatMonthMask(dryMask);
  if (dryRange) {
    windows.push({
      id: "dry",
      kind: "good",
      label: "Dry travel window",
      glyph: "\u2600",
      range: dryRange,
      note: "Driest third of the year — best for road trips and photography.",
    });
  }

  if (humidity) {
    const crispMask = humidity.map((h, i) => h < 55 && highs[i] >= 10 && highs[i] <= 28);
    const crispRange = formatMonthMask(crispMask);
    if (crispRange) {
      windows.push({
        id: "crisp",
        kind: "good",
        label: "Crisp-air window",
        glyph: "\u{1F4A8}",
        range: crispRange,
        note: "Low humidity with comfortable temperatures.",
      });
    }
  }

  const heatMask = highs.map(h => h > HOT_MONTH_HIGH_C);
  const heatRange = formatMonthMask(heatMask);
  if (heatRange) {
    windows.push({
      id: "heat",
      kind: "caution",
      label: "Avoid if heat-sensitive",
      glyph: "\u{1F525}",
      range: heatRange,
      note:
        displayTemp === "F"
          ? "Typical daily highs above about 90°F."
          : "Typical daily highs above 32°C.",
    });
  }

  const coldMask = lows.map(l => l <= -10);
  const coldRange = formatMonthMask(coldMask);
  if (coldRange) {
    windows.push({
      id: "cold",
      kind: "caution",
      label: "Deep-cold window",
      glyph: "\u{1F9CA}",
      range: coldRange,
      note:
        displayTemp === "F"
          ? "Overnight lows commonly below about 14°F."
          : "Overnight lows commonly below \u221210°C.",
    });
  }

  return windows;
}

const BEST_MONTHS_CACHE = new WeakMap<Place, Partial<Record<TempUnit, BestWindow[]>>>();

export function getBestMonths(place: Place, displayTemp: TempUnit = "F"): BestWindow[] {
  const byUnit = BEST_MONTHS_CACHE.get(place);
  const cached = byUnit?.[displayTemp];
  if (cached) return cached;

  const windows = computeBestMonths(place, displayTemp);
  if (byUnit) {
    byUnit[displayTemp] = windows;
  } else {
    BEST_MONTHS_CACHE.set(place, { [displayTemp]: windows });
  }
  return windows;
}

function quantile(arr: readonly number[], q: number): number {
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * q;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Format a 12-length boolean mask as human-readable month ranges, handling
 * December → January wraparound (e.g. `Nov\u2013Feb` instead of
 * `Jan\u2013Feb, Nov\u2013Dec`).
 */
export function formatMonthMask(mask: readonly boolean[]): string | null {
  const trueCount = mask.filter(Boolean).length;
  if (trueCount === 0) return null;
  if (trueCount === 12) return "Year-round";

  const segments: Array<[number, number]> = [];
  let start = -1;
  for (let i = 0; i < 12; i++) {
    if (mask[i] && start === -1) start = i;
    if (!mask[i] && start !== -1) {
      segments.push([start, i - 1]);
      start = -1;
    }
  }
  if (start !== -1) segments.push([start, 11]);

  // Wrap Dec→Jan if the year starts and ends "on".
  if (segments.length >= 2 && segments[0][0] === 0 && segments[segments.length - 1][1] === 11) {
    const first = segments.shift()!;
    const last = segments.pop()!;
    segments.push([last[0], first[1] + 12]);
  }

  return segments
    .map(([a, b]) => {
      const ma = MONTHS[a % 12];
      const mb = MONTHS[b % 12];
      return a === b ? ma : `${ma}\u2013${mb}`;
    })
    .join(", ");
}

/**
 * The window to recommend for a visit: outdoor comfort first, then dry or
 * crisp travel weather, then snow; the gardening window answers a different
 * question and is only the last resort.
 */
export function pickVisitWindow(windows: readonly BestWindow[]): BestWindow | null {
  const good = windows.filter(w => w.kind === "good");
  const order: BestWindow["id"][] = ["outdoor", "dry", "crisp", "snow", "garden"];
  return order.map(id => good.find(w => w.id === id)).find((w): w is BestWindow => Boolean(w)) ?? good[0] ?? null;
}

/**
 * The one answer to "when is the best time to visit?" for a place. Every
 * surface (card, profile brief, tourism read, Compare, the visit-next step)
 * calls this, so they cannot disagree. `resonant` lets a ranking that is
 * about a specific window (for example gardening) lead with that window.
 */
export function getVisitWindow(
  place: Place,
  displayTemp: TempUnit = "F",
  resonant: BestWindow["id"] | null = null,
): BestWindow | null {
  const windows = getBestMonths(place, displayTemp);
  const match = resonant ? windows.find(w => w.kind === "good" && w.id === resonant) : undefined;
  return match ?? pickVisitWindow(windows);
}

/** One spelling for the visit window wherever it is written as a single line. */
export function formatVisitWindow(window: BestWindow): string {
  return `${window.label}: ${window.range}`;
}
