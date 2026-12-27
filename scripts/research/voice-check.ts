/**
 * corpus:voice:check — banned phrases, duplicate paragraphs, missing authored experience.
 */
// Every place with its profile-only fields (sources, outlook, chapters).
import { PLACES_FULL as PLACES } from "../../src/data/places.full";
import { ARCHETYPES } from "../../src/data/archetypes";
import { COLLECTIONS } from "../../src/data/collections";
import { CONCEPTS } from "../../src/data/glossary";
import * as FIELD_NOTES from "../../src/data/field-notes";
import * as TRIPS from "../../src/data/climate-trip-themes";
import { BANNED_VOICE_PHRASES, britishSpellings } from "../../src/lib/research/contracts";
import { SITE_HISTORY } from "../../src/data/places.site-history";

const STRICT = process.argv.includes("--strict");

function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

function normalizePara(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

function skeleton(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b[\d.]+\b/g, "#")
    .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g, "MON")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 12)
    .join(" ");
}

/** Fields that are not the atlas's own words: ids, addresses and, inside a list of sources, their titles. */
const NOT_OUR_WORDS = new Set(["id", "url", "file"]);
const SOURCE_TITLES = /\.(?:citations|sources)\.\d+\.(?:label|title|publisher)$/;

/** Every text under `value`, with the path to it. */
function* textsUnder(value: unknown, path: string): Generator<{ path: string; text: string }> {
  if (SOURCE_TITLES.test(path)) return;
  if (typeof value === "string") yield { path, text: value };
  else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (!NOT_OUR_WORDS.has(key)) yield* textsUnder(child, `${path}.${key}`);
    }
  }
}

function main() {
  const errors: string[] = [];
  const warns: string[] = [];

  const paraSeen = new Map<string, string[]>();
  const skeletonSeen = new Map<string, string[]>();

  for (const place of PLACES) {
    const texts: { path: string; text: string }[] = [
      { path: "summaryShort", text: place.summaryShort },
      { path: "summaryImmersive", text: place.summaryImmersive },
      { path: "whyDistinct", text: place.whyDistinct },
      { path: "whoWouldLove", text: place.whoWouldLove },
      { path: "whoMightNot", text: place.whoMightNot },
    ];
    if (place.experience) {
      texts.push(
        { path: "experience.feel", text: place.experience.feel ?? "" },
        { path: "experience.travelerFit", text: place.experience.travelerFit ?? "" },
        { path: "experience.residentFit", text: place.experience.residentFit ?? "" },
        { path: "experience.texture", text: place.experience.texture ?? "" },
        { path: "experience.why", text: place.experience.why ?? "" },
        ...(typeof place.experience.history === "string"
          ? [{ path: "experience.history", text: place.experience.history }]
          : (place.experience.history ?? []).map((p, i) => ({ path: `experience.history.${i}`, text: p }))),
      );
      for (const season of ["winter", "spring", "summer", "autumn"] as const) {
        texts.push({ path: `experience.seasons.${season}`, text: place.experience.seasons?.[season] ?? "" });
      }
    }
    for (const section of place.deepSections ?? []) {
      section.paragraphs.forEach((p, i) => texts.push({ path: `deep.${section.id}.${i}`, text: p }));
    }
    const hist = SITE_HISTORY[place.id];
    if (hist) {
      if (hist.why) texts.push({ path: "siteHistory.why", text: hist.why });
      if (hist.immersive) texts.push({ path: "siteHistory.immersive", text: hist.immersive });
      hist.history.forEach((p, i) => texts.push({ path: `siteHistory.history.${i}`, text: p }));
      hist.deep.forEach((p, i) => texts.push({ path: `siteHistory.deep.${i}`, text: p }));
    }

    const exp = place.experience;
    const complete = Boolean(
      exp?.feel &&
        exp.seasons?.winter &&
        exp.seasons?.spring &&
        exp.seasons?.summer &&
        exp.seasons?.autumn &&
        exp.travelerFit &&
        exp.residentFit &&
        exp.texture,
    );
    if (!complete) {
      (STRICT ? errors : warns).push(`${place.id}: incomplete authored experience`);
    }

    const shortWords = wordCount(place.summaryShort);
    if (shortWords < 12 || shortWords > 36) {
      (STRICT ? errors : warns).push(`${place.id}: summaryShort word count ${shortWords} outside 16–30 (±tolerance)`);
    }
    const immersiveWords = wordCount(place.summaryImmersive);
    if (immersiveWords < 60 || immersiveWords > 200) {
      (STRICT ? errors : warns).push(`${place.id}: summaryImmersive word count ${immersiveWords} outside 80–150 (±tolerance)`);
    }

    for (const { path, text } of texts) {
      if (!text?.trim()) continue;
      const lower = text.toLowerCase();
      for (const banned of BANNED_VOICE_PHRASES) {
        if (lower.includes(banned)) {
          errors.push(`${place.id} ${path}: banned phrase "${banned}"`);
        }
      }
      if (/\bi (visited|lived|stayed|felt)\b/i.test(text) || /\bin my experience\b/i.test(text)) {
        errors.push(`${place.id} ${path}: first-person lived-experience claim`);
      }

      const norm = normalizePara(text);
      if (norm.length > 80) {
        const list = paraSeen.get(norm) ?? [];
        list.push(`${place.id}:${path}`);
        paraSeen.set(norm, list);
      }
      const sk = skeleton(text);
      if (sk.split(" ").length >= 8) {
        const list = skeletonSeen.get(sk) ?? [];
        list.push(`${place.id}:${path}`);
        skeletonSeen.set(sk, list);
      }
    }
  }

  const written = {
    places: Object.fromEntries(PLACES.map(p => [p.id, p])), history: SITE_HISTORY,
    glossary: CONCEPTS, archetypes: ARCHETYPES, collections: COLLECTIONS, trips: TRIPS, fieldNotes: FIELD_NOTES,
  };
  for (const { path, text } of textsUnder(written, "")) {
    for (const word of britishSpellings(text)) errors.push(`${path.slice(1)}: British spelling "${word}"`);
  }

  for (const [para, locs] of paraSeen) {
    if (locs.length >= 2) {
      errors.push(`Duplicate paragraph (${locs.length}×): ${locs.slice(0, 4).join(", ")} :: ${para.slice(0, 100)}…`);
    }
  }
  for (const [sk, locs] of skeletonSeen) {
    if (locs.length >= 6) {
      (STRICT ? errors : warns).push(`Repeated sentence skeleton (${locs.length}×): ${sk} @ ${locs.slice(0, 5).join(", ")}`);
    }
  }

  console.log(`corpus:voice:check — places=${PLACES.length} mode=${STRICT ? "strict" : "bootstrap"}`);
  console.log(`errors=${errors.length} warnings=${warns.length}`);
  for (const e of errors.slice(0, 60)) console.log(`[error] ${e}`);
  for (const w of warns.slice(0, 40)) console.log(`[warn] ${w}`);
  if (errors.length + warns.length > 100) console.log(`… truncated`);
  if (errors.length) process.exit(1);
}

main();
