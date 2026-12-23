/**
 * Builds the data modules the app loads from the one-file-per-place corpus.
 *
 *   data/corpus/places/<id>.json   everything authored about one place
 *   data/corpus/order.json         atlas order per country
 *   data/corpus/groups.json        places moved to another download group (overrides a file's "group")
 *
 *   npm run corpus:build           (after editing or adding a place file)
 *
 * Writes, under src/data/generated/corpus/:
 *   atlas-<country>.json     what the atlas list, map, rankings and search need (first load)
 *   profile-authored.json    profile-only fields for every place (tests and scripts)
 *   history-<group>.json     site history, one lazy file per group
 *   hero.json                hero photographs
 *   groups.ts                which group holds each place, and the lazy loaders
 *
 * Then run `npm run corpus:profile-stats` (the `corpus:build` script does both)
 * so the per-group profile files and stats follow.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { countLivedSourceEvidence } from "../../src/lib/lived-sources";
import { mainTownPopulationOf } from "../../src/lib/settlement-population";
import { growabilityCluesFrom } from "../../src/lib/growability-clues";
import { fitQuotesLivedNote, placeTextCluesFrom } from "../../src/lib/place-text-clues";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SRC = `${ROOT}data/corpus/places/`;
const OUT = `${ROOT}src/data/generated/corpus/`;

type Json = Record<string, unknown>;
interface CorpusPlace {
  id: string;
  group: string;
  place: Json & { id: string; country: string };
  experience?: Json;
  profile: Json;
  history: Json;
  hero: Json;
}

const COUNTRY_KEY: Record<string, "usa" | "canada" | "mexico"> = { USA: "usa", Canada: "canada", Mexico: "mexico" };

function fail(message: string): never {
  console.error(`corpus:build — ${message}`);
  process.exit(1);
}

const files = readdirSync(SRC).filter(f => f.endsWith(".json")).sort();
const byId = new Map<string, CorpusPlace>();
for (const file of files) {
  const entry = JSON.parse(readFileSync(SRC + file, "utf8")) as CorpusPlace;
  if (`${entry.id}.json` !== file) fail(`${file}: id "${entry.id}" does not match the file name`);
  if (entry.place.id !== entry.id) fail(`${file}: place.id differs from id`);
  for (const key of ["group", "place", "profile", "history", "hero"] as const) {
    if (entry[key] === undefined) fail(`${file}: missing "${key}"`);
  }
  if ("experience" in entry.place) fail(`${file}: experience belongs beside "place", not inside it`);
  byId.set(entry.id, entry);
}

const order = JSON.parse(readFileSync(`${ROOT}data/corpus/order.json`, "utf8")) as Record<"usa" | "canada" | "mexico", string[]>;
const ordered = new Set<string>();
for (const [country, ids] of Object.entries(order)) {
  for (const id of ids) {
    const entry = byId.get(id);
    if (!entry) fail(`order.json lists ${id}, which has no place file`);
    if (COUNTRY_KEY[entry.place.country] !== country) fail(`${id} is listed under ${country} but is in ${entry.place.country}`);
    if (ordered.has(id)) fail(`order.json lists ${id} twice`);
    ordered.add(id);
  }
}
for (const id of byId.keys()) if (!ordered.has(id)) fail(`${id} is not listed in data/corpus/order.json`);

/**
 * Download groups. A place's own file names its group; `groups.json` ({ group: [place ids] }) overrides it,
 * so a group that has grown too big to download with one profile can be split without touching place files.
 */
const groupOverrides = new Map<string, string>();
const groupsPath = `${ROOT}data/corpus/groups.json`;
if (existsSync(groupsPath)) {
  for (const [group, ids] of Object.entries(JSON.parse(readFileSync(groupsPath, "utf8")) as Record<string, string[]>)) {
    for (const id of ids) {
      if (!byId.has(id)) fail(`groups.json lists ${id}, which has no place file`);
      if (groupOverrides.has(id)) fail(`groups.json lists ${id} twice`);
      groupOverrides.set(id, group);
    }
  }
}

const groupOrder: string[] = [];
const groupIds = new Map<string, string[]>();
for (const country of ["usa", "canada", "mexico"] as const) {
  for (const id of order[country]) {
    const group = groupOverrides.get(id) ?? byId.get(id)!.group;
    if (!new RegExp(`^${country}-\\d+$`).test(group)) fail(`${id}: group "${group}" must look like ${country}-N`);
    if (!groupIds.has(group)) { groupIds.set(group, []); groupOrder.push(group); }
    groupIds.get(group)!.push(id);
  }
}
const groupRank = (g: string) => [["usa", "canada", "mexico"].indexOf(g.split("-")[0]!), Number(g.split("-")[1])] as const;
groupOrder.sort((a, b) => groupRank(a)[0] - groupRank(b)[0] || groupRank(a)[1] - groupRank(b)[1]);

if (existsSync(OUT)) rmSync(OUT, { recursive: true });
mkdirSync(OUT, { recursive: true });
const write = (name: string, value: unknown) => writeFileSync(OUT + name, `${JSON.stringify(value)}\n`);

/**
 * The long texts, risk notes, soil notes, the home-garden note and the housing source list are read only by the profile, Climate Trips
 * and exports, so they travel with the profile fields (`PlaceNotes`), not in the first-load atlas
 * file. The source count stays, for the livability and place-feel scores.
 */
type AnyJson = Record<string, any>;
const researchById = (name: string) =>
  (JSON.parse(readFileSync(`${ROOT}src/data/generated/research/${name}`, "utf8")) as { byId: Record<string, any> }).byId;
const CENSUS_HOUSING = researchById("us-housing-by-id.json");
const HOUSING_PRESSURE = researchById("housing-pressure-by-id.json");
/** The housing index the app shows (`applyLivedIndicators` in src/data/places.ts). */
const housingPressure = (place: AnyJson): number | undefined =>
  CENSUS_HOUSING[place.id]?.index ?? HOUSING_PRESSURE[place.id] ?? place.liveSignals.housingPressureIndex ?? place.liveSignals.costPressure;
function splitPlaceNotes(place: AnyJson): { atlas: AnyJson; notes: AnyJson | undefined } {
  const atlas: AnyJson = { ...place };
  const notes: AnyJson = {};
  // The long texts load with the profile and join search when their group arrives (round 31); first load
  // keeps the few answers its scores read from them.
  atlas.textClues = placeTextCluesFrom(place as never);
  for (const [field, key] of [["summaryImmersive", "immersive"], ["whyDistinct", "distinct"], ["reliefContext", "relief"]] as const) {
    if (place[field] === undefined) continue;
    notes[key] = place[field];
    delete atlas[field];
  }
  if (place.liveSignals?.note !== undefined && !fitQuotesLivedNote(housingPressure(place), place.liveSignals.accessRemotenessIndex ?? place.liveSignals.accessFriction)) {
    const { note, ...liveSignals } = place.liveSignals;
    atlas.liveSignals = liveSignals;
    notes.livedNote = note;
  }
  const risks: AnyJson = {};
  atlas.risks = Object.fromEntries(Object.entries(place.risks as AnyJson).map(([key, risk]) => {
    const { note, ...rest } = risk as AnyJson;
    if (note !== undefined) risks[key] = note;
    return [key, rest];
  }));
  if (Object.keys(risks).length) notes.risks = risks;
  if (place.soil?.notes !== undefined) {
    const { notes: soilNotes, ...soil } = place.soil;
    atlas.soil = soil;
    notes.soil = soilNotes;
  }
  // Growing lists and notes load with the profile (round 24: the lists and orchard note, ≈34 KB gzip;
  // round 19: the home-garden note). First load keeps only the two answers it reads — the food and
  // orchard activity (practical-read) and the fruit-and-wine trip vibe (climate-tourism) — as clues.
  if (place.growability) {
    const { homeGarden, growsWell, tricky, orchard, ...growability } = place.growability;
    atlas.growability = { ...growability, clues: growabilityCluesFrom({ growsWell, orchard }) };
    if (homeGarden !== undefined) notes.homeGarden = homeGarden;
    if (growsWell !== undefined) notes.growsWell = growsWell;
    if (tricky !== undefined) notes.tricky = tricky;
    if (orchard !== undefined) notes.orchard = orchard;
  }
  if (place.liveSignals?.sources !== undefined) {
    const { sources, ...liveSignals } = atlas.liveSignals;
    atlas.liveSignals = liveSignals;
    // Counted as the livability score counts them (entries with neither a label nor a safe link drop out).
    atlas.livedSourceCount = countLivedSourceEvidence(sources);
    notes.liveSources = sources;
  }
  // Notes of settlements, things to do and nearby contrasts, settlement populations and activity seasons:
  // the lists stay (counts, chips, names for search); the rest loads with the profile, and the notes join
  // search when their group arrives.
  const column = (list: AnyJson[], field: string) => (list.some(x => x[field] !== undefined) ? list.map(x => x[field] ?? null) : undefined);
  if (Array.isArray(place.settlementsWithinZone)) {
    notes.settlementNotes = column(place.settlementsWithinZone, "note");
    notes.settlementPopulations = column(place.settlementsWithinZone, "population");
    const mainTownPopulation = mainTownPopulationOf(place.name, place.settlementsWithinZone);
    if (mainTownPopulation != null) atlas.mainTownPopulation = mainTownPopulation;
    atlas.settlementsWithinZone = place.settlementsWithinZone.map(({ note: _note, population: _population, ...rest }: AnyJson) => rest);
  }
  if (Array.isArray(place.thingsToDo)) {
    notes.activityNotes = column(place.thingsToDo, "note");
    notes.activitySeasons = column(place.thingsToDo, "season");
    atlas.thingsToDo = place.thingsToDo.map(({ note: _note, season: _season, ...rest }: AnyJson) => rest);
  }
  if (Array.isArray(place.nearbyContrasts) && place.nearbyContrasts.length) {
    notes.contrastNotes = place.nearbyContrasts.map((c: AnyJson) => c.note);
    atlas.nearbyContrasts = place.nearbyContrasts.map((c: AnyJson) => ({ ...c, note: "" }));
  }
  return { atlas, notes: Object.keys(notes).length ? notes : undefined };
}
/**
 * Climate fields the generated Climate V2 overlay replaces at run time (`applyClimateV2Overlay` in
 * src/lib/climate-v2/overlay.ts) are left out of the first-load atlas file when the place has an overlay
 * record: every monthly series, the annual total, frost-free days, degree-days and the diurnal ranges.
 * Authored snow and chill hours stay unless the record has its own; the hardiness zone and sunshine
 * always stay. The source files keep everything. Run the climate generator before this build.
 */
const REPLACED_CLIMATE = ["tempHighC", "tempLowC", "precipMm", "annualPrecipMm", "humidity", "solarEnergyMjM2Day",
  "frostFreeDays", "gdd10", "diurnalSummerC", "diurnalWinterC"] as const;
const overlayRecords = new Map(
  (JSON.parse(readFileSync(`${ROOT}src/data/generated/climate-v2/overlay.json`, "utf8")) as Array<{ placeId: string; climate: AnyJson }>)
    .map(r => [r.placeId, r.climate]),
);
function withoutReplacedClimate(atlas: AnyJson): AnyJson {
  const generated = overlayRecords.get(atlas.id);
  if (!generated || !atlas.climate) return atlas;
  const climate: AnyJson = { ...atlas.climate };
  for (const key of REPLACED_CLIMATE) delete climate[key];
  if (Array.isArray(generated.snowCm) && generated.snowCm.length === 12) delete climate.snowCm;
  if (generated.chillHours != null) delete climate.chillHours;
  return { ...atlas, climate };
}
const split = new Map([...byId.keys()].map(id => {
  const { atlas, notes } = splitPlaceNotes(byId.get(id)!.place as AnyJson);
  return [id, { atlas: withoutReplacedClimate(atlas), notes }];
}));

for (const country of ["usa", "canada", "mexico"] as const) {
  write(`atlas-${country}.json`, order[country].map(id => split.get(id)!.atlas));
}

const profileAuthored: Record<string, Json> = {};
const hero: Record<string, Json> = {};
for (const country of ["usa", "canada", "mexico"] as const) {
  for (const id of order[country]) {
    const entry = byId.get(id)!;
    const notes = split.get(id)!.notes;
    profileAuthored[id] = {
      ...(entry.profile as AnyJson),
      ...(entry.experience ? { experience: entry.experience } : {}),
      ...(notes ? { placeNotes: notes } : {}),
    };
    hero[id] = entry.hero;
  }
}
write("profile-authored.json", profileAuthored);
write("hero.json", hero);

for (const group of groupOrder) {
  write(`history-${group}.json`, Object.fromEntries(groupIds.get(group)!.map(id => [id, byId.get(id)!.history])));
}

// Terrain cross-sections (scripts/terrain/place-relief.ts), split by group so a profile loads ~10 KB.
const sectionsPath = `${ROOT}src/data/generated/terrain/place-sections.json`;
const sections = existsSync(sectionsPath)
  ? (JSON.parse(readFileSync(sectionsPath, "utf8")) as { halfKm: number; stepKm: number; byId: Record<string, unknown> })
  : null;
if (sections) {
  for (const group of groupOrder) {
    const byId = Object.fromEntries(groupIds.get(group)!.filter(id => sections.byId[id]).map(id => [id, sections.byId[id]]));
    write(`sections-${group}.json`, { halfKm: sections.halfKm, stepKm: sections.stepKm, byId });
  }
}

const union = groupOrder.map(g => `"${g}"`).join(" | ");
const loaders = (prefix: string, dir: string) =>
  groupOrder.map(g => `  "${g}": () => import("${dir}${prefix}${g}.json").then(m => m.default as never),`).join("\n");
const index = groupOrder.flatMap(g => groupIds.get(g)!.map(id => `  "${id}": "${g}",`)).join("\n");
writeFileSync(`${OUT}groups.ts`, `// Generated by scripts/corpus/build.ts from data/corpus — do not edit.

/** A lazy file of about two dozen places: site history and profile-only fields. */
export type PlaceGroup = ${union};

export const PLACE_GROUPS: readonly PlaceGroup[] = [${groupOrder.map(g => `"${g}"`).join(", ")}];

/** Which group file holds each place. */
export const PLACE_GROUP_BY_ID: Readonly<Record<string, PlaceGroup>> = {
${index}
};

export const SITE_HISTORY_LOADERS: Record<PlaceGroup, () => Promise<never>> = {
${loaders("history-", "./")}
};

export const PROFILE_FIELD_LOADERS: Record<PlaceGroup, () => Promise<never>> = {
${loaders("", "../../profile-extras/generated/")}
};

/** Terrain cross-sections, one small file per group (empty when the terrain script has not run). */
export const TERRAIN_SECTION_LOADERS: Partial<Record<PlaceGroup, () => Promise<never>>> = {
${sections ? loaders("sections-", "./") : ""}
};
`);

writeFileSync(`${OUT}history-all.ts`, `// Generated by scripts/corpus/build.ts — every site history at once, for tests and scripts only.
${groupOrder.map((g, i) => `import h${i} from "./history-${g}.json";`).join("\n")}

export const SITE_HISTORY_ALL = { ${groupOrder.map((_, i) => `...h${i}`).join(", ")} };
`);

console.log(`corpus:build — ${byId.size} places, ${groupOrder.length} groups → src/data/generated/corpus/`);
