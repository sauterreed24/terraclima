// ============================================================
// Help for a search that words alone cannot answer. Loaded with the search
// suggestions on the first keystroke, never on first load.
// ============================================================
//
//   missing cities  "phoenix"          → not in the atlas; nearest places, and a home-base stand-in
//   wishes          "no snow"          → the must-have that uses the climate figures
//   likeness        "like asheville"   → that place's climate twins
//   other languages "nieve", "costa"   → the English word the profiles use
//
// Nothing here changes what a search returns: each is an offer the reader accepts with a click.

import { PLACES, REGION_SEARCH_ALIASES, getPlaceSearchFields, normalizeSearchText } from "../data/places";
import type { Place } from "../types";
import { haversineKm } from "./atlas-map-geometry";
import { MISSING_CITIES, type MissingCity } from "./missing-cities";
import type { LiveFitPresetId } from "./live-fit";
import { SEARCH_TIER, editDistance, searchNamesPlace, searchPlaces, typoBudget } from "./place-search";

const norm = (text: string) => normalizeSearchText(text).trim();

/** Large cities the query names that the atlas does not have ("portland" names two). */
export function missingCitiesFor(query: string): MissingCity[] {
  const q = norm(query);
  if (q.length < 3) return [];
  const coreNames = PLACES.map(p => getPlaceSearchFields(p).nameCore.trim());
  const exact = MISSING_CITIES.filter(city => city.names.some(name => {
    const n = norm(name);
    // "madison" is Madison, Indiana here; "madison wi" is not.
    if (q === n) return !coreNames.includes(n);
    if (!q.startsWith(`${n} `)) return false;
    const rest = q.slice(n.length + 1);
    return rest === norm(city.region) || norm(REGION_SEARCH_ALIASES[city.region] ?? "").split(" ").includes(rest);
  }));
  if (exact.length > 0 || q.length < 5) return exact;

  // A misspelled city ("san deigo", "pheonix"), unless the atlas itself has a name as close.
  const found = searchPlaces(PLACES, query);
  if (found.mode === "exact" && found.rankByPlace.size > 0) return [];
  let best: MissingCity[] = [];
  let bestDistance = typoBudget(q) + 1;
  for (const city of MISSING_CITIES) {
    for (const name of city.names) {
      const n = norm(name);
      if (n[0] !== q[0]) continue;
      const d = editDistance(q, n, bestDistance);
      if (d < bestDistance) { best = [city]; bestDistance = d; }
    }
  }
  const atlasIsAsClose = best.length > 0 && [...found.rankByPlace.keys()].some(p => {
    const name = getPlaceSearchFields(p).name.trim();
    return [name, ...name.split(" ")].some(word => editDistance(q, word, bestDistance) <= bestDistance);
  });
  return atlasIsAsClose ? [] : best;
}

/** The atlas places nearest a city, by distance. */
export function nearestPlaces(city: MissingCity, limit = 3): { place: Place; miles: number }[] {
  return PLACES
    .map(place => ({ place, miles: Math.round(haversineKm(city.lon, city.lat, place.lon, place.lat) / 1.609344) }))
    .sort((a, b) => a.miles - b.miles)
    .slice(0, limit);
}

/** The place offered as home for someone who lives in `city`. */
export function standInFor(city: MissingCity): Place {
  return PLACES.find(p => p.id === city.standInId) ?? nearestPlaces(city, 1)[0]!.place;
}

/** Limits that answer a wish more strictly than the must-have of the same name: "Mild winters" lets in 236 places. */
export interface SearchLimits { minWinterLowC?: number; maxSummerHighC?: number; maxHousingPressure?: number }
const WARM_WINTER: SearchLimits = { minWinterLowC: 0 };
const COOL_SUMMER: SearchLimits = { maxSummerHighC: 26 };
/** Easier on housing than most of the atlas: a value the Housing pressure control lists. */
const EASY_HOUSING: SearchLimits = { maxHousingPressure: 35 };

const WISHES: readonly [RegExp, LiveFitPresetId | SearchLimits | null][] = [
  [/\b(?:no|not|without|less) (?:too |so |very )?snowy(?: winters?)?\b/g, WARM_WINTER],
  // The opposite of a must-have ("not near the ocean") has no filter; never offer the must-have itself.
  [/\b(?:no|not|without|less|avoid(?:ing)?|hates?|dislike|(?:tired|sick) of|anywhere but|(?:dont|do not) (?:want|like)) (?:too |so |very |a |the |to live |in |somewhere |someplace |anywhere |hot or |hot and )*(?:dry(?: or (?:hot|humid|cold|sunny|snowy|wet|rainy|windy))?|sunny|quiet|small towns?|(?:near|by|close to|on) (?:the )?(?:ocean|sea|beach|coast)|(?:mild|warm|cool) (?:winters?|summers?)|(?:four|4) seasons|gardening)\b/g, null],
  [/\b(?:no|not much|little|less|without|hate) snow\b|\bsnow ?free\b/g, WARM_WINTER],
  [/\b(?:mild|milder|warm|warmer) (?:in )?(?:the )?winters?\b|\bwarm (?:in january|(?:all )?year round|all year)\b|\bno winters?\b|\bnot (?:too |so )?cold\b/g, WARM_WINTER],
  [/\b(?:cool|cooler|mild) (?:in )?(?:the )?summers?\b|\bnot (?:too |so )?hot\b|\bno (?:extreme )?heat\b/g, COOL_SUMMER],
  [/\b(?:not|less) (?:too |so )?humid\b|\b(?:no|low|less|without) humidity\b|\bdry (?:air|heat|climate|weather)\b|\bdry(?= (?:and|but|with|without|no|not|places?|somewhere|towns?)\b| ?$)|\b(?:somewhere|someplace|anywhere) dry\b/g, "dry-air"],
  [/\bsunny(?: winters?)?\b|\blots of sun(?:shine)?\b/g, "sunny-winters"],
  [/\b(?:near|by|close to|on) (?:the )?(?:ocean|sea|beach|coast)\b/g, "coastal-buffer"],
  [/\bquiet\b|\bsmall towns?\b/g, "quiet-small-town"],
  [/\b(?:four|4) seasons\b/g, "four-seasons"],
  [/\b(?:lots of|heavy) snow\b|\bsnowy(?: winters?)?\b/g, "snow-country"],
  [/\b(?:no|low|less|without) (?:(?:wild)?fires?(?: smoke)?|smoke)\b/g, "low-fire-smoke"],
  [/\bgardening\b/g, "gardenable"],
  [/\b(?:cheap|cheaper|affordable|inexpensive|low cost|low rent)\b/g, EASY_HOUSING],
  // "dry" before a wish read after it ("dry sunny", "dry cheap") is the last word only now.
  [/\bdry(?= ?$)/g, "dry-air"],
  [/\bhot (?:in )?(?:the )?summers?\b|\b(?:no|not|without)\b(?= \S)/g, null],
];
const FILLER = /\b(?:no|not|without|like|i|we|want|need|live|to|a|an|the|and|but|or|with|in|for|of|near|very|too|really|place|places|somewhere|someplace|anywhere|town|towns|city)\b/g;

export interface SearchWish {
  presets: LiveFitPresetId[];
  limits: SearchLimits;
  /** The words that are not a wish ("oregon" in "cool summers oregon"). */
  rest: string;
}

/** A climate or lifestyle wish in the query, which a word search answers badly ("no snow" finds snowbelts). */
export function searchWish(query: string): SearchWish | null {
  let rest = norm(query);
  // Carmel-by-the-Sea is a town, not a wish for the coast.
  if (rest.includes(" ") && PLACES.some(p => getPlaceSearchFields(p).locality.includes(` ${rest} `))) return null;
  const presets = new Set<LiveFitPresetId>();
  const limits: SearchLimits = {};
  let any = false;
  for (const [pattern, preset] of WISHES) {
    const next = rest.replace(pattern, " ").replace(/ +/g, " ");
    if (next === rest) continue;
    rest = next;
    any = true;
    if (typeof preset === "string") presets.add(preset);
    else if (preset) Object.assign(limits, preset);
  }
  return any ? { presets: [...presets], limits, rest: rest.replace(FILLER, " ").replace(/ +/g, " ").trim() } : null;
}

/** The labels of the must-haves (`LIVE_FIT_PRESETS`, copied so its module stays in the first-load chunk; a test compares them). */
export const PRESET_LABELS: Readonly<Record<LiveFitPresetId, string>> = {
  "cool-summers": "Cool summers", "mild-winters": "Mild winters", "sunny-winters": "Sunny winters", "dry-air": "Dry air",
  "gardenable": "Gardenable", "low-fire-smoke": "Low fire / smoke", "four-seasons": "Four seasons",
  "snow-country": "Snow country", "coastal-buffer": "Coastal buffering", "quiet-small-town": "Quiet / small-town",
};

/** The atlas place in "like Asheville", "similar to Asheville" or "Asheville but drier". */
export function likenessPlace(query: string): Place | null {
  const q = norm(query);
  const name = /\b(?:like|similar to) (.+)$/.exec(q)?.[1] ?? /^(.+) but /.exec(q)?.[1];
  const core = name?.split(/ (?:but|and|with|only|except)(?: |$)/)[0];
  if (!core) return null;
  const top = [...searchPlaces(PLACES, core).rankByPlace].sort((a, b) => a[1] - b[1])[0];
  // A name, not a word in one: "like the ocean" is not Ocean Springs, "cold but sunny" not Gunnison's Cold Pool.
  return top && searchNamesPlace(core, top[0]) ? top[0] : null;
}

const ENGLISH: Readonly<Record<string, string>> = {
  costa: "coast", cote: "coast", playa: "beach", playas: "beach", plage: "beach", montagne: "mountain",
  montanas: "mountain", montagnes: "mountain", nieve: "snow", neige: "snow", niebla: "fog", brouillard: "fog",
  desierto: "desert", selva: "rainforest", bosque: "forest", foret: "forest", lago: "lake", lac: "lake",
  viento: "wind", vent: "wind", lluvia: "rain", pluie: "rain", volcan: "volcano",
};

/** The English for a query written wholly in Spanish or French climate words, or "". */
export function englishFor(query: string): string {
  // Folding turns "montaña" into Montana, so it is read first.
  const q = norm(query.normalize("NFC").replace(/montaña/gi, "montagne"));
  if (q === "bosque de niebla" || q === "bosque nublado") return "cloud forest";
  const words = q.split(" ").filter(w => !/^(?:de|la|el|las|los|le|les|du)$/.test(w));
  const english = words.map(w => (Object.prototype.hasOwnProperty.call(ENGLISH, w) ? ENGLISH[w]! : ""));
  if (words.length === 0 || english.includes("")) return "";
  // "playa" may still be a place's own name.
  const best = Math.min(Infinity, ...searchPlaces(PLACES, query).rankByPlace.values());
  return /montaña/i.test(query.normalize("NFC")) || best >= SEARCH_TIER.namePart * 100 ? english.join(" ") : "";
}
