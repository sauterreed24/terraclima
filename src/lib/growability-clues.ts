// ============================================================
// Terraclima — growing-list clues that first load still needs
// ============================================================
// The grows-well and tricky lists and the orchard note load with the profile
// (round 24, like the notes in round 19). Two first-load readers only ask
// whether they mention food or fruit growing:
//   * practical-read: the "Follow the local food and orchard clues" activity,
//     whose count feeds the Climate Trips appeal score;
//   * climate-tourism: the food-and-fruit trip vibe.
// The build writes both answers as `growability.clues`; at run time a place
// that carries its lists answers from them, so the result is the same either
// way (identity tests in profile-extras.test.ts).
// ============================================================

import type { Growability } from "../types";

/** Practical-read activity: food, orchard and garden words (tested with the place name too). */
export const FOOD_CLUE_RE = /orchard|wine|vineyard|fruit|garden|coffee|citrus/i;
/** Climate-tourism vibe: fruit and wine words (tested with the rest of the vibe text). */
export const VIBE_FOOD_RE = /wine|vineyard|orchard|fruit|grape|apple|citrus|coffee/;

export interface GrowabilityClues {
  /** FOOD_CLUE_RE matches the grows-well list or the orchard note. */
  food: boolean;
  /** VIBE_FOOD_RE matches the grows-well list (lower-cased). */
  vibeFood: boolean;
}

type ListFields = Pick<Growability, "growsWell" | "orchard">;

/** The clues from the lists themselves (build time, or a place carrying its lists). */
export function growabilityCluesFrom(g: ListFields): GrowabilityClues {
  const grows = (g.growsWell ?? []).join(" ");
  return {
    food: FOOD_CLUE_RE.test(`${grows} ${g.orchard ?? ""}`),
    vibeFood: VIBE_FOOD_RE.test(grows.toLowerCase()),
  };
}

/** Lists when the place carries them, else the clues written at build time, else none. */
export function growabilityClues(g: Growability): GrowabilityClues {
  if (g.growsWell !== undefined) return growabilityCluesFrom(g);
  return g.clues ?? { food: false, vibeFood: false };
}
