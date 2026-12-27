/**
 * Rigorous Celsius play-test for Terraclima.
 *
 * The atlas shows US units only (Fahrenheit, inches, feet, miles); the
 * data stays in °C and millimetres and converts at the edge. Two
 * invariants must hold:
 *
 *   F-mode: every user-facing string — static corpus text AND
 *           runtime-generated notes from scoring, livability, place-feel,
 *           and the explorer scout brief — must convert away from °C.
 *           Any leftover °C in F mode is a leak.
 *
 *   C-mode: localizeProse must be a no-op for temperatures. The corpus
 *           °C count must round-trip unchanged.
 *
 * scripts/audit-corpus.ts only covers static corpus fields; this script
 * additionally exercises every ranking profile × every place, every
 * comfort read, every place-feel rationale, and every scout-brief
 * metric so the runtime surfaces stay leak-free as the codebase
 * evolves.
 */
import { localizeProse } from "../src/lib/units";
// Every place with its profile-only fields (sources, outlook, chapters).
import { PLACES_FULL as PLACES } from "../src/data/places.full";
import { CONCEPTS } from "../src/data/glossary";
import { ARCHETYPES } from "../src/data/archetypes";
import { COLLECTIONS } from "../src/data/collections";
import { ALL_RANKING_PROFILES } from "../src/lib/ranking-options";
import { rankPlaces } from "../src/lib/scoring";
import { describeHumanComfort, scoreLivability } from "../src/lib/livability-score";
import { scorePlaceFeel } from "../src/lib/place-feel";
import { composePlaceExperience } from "../src/lib/place-overview";
// The app loads site history per profile; prime every entry so overviews read as in a profile.
import "../src/data/places.site-history";
import { buildExplorerScoutBrief } from "../src/lib/explorer-scout-brief";

const RANKINGS = ALL_RANKING_PROFILES;

let leaks = 0;
let mismatches = 0;
let metricLeaks = 0;

function expectNoCelsiusInF(where: string, text: string | null | undefined): void {
  if (!text) return;
  const localized = localizeProse(text, "F", "imperial");
  if (/°C\b/.test(localized) || /\b\d+(?:\.\d+)?\s+Celsius\b/i.test(localized)) {
    leaks++;
    console.log(`F-LEAK ${where}: ${localized.substring(0, 220)}`);
  }
}

function expectNoMetricDistanceInImperial(where: string, text: string | null | undefined): void {
  if (!text) return;
  const localized = localizeProse(text, "F", "imperial");
  // Catch leftover bare metres / kilometres that should have converted for
  // editorial elevation and distance claims. Ignore scientific index codes.
  if (
    /\b\d[\d,]*(?:\.\d+)?\s*m\b(?![/a-zA-Z])/.test(localized) ||
    /\b\d[\d,]*(?:\.\d+)?\s*(?:meters?|metres?|kilometers?|kilometres?)\b/i.test(localized) ||
    /\b(?:thousands|hundreds)\s+of\s+(?:meters?|metres?|kilometers?|kilometres?)\b/i.test(localized) ||
    /\b(?:a\s+)?few\s+hundred\s+(?:meters?|metres?)\b/i.test(localized) ||
    /\b(?:meters?|metres?)\s+across\b/i.test(localized) ||
    /\b(?:kilometers?|kilometres?)\s+wide\b/i.test(localized)
  ) {
    metricLeaks++;
    console.log(`M-LEAK ${where}: ${localized.substring(0, 220)}`);
  }
}

function expectCelsiusPreservedInC(where: string, text: string | undefined): void {
  if (!text || !/°C/.test(text)) return;
  const out = localizeProse(text, "C", "metric");
  const before = (text.match(/°C/g) ?? []).length;
  const after = (out.match(/°C/g) ?? []).length;
  if (before !== after) {
    mismatches++;
    console.log(`C-MISMATCH ${where}: ${before} -> ${after}`);
    console.log("  before:", text.substring(0, 160));
    console.log("  after: ", out.substring(0, 160));
  }
}

// 1. Static corpus fields × both modes.
for (const p of PLACES) {
  const fields: Array<[string, string | undefined]> = [
    [`${p.id}.summaryShort`, p.summaryShort],
    [`${p.id}.summaryImmersive`, p.summaryImmersive],
    [`${p.id}.whyDistinct`, p.whyDistinct],
    [`${p.id}.whoWouldLove`, p.whoWouldLove],
    [`${p.id}.whoMightNot`, p.whoMightNot],
    [`${p.id}.outlook2050`, p.climateChange?.outlook2050],
    [`${p.id}.outlook2100`, p.climateChange?.outlook2100],
    [`${p.id}.resilienceNote`, p.climateChange?.resilienceNote],
    [`${p.id}.liveSignals.note`, p.liveSignals?.note],
  ];
  for (const [where, text] of fields) {
    expectNoCelsiusInF(where, text);
    expectNoMetricDistanceInImperial(where, text);
    expectCelsiusPreservedInC(where, text);
  }
  for (const k of Object.keys(p.risks) as Array<keyof typeof p.risks>) {
    expectNoCelsiusInF(`${p.id}.risks.${k}.note`, p.risks[k]?.note);
    expectNoMetricDistanceInImperial(`${p.id}.risks.${k}.note`, p.risks[k]?.note);
    expectCelsiusPreservedInC(`${p.id}.risks.${k}.note`, p.risks[k]?.note);
  }
  for (const nc of p.nearbyContrasts ?? []) {
    expectNoCelsiusInF(`${p.id}.nearbyContrast.note`, nc.note);
    expectNoMetricDistanceInImperial(`${p.id}.nearbyContrast.note`, nc.note);
    expectCelsiusPreservedInC(`${p.id}.nearbyContrast.note`, nc.note);
  }
  for (const lc of p.localContrast ?? []) {
    expectNoCelsiusInF(`${p.id}.localContrast.note`, lc.note);
    expectNoMetricDistanceInImperial(`${p.id}.localContrast.note`, lc.note);
    expectCelsiusPreservedInC(`${p.id}.localContrast.note`, lc.note);
  }
}

for (const c of CONCEPTS) {
  for (const field of [c.short, c.long, c.mechanism] as Array<string | undefined>) {
    expectNoCelsiusInF(`concept.${c.id}`, field);
    expectNoMetricDistanceInImperial(`concept.${c.id}`, field);
    expectCelsiusPreservedInC(`concept.${c.id}`, field);
  }
}

for (const a of ARCHETYPES) {
  expectNoCelsiusInF(`archetype.${a.id}.blurb`, a.blurb);
  expectNoCelsiusInF(`archetype.${a.id}.guide`, a.guide);
  expectNoMetricDistanceInImperial(`archetype.${a.id}.blurb`, a.blurb);
  expectNoMetricDistanceInImperial(`archetype.${a.id}.guide`, a.guide);
  expectCelsiusPreservedInC(`archetype.${a.id}.blurb`, a.blurb);
  expectCelsiusPreservedInC(`archetype.${a.id}.guide`, a.guide);
}

for (const c of COLLECTIONS) {
  expectNoCelsiusInF(`collection.${c.id}.subtitle`, c.subtitle);
  expectNoCelsiusInF(`collection.${c.id}.description`, c.description);
  expectNoMetricDistanceInImperial(`collection.${c.id}.subtitle`, c.subtitle);
  expectNoMetricDistanceInImperial(`collection.${c.id}.description`, c.description);
  expectCelsiusPreservedInC(`collection.${c.id}.subtitle`, c.subtitle);
  expectCelsiusPreservedInC(`collection.${c.id}.description`, c.description);
}

// 2. Runtime-generated strings — the recent leak surface.
for (const r of RANKINGS) {
  const ranked = rankPlaces(r);
  for (const row of ranked) {
    expectNoCelsiusInF(`ranking[${r}].note for ${row.place.id}`, row.note);
  }
  const brief = buildExplorerScoutBrief(ranked, `Test ${r}`);
  if (brief) {
    expectNoCelsiusInF(`brief.summary[${r}]`, brief.summary);
    expectNoCelsiusInF(`brief.fitLine[${r}]`, brief.fitLine);
    expectNoCelsiusInF(`brief.decisionLine[${r}]`, brief.decisionLine);
    expectNoCelsiusInF(`brief.cautionLine[${r}]`, brief.cautionLine);
    expectNoCelsiusInF(`brief.nextStep.action[${r}]`, brief.nextStep.action);
    expectNoCelsiusInF(`brief.nextStep.detail[${r}]`, brief.nextStep.detail);
    expectNoCelsiusInF(`brief.fieldCheck.action[${r}]`, brief.fieldCheck.action);
    expectNoCelsiusInF(`brief.fieldCheck.detail[${r}]`, brief.fieldCheck.detail);
    for (const step of brief.scoutPlan) {
      expectNoCelsiusInF(`brief.scoutPlan.action[${r}|${step.label}]`, step.action);
      expectNoCelsiusInF(`brief.scoutPlan.detail[${r}|${step.label}]`, step.detail);
    }
    for (const m of brief.metrics) {
      expectNoCelsiusInF(`brief.metric.value[${r}|${m.label}]`, m.value);
      expectNoCelsiusInF(`brief.metric.detail[${r}|${m.label}]`, m.detail);
    }
    for (const sig of brief.decisionSignals) {
      expectNoCelsiusInF(`brief.signal.value[${r}|${sig.label}]`, sig.value);
      expectNoCelsiusInF(`brief.signal.detail[${r}|${sig.label}]`, sig.detail);
    }
    for (const row of brief.decisionRows ?? []) {
      expectNoCelsiusInF(`brief.row.bestFor[${r}]`, row.bestFor);
      expectNoCelsiusInF(`brief.row.watch[${r}]`, row.watch);
      expectNoCelsiusInF(`brief.row.decisionCue[${r}]`, row.decisionCue);
    }
  }
}

for (const p of PLACES) {
  const cr = describeHumanComfort(p);
  expectNoCelsiusInF(`comfortRead.headline ${p.id}`, cr.headline);
  expectNoCelsiusInF(`comfortRead.summary ${p.id}`, cr.summary);
  for (const s of cr.strengths) expectNoCelsiusInF(`comfortRead.strength ${p.id}`, s);
  for (const f of cr.frictions) expectNoCelsiusInF(`comfortRead.friction ${p.id}`, f);

  const liv = scoreLivability(p);
  for (const c of liv.components) {
    expectNoCelsiusInF(`livability.rationale[${c.key}] ${p.id}`, c.rationale);
  }

  const feel = scorePlaceFeel(p);
  expectNoCelsiusInF(`feel.headline ${p.id}`, feel.headline);
  expectNoCelsiusInF(`feel.summary ${p.id}`, feel.summary);
  for (const c of feel.components) expectNoCelsiusInF(`feel.rationale[${c.key}] ${p.id}`, c.rationale);
  for (const s of feel.strengths) expectNoCelsiusInF(`feel.strength ${p.id}`, s);
  for (const f of feel.frictions) expectNoCelsiusInF(`feel.friction ${p.id}`, f);

  // Overview spotlight engine — feel line, season detail, fit, texture.
  const exp = composePlaceExperience(p);
  expectNoCelsiusInF(`experience.feelLine ${p.id}`, exp.feelLine);
  expectNoCelsiusInF(`experience.travelerFit ${p.id}`, exp.travelerFit);
  expectNoCelsiusInF(`experience.residentFit ${p.id}`, exp.residentFit);
  expectNoCelsiusInF(`experience.wouldNotFit ${p.id}`, exp.wouldNotFit);
  expectNoCelsiusInF(`experience.texture ${p.id}`, exp.texture);
  expectNoCelsiusInF(`experience.whyDifferent ${p.id}`, exp.whyDifferent);
  expectNoMetricDistanceInImperial(`experience.whyDifferent ${p.id}`, exp.whyDifferent);
  expectCelsiusPreservedInC(`experience.feelLine ${p.id}`, exp.feelLine);
  expectCelsiusPreservedInC(`experience.whyDifferent ${p.id}`, exp.whyDifferent);
  for (const item of exp.contrastItems) {
    expectNoCelsiusInF(`experience.contrast ${p.id}`, item.note);
    expectNoMetricDistanceInImperial(`experience.contrast ${p.id}`, item.note);
    expectCelsiusPreservedInC(`experience.contrast ${p.id}`, item.note);
  }
  for (const [i, para] of exp.historyParagraphs.entries()) {
    expectNoCelsiusInF(`experience.history[${i}] ${p.id}`, para);
    expectNoMetricDistanceInImperial(`experience.history[${i}] ${p.id}`, para);
    expectCelsiusPreservedInC(`experience.history[${i}] ${p.id}`, para);
  }
  for (const s of exp.seasons) {
    expectNoCelsiusInF(`experience.season[${s.key}].detail ${p.id}`, s.detail);
    expectNoCelsiusInF(`experience.season[${s.key}].headline ${p.id}`, s.headline);
    expectCelsiusPreservedInC(`experience.season[${s.key}].detail ${p.id}`, s.detail);
  }
}

// Bare "N degrees" (no °C/°F) never converts: a Fahrenheit reader sees a Celsius difference as if it
// were Fahrenheit ("11 degrees below" when the gap is about 20 °F). Write differences as "about 7 °C
// higher/below/warmer …" so the delta conversion applies, and keep temperatures out of section titles,
// which are shown as written (round 22, Codex review of Felton).
let bareDegrees = 0;
let imperialInText = 0;
// Conversion faults seen in a review of every converted sentence: a year taken for a length
// ("9.4 in on 2 January 79"), a number split at its comma ("1,7 in"), a metric unit nobody converts.
let lostYears = 0;
let splitNumbers = 0;
let metricLeft = 0;
const DATED_YEAR = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|in|since|during|(?:1[5-9]|20)\d\d[\u2013-]) ?((?:1[5-9]|20)\d\d)(?![\d,.]*\d|\+?[\s-]?(?:[ckm]?m\b|ha\b|(?:kilo|centi|milli)?met(?:er|re)|hectare|square|vertical))/gi;
const SPLIT_NUMBER = /\d,\d{1,2}(?:\.\d+)?\s?(?:in|inch(?:es)?|ft|feet|mi|miles?|mph|°F)\b/;
const METRIC_LEFT = /(?<![A-Za-z])(?:km|mm|cm|kg|kph)\b|\bm\/s\b|(?:\d|[mb]illion) ?ha\b|[²³]|\b(?:[Kk]ilo|[Cc]enti|[Mm]illi)met(?:er|re)s?\b|\b[Mm]etres?\b|\b[Hh]ectares?\b|\b[Tt]onnes?\b|\b[Ll]it(?:er|re)s?\b/;
// Air quality is quoted in µg/m³, a road marker is a name, and a note may say how a figure was converted.
const METRIC_ALLOWED = /[µμ]g\/m³|\bat km \d+|\bkilomet(?:er|re) \d+ of Highway|\binches to cm\b/gi;
const IMPERIAL = /°F|\b\d[\d,.]*\s?(?:ft|feet|miles?|inches|gallons?)\b|\bacre-?f(?:ee|oo)t\b/i;
{
  const { readdirSync, readFileSync } = await import("node:fs");
  const BARE = /\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)[ -]degrees?\b(?!\s*(?:days?\b|C\b|F\b|Celsius|Fahrenheit|of\s+latitude|(?:farther|further)\s+(?:north|south)|north|south|east|west|views?|panoram\w*|turns?|angles?|vistas?))/i;
  const walk = (o: unknown, path: string, out: Array<[string, string]>): void => {
    if (typeof o === "string") { out.push([path, o]); return; }
    if (Array.isArray(o)) { o.forEach((v, i) => walk(v, `${path}[${i}]`, out)); return; }
    if (o && typeof o === "object") {
      for (const [k, v] of Object.entries(o)) {
        if (k === "verification" || k === "draftSources" || k === "id") continue;
        walk(v, `${path}.${k}`, out);
      }
    }
  };
  for (const file of readdirSync("data/corpus/places").filter(f => f.endsWith(".json"))) {
    const strings: Array<[string, string]> = [];
    walk(JSON.parse(readFileSync(`data/corpus/places/${file}`, "utf8")), file.replace(/\.json$/, ""), strings);
    for (const [where, text] of strings) {
      // Labels and addresses of sources are shown as written, a headline's "2 to 4 degrees" included.
      const asWritten = /\.(?:label|url)$/.test(where);
      const m = asWritten ? null : BARE.exec(text);
      if (m) { bareDegrees++; console.log(`BARE-DEGREES ${where}: …${text.slice(Math.max(0, m.index - 60), m.index + 50)}…`); }
      const shown = localizeProse(text, "F", "imperial");
      for (const [, year] of text.matchAll(DATED_YEAR)) {
        if (shown.split(year!).length < text.split(year!).length) { lostYears++; console.log(`LOST-YEAR ${where} ${year}: ${shown.slice(0, 220)}`); break; }
      }
      const split = SPLIT_NUMBER.exec(shown);
      if (split) { splitNumbers++; console.log(`SPLIT-NUMBER ${where}: …${shown.slice(Math.max(0, split.index - 60), split.index + 40)}…`); }
      const left = asWritten ? null : METRIC_LEFT.exec(shown.replace(METRIC_ALLOWED, ""));
      if (left) { metricLeft++; console.log(`METRIC-LEFT ${where}: …${left[0]}… ${shown.slice(0, 220)}`); }
      // Place text is metric only; the app converts. An imperial figure beside a metric one shows twice
      // (or, for a °F difference, as a wrong absolute) in Fahrenheit mode (round 25).
      if (!/\.(?:hero|citations)\b/.test(where)) {
        const im = IMPERIAL.exec(text);
        if (im) { imperialInText++; console.log(`IMPERIAL ${where}: …${text.slice(Math.max(0, im.index - 60), im.index + 40)}…`); }
      }
    }
  }
}

console.log(
  `\nF-mode: ${leaks === 0 ? "OK" : "FAIL"} ${leaks} leak${leaks === 1 ? "" : "s"} · ` +
    `imperial-distance: ${metricLeaks === 0 ? "OK" : "FAIL"} ${metricLeaks} leak${metricLeaks === 1 ? "" : "s"} · ` +
    `C-mode: ${mismatches === 0 ? "OK" : "FAIL"} ${mismatches} mismatch${mismatches === 1 ? "" : "es"} · ` +
    `bare-degrees: ${bareDegrees === 0 ? "OK" : "FAIL"} ${bareDegrees} · ` +
    `imperial-in-text: ${imperialInText === 0 ? "OK" : "FAIL"} ${imperialInText} · ` +
    `lost-years: ${lostYears === 0 ? "OK" : "FAIL"} ${lostYears} · ` +
    `split-numbers: ${splitNumbers === 0 ? "OK" : "FAIL"} ${splitNumbers} · ` +
    `metric-left: ${metricLeft === 0 ? "OK" : "FAIL"} ${metricLeft}`,
);
process.exit(leaks > 0 || metricLeaks > 0 || mismatches > 0 || bareDegrees > 0 || imperialInText > 0 || lostYears > 0 || splitNumbers > 0 || metricLeft > 0 ? 1 : 0);
