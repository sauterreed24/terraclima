import heroJson from "./generated/corpus/hero.json";

/**
 * Hero photograph for each place: a Wikimedia Commons file name, alt text
 * describing what the photo shows, and an optional vertical focal point (%)
 * for the wide hero crop. Read through src/lib/place-hero-media.ts; kept as
 * data so it ships in its own chunk beside the place page.
 */
export interface PlaceHeroPhoto {
  file: string;
  alt: string;
  focusY?: number;
}

/**
 * place.id → Commons filename. Landscape-first; file-page credit only.
 * `focusY` (0 = top, 100 = bottom) moves the wide crop when the subject sits
 * high or low in the frame, such as a summit near the top edge.
 */
export const HERO_BY_PLACE_ID = heroJson as Record<string, PlaceHeroPhoto>;
