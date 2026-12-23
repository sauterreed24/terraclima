/**
 * Flagship gate: what every place's corpus file must contain to count as top tier.
 *
 *   npx tsx scripts/corpus/gate.ts            summary for every place
 *   npx tsx scripts/corpus/gate.ts id [id…]   failures for those places (exit 1 if any)
 *
 * Counts only what can be counted. Whether a claim is true is the job of the
 * `verification` block (written by an independent checker) and of the eval.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL("../../data/corpus/places/", import.meta.url));
const words = (s: unknown) => (typeof s === "string" ? s.trim().split(/\s+/).filter(Boolean).length : 0);
const isSpecificUrl = (u: unknown) => {
  if (typeof u !== "string") return false;
  try { const url = new URL(u); return url.protocol === "https:" && (url.pathname.replace(/\/+$/, "").length > 0 || url.search.length > 1); } catch { return false; }
};
const RISKS = ["wildfire", "flood", "drought", "extremeHeat", "extremeCold", "smoke", "storm", "landslide", "coastal"];
const NOTEWORTHY = new Set(["moderate", "elevated", "high", "very-high"]);

export function gateFailures(entry: any): string[] {
  const f: string[] = [];
  const p = entry.place ?? {}, x = entry.experience ?? {}, pr = entry.profile ?? {}, h = entry.history ?? {};
  const between = (label: string, n: number, lo: number, hi: number) => { if (n < lo || n > hi) f.push(`${label}: ${n} words (want ${lo}–${hi})`); };
  const atLeast = (label: string, n: number, lo: number) => { if (n < lo) f.push(`${label}: ${n} (want ≥ ${lo})`); };
  between("summaryShort", words(p.summaryShort), 16, 30);
  between("summaryImmersive", words(p.summaryImmersive), 100, 170);
  atLeast("whyDistinct words", words(p.whyDistinct), 40);
  atLeast("whoWouldLove words", words(p.whoWouldLove), 15);
  atLeast("whoMightNot words", words(p.whoMightNot), 15);
  atLeast("settlementsWithinZone", (p.settlementsWithinZone ?? []).length, 3);
  atLeast("thingsToDo", (p.thingsToDo ?? []).length, 5);
  atLeast("nearbyContrasts", (p.nearbyContrasts ?? []).length, 2);
  atLeast("soil.notes words", words(p.soil?.notes), 15);
  atLeast("growability.orchard words", words(p.growability?.orchard), 12);
  atLeast("growability.homeGarden words", words(p.growability?.homeGarden), 12);
  for (const r of RISKS) {
    const risk = p.risks?.[r];
    if (!risk) f.push(`risks.${r} missing`);
    else if (NOTEWORTHY.has(risk.level) && words(risk.note) < 8) f.push(`risks.${r} is ${risk.level} with no note`);
  }
  atLeast("experience.feel words", words(x.feel), 25);
  for (const s of ["winter", "spring", "summer", "autumn"]) atLeast(`experience.seasons.${s} words`, words(x.seasons?.[s]), 18);
  atLeast("experience.travelerFit words", words(x.travelerFit), 15);
  atLeast("experience.residentFit words", words(x.residentFit), 15);
  atLeast("experience.texture words", words(x.texture), 20);
  const deep = pr.deepSections ?? [];
  atLeast("In depth sections", deep.length, 3);
  deep.forEach((s: any, i: number) => {
    if ((s.paragraphs ?? []).length < 2) f.push(`deepSections[${i}] has fewer than 2 paragraphs`);
    if ((s.paragraphs ?? []).some((t: string) => words(t) < 45)) f.push(`deepSections[${i}] has a paragraph under 45 words`);
    if ((s.title ?? "").length > 60) f.push(`deepSections[${i}] title too long`);
  });
  const cites = pr.citations ?? [];
  atLeast("citations with a specific page URL", cites.filter((c: any) => isSpecificUrl(c.url)).length, 6);
  atLeast("climateChange.keyShifts", (pr.climateChange?.keyShifts ?? []).length, 3);
  atLeast("confidenceNotes words", words(pr.confidenceNotes), 20);
  if (!["low", "moderate", "high"].includes(p.confidence)) f.push(`confidence is "${p.confidence}" (want low, moderate or high)`);
  if (h.why !== undefined) atLeast("history.why words (the overview mechanism essay)", words(h.why), 70);
  atLeast("history paragraphs", (h.history ?? []).length, 3);
  atLeast("history deep paragraphs", (h.deep ?? []).length, 3);
  // Compare, the zone filter and the profile read either field: they must agree.
  const zoneOf = (z: unknown) => /\d+[ab]/.exec(String(z ?? ""))?.[0];
  const [zoneA, zoneB] = [zoneOf(entry.place?.growability?.hardinessZone), zoneOf(entry.place?.climate?.hardinessZone)];
  if (zoneA && zoneB && zoneA !== zoneB) f.push(`hardiness zone is ${zoneA} in growability and ${zoneB} in climate`);
  // The site-history tests' own limits, so a writer meets them before the suite does.
  const title = (h.deepTitle ?? "").trim().length;
  if (title < 4 || title > 22) f.push(`history.deepTitle is ${title} characters (want 4–22)`);
  for (const key of ["history", "deep"] as const) {
    if ((h[key] ?? []).some((t: string) => t.trim().length <= 80)) f.push(`history.${key} has a paragraph of 80 characters or fewer`);
  }
  // The overview shows these three to five paragraphs whole (place-overview tests).
  (h.history ?? []).forEach((t: string, i: number) => { if (words(t) < 50) f.push(`history.history[${i}]: ${words(t)} words (want ≥ 50)`); });
  atLeast("history.history words in all", (h.history ?? []).reduce((n: number, t: string) => n + words(t), 0), 200);
  const v = entry.verification;
  if (!v) f.push("verification block missing (independent check not recorded)");
  else {
    atLeast("verified claims", (v.claims ?? []).filter((c: any) => c.verdict === "supported").length, 12);
    const bad = (v.claims ?? []).filter((c: any) => c.verdict !== "supported");
    if (bad.length) f.push(`${bad.length} claim(s) not supported by their source: ${bad.slice(0, 3).map((c: any) => c.field).join(", ")}`);
    if ((v.claims ?? []).some((c: any) => c.verdict === "supported" && (!isSpecificUrl(c.sourceUrl) || words(c.quote) < 4))) f.push("a supported claim lacks a specific source URL or a quoted passage");
  }
  return f;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // `--drafts` checks places still being written (data/corpus/drafts/places).
  const drafts = process.argv.includes("--drafts");
  const dir = drafts ? fileURLToPath(new URL("../../data/corpus/drafts/places/", import.meta.url)) : DIR;
  const only = process.argv.slice(2).filter(a => a !== "--drafts");
  const files = readdirSync(dir).filter(n => n.endsWith(".json") && (only.length === 0 || only.includes(n.replace(/\.json$/, ""))));
  let failing = 0;
  const tally = new Map<string, number>();
  for (const file of files) {
    const fails = gateFailures(JSON.parse(readFileSync(dir + file, "utf8")));
    if (fails.length) failing++;
    for (const m of fails) { const k = m.replace(/:.*$/, "").replace(/\[\d+\]/, "[]"); tally.set(k, (tally.get(k) ?? 0) + 1); }
    if (only.length) console.log(`${file.replace(/\.json$/, "")}: ${fails.length ? `\n  - ${fails.join("\n  - ")}` : "passes"}`);
  }
  if (!only.length) for (const [k, n] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(4)}  ${k}`);
  console.log(`flagship gate: ${files.length - failing} of ${files.length} places pass`);
  if (only.length && failing) process.exit(1);
}
