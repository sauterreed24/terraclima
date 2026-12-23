/**
 * Post-build performance budget for Terraclima.
 *
 * Preserves the cold-chunk modulepreload guard and adds conservative gzip
 * byte ceilings for initial entry assets based on the 2026-07-12 baseline
 * plus a small documented allowance (~8–12%).
 *
 * Run after `npm run build`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist");
const INDEX_HTML = join(DIST, "index.html");
const ASSETS = join(DIST, "assets");

const COLD_CHUNK_STEMS = [
  "motion",
  "PlaceDetail",
  "CompareView",
  "ClimateTripsView",
  "CollectionsView",
  "LearnMode",
  "atlas-data",
  "atlas-hydro",
  "atlas-reference",
  "atlas-coast",
  "atlas-relief",
  "site-history",
  "profile-fields",
  "terrain-sections",
  "data-glossary",
] as const;

/**
 * Baseline (main @ 5e6221a, 2026-07-12) + documented headroom.
 * Thresholds are gzip bytes unless marked raw.
 */
const BUDGETS = {
  /** Initial CSS file gzip. Baseline ~56.4 KB → 62 KB. */
  initialCssGzip: 62_000,
  /** Largest synchronous entry JS chunk (index-*.js) gzip. Baseline ~100 KB → 113 KB (raised from 112 KB when the map learned to keep pins clear of its readout bar and names clear of its controls; the map is part of the entry chunk; raised to 113.5 KB for More → Import saved places, whose parsing and messages load only when a file is picked; to 114 KB for re-running search when In depth chapter text arrives and for starting the saved-places link share within the click, while the total first-load ceiling fell from 765 KB to 670 KB). */
  largestEntryJsGzip: 114_000,
  /**
   * Sum of modulepreload + entry script JS gzip (excludes CSS).
   * Historical baseline ~603 KB → 680 KB. Corpus-truth overhaul adds authored
   * experience, deep sections, and compact citation overlays for all 226 places
   * (~80 KB gzip), so the ceiling was raised to 780 KB. Dropping the templated
   * deep-section overlay (~46 KB gzip) brought it back to ~733 KB; the ceiling
   * now sits at 750 KB so that saving cannot quietly erode.
   *
   * Raised to 765 KB when 880 templated season and fit lines were rewritten
   * by hand: the file got smaller, but varied prose compresses less well than
   * repeated templates (~757 KB measured).
   *
   * Lowered to 670 KB when sources, outlooks, confidence notes and In depth
   * chapters moved out of first load into per-group profile files
   * (src/data/profile-extras; ~654 KB measured), so the saving cannot erode.
   */
  totalInitialJsGzip: 670_000,
  /** Total initial modulepreload count. Baseline 15 → 22. */
  maxModulePreloads: 22,
  /** Atlas topology cold chunk raw size ceiling (lazy). Baseline ~222 KB → 280 KB. */
  atlasDataRaw: 280_000,
  /** Rivers + lakes cold chunk raw size ceiling (lazy). Baseline ~53 KB → 64 KB. */
  atlasHydroRaw: 64_000,
  /** State lines and names, cities (lazy, after idle; on phones after a zoom). Baseline ~50 KB raw. */
  atlasReferenceRaw: 60_000,
  /** Fine land outline (lazy, only once the map is zoomed in). Baseline ~278 KB raw. */
  atlasCoastRaw: 295_000,
  /** Shaded-relief cold chunk raw size ceiling (lazy): component + manifest + one URL per image. */
  atlasReliefRaw: 110_000,
  /** Relief overview images (land + sea floor): the only terrain bytes fetched before the reader zooms. */
  reliefOverviewBytes: 330_000,
  /**
   * PlaceDetail cold chunk raw size ceiling (lazy). Baseline ~149 KB → 200 KB.
   * Photographing every corpus place plus the overview portrait (why / contrast /
   * history) lands just over 200 KB; longer Commons filenames in the hero catalog
   * need a small extra allowance.
   */
  placeDetailRaw: 213_000,
} as const;

function extractAttrs(tag: string, attr: string): string | null {
  return tag.match(new RegExp(`\\b${attr}=(["'])(.*?)\\1`, "i"))?.[2] ?? null;
}

function extractModulePreloads(html: string): string[] {
  const links = html.match(/<link\b[^>]*>/gi) ?? [];
  return links
    .filter(tag => /\brel=(["'])modulepreload\1/i.test(tag))
    .map(tag => extractAttrs(tag, "href"))
    .filter((href): href is string => Boolean(href));
}

function extractEntryScripts(html: string): string[] {
  const scripts = html.match(/<script\b[^>]*>/gi) ?? [];
  return scripts
    .map(tag => extractAttrs(tag, "src"))
    .filter((href): href is string => Boolean(href));
}

function extractStylesheets(html: string): string[] {
  const links = html.match(/<link\b[^>]*>/gi) ?? [];
  return links
    .filter(tag => /\brel=(["'])stylesheet\1/i.test(tag))
    .map(tag => extractAttrs(tag, "href"))
    .filter((href): href is string => Boolean(href));
}

function isLocalAssetHref(href: string): boolean {
  return href.startsWith("/") || href.startsWith("./") || href.startsWith("assets/") || !/^[a-z]+:/i.test(href);
}

function resolveAssetPath(href: string): string {
  const cleaned = href.replace(/^\.\//, "").replace(/^\//, "");
  if (cleaned.startsWith("assets/")) return join(DIST, cleaned);
  return join(DIST, cleaned);
}

function gzipSize(filePath: string): number {
  return gzipSync(readFileSync(filePath)).length;
}

function findAssetByStem(stem: string): string | null {
  if (!existsSync(ASSETS)) return null;
  const match = readdirSync(ASSETS).find(name => name.includes(stem) && name.endsWith(".js"));
  return match ? join(ASSETS, match) : null;
}

if (!existsSync(INDEX_HTML)) {
  throw new Error("dist/index.html not found. Run npm run build before npm run check:performance-budget.");
}

const html = readFileSync(INDEX_HTML, "utf8");
const preloads = extractModulePreloads(html).filter(isLocalAssetHref);
const entryScripts = extractEntryScripts(html).filter(isLocalAssetHref);
const stylesheets = extractStylesheets(html).filter(isLocalAssetHref);

const violations: string[] = [];

const coldPreloadHits = preloads
  .map(href => ({ href, file: basename(href) }))
  .filter(({ file }) => COLD_CHUNK_STEMS.some(stem => file.includes(stem)));

if (coldPreloadHits.length > 0) {
  violations.push(
    "Cold chunks became initial modulepreloads:",
    ...coldPreloadHits.map(v => `  - ${v.href}`),
    `  Forbidden stems: ${COLD_CHUNK_STEMS.join(", ")}`,
  );
}

if (preloads.length > BUDGETS.maxModulePreloads) {
  violations.push(
    `Too many initial modulepreloads: ${preloads.length} > ${BUDGETS.maxModulePreloads}`,
  );
}

const cssGzip = stylesheets.reduce((sum, href) => sum + gzipSize(resolveAssetPath(href)), 0);
if (cssGzip > BUDGETS.initialCssGzip) {
  violations.push(`Initial CSS gzip ${cssGzip} > budget ${BUDGETS.initialCssGzip}`);
}

const initialJsHrefs = [...new Set([...entryScripts, ...preloads])];
const initialJsGzipSizes = initialJsHrefs.map(href => {
  const path = resolveAssetPath(href);
  return { href, gz: gzipSize(path), raw: statSync(path).size };
});
const totalInitialJsGzip = initialJsGzipSizes.reduce((sum, row) => sum + row.gz, 0);
const largestEntry = initialJsGzipSizes
  .filter(row => /(?:^|\/)index-[^/]+\.js$/.test(row.href))
  .sort((a, b) => b.gz - a.gz)[0];

if (totalInitialJsGzip > BUDGETS.totalInitialJsGzip) {
  violations.push(`Total initial JS gzip ${totalInitialJsGzip} > budget ${BUDGETS.totalInitialJsGzip}`);
}
if (largestEntry && largestEntry.gz > BUDGETS.largestEntryJsGzip) {
  violations.push(
    `Largest entry JS gzip ${largestEntry.gz} (${largestEntry.href}) > budget ${BUDGETS.largestEntryJsGzip}`,
  );
}

// Every chunk an initial script imports statically is first load too: the browser finds it only after
// parsing the importer (a hidden round trip) unless it is preloaded, and the preload total above would
// not count it. Count it, and fail on any (round 19 review). Round 20 removed the last two (React's
// JSX runtime had landed in atlas-relief and Vite's preload helper in site-history-index; see the
// codeSplitting groups in vite.config.ts), so the allowlist is empty.
const KNOWN_HIDDEN_INITIAL: string[] = [];
const hiddenInitial: Array<{ href: string; gz: number }> = [];
{
  const initial = new Set(initialJsHrefs.map(href => resolveAssetPath(href)));
  const queue = [...initial];
  const seen = new Set(initial);
  while (queue.length) {
    const file = queue.pop()!;
    const code = readFileSync(file, "utf8");
    for (const m of code.matchAll(/(?:^|[;\s}])import\s*(?:[\w${}*,\s]+from\s*)?["'](\.\/[^"']+\.js)["']/g)) {
      const dep = join(dirname(file), m[1]!);
      if (seen.has(dep)) continue;
      seen.add(dep);
      queue.push(dep);
      hiddenInitial.push({ href: basename(dep), gz: gzipSize(dep) });
    }
  }
  const unknown = hiddenInitial.filter(h => !KNOWN_HIDDEN_INITIAL.some(stem => h.href.startsWith(`${stem}-`)));
  if (unknown.length) {
    violations.push(`Initial chunks import chunks that are not preloaded (a hidden round trip): ${unknown.map(h => h.href).join(", ")}`);
  }
  const loadedTotal = totalInitialJsGzip + hiddenInitial.reduce((sum, h) => sum + h.gz, 0);
  if (loadedTotal > BUDGETS.totalInitialJsGzip) {
    violations.push(`First-load JS actually downloaded (preloads + statically imported chunks) ${loadedTotal} > budget ${BUDGETS.totalInitialJsGzip}`);
  }
}

// Experience copy (feel, seasons, fit, texture) and the immersive summaries are profile-only. The byte
// ceiling alone would not notice it riding in first load again, so look for it.
{
  const corpusDir = join(ROOT, "data/corpus/places");
  const sample = readdirSync(corpusDir).filter(f => f.endsWith(".json")).slice(0, 40);
  const sentences = sample
    .map(f => JSON.parse(readFileSync(join(corpusDir, f), "utf8")) as { experience?: { texture?: string }; place?: { summaryImmersive?: string } })
    .flatMap(entry => [entry.experience?.texture, entry.place?.summaryImmersive])
    .filter((t): t is string => typeof t === "string" && t.length > 60)
    .map(t => t.slice(10, 50));
  const initialText = initialJsHrefs.map(href => readFileSync(resolveAssetPath(href), "utf8")).join("\n");
  const leaked = sentences.filter(fragment => initialText.includes(fragment));
  if (sentences.length < 20) violations.push(`Experience-copy check found only ${sentences.length} sample sentences`);
  if (leaked.length > 0) violations.push(`Profile-only copy is in first-load JS again (${leaked.length} of ${sentences.length} sampled sentences), e.g. "${leaked[0]}"`);
}

// Each place group's profile file is what one profile open downloads (S5e). Upgraded places add about
// 7 KB gzip each (7.7 at most), so keep a group to 8 or 9 places. To split one, list the places that leave
// it in data/corpus/groups.json (round 27: groups of 23 upgraded places had reached 144 KB and a profile
// open 270 KB; the USA groups were halved; round 31: no group has more than 9 places).
const PROFILE_GROUP_GZIP_MAX = 70_000;
if (existsSync(ASSETS)) {
  for (const name of readdirSync(ASSETS).filter(n => /^profile-fields-[a-z]+-\d+-.*\.js$/.test(n))) {
    const gz = gzipSize(join(ASSETS, name));
    if (gz > PROFILE_GROUP_GZIP_MAX) violations.push(`Profile group file ${name} gzip ${gz} > ${PROFILE_GROUP_GZIP_MAX}: split its group in data/corpus/groups.json`);
  }
}

const atlasData = findAssetByStem("atlas-data");
if (atlasData) {
  const raw = statSync(atlasData).size;
  if (raw > BUDGETS.atlasDataRaw) {
    violations.push(`Atlas topology chunk raw ${raw} > budget ${BUDGETS.atlasDataRaw}`);
  }
}

const atlasHydro = findAssetByStem("atlas-hydro");
if (atlasHydro) {
  const raw = statSync(atlasHydro).size;
  if (raw > BUDGETS.atlasHydroRaw) {
    violations.push(`Atlas hydrography chunk raw ${raw} > budget ${BUDGETS.atlasHydroRaw}`);
  }
}

const atlasReference = findAssetByStem("atlas-reference");
if (atlasReference) {
  const raw = statSync(atlasReference).size;
  if (raw > BUDGETS.atlasReferenceRaw) {
    violations.push(`Atlas reference chunk raw ${raw} > budget ${BUDGETS.atlasReferenceRaw}`);
  }
}

const atlasCoast = findAssetByStem("atlas-coast");
if (atlasCoast) {
  const raw = statSync(atlasCoast).size;
  if (raw > BUDGETS.atlasCoastRaw) {
    violations.push(`Atlas fine-coast chunk raw ${raw} > budget ${BUDGETS.atlasCoastRaw}`);
  }
}

const atlasRelief = findAssetByStem("atlas-relief");
if (atlasRelief) {
  const raw = statSync(atlasRelief).size;
  if (raw > BUDGETS.atlasReliefRaw) {
    violations.push(`Atlas relief chunk raw ${raw} > budget ${BUDGETS.atlasReliefRaw}`);
  }
}
const reliefOverviews = existsSync(ASSETS)
  ? readdirSync(ASSETS).filter(name => /^(?:land|ocean)-overview-[^/]+\.webp$/.test(name))
  : [];
const reliefOverviewBytes = reliefOverviews.reduce((sum, name) => sum + statSync(join(ASSETS, name)).size, 0);
if (reliefOverviews.length !== 2) {
  violations.push(`Expected 2 relief overview images in dist/assets, found ${reliefOverviews.length}`);
}
if (reliefOverviewBytes > BUDGETS.reliefOverviewBytes) {
  violations.push(`Relief overview images ${reliefOverviewBytes} B > budget ${BUDGETS.reliefOverviewBytes}`);
}

const placeDetail = findAssetByStem("PlaceDetail");
if (placeDetail) {
  const raw = statSync(placeDetail).size;
  if (raw > BUDGETS.placeDetailRaw) {
    violations.push(`PlaceDetail cold chunk raw ${raw} > budget ${BUDGETS.placeDetailRaw}`);
  }
}

const stemCounts = new Map<string, number>();
for (const { href } of initialJsGzipSizes) {
  const stem = basename(href).replace(/-[A-Za-z0-9_-]{6,}(?=\.js$)/, "");
  stemCounts.set(stem, (stemCounts.get(stem) ?? 0) + 1);
}
for (const [stem, count] of stemCounts) {
  if (count > 1 && /^(react|vendor|geo)\.js$/.test(stem)) {
    violations.push(`Unexpected duplicate initial dependency stem ${stem} × ${count}`);
  }
}

// The service worker removes cached files that are not on this list, so a
// built file missing from it would be dropped from the offline cache.
const FILE_LIST = join(DIST, "asset-manifest.json");
if (!existsSync(FILE_LIST)) {
  violations.push("dist/asset-manifest.json is missing (written by the build-file-list plugin in vite.config.ts)");
} else {
  const listed = new Set((JSON.parse(readFileSync(FILE_LIST, "utf8")) as { files: string[] }).files);
  for (const file of readdirSync(ASSETS)) {
    if (!listed.has(`assets/${file}`)) violations.push(`assets/${file} is not in asset-manifest.json; the service worker would drop it`);
  }
}

if (violations.length > 0) {
  throw new Error(["Performance budget failed:", ...violations].join("\n"));
}

console.log(
  [
    `Performance budget ok: ${preloads.length} modulepreload${preloads.length === 1 ? "" : "s"}; cold chunks stay lazy.`,
    `  CSS gzip: ${cssGzip} / ${BUDGETS.initialCssGzip}`,
    `  Initial JS gzip: ${totalInitialJsGzip} / ${BUDGETS.totalInitialJsGzip}` +
      (largestEntry ? ` (entry ${largestEntry.gz} / ${BUDGETS.largestEntryJsGzip})` : ""),
    `  First-load JS including statically imported chunks: ${totalInitialJsGzip + hiddenInitial.reduce((sum, h) => sum + h.gz, 0)} / ${BUDGETS.totalInitialJsGzip}` +
      (hiddenInitial.length ? ` (not preloaded: ${hiddenInitial.map(h => `${h.href} ${h.gz}`).join(", ")})` : ""),
    atlasData ? `  atlas-data raw: ${statSync(atlasData).size} / ${BUDGETS.atlasDataRaw}` : null,
    atlasHydro ? `  atlas-hydro raw: ${statSync(atlasHydro).size} / ${BUDGETS.atlasHydroRaw}` : null,
    atlasReference ? `  atlas-reference raw: ${statSync(atlasReference).size} / ${BUDGETS.atlasReferenceRaw}` : null,
    atlasCoast ? `  atlas-coast raw: ${statSync(atlasCoast).size} / ${BUDGETS.atlasCoastRaw}` : null,
    atlasRelief ? `  atlas-relief raw: ${statSync(atlasRelief).size} / ${BUDGETS.atlasReliefRaw}; overview images: ${reliefOverviewBytes} / ${BUDGETS.reliefOverviewBytes}` : null,
    placeDetail ? `  PlaceDetail raw: ${statSync(placeDetail).size} / ${BUDGETS.placeDetailRaw}` : null,
  ]
    .filter(Boolean)
    .join("\n"),
);
