/**
 * Builds the data modules the app loads from the one-file-per-place corpus.
 *
 *   data/corpus/places/<id>.json   everything authored about one place
 *   data/corpus/order.json         atlas order per country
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

const groupOrder: string[] = [];
const groupIds = new Map<string, string[]>();
for (const country of ["usa", "canada", "mexico"] as const) {
  for (const id of order[country]) {
    const group = byId.get(id)!.group;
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

for (const country of ["usa", "canada", "mexico"] as const) {
  write(`atlas-${country}.json`, order[country].map(id => byId.get(id)!.place));
}

const profileAuthored: Record<string, Json> = {};
const hero: Record<string, Json> = {};
for (const country of ["usa", "canada", "mexico"] as const) {
  for (const id of order[country]) {
    const entry = byId.get(id)!;
    profileAuthored[id] = entry.experience ? { ...entry.profile, experience: entry.experience } : entry.profile;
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
