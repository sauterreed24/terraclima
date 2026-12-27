// ============================================================
// Terraclima — Unified Places Corpus
// ============================================================

import { LANDSCAPES_BY_PLACE } from "./landscape-regions";
import type { Place } from "../types";
import { ARCHETYPE_LABELS, DRIVER_LABELS } from "../types";
import { applyClimateV2Overlay } from "../lib/climate-v2/overlay";
import { dropUnsourcedAccess, effectiveAccessRemoteness, sanitizeLivedSignals } from "../lib/research/lived-indicators";
import { placeTextClues } from "../lib/place-text-clues";
import { CLIMATE_V2_OVERLAY_BY_ID } from "./generated/climate-v2";
import housingPressureJson from "./generated/research/housing-pressure-by-id.json";
import usHousingJson from "./generated/research/us-housing-by-id.json";
// One file per place lives in data/corpus/places; `npm run corpus:build` writes
// these per-country lists (everything the atlas list, map, rankings and search
// tiers need before the deferred text arrives). Experience copy, sources, In depth
// chapters and the long texts (`summaryImmersive`, `whyDistinct`, `reliefContext`)
// load with a profile (src/data/profile-extras).
import atlasUsaJson from "./generated/corpus/atlas-usa.json";
import atlasCanadaJson from "./generated/corpus/atlas-canada.json";
import atlasMexicoJson from "./generated/corpus/atlas-mexico.json";

const PLACES_USA = atlasUsaJson as unknown as Place[];
const PLACES_CANADA = atlasCanadaJson as unknown as Place[];
const PLACES_MEXICO = atlasMexicoJson as unknown as Place[];

const HOUSING_PRESSURE_BY_ID = (housingPressureJson as { byId: Record<string, number> }).byId;
const US_HOUSING = usHousingJson as {
  period: string;
  year: number;
  byId: Record<string, { index: number; ratio: number; rentBurdenPct: number | null; homeValueUsd: number | null; rentUsd: number | null; homeValueMoeUsd?: number | null; rentMoeUsd?: number | null; geography: string }>;
};

/**
 * Overlay generated Climate V2 Daymet normals onto Place.climate.
 * When the generated bundle is empty (bootstrap), authored climate is kept.
 */
function applyClimateV2(p: Place): Place {
  return applyClimateV2Overlay(p, CLIMATE_V2_OVERLAY_BY_ID[p.id]);
}

/**
 * Strip socialStress and attach housing/access indices. US places use Census
 * survey figures (home value against income, ranked among US atlas places);
 * elsewhere, and for access everywhere, the index is an editor's estimate and
 * the profile says so. An access default nobody wrote a note for is left out.
 */
function applyLivedIndicators(p: Place): Place {
  const authored = sanitizeLivedSignals(p.liveSignals);
  if (!authored) return p;
  const ls = dropUnsourcedAccess(authored, p.country, Boolean(placeTextClues(p).livedNote));
  const census = US_HOUSING.byId[p.id];
  const housingPressureIndex = census?.index ?? HOUSING_PRESSURE_BY_ID[p.id] ?? ls.housingPressureIndex ?? ls.costPressure;
  const accessRemotenessIndex = effectiveAccessRemoteness(ls);
  return {
    ...p,
    liveSignals: {
      ...ls,
      housingPressureIndex,
      ...(accessRemotenessIndex != null ? { accessRemotenessIndex } : {}),
      ...(census ? {
        housingBasis: "census-acs" as const,
        housingGeography: census.geography,
        housingPeriod: US_HOUSING.period,
        homeValueToIncomeRatio: census.ratio,
        homeValueToIncomeYear: US_HOUSING.year,
        ...(census.rentBurdenPct != null ? { housingCostBurdenPct: census.rentBurdenPct, housingCostBurdenYear: US_HOUSING.year } : {}),
        ...(census.homeValueUsd != null ? { medianHomeValueUsd: census.homeValueUsd } : {}),
        ...(census.rentUsd != null ? { medianGrossRentUsd: census.rentUsd } : {}),
        ...(census.homeValueMoeUsd != null ? { medianHomeValueMoeUsd: census.homeValueMoeUsd } : {}),
        ...(census.rentMoeUsd != null ? { medianGrossRentMoeUsd: census.rentMoeUsd } : {}),
      } : {}),
    },
  };
}

export const PLACES: Place[] = [
  ...PLACES_USA,
  ...PLACES_CANADA,
  ...PLACES_MEXICO,
].map(p => applyLivedIndicators(applyClimateV2(p)));

export const PLACES_BY_ID: Record<string, Place> = Object.fromEntries(
  PLACES.map(p => [p.id, p]),
);

export const PLACE_ID_ALIASES: Record<string, string> = {
  "san-miguel-mx": "san-miguel-de-allende-mx",
  "parras-mx": "parras-de-la-fuente-mx",
};

export function resolvePlaceId(id: string | null | undefined): string | null {
  if (!id) return null;
  const canonical = PLACE_ID_ALIASES[id] ?? id;
  return Object.prototype.hasOwnProperty.call(PLACES_BY_ID, canonical) ? canonical : null;
}

/**
 * Strip diacritics so "san jose" can match "San José" and "queretaro" can
 * match "Querétaro". Used both to build the search index and to fold the
 * runtime query before substring matching. NFD splits combining marks; the
 * regex drops them. Also lowercases for case-insensitive comparison.
 */
export function foldDiacritics(input: string): string {
  return input.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

const US_SPELLING: Record<string, string> = {
  harbour: "harbor", centred: "centered", centre: "center", neighbour: "neighbor", colour: "color", grey: "gray", theatre: "theater",
  labour: "labor", vapour: "vapor", flavour: "flavor", favourite: "favorite", sulphur: "sulfur", fibre: "fiber",
  plough: "plow", programme: "program", traveller: "traveler", jewellery: "jewelry",
};
/** Matches the start of a word ("harbours"); "grey" only whole, so greyhound is left alone. */
const BRITISH_SPELLING = new RegExp(`\\b(?:grey\\b|(?:${Object.keys(US_SPELLING).filter(w => w !== "grey").join("|")}))`, "g");

/**
 * Fold text into the space-padded token form the search matcher tests
 * against: accents and case folded, apostrophes dropped ("Coeur d'Alene" →
 * "coeur dalene"), every other non-alphanumeric run a single space. The
 * leading/trailing space lets `" " + token` test a word prefix and
 * `" " + token + " "` a whole word with one `includes`.
 */
export function normalizeSearchText(input: string): string {
  const folded = foldDiacritics(input)
    .replace(/['’ʼ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    // British and US spellings match each other: "bar harbour" finds Bar Harbor, and a US place whose
    // prose says "harbour" no longer outranks the place that is named for it.
    .replace(BRITISH_SPELLING, word => US_SPELLING[word]);
  return folded ? ` ${folded} ` : " ";
}

/**
 * Per-place search text, split by how strongly a hit says "this is the place
 * you meant". Every field is in {@link normalizeSearchText} form.
 */
export interface PlaceSearchFields {
  /** Display name. */
  name: string;
  /** Name without its parenthetical / "& the …" qualifier ("Oaxaca City (Valles Centrales)" → "oaxaca city"). */
  nameCore: string;
  /** Municipality, region (state / province), country and its aliases, and the towns inside the zone. */
  locality: string;
  /**
   * `locality` without the towns inside the zone. A word prefix that matches only those towns ("snow"
   * in "Snowbird") is a weaker hit than a whole word or the place's own municipality or state.
   */
  ownLocality: string;
  /**
   * The region's postal code, the country's codes and the id's two-letter suffix. A one- or two-letter
   * query token ("mt", "bc") is a full locality match only here: "mt" means Montana, not the "Mt." in a
   * municipality like "Mt. Washington Summit".
   */
  codes: string;
  /** Archetype labels, topographic drivers, biome and Köppen class. */
  classification: string;
  /** Crops the place's own list says grow well there, singular and plural ("olive olives"). Arrives with the profile files. */
  crops: string;
  /** The one-sentence summary and the why-distinct mechanism: what the place is about. */
  headline: string;
  /** The immersive summary paragraph. */
  summary: string;
  /** Other authored descriptive prose (fit lines, activities, experience copy, authored deep sections). */
  prose: string;
  /** Mentions of OTHER places (nearby contrasts). Lowest tier: never outranks the place itself. */
  crossReference: string;
}

const COUNTRY_SEARCH_ALIASES: Record<Place["country"], string> = {
  USA: "USA United States of America US",
  Canada: "Canada",
  Mexico: "Mexico Mexique",
};

/** Common names a place's own fields never use (searched as locality). */
const PLACE_SEARCH_ALIASES: Readonly<Record<string, string>> = {
  // Hilo is the main town of Hawaiʻi Island, widely called the Big Island.
  "hilo-hi": "Big Island, Hawaii Island",
  // The two atlas places nearest the capital, which has no entry of its own.
  "toluca-mx": "Mexico City Ciudad de México CDMX",
  "cuernavaca-mx": "Mexico City Ciudad de México CDMX",
};

/**
 * Postal and common abbreviations for states, provinces and territories, so
 * "kelowna bc", "la paz bcs" or "yellowknife nwt" find their place whatever
 * the place id happens to end with; also the official French names of the
 * Canadian ones. Keyed by `Place.region`.
 */
export const REGION_SEARCH_ALIASES: Readonly<Record<string, string>> = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO",
  Connecticut: "CT", Delaware: "DE", "District of Columbia": "DC", Florida: "FL", Georgia: "GA",
  Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY",
  Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN",
  Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH",
  "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND",
  Ohio: "OH", Oklahoma: "OK", Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI",
  "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT",
  Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY",
  Alberta: "AB", "British Columbia": "BC", Manitoba: "MB", "New Brunswick": "NB Nouveau-Brunswick",
  "Newfoundland and Labrador": "NL Newfoundland Labrador NFLD Terre-Neuve-et-Labrador", "Northwest Territories": "NT NWT Territoires du Nord-Ouest",
  "Nova Scotia": "NS Nouvelle-Écosse", Nunavut: "NU", Ontario: "ON", "Prince Edward Island": "PE PEI Île-du-Prince-Édouard", Quebec: "QC",
  Saskatchewan: "SK", Yukon: "YT",
  "Baja California": "BC", "Baja California Sur": "BCS", Campeche: "Camp", Chiapas: "Chis",
  Chihuahua: "Chih", Coahuila: "Coah", Durango: "Dgo", "Estado de México": "Edomex Mex",
  Guanajuato: "Gto", Guerrero: "Gro", Jalisco: "Jal", Michoacán: "Mich", Morelos: "Mor",
  "Nuevo León": "NL", Oaxaca: "Oax", Puebla: "Pue", Querétaro: "Qro", "Quintana Roo": "Q Roo",
  "San Luis Potosí": "SLP", Sinaloa: "Sin", Sonora: "Son", Veracruz: "Ver", Yucatán: "Yuc", Zacatecas: "Zac",
};

/**
 * Runtime indexes.
 *
 * Annual precipitation stays eager because it is a small numeric lookup used
 * across cards, ranking, and detail panels. Full-prose search text is lazy:
 * building it folds every authored paragraph for every place, so doing that at
 * module initialization hurts cold Explorer load even when the user never
 * searches. App warms it opportunistically after first paint.
 *
 * Deliberately NOT indexed: citations / research receipts, confidence notes,
 * settlement populations and the derived deep sections that
 * `mergeDeepSections` generates from structured fields. That boilerplate is
 * near-identical across the atlas, so it made every common word match
 * everywhere.
 */
const PLACE_SEARCH_FIELDS = new WeakMap<Place, PlaceSearchFields>();
const PLACE_SEARCH_TEXT = new WeakMap<Place, string>();
export const PLACE_ANNUAL_PRECIP: Record<string, number> = {};

for (const p of PLACES) {
  PLACE_ANNUAL_PRECIP[p.id] = p.climate.annualPrecipMm ?? p.climate.precipMm.reduce((a, b) => a + b, 0);
}

function runtimeNowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Join separately normalized parts. Each part keeps its own space padding, so
 * parts are divided by a double space and a quoted phrase can never match
 * across two unrelated values (an archetype label and the next one, say).
 */
function searchField(parts: readonly string[]): string {
  const out = parts.map(normalizeSearchText).filter(part => part !== " ").join("");
  return out || " ";
}

/**
 * In depth chapters load with the profile (`profile-extras/registry`); once a
 * group's file arrives its chapter text joins those places' search prose.
 * Cached fields carry the version they were built at, so every copy of a
 * place (scenario-projected ones included) picks the text up.
 */
interface DeferredSearchProse {
  experience: readonly string[];
  chapters: readonly string[];
  /** One-line notes (index by index, round 19) and the long texts (round 31). */
  notes?: DeferredSearchNotes;
  /** Crop words from the grows-well list, both number forms. */
  crops?: readonly string[];
}
export interface DeferredSearchNotes {
  settlement?: readonly (string | null)[];
  activity?: readonly (string | null)[];
  contrast?: readonly string[];
  /** `summaryImmersive`, `whyDistinct` and `reliefContext`: each joins the tier it has always had. */
  immersive?: string;
  distinct?: string;
  relief?: string;
}
/** Crop words any place lists as growing well: these match as whole words, so "olive" is not Oliver. */
const CROP_WORDS = new Set<string>();
export function isCropWord(word: string): boolean {
  return CROP_WORDS.has(word);
}
const DEFERRED_SEARCH_PROSE = new Map<string, DeferredSearchProse>();
let deferredProseVersion = 0;
/** Bumps whenever deferred text arrives; consumers that memoise search results depend on it. */
export function deferredSearchProseVersion(): number {
  return deferredProseVersion;
}
export function addDeferredSearchProse(
  id: string,
  experience: readonly string[],
  chapters: readonly string[],
  notes?: DeferredSearchNotes,
  crops: readonly string[] = [],
): void {
  const hasNotes = Boolean(
    notes?.settlement?.length || notes?.activity?.length || notes?.contrast?.length
    || notes?.immersive || notes?.distinct || notes?.relief,
  );
  if ((experience.length === 0 && chapters.length === 0 && !hasNotes && crops.length === 0) || DEFERRED_SEARCH_PROSE.has(id)) return;
  DEFERRED_SEARCH_PROSE.set(id, { experience, chapters, crops, ...(hasNotes ? { notes } : {}) });
  for (const word of crops) CROP_WORDS.add(word);
  deferredProseVersion++;
}

/** A place's experience copy as search parts, in the order search has always read them. */
export function experienceSearchParts(experience: Place["experience"]): string[] {
  if (!experience) return [];
  const history = experience.history;
  return [
    experience.feel ?? "",
    ...Object.values(experience.seasons ?? {}),
    experience.travelerFit ?? "",
    experience.residentFit ?? "",
    experience.texture ?? "",
    ...(typeof history === "string" ? [history] : history ?? []),
    experience.why ?? "",
  ];
}
const FIELDS_VERSION = new WeakMap<PlaceSearchFields, number>();

export function getPlaceSearchFields(place: Place): PlaceSearchFields {
  const cached = PLACE_SEARCH_FIELDS.get(place);
  if (cached !== undefined && FIELDS_VERSION.get(cached) === deferredProseVersion) return cached;

  // "boulder-co" → "co": lets "boulder co" / "sequim wa" work without a state-abbreviation table.
  const idSuffix = /-([a-z]{2})$/.exec(place.id)?.[1] ?? "";
  const settlements = place.settlementsWithinZone ?? [];
  const activities = place.thingsToDo ?? [];
  const deferred = DEFERRED_SEARCH_PROSE.get(place.id);
  const ownLocality = [
    place.municipality ?? "",
    place.region,
    COUNTRY_SEARCH_ALIASES[place.country] ?? place.country,
    REGION_SEARCH_ALIASES[place.region] ?? "",
    PLACE_SEARCH_ALIASES[place.id] ?? "",
    LANDSCAPES_BY_PLACE[place.id] ?? "",
    idSuffix,
  ];
  const fields: PlaceSearchFields = {
    name: normalizeSearchText(place.name),
    nameCore: normalizeSearchText(place.name.split(/\s*[(&—]|\s+and the\s+/i)[0] ?? place.name),
    locality: searchField([...ownLocality, ...settlements.map(s => s.name)]),
    ownLocality: searchField(ownLocality),
    codes: searchField([
      REGION_SEARCH_ALIASES[place.region] ?? "",
      COUNTRY_SEARCH_ALIASES[place.country] ?? place.country,
      idSuffix,
    ]),
    classification: searchField([
      ...place.archetypes.flatMap(a => [a, ARCHETYPE_LABELS[a] ?? ""]),
      ...place.drivers.flatMap(d => [d, DRIVER_LABELS[d] ?? ""]),
      place.biome,
      place.koppen,
    ]),
    crops: searchField(deferred?.crops ?? []),
    headline: searchField([place.summaryShort ?? "", place.whyDistinct ?? deferred?.notes?.distinct ?? ""]),
    summary: normalizeSearchText(place.summaryImmersive ?? deferred?.notes?.immersive ?? ""),
    prose: searchField([
      place.reliefContext ?? deferred?.notes?.relief ?? "",
      ...place.relocationFit,
      ...place.travelFit,
      place.whoWouldLove,
      place.whoMightNot,
      ...settlements.map((s, i) => s.note ?? deferred?.notes?.settlement?.[i] ?? ""),
      ...activities.map((a, i) => `${a.label} ${a.note ?? deferred?.notes?.activity?.[i] ?? ""}`),
      ...(place.experience ? experienceSearchParts(place.experience) : deferred?.experience ?? []),
      ...(place.deepSections ?? []).map(s => `${s.title} ${s.paragraphs.join(" ")}`),
      ...(place.deepSections ? [] : deferred?.chapters ?? []),
    ]),
    crossReference: searchField((place.nearbyContrasts ?? []).map((c, i) => `${c.label} ${c.note || deferred?.notes?.contrast?.[i] || ""}`)),
  };
  PLACE_SEARCH_FIELDS.set(place, fields);
  FIELDS_VERSION.set(fields, deferredProseVersion);
  return fields;
}

/**
 * Everything the search index holds for a place as one folded string, best
 * tier first. Matching goes through {@link getPlaceSearchFields} (see
 * `src/lib/place-search.ts`); this flat form is for diagnostics and tests.
 */
export function getPlaceSearchText(place: Place): string {
  const cached = PLACE_SEARCH_TEXT.get(place);
  if (cached !== undefined) return cached;
  const f = getPlaceSearchFields(place);
  const text = [f.name, f.locality, f.classification, f.headline, f.summary, f.prose, f.crossReference]
    .map(part => part.trim().replace(/ {2,}/g, " "))
    .filter(Boolean)
    .join(" ");
  PLACE_SEARCH_TEXT.set(place, text);
  return text;
}

export function warmPlaceSearchIndex(
  places: readonly Place[] = PLACES,
  startIndex = 0,
  budgetMs = 6,
): number {
  const start = runtimeNowMs();
  let i = Math.max(0, startIndex);
  while (i < places.length) {
    getPlaceSearchFields(places[i]!);
    i += 1;
    if (runtimeNowMs() - start >= budgetMs) break;
  }
  return i;
}

export const PLACE_COUNTS = {
  total: PLACES.length,
  usa: PLACES_USA.length,
  canada: PLACES_CANADA.length,
  mexico: PLACES_MEXICO.length,
};
