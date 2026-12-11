/**
 * Find Celsius figures that read as differences (warming, agreement within,
 * rose, up about…) but that localizeProse converts as absolute temperatures in
 * Fahrenheit mode, e.g. "warmed about 3.3 °C" → "38°F". Round 28 (Codex).
 * Usage: npx tsx scripts/corpus/scan-delta-wording.ts [ids...]  (exit 1 on findings)
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { localizeProse } from "../../src/lib/units";

const DIR = "data/corpus/places";
const ids = process.argv.slice(2);
// Words that mark a change or a gap rather than a reading.
const DELTA_HINT = /\b(warmed|warming(?: of)?|cooled|cooling(?: of)?|risen|rose|rise of|rising by|increased?|increase of|decreased?|up|down|within|anomal\w*|change of|shift of|changed by)(?: (?:on average )?(?:by )?(?:about|around|roughly|nearly|some|only|just|almost|more than|less than))? ?$/i;
const DELTA_AFTER = /^ ?(?:per (?:decade|century|year)|over the (?:past|previous|last))/i;
const C = /(−|-)?\d+(?:[.,]\d+)?\s?°C/g;

let findings = 0;
function sentenceAt(text: string, idx: number): string {
  const start = Math.max(text.lastIndexOf(". ", idx), text.lastIndexOf("; ", idx)) + 1;
  const ends = [". ", "; "].map(p => text.indexOf(p, idx)).filter(i => i >= 0);
  return text.slice(start, ends.length ? Math.min(...ends) + 1 : text.length);
}
function check(id: string, path: string, text: string) {
  for (const m of text.matchAll(C)) {
    const idx = m.index ?? 0;
    const out = localizeProse(sentenceAt(text, idx), "F");
    const before = text.slice(Math.max(0, idx - 70), idx);
    const after = text.slice(idx + m[0].length, idx + m[0].length + 25);
    if (!DELTA_HINT.test(before) && !DELTA_AFTER.test(after)) continue;
    const c = parseFloat(m[0].replace("−", "-").replace(",", "."));
    const abs = Math.round(c * 9 / 5 + 32);
    const delta = Math.round(c * 9 / 5);
    if (abs === delta) continue;
    // Was it rendered as the absolute value?
    const deltaF = Math.abs(c * 9 / 5);
    const shown = [...out.matchAll(/(?:^|[^\d.])(\d+(?:\.\d)?)\s?°F/g)].map(x => parseFloat(x[1]));
    const asDelta = shown.some(v => Math.abs(v - deltaF) <= 0.6);
    if (new RegExp(`(^|[^\\d.])${Math.abs(abs)}\\s?°F`).test(out) && !asDelta) {
      findings++;
      console.log(`${id} ${path}: “…${before.slice(-50)}${m[0]}${after}” → ${abs}°F (as a difference: about ${delta}°F)`);
    }
  }
}
function walk(id: string, o: unknown, path: string) {
  if (typeof o === "string") return check(id, path, o);
  if (Array.isArray(o)) return o.forEach((v, i) => walk(id, v, `${path}[${i}]`));
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) {
    if (k === "verification" || k === "citations" || k === "draftSources") continue;
    walk(id, v, path ? `${path}.${k}` : k);
  }
}
for (const f of readdirSync(DIR).filter(f => f.endsWith(".json"))) {
  const d = JSON.parse(readFileSync(join(DIR, f), "utf8"));
  if (ids.length && !ids.includes(d.id)) continue;
  walk(d.id, d, "");
}
console.log(`scan-delta-wording: ${findings} finding(s)`);
process.exit(findings ? 1 : 0);
