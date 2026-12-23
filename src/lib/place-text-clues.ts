// ============================================================
// Terraclima — what first load still needs to know about the long texts
// ============================================================
// The immersive summary, the why-distinct paragraph, the relief sentence and
// the housing-and-access note load with the profile (round 31, like the notes
// in round 19 and the growing lists in round 24). First-load readers only ask
// a few questions of them:
//   * place-feel: how long the two summaries are (up to a cap), and whether the
//     immersive one calls the place a city or college town;
//   * climate-tourism: the fruit-and-wine trip vibe;
//   * practical-read: whether the relief names water, which adds the
//     water-edge activity counted by the Climate Trips appeal score;
//   * livability-score: whether a housing-and-access note was written. (Where the
//     fit caution on a card quotes the note, it stays in first load whole.)
// The build writes the answers as `textClues`; a place that carries its texts
// answers from them, so the result is the same either way (identity tests in
// profile-extras.test.ts).
// ============================================================

import type { Place } from "../types";
import { VIBE_FOOD_RE } from "./growability-clues";

/** Place-feel "city-like" words (tested with the place name too). */
export const CITY_WORDS_RE = /\b(city|metro|urban|capital|college|university)\b/i;
/** Practical-read water-edge activity (tested with the name and biome too). */
export const WATER_EDGE_RE = /lake|coast|bay|river|fjord|water|shore/i;

/** Lengths past which place-feel gives no further credit: 22 points at 36 characters each, 16 at 32. */
const IMMERSIVE_CAP = 22 * 36;
const DISTINCT_CAP = 16 * 32;

export interface PlaceTextClues {
  /** Length of `summaryImmersive`, capped where place-feel stops counting. */
  immersive: number;
  /** Length of `whyDistinct`, capped where place-feel stops counting. */
  distinct: number;
  /** CITY_WORDS_RE matches the immersive summary. Flags are left out when false. */
  city?: true;
  /** VIBE_FOOD_RE matches the immersive summary (lower-cased). */
  vibeFood?: true;
  /** WATER_EDGE_RE matches the relief sentence. */
  water?: true;
  /** `liveSignals.note` has text. */
  livedNote?: true;
}

type TextFields = Pick<Place, "summaryImmersive" | "whyDistinct" | "reliefContext" | "liveSignals">;

/** The clues from the texts themselves (build time, or a place carrying its texts). */
export function placeTextCluesFrom(place: TextFields): PlaceTextClues {
  const immersive = place.summaryImmersive ?? "";
  return {
    immersive: Math.min(IMMERSIVE_CAP, immersive.length),
    distinct: Math.min(DISTINCT_CAP, (place.whyDistinct ?? "").length),
    ...(CITY_WORDS_RE.test(immersive) ? { city: true } : {}),
    ...(VIBE_FOOD_RE.test(immersive.toLowerCase()) ? { vibeFood: true } : {}),
    ...(WATER_EDGE_RE.test(place.reliefContext ?? "") ? { water: true } : {}),
    ...(place.liveSignals?.note?.trim() ? { livedNote: true } : {}),
  };
}

/**
 * Whether live-fit's housing or access caution quotes the note (`assessLiveFit`): the heavier axis passes its
 * threshold. Those places keep the note in first load, because Explorer cards can show that caution.
 */
export function fitQuotesLivedNote(housing: number | undefined, access: number | undefined): boolean {
  const accessLeads = access != null && (housing == null || access > housing);
  return accessLeads ? access >= 60 : housing != null && housing >= 70;
}

/** From the texts when the place carries them, else the clues written at build time. */
export function placeTextClues(place: Place): PlaceTextClues {
  return place.summaryImmersive === undefined && place.textClues ? place.textClues : placeTextCluesFrom(place);
}
