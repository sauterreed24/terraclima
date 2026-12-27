// ============================================================
// Terraclima — Place search: field-weighted tiers, typo tolerance,
// "did you mean" suggestions.
// ============================================================
//
// A query is split into tokens (AND); each token is matched against a place's
// tiered search fields (see `getPlaceSearchFields` in `src/data/places.ts`) and
// takes the best tier it hits. A place's match rank is its WORST token tier,
// so "cool summer oregon" needs every word to land somewhere, and a place
// whose name answers the whole query always sorts first.
//
// Tiers, best first:
//   0 name-exact      the query is the place's name ("boulder" → Boulder)
//   1 name-start      the name starts with the query ("oaxaca" → Oaxaca City)
//   2 name-word       a word of the name starts with the token
//   3 name-part       the token appears inside a name word
//   4 locality        municipality, state / province, country, towns in the zone
//   5 classification  archetype labels, drivers, biome, Köppen
//   6 headline        the one-sentence summary and the why-distinct mechanism
//   7 summary         the immersive summary paragraph   } only for
//   8 prose           other authored prose              } distinctive terms
//   9 cross-reference mentions of OTHER places          } — see below
//  10 fuzzy           typo-tolerant name / locality match (fallback pass only)
//
// Concept words. "snow" appears somewhere in the long prose of nearly every
// place, so a hit there says nothing. Tiers 7–9 are therefore admitted for a
// token one tier at a time, and only while the token stays distinctive: the
// places it would add through those tiers number at most
// `distinctiveLimit(pool)` (12, or 10% of the pool if larger). So "bandelier"
// (one place, deep prose) still finds Los Alamos, "wine" reaches into the
// summaries, and "snow" stops at the snowbelt / alpine places whose
// classification or headline is about snow. When nothing matches a token at
// tiers 0–6 at all, the first tier that has matches is admitted regardless,
// so a query is never emptied by the gate alone.
//
// Typos. The fuzzy pass runs only when the exact pass returns nothing (or only
// the middle of a name: "ashville" in Nashville), and only against name and locality words: Damerau–Levenshtein distance ≤ 1 for
// tokens of 5–7 letters, ≤ 2 for 8+, and two dropped letters for 7
// ("ashvile" → Asheville).
//
// Crops. A word some place lists as growing well ("olive", "wine") matches
// those lists (headline tier; classification when the headline names it too),
// and everything else only as a whole word, singular or plural: not the Oliver
// Mansion, not Brandywine. A town it begins (Cornwall, half typed) comes last.
//
// "zone 9b" is a filter on the hardiness zone, not two words. "usda zone 9b" leaves out Canada, whose
// zones are on its own scale; "canadian zone 5b" keeps only Canada.
//
// Towns. A query that is a town's whole name ("davis"), or that name and its state ("valley head al"),
// puts the town's place first; the start of a longer town name ("suttons b") counts as locality.
//
// Abbreviations. "mt", "ft", "pt", "st" and a few more also match their
// spelled-out word, and the reverse, as whole words (`WORD_VARIANTS`).
// ============================================================

import type { Place } from "../types";
import { PLACES, getPlaceSearchFields, isCropWord, normalizeSearchText, type PlaceSearchFields } from "../data/places";
import { americanPhrase, americanSpelling, americanStart } from "./us-spelling";

export const SEARCH_TIER = {
  nameExact: 0,
  nameStart: 1,
  nameWord: 2,
  namePart: 3,
  locality: 4,
  classification: 5,
  headline: 6,
  summary: 7,
  prose: 8,
  crossReference: 9,
  fuzzy: 10,
} as const;

export type SearchTier = (typeof SEARCH_TIER)[keyof typeof SEARCH_TIER];

/**
 * How many places a token may add through the gated tiers (summary, prose,
 * cross-reference) and still count as distinctive.
 */
export function distinctiveLimit(poolSize: number): number {
  return Math.max(12, Math.ceil(poolSize * 0.1));
}

const NO_MATCH = 99;

/** Function words dropped from multi-word queries ("places in oregon" → "places oregon"). */
const STOPWORDS = new Set(["the", "a", "an", "in", "of", "and", "or", "near", "for", "with", "to", "at", "on", "like", "similar"]);

export interface SearchToken {
  /** Normalized text, no padding; a quoted phrase keeps its inner spaces. */
  text: string;
  /** Quoted in the query: must match as whole words, in order. */
  phrase: boolean;
  /**
   * Other spellings of the same word that also count as a match, whole word
   * only: "mt" ↔ "mount", "ft" ↔ "fort", "st" ↔ "saint". Absent when none.
   */
  variants?: string[];
}

/**
 * Abbreviations people type for words that appear spelled out in place names,
 * and the reverse ("Mt. Charleston" → Mount Charleston, "Saint John's" →
 * St. John's). Matched as whole words only.
 */
const WORD_VARIANTS: Record<string, readonly string[]> = {
  mt: ["mount"],
  mount: ["mt"],
  mtn: ["mountain"],
  ft: ["fort"],
  fort: ["ft"],
  pt: ["point", "port"],
  point: ["pt"],
  port: ["pt"],
  st: ["saint"],
  saint: ["st"],
};

export interface ParsedSearchQuery {
  /** Whole query in normalized, unpadded form ("" when blank). */
  normalized: string;
  tokens: SearchToken[];
}

/**
 * Split a raw query into AND-ed tokens; `"quoted phrases"` stay together. The Spanish and French names
 * of the USA and British Columbia are swapped here rather than indexed as aliases, because their first
 * letters are what people type for Estado de México and Colorado.
 */
/** State and province codes that are also little words: "Bend, OR" means Oregon, "salt or pepper" does not. */
const COMMA_CODES: Readonly<Record<string, string>> = { or: "oregon", in: "indiana", on: "ontario" };

export function parseSearchQuery(raw: string | null | undefined): ParsedSearchQuery {
  const input = (raw ?? "").replace(/,\s*(or|in|on)\s*$/i, (_m, code: string) => `, ${COMMA_CODES[code.toLowerCase()]}`);
  const tokens: SearchToken[] = [];
  const seen = new Set<string>();
  const push = (text: string, phrase: boolean) => {
    const key = `${phrase ? "p" : "w"}:${text}`;
    if (!text || seen.has(key)) return;
    seen.add(key);
    tokens.push({ text, phrase });
  };
  const quoted = /["“”]([^"“”]*)["“”]/g;
  let rest = "";
  let last = 0;
  for (let m = quoted.exec(input); m; m = quoted.exec(input)) {
    rest += `${input.slice(last, m.index)} `;
    last = m.index + m[0].length;
    const phrase = normalizeSearchText(m[1] ?? "").trim();
    push(phrase, phrase.includes(" "));
  }
  rest += input.slice(last);
  const words = normalizeSearchText(rest)
    .replace(/ (?:estados unidos|etats unis|ee ?uu) /, " usa ")
    .replace(/ colombie britannique /, " british columbia ")
    .trim().split(" ").filter(Boolean);
  const meaningful = words.filter(w => !STOPWORDS.has(w));
  // A query made only of stopwords ("the") is still a query.
  for (const w of meaningful.length > 0 || tokens.length > 0 ? meaningful : words) push(w, false);
  // Abbreviations only alongside another word: "mt washington" means Mount,
  // but "mt" on its own is Montana.
  if (tokens.length > 1) {
    for (const token of tokens) {
      // Own keys only: a token like "constructor" is a word, not an Object method.
      const variants = token.phrase || !Object.prototype.hasOwnProperty.call(WORD_VARIANTS, token.text) ? undefined : WORD_VARIANTS[token.text];
      if (variants) token.variants = [...variants];
    }
  }
  return { normalized: normalizeSearchText(input).trim(), tokens };
}

/** A span of half zones: 9a is 18 and 9b is 19, so "9" is [18, 19]. */
type ZoneSpan = readonly [lo: number, hi: number];

const ZONE_NUMBER = "\\d{1,2}\\s*[ab]?\\b";
const ZONE = new RegExp(
  "\\b(?:(?:(?:usda|hardiness|growing|plant) +)*zones?|usda|canadian|hardiness)\\s*" +
  `(${ZONE_NUMBER}(?:\\s*(?:-|–|/|,|&|\\bto\\b|\\band\\b|\\bor\\b)\\s*${ZONE_NUMBER})*)`, "i");
/** "9b" on its own. */
const BARE_HALF_ZONE = /^\s*(\d{1,2}\s*[ab])\s*(?:\(?\s*(?:usda|canadian)(?:\s+scale)?\s*\)?)?\s*$/i;

function zoneSpan(zone: string): ZoneSpan {
  const [, number, half] = /(\d+)\s*([ab])?/i.exec(zone)!;
  const lo = Number(number) * 2;
  return [half?.toLowerCase() === "b" ? lo + 1 : lo, half?.toLowerCase() === "a" ? lo : lo + 1];
}

/** A named scale, with the "or" between two of them ("usda or canadian zone 5"). */
const ZONE_SCALE = /\b(usda|canadian)\b(?:\s*(?:\/|&|\bor\b|\band\b)\s*(?=(?:usda|canadian)\b)|\s+scale\b)?/gi;

interface HardinessZoneQuery {
  spans: ZoneSpan[];
  /** The scale asked for by name; null when none, or both, are named. */
  scale: "usda" | "canadian" | null;
  rest: string;
}

/** The hardiness zones asked for in the query ("zone 9", "usda zone 9b", "zones 8 and 9", "zone 9-10"), or null. */
export function hardinessZoneQuery(query: string | null | undefined): HardinessZoneQuery | null {
  const pattern = BARE_HALF_ZONE.test(query ?? "") ? BARE_HALF_ZONE : ZONE;
  const asked = pattern.exec(query ?? "")?.[1];
  if (!asked) return null;
  const spans = asked.split(/[/,&]|\band\b|\bor\b/i).map((part): ZoneSpan => {
    const ends = (part.match(/\d+\s*[ab]?/gi) ?? []).map(zoneSpan).flat();
    return [Math.min(...ends), Math.max(...ends)];
  });
  const scales = new Set([...query!.matchAll(ZONE_SCALE)].map(m => m[1]!.toLowerCase()));
  return {
    spans,
    scale: scales.size === 1 ? (scales.has("usda") ? "usda" : "canadian") : null,
    rest: query!.replace(pattern, " ").replace(ZONE_SCALE, " "),
  };
}

/** "9b equiv.", "9a/9b" and "10b/11a" hold several zones; a zone without a letter ("11") covers both halves. */
function inHardinessZone(place: Place, spans: readonly ZoneSpan[]): boolean {
  return (String(place.climate.hardinessZone ?? "").match(/\d+[ab]?/g) ?? []).map(zoneSpan)
    .some(([lo, hi]) => spans.some(span => lo <= span[1] && hi >= span[0]));
}

function fieldHas(field: string, token: SearchToken, wholeWord: boolean): boolean {
  return field.includes(wholeWord || token.phrase ? ` ${token.text} ` : ` ${token.text}`);
}

/**
 * Best tier at which one token matches one place, ignoring the distinctive-term
 * gate (the caller applies it). Tokens under three letters only match whole
 * words in prose, so "wa" does not hit "water" in every summary.
 */
function tokenTier(fields: PlaceSearchFields, token: SearchToken): number {
  let best = literalTokenTier(fields, token);
  // An abbreviation's spelled-out form (or the reverse) counts as the same
  // word, matched whole so "pt" → "point" does not also hit "pointed".
  for (const text of token.variants ?? []) {
    if (best <= SEARCH_TIER.nameWord) break;
    best = Math.min(best, literalTokenTier(fields, { text, phrase: true }));
  }
  return best;
}

let DESCRIPTIVE_WORDS: Set<string> | null = null;

/**
 * Whole words of four or more letters used to describe any atlas place in its classification or
 * headline (built once): "snow", "pine", "forest" — not "but" or an unfinished name like "dougla".
 */
function isDescriptiveWord(word: string): boolean {
  if (word.length < 4) return false;
  if (!DESCRIPTIVE_WORDS) {
    DESCRIPTIVE_WORDS = new Set();
    for (const place of PLACES) {
      const f = getPlaceSearchFields(place);
      for (const w of `${f.classification}${f.headline}`.split(" ")) if (w) DESCRIPTIVE_WORDS.add(w);
    }
  }
  return DESCRIPTIVE_WORDS.has(word);
}

/** "peaches" → "peach": the crop list holds both forms, so the plural finds and orders the same places. */
function singularCrop(word: string): string {
  return [word.replace(/ies$/, "y"), word.replace(/s$/, ""), word.replace(/es$/, "")]
    .find(base => base !== word && isCropWord(base)) ?? word;
}

/** A crop word: whole words only, singular or plural, best where the place both grows it and is known for it. */
function cropTier(fields: PlaceSearchFields, typed: string): number {
  const crop = singularCrop(typed);
  const forms = [crop, `${crop}s`, `${crop}es`, crop.replace(/y$/, "ies")];
  const has = (field: string) => forms.some(form => field.includes(` ${form} `));
  if (has(fields.name)) return SEARCH_TIER.nameWord;
  if (has(fields.locality)) return SEARCH_TIER.locality;
  // Listed as a crop and named in the headline (Palisade's peaches) leads; listed only comes next.
  const grown = has(fields.crops);
  const headline = has(fields.headline);
  if (has(fields.classification) || (grown && headline)) return SEARCH_TIER.classification;
  if (grown || headline) return SEARCH_TIER.headline;
  if (has(fields.summary)) return SEARCH_TIER.summary;
  if (has(fields.prose)) return SEARCH_TIER.prose;
  // "corn" may be a half-typed Cornwall: kept, last.
  const startsName = fieldHas(fields.name, { text: typed, phrase: false }, false) || fieldHas(fields.locality, { text: typed, phrase: false }, false);
  return startsName || has(fields.crossReference) ? SEARCH_TIER.crossReference : NO_MATCH;
}

function literalTokenTier(fields: PlaceSearchFields, token: SearchToken): number {
  if (!token.phrase && isCropWord(token.text)) return cropTier(fields, token.text);
  const short = token.text.length < 3;
  if (fieldHas(fields.name, token, false)) return SEARCH_TIER.nameWord;
  if (!short && !token.phrase && fields.name.includes(token.text)) return SEARCH_TIER.namePart;
  // A one- or two-letter token is a code here ("mi", "bc"): whole words only,
  // so "grand marais mi" does not take "mi" as the start of "Minnesota".
  if (fieldHas(fields.locality, token, short)) {
    // A code-length token in a town or municipality name ("Mt." in "Mt. Washington Summit") is a weaker
    // hit than the place's own state or country code.
    if (short && !fieldHas(fields.codes, token, true)) return SEARCH_TIER.headline;
    // A descriptive word that is only the start of a nearby town's name ("snow" → "Snowbird" near
    // Alta) says little about the place itself: it ranks no higher than the headline, below places
    // classified by the word. An unfinished town name ("dougla", "templ") is not such a word and
    // keeps the locality tier, so partial typing still finds the town's place.
    // The same goes for one word of a longer town name: "desert" is not what Mount Desert, Maine is.
    const partOfNearbyTownOnly =
      !token.phrase && !fields.locality.includes(`  ${token.text}  `)
      // The last town in the list has a single space after it.
      && !fields.locality.endsWith(`  ${token.text} `) && !fieldHas(fields.ownLocality.replace(" mount desert ", " "), token, false);
    if (!partOfNearbyTownOnly || !isDescriptiveWord(token.text)) return SEARCH_TIER.locality;
    if (fieldHas(fields.classification, token, false)) return SEARCH_TIER.classification;
    return SEARCH_TIER.headline;
  }
  if (fieldHas(fields.classification, token, false)) return SEARCH_TIER.classification;
  if (fieldHas(fields.headline, token, short)) return SEARCH_TIER.headline;
  if (fieldHas(fields.summary, token, short)) return SEARCH_TIER.summary;
  if (fieldHas(fields.prose, token, short)) return SEARCH_TIER.prose;
  if (fieldHas(fields.crossReference, token, short)) return SEARCH_TIER.crossReference;
  return NO_MATCH;
}

/** Whole-query name tiers: the query is, or begins, the place's name. */
function wholeNameTier(fields: PlaceSearchFields, normalized: string): number {
  if (!normalized) return NO_MATCH;
  const padded = ` ${normalized} `;
  if (fields.name === padded || fields.nameCore === padded) return SEARCH_TIER.nameExact;
  if (fields.name.startsWith(` ${normalized}`)) return SEARCH_TIER.nameStart;
  return NO_MATCH;
}

const TOWN_NAMES = new WeakMap<Place, string>();

/** The towns inside a place's zone, each between double spaces, with and without a parenthetical. */
function townNames(place: Place): string {
  let towns = TOWN_NAMES.get(place);
  if (towns === undefined) {
    towns = (place.settlementsWithinZone ?? [])
      .flatMap(s => [s.name, s.name.replace(/\s*\(.*$/, "")])
      .map(name => ` ${normalizeSearchText(name)} `).join("");
    TOWN_NAMES.set(place, towns);
  }
  return towns;
}

const COUNTRY_WORDS = new Set(["usa", "us", "united", "states", "of", "america", "canada", "mexico", "mexique"]);

/**
 * Rank when `words` are the place's own name, or a town in its zone, and then its state or country. After
 * the name the state may be half typed ("ithaca new y"): "boulder c" is Boulder, Colorado before Boulder
 * Creek (but behind a whole state: "grand marais mi" is not Minnesota).
 */
function namedWithRegionRank(place: Place, fields: PlaceSearchFields, words: readonly string[], isDescription: (word: string) => boolean): number {
  const last = words[words.length - 1]!;
  const region = normalizeSearchText(place.region);
  if (!region.includes(` ${last} `) && !fields.codes.includes(` ${last} `)) {
    for (let n = words.length - 1; n > 0; n--) {
      const typed = ` ${words.slice(n).join(" ")}`;
      if (!region.includes(typed)) continue;
      const name = ` ${words.slice(0, n).join(" ")} `;
      if (fields.nameCore === name) return SEARCH_TIER.nameWord * 100 + 1;
      if (region.startsWith(typed) && townNames(place).includes(` ${name} `)) return SEARCH_TIER.locality * 100 + 1;
    }
    return Infinity;
  }
  for (let n = words.length - 1; n > 0; n--) {
    const word = words[n]!;
    if (!region.includes(` ${word} `) && !fields.codes.includes(` ${word} `)) return Infinity;
    const name = ` ${words.slice(0, n).join(" ")} `;
    if (fields.nameCore === name) return SEARCH_TIER.nameWord * 100;
    if (!townNames(place).includes(` ${name} `)) continue;
    // "beach usa" is no more a town than "beach": only a state makes it one. "gold beach usa" is a name.
    const inState = words.slice(n).some(w => region.includes(` ${w} `) || !COUNTRY_WORDS.has(w));
    if (inState || n > 1 || fields.name.startsWith(name) || !isDescription(words[0]!)) return SEARCH_TIER.locality * 100;
  }
  return Infinity;
}

/** This many places named or described by a word make it a description before it is one town's name ("beach"). */
const DESCRIPTIVE_USES = 2;

/**
 * Put the places whose town the query names ahead of partial name matches: "davis" is the town in
 * Canaan Valley before it is a word of Fort Davis, "madison ohio" is not Madison (Ohio River). They
 * keep the locality tier; the names they pass follow them there in their old order. A place's own name
 * with its state still leads: Marfa, Texas is a town near Fort Davis too.
 */
function putNamedTownsFirst(
  places: readonly Place[], fields: readonly PlaceSearchFields[], normalized: string, rankByPlace: Map<Place, number>,
): void {
  const words = normalized.split(" ");
  const named = new Map<Place, number>();
  const descriptions = new Map<string, boolean>();
  const isDescription = (word: string): boolean => {
    let known = descriptions.get(word);
    if (known === undefined) {
      const w = ` ${word} `;
      known = fields.filter((f, i) => (f.name.includes(w) || f.classification.includes(w) || f.headline.includes(w))
        && !townNames(places[i]!).includes(` ${w} `)).length >= DESCRIPTIVE_USES;
      descriptions.set(word, known);
    }
    return known;
  };
  if (words.length >= 2) {
    places.forEach((p, i) => {
      const rank = namedWithRegionRank(p, fields[i]!, words, isDescription);
      if (rank !== Infinity) named.set(p, rank);
    });
  }
  const withRegion = named.size > 0;
  if (!withRegion) {
    for (const p of places) if (townNames(p).includes(`  ${normalized}  `)) named.set(p, SEARCH_TIER.locality * 100);
    if (named.size === 0) return;
    // A state's or country's name means the state, whatever town shares it.
    if (places.some(p => normalizeSearchText(p.region) === ` ${normalized} ` || p.country.toLowerCase() === normalized)) return;
    if (words.length === 1 && isDescription(normalized)) return;
  }
  for (const [place, rank] of named) rankByPlace.set(place, Math.min(rankByPlace.get(place) ?? Infinity, rank));
  const whole = ` ${normalized} `;
  for (let i = 0; i < places.length; i++) {
    const rank = rankByPlace.get(places[i]!);
    if (rank === undefined || rank >= SEARCH_TIER.locality * 100 || named.has(places[i]!)) continue;
    const { name, nameCore } = fields[i]!;
    // The query is this place's name, or its first whole words ("san miguel" → San Miguel de Allende).
    if (nameCore === whole || name === whole || (!withRegion && name.startsWith(whole))) continue;
    // … or of the other name it goes by ("lookout mountain" → Mentone (Lookout Mountain)).
    if (!withRegion && words.length > 1 && places[i]!.name.split(/[()&]/).some(part => normalizeSearchText(part).startsWith(whole))) continue;
    rankByPlace.set(places[i]!, SEARCH_TIER.locality * 100 + rank / 1000);
  }
}

/** Damerau–Levenshtein (optimal string alignment) distance, abandoning past `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prevPrev: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prevPrev[j - 2]! + 1);
      }
      row.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prevPrev = prev;
    prev = row;
  }
  return prev[b.length]!;
}

/**
 * Allowed typos for a token: none under 5 letters, 1 for 5–7, 2 for 8+. A
 * 7-letter token also gets a second edit when both are dropped letters (see
 * {@link fuzzyFieldDistance}).
 */
export function typoBudget(token: string): number {
  if (token.length >= 8) return 2;
  if (token.length >= 5) return 1;
  return 0;
}

/** Smallest edit distance from `token` to any word of `field`, or null when over budget. */
function fuzzyFieldDistance(field: string, token: string, budget: number): number | null {
  let best: number | null = null;
  for (const word of field.split(" ")) {
    // A one-letter slip must not turn a short word into a match for a long token.
    if (word.length < 4) continue;
    const d = editDistance(token, word, budget);
    // Dropped letters are the commonest slip ("ashvile" → Asheville): a
    // 7-letter token may miss two of them. Other two-edit slips at this length
    // land on unrelated names ("houston" → Houghton), so they stay out.
    const dropped = d > budget && token.length === 7 && word.length === 9 && isSubsequence(token, word);
    if (!dropped && d > budget) continue;
    // People rarely miss a word's first letter: with the same number of slips,
    // "ashvile" means Asheville before it means Nashville.
    const dist = (dropped ? 2 : d) + (word[0] === token[0] ? 0 : 0.5);
    if (best == null || dist < best) best = dist;
  }
  return best;
}

function isSubsequence(short: string, long: string): boolean {
  let i = 0;
  for (let j = 0; j < long.length && i < short.length; j++) if (short[i] === long[j]) i++;
  return i === short.length;
}

export interface PlaceSearchResult {
  /**
   * `none`: blank query, nothing filtered. `exact`: tiered matches. `fuzzy`:
   * the exact pass found nothing and typo-tolerant matches are returned.
   */
  mode: "none" | "exact" | "fuzzy";
  /**
   * Sort key per matching place: lower is a better match. Places absent from
   * the map do not match. Empty in `none` mode. The integer part ÷ 100 is the
   * place's {@link SearchTier}.
   */
  rankByPlace: Map<Place, number>;
}

/**
 * Match `query` against `places`. Pure; the per-place field text is cached by
 * `getPlaceSearchFields`, so a keystroke costs a few `includes` per place.
 */
export function searchPlaces(places: readonly Place[], query: string | null | undefined): PlaceSearchResult {
  const zoned = hardinessZoneQuery(query);
  if (zoned) {
    const rest = searchPlaces(places, zoned.rest);
    const inScale = (p: Place) => zoned.scale === null || (p.country === "Canada") === (zoned.scale === "canadian");
    const inZone = places.filter(p => inScale(p) && inHardinessZone(p, zoned.spans) && (rest.mode === "none" || rest.rankByPlace.has(p)));
    return {
      mode: rest.mode === "fuzzy" ? "fuzzy" : "exact",
      rankByPlace: new Map(inZone.map(p => [p, rest.rankByPlace.get(p) ?? SEARCH_TIER.classification * 100])),
    };
  }
  const parsed = parseSearchQuery(query);
  const rankByPlace = new Map<Place, number>();
  if (parsed.tokens.length === 0) return { mode: "none", rankByPlace };

  const fields = places.map(getPlaceSearchFields);
  // tiers[t][i]: best raw tier of token t in place i.
  // The atlas is written in American spelling: "snorkelling" also looks for "snorkeling", and a word typed
  // as far as "theatr", which matches nothing, goes on as the start of "theater".
  const tiers = parsed.tokens.map(token => {
    const row = fields.map(f => tokenTier(f, token));
    if (token.phrase) {
      const us = americanPhrase(token.text);
      return us === token.text ? row : row.map((tier, i) => Math.min(tier, tokenTier(fields[i]!, { text: us, phrase: true })));
    }
    const us = americanSpelling(token.text) ?? (row.every(tier => tier === NO_MATCH) ? americanStart(token.text) : null);
    if (!us) return row;
    return row.map((tier, i) => Math.min(tier, tokenTier(fields[i]!, { text: us, phrase: false })));
  });
  // Distinctive-term gate, per token (see header): the worst tier admitted.
  const limit = distinctiveLimit(places.length);
  const gate = (row: readonly number[]): number => {
    const count = new Array<number>(SEARCH_TIER.fuzzy).fill(0);
    for (const t of row) if (t !== NO_MATCH) count[t]! += 1;
    let admitted: number = SEARCH_TIER.headline;
    let hasMatch = count.slice(0, SEARCH_TIER.summary).some(n => n > 0);
    let gated = 0;
    for (let tier: number = SEARCH_TIER.summary; tier <= SEARCH_TIER.crossReference; tier++) {
      const n = count[tier]!;
      if (n === 0) continue;
      if (hasMatch && gated + n > limit) break;
      // The first tier with any match is admitted whatever its size; it still uses up the allowance.
      hasMatch = true;
      gated += n;
      admitted = tier;
    }
    return admitted;
  };
  const maxTier = tiers.map(gate);
  // Unquoted words that appear together, in this order, are also tried as a
  // phrase (same distinctive-term gate), ranked as if every word matched at the
  // phrase's tier: "smoky mountains" → Gatlinburg, which the AND rule dropped
  // because "mountains" alone is too common to pass the gate.
  let phraseTiers: number[] | null = null;
  if (parsed.tokens.length >= 2 && parsed.tokens.every(t => !t.phrase)) {
    const phrase: SearchToken = { text: americanPhrase(parsed.tokens.map(t => t.text).join(" ")), phrase: true };
    const row = fields.map(f => literalTokenTier(f, phrase));
    const admitted = gate(row);
    phraseTiers = row.map(t => (t <= admitted ? t : NO_MATCH));
  }

  // Several words that begin a town's name, the last perhaps unfinished: "suttons b" → Suttons Bay.
  const townStart = parsed.tokens.length >= 2 && parsed.tokens.every(t => !t.phrase) ? `  ${parsed.normalized}` : null;

  for (let i = 0; i < places.length; i++) {
    let worst = 0;
    let sum = 0;
    for (let t = 0; t < tiers.length; t++) {
      let tier = tiers[t]![i]!;
      if (tier > maxTier[t]!) tier = NO_MATCH;
      if (tier > worst) worst = tier;
      sum += tier;
      if (worst === NO_MATCH) break;
    }
    let phraseTier = phraseTiers?.[i] ?? NO_MATCH;
    if (townStart && phraseTier > SEARCH_TIER.locality && townNames(places[i]!).includes(townStart)) phraseTier = SEARCH_TIER.locality;
    if (worst === NO_MATCH && phraseTier === NO_MATCH) continue;
    const whole = wholeNameTier(fields[i]!, parsed.normalized);
    // Whole-name hits sort ahead of everything; otherwise worst token tier, then the tier total.
    let tokenRank = worst === NO_MATCH ? Infinity : whole !== NO_MATCH ? whole * 100 : worst * 100 + Math.min(sum, 99);
    // Several words that each match only as the start of a longer word in
    // descriptive text ("big sur" in "Bight … surge") are a coincidence, not
    // the place meant: rank such a hit behind every literal one. Words that
    // reach a name, town, region or classification are left alone, so partial
    // typing ("crest but", "mt char") still finds its place.
    if (tokenRank !== Infinity && whole === NO_MATCH && parsed.tokens.length >= 2 && worst >= SEARCH_TIER.headline) {
      const f = fields[i]!;
      const text = `${f.name}${f.locality}${f.classification}${f.headline}${f.summary}${f.prose}`;
      if (parsed.tokens.every(t => !t.phrase && !text.includes(` ${t.text} `))) {
        tokenRank = Math.max(tokenRank, SEARCH_TIER.crossReference * 100 + 50 + Math.min(sum, 49));
      }
    }
    // A phrase hit counts as every word matching at the phrase's tier.
    const phraseRank = phraseTier === NO_MATCH ? Infinity : phraseTier * 100 + 1;
    rankByPlace.set(places[i]!, Math.min(tokenRank, phraseRank));
  }
  putNamedTownsFirst(places, fields, parsed.normalized, rankByPlace);
  // Only the middle of a name matched ("ashville" in Nashville): most likely a slip for a name that
  // starts with the same letter (Asheville), so look for one before settling for the middle.
  const midNameOnly = rankByPlace.size > 0 &&
    Math.floor(Math.min(...rankByPlace.values()) / 100) === SEARCH_TIER.namePart;
  if (rankByPlace.size > 0 && !midNameOnly) return { mode: "exact", rankByPlace };

  // Typo-tolerant fallback: every token must match — exactly at a name /
  // locality / classification / headline tier, or within its typo budget
  // against a name or locality word.
  const fuzzy = new Map<Place, number>();
  for (let i = 0; i < places.length; i++) {
    const f = fields[i]!;
    let total = 0;
    let fuzzyHits = 0;
    let ok = true;
    for (let t = 0; t < parsed.tokens.length; t++) {
      const token = parsed.tokens[t]!;
      const exactTier = tiers[t]![i]!;
      if (exactTier <= SEARCH_TIER.headline && !(midNameOnly && exactTier === SEARCH_TIER.namePart)) {
        // A short exact word ("fe") that is a whole word here beats one that is
        // only the start of a longer word ("Felton"): "sante fe" → Santa Fe.
        if (exactTier <= SEARCH_TIER.namePart && !` ${f.name} ${f.locality} `.includes(` ${token.text} `)) total += 1;
        continue;
      }
      const budget = token.phrase ? 0 : typoBudget(token.text);
      const inName = budget > 0 ? fuzzyFieldDistance(f.name, token.text, budget) : null;
      const inLocality = budget > 0 && inName == null && !midNameOnly ? fuzzyFieldDistance(f.locality, token.text, budget) : null;
      // A half step in the distance means another first letter.
      if ((inName == null && inLocality == null) || (midNameOnly && inName! % 1 !== 0)) {
        ok = false;
        break;
      }
      fuzzyHits += 1;
      // Name typos outrank locality typos; fewer edits outrank more.
      total += inName != null ? inName * 10 : inLocality! * 10 + 5;
    }
    if (ok && fuzzyHits > 0) fuzzy.set(places[i]!, SEARCH_TIER.fuzzy * 100 + Math.min(total, 98));
  }
  if (fuzzy.size === 0) return { mode: "exact", rankByPlace };
  // The mid-name matches stay in the list, behind the likelier names.
  for (const place of rankByPlace.keys()) if (!fuzzy.has(place)) fuzzy.set(place, SEARCH_TIER.fuzzy * 100 + 99);
  return { mode: "fuzzy", rankByPlace: fuzzy };
}

/** Tier of a rank value from {@link PlaceSearchResult.rankByPlace}. */
export function searchTierOfRank(rank: number): SearchTier {
  return Math.floor(rank / 100) as SearchTier;
}

/**
 * Whether the query names `place` (its best match), so Enter may open the profile: its short or full
 * name or a close misspelling, with or without the state; the unfinished start of a name only it has;
 * or, when `only` says it is the single result, a town in it. Not a word from a name ("beach" is not
 * Cannon Beach), nor a name two places share ("durango").
 */
export function searchNamesPlace(query: string, place: Place, only = false): boolean {
  const f = getPlaceSearchFields(place);
  // "saint george" and "mt charleston" are St. George and Mount Charleston: use the name's own spelling.
  query = query.replace(/\p{L}+/gu, word => {
    const key = word.toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(WORD_VARIANTS, key) || f.name.includes(` ${key} `)) return word;
    return WORD_VARIANTS[key]!.find(v => f.name.includes(` ${v} `)) ?? word;
  });
  const kept = (text: string) => normalizeSearchText(text).trim().split(" ").filter(w => !STOPWORDS.has(w)).join(" ");
  const core = kept(f.nameCore);
  const region = `${normalizeSearchText(place.region)}${f.codes}`;
  const towns = only ? [place.municipality ?? "", ...(place.settlementsWithinZone ?? []).map(s => s.name)].map(kept) : [];
  const { mode, rankByPlace } = searchPlaces(PLACES, query);
  const { normalized, tokens } = parseSearchQuery(query);
  const words = tokens.flatMap(t => t.text.split(" "));
  const namesakes = [...rankByPlace.keys()].filter(p => kept(getPlaceSearchFields(p).nameCore) === core).length;
  for (const left = [...words]; left.length > 0; left.pop()) {
    const typed = left.join(" ");
    if (typed === core) return namesakes === 1 || left.length < words.length;
    if (mode === "exact" && towns.includes(typed)) return true;
    const start = core.split(" ").slice(0, left.length).join(" ");
    const slips = typed.length < 5 ? Infinity : editDistance(typed, start, 2);
    if (mode === "fuzzy" && (slips <= 1 || (slips === 2 && isSubsequence(typed, start)))) return true;
    if (!region.includes(` ${left[left.length - 1]!} `)) break;
  }
  const starts = [...rankByPlace.values()].filter(rank => searchTierOfRank(rank) <= SEARCH_TIER.nameStart).length;
  return normalized === f.name.trim() || normalized === `${f.name.trim()} ${normalizeSearchText(place.region).trim()}` || (starts === 1 && normalized.length >= 4 && searchTierOfRank(rankByPlace.get(place) ?? Infinity) <= SEARCH_TIER.nameStart
    && !isDescriptiveWord(words[words.length - 1]!));
}

export interface PlaceSearchSuggestion {
  /** Text to put in the search box (a place's short name, or a region name). */
  text: string;
  kind: "place" | "region";
  /** Set for `kind: "place"` so the UI can open the profile directly. */
  placeId?: string;
}

function titleOfCore(place: Place): string {
  return (place.name.split(/\s*[(&—]|\s+and the\s+/i)[0] ?? place.name).trim() || place.name;
}

/**
 * "Did you mean" suggestions for a query whose exact search found nothing:
 * the closest place names (and regions) by typo distance, best first, at most
 * `limit`. Returns [] for a blank query and for a query that has exact
 * matches in `places` — so it can be called unconditionally.
 *
 * More forgiving than the search fallback itself (which only auto-corrects
 * within the typo budget): suggestions allow one extra edit and 4-letter
 * tokens, since the user confirms them with a click.
 */
export function suggestPlaceSearches(
  query: string | null | undefined,
  places: readonly Place[] = PLACES,
  limit = 3,
): PlaceSearchSuggestion[] {
  const parsed = parseSearchQuery(query);
  // "zone 9b" is a filter, not a misspelled "Lone Pine".
  if (parsed.tokens.length === 0 || limit <= 0 || hardinessZoneQuery(query)) return [];
  const found = searchPlaces(places, query);
  if (found.mode === "exact" && found.rankByPlace.size > 0) return [];

  const tokens = parsed.tokens.filter(t => !t.phrase).map(t => t.text);
  if (tokens.length === 0) return [];
  // In a sentence, a loose resemblance is noise ("cheap" → Chiapas): some word must be a name, give or take a letter.
  const sentence = parsed.normalized.split(" ").length >= 3;
  const budgetFor = (token: string) => (token.length >= 4 ? typoBudget(token) + 1 : 0);

  interface Candidate extends PlaceSearchSuggestion { score: number }
  const candidates = new Map<string, Candidate>();
  const consider = (label: string, normalized: string, kind: Candidate["kind"], placeId?: string) => {
    const words = normalized.trim().split(" ").filter(Boolean);
    let score = 0;
    let matched = 0;
    let close = false;
    for (const token of tokens) {
      const budget = budgetFor(token);
      let best: number | null = null;
      for (const word of words) {
        // Compare against the same-length prefix too, so a typo made while still typing is caught.
        const d = Math.min(
          editDistance(token, word, budget),
          word.length > token.length ? editDistance(token, word.slice(0, token.length), budget) + 0.5 : Infinity,
        );
        if (d <= budget && (best == null || d < best)) best = d;
      }
      if (best == null) continue;
      matched += 1;
      if (best <= (token.length >= 5 ? 1 : 0)) close = true;
      score += best;
    }
    if (matched === 0 || (sentence && !close)) return;
    // Unmatched query tokens cost more than any typo; region suggestions rank just behind equally close places.
    const total = score + (tokens.length - matched) * 10 + (kind === "region" ? 0.25 : 0);
    const key = `${kind}:${label.toLowerCase()}`;
    const existing = candidates.get(key);
    if (!existing || total < existing.score) {
      candidates.set(key, placeId ? { text: label, kind, placeId, score: total } : { text: label, kind, score: total });
    }
  };

  for (const place of places) {
    const f = getPlaceSearchFields(place);
    consider(titleOfCore(place), f.nameCore, "place", place.id);
    consider(place.region, normalizeSearchText(place.region), "region");
  }
  return [...candidates.values()]
    .sort((a, b) => a.score - b.score || a.text.localeCompare(b.text))
    .slice(0, limit)
    .map(({ score: _score, ...suggestion }) => suggestion);
}
