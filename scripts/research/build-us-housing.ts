/**
 * US housing cost and income for each US place, from the Census Bureau's
 * American Community Survey 5-year table-based summary file (no API key).
 *
 *   npx tsx scripts/research/build-us-housing.ts [--year=2024]
 *
 * Reads the ACS files from .cache/acs (download them first; see FILES below),
 * matches every US place to a Census place (incorporated place or CDP) by
 * name and state, and writes data/research/us-housing.json. Places that do
 * not match are listed; add them to data/research/census-geo-overrides.json
 * as { "<place id>": "<GEO_ID>" } (a place 1600000US…, a county 0500000US… or a county subdivision 0600000US…).
 *
 * Figures are the survey's medians for that geography over the 5-year period,
 * with their margins of error. They describe the town or county, not the
 * microclimate zone.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const YEAR = Number(process.argv.find(a => a.startsWith("--year="))?.split("=")[1] ?? 2024);
const CACHE = `${ROOT}.cache/acs/`;
export const FILES = {
  base: `https://www2.census.gov/programs-surveys/acs/summary_file/${YEAR}/table-based-SF`,
  tables: ["b25077", "b19013", "b25064", "b25070", "b01003"],
  geos: `documentation/Geos${YEAR}5YR.txt`,
};

const STATE_NAME_TO_FIPS_SOURCE = new Map<string, string>();
type Row = Record<string, string>;

function readTable(name: string, geoIds: Set<string>): Map<string, Row> {
  const lines = readFileSync(`${CACHE}${name}.dat`, "utf8").split("\n");
  const header = lines[0]!.split("|");
  const out = new Map<string, Row>();
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    const cut = line.indexOf("|");
    if (cut < 0 || !geoIds.has(line.slice(0, cut))) continue;
    const cells = line.split("|");
    out.set(cells[0]!, Object.fromEntries(header.map((h, j) => [h, cells[j] ?? ""])));
  }
  return out;
}

const num = (v: string | undefined): number | null => {
  if (v === undefined || v === "" || v === "." ) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null; // negative = Census jam value (suppressed / open-ended)
};

/**
 * A survey median, or null when it is not a real figure: the Census marks
 * open-ended medians with fixed codes (home value 9,999 = under $10,000 and
 * 2,000,001 = over $2 million; income 2,499 and 250,001; rent 99 and 3,501),
 * and publishes no margin of error for them or for samples too small to
 * estimate one.
 */
const OPEN_ENDED_CODES = new Set([9999, 2_000_001, 2499, 250_001, 99, 3501]);
const median = (estimate: string | undefined, marginOfError: string | undefined): number | null => {
  const value = num(estimate);
  if (value === null || OPEN_ENDED_CODES.has(value) || num(marginOfError) === null) return null;
  return value;
};

/** Fewer renter households than this and a percentage is noise, not a finding. */
const MIN_RENTER_HOUSEHOLDS = 100;

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const SUFFIX = / (city|town|village|borough|cdp|municipality|city and borough|urban county|metropolitan government|unified government|consolidated government|\(balance\)|census designated place)$/;

interface Geo { geoId: string; name: string; core: string; state: string; level: "place" | "county" | "town" }

function main(): void {
  if (!existsSync(`${CACHE}geos.txt`)) throw new Error(`Missing ${CACHE}geos.txt — download ${FILES.base}/${FILES.geos}`);
  const places = readdirSync(`${ROOT}data/corpus/places`).filter(f => f.endsWith(".json"))
    .map(f => JSON.parse(readFileSync(`${ROOT}data/corpus/places/${f}`, "utf8")).place as { id: string; country: string; region: string; name: string; municipality?: string })
    .filter(p => p.country === "USA");
  const overridesPath = `${ROOT}data/research/census-geo-overrides.json`;
  const overrides: Record<string, string> = existsSync(overridesPath) ? JSON.parse(readFileSync(overridesPath, "utf8")) : {};

  const byStateCore = new Map<string, Geo[]>();
  const byGeoId = new Map<string, Geo>();
  for (const line of readFileSync(`${CACHE}geos.txt`, "utf8").split("\n")) {
    const c = line.split("|");
    const level = c[2] === "160" ? "place" : c[2] === "050" ? "county" : c[2] === "060" ? "town" : null;
    if (!level || c[3] !== "00") continue;
    const full = c[41]!;
    const comma = full.lastIndexOf(", ");
    const state = full.slice(comma + 2);
    let core = fold(full.slice(0, comma));
    core = core.replace(SUFFIX, ""); // once: "Cave City city" is Cave City, not Cave
    const geo: Geo = { geoId: c[40]!, name: full, core, state, level };
    byGeoId.set(geo.geoId, geo);
    STATE_NAME_TO_FIPS_SOURCE.set(state, c[7]!);
    if (level === "place") {
      const key = `${state}|${core}`;
      (byStateCore.get(key) ?? byStateCore.set(key, []).get(key)!).push(geo);
    }
  }

  const matched = new Map<string, Geo>();
  const unmatched: string[] = [];
  for (const p of places) {
    const override = overrides[p.id];
    if (override) {
      const geo = byGeoId.get(override);
      if (!geo) throw new Error(`census-geo-overrides.json: ${p.id} → ${override} is not a place or county in the ${YEAR} file`);
      matched.set(p.id, geo);
      continue;
    }
    const candidates = [p.municipality, p.name.split(/\s*[(&—,]/)[0]].filter((s): s is string => !!s).map(fold);
    const hit = candidates.map(c => byStateCore.get(`${p.region}|${c}`)).find(g => g?.length === 1);
    if (hit) matched.set(p.id, hit[0]!);
    else unmatched.push(`${p.id} (${p.municipality ?? p.name}, ${p.region})`);
  }

  const ids = new Set([...matched.values()].map(g => g.geoId));
  const value = readTable("b25077", ids), income = readTable("b19013", ids), rent = readTable("b25064", ids);
  const burden = readTable("b25070", ids), pop = readTable("b01003", ids);
  const out: Record<string, unknown> = {};
  for (const [id, geo] of [...matched].sort((a, b) => a[0].localeCompare(b[0]))) {
    const v = median(value.get(geo.geoId)?.B25077_E001, value.get(geo.geoId)?.B25077_M001);
    const inc = median(income.get(geo.geoId)?.B19013_E001, income.get(geo.geoId)?.B19013_M001);
    const b = burden.get(geo.geoId);
    const renters = num(b?.B25070_E001), notComputed = num(b?.B25070_E011);
    const over30 = ["B25070_E007", "B25070_E008", "B25070_E009", "B25070_E010"].map(k => num(b?.[k]));
    const base = renters !== null && notComputed !== null ? renters - notComputed : null;
    out[id] = {
      geoId: geo.geoId,
      geography: geo.name,
      level: geo.level,
      population: num(pop.get(geo.geoId)?.B01003_E001),
      medianHomeValueUsd: v,
      medianHomeValueMoeUsd: v === null ? null : num(value.get(geo.geoId)?.B25077_M001),
      medianHouseholdIncomeUsd: inc,
      medianHouseholdIncomeMoeUsd: num(income.get(geo.geoId)?.B19013_M001),
      medianGrossRentUsd: median(rent.get(geo.geoId)?.B25064_E001, rent.get(geo.geoId)?.B25064_M001),
      medianGrossRentMoeUsd: median(rent.get(geo.geoId)?.B25064_E001, rent.get(geo.geoId)?.B25064_M001) === null ? null : num(rent.get(geo.geoId)?.B25064_M001),
      homeValueToIncome: v !== null && inc ? Math.round((v / inc) * 10) / 10 : null,
      rentersPaying30PctOrMore: base && base >= MIN_RENTER_HOUSEHOLDS && over30.every(n => n !== null) ? Math.round((over30.reduce((s, n) => s! + n!, 0)! / base) * 1000) / 10 : null,
    };
  }
  writeFileSync(`${ROOT}data/research/us-housing.json`, `${JSON.stringify({
    source: `U.S. Census Bureau, American Community Survey 5-year estimates ${YEAR - 4}–${YEAR}, tables B25077, B19013, B25064, B25070, B01003`,
    url: `${FILES.base}/data/5YRData/`,
    note: "Medians for the named town or county, not for the climate zone. Small places carry wide margins of error.",
    byId: out,
  }, null, 1)}\n`);
  // Compact projection the app loads: ratio, its rank among US atlas places, and the facts shown on a profile.
  const rows = Object.entries(out as Record<string, { homeValueToIncome: number | null; rentersPaying30PctOrMore: number | null; medianHomeValueUsd: number | null; medianHomeValueMoeUsd: number | null; medianGrossRentUsd: number | null; medianGrossRentMoeUsd: number | null; geography: string }>);
  const ranked = rows.filter(([, r]) => r.homeValueToIncome !== null).sort((a, b) => a[1].homeValueToIncome! - b[1].homeValueToIncome!);
  const rankOf = new Map(ranked.map(([id], i) => [id, Math.round((i / (ranked.length - 1)) * 100)]));
  writeFileSync(`${ROOT}src/data/generated/research/us-housing-by-id.json`, `${JSON.stringify({
    period: `${YEAR - 4}–${YEAR}`,
    year: YEAR,
    byId: Object.fromEntries(rows.filter(([id]) => rankOf.has(id)).map(([id, r]) => [id, {
      index: rankOf.get(id), ratio: r.homeValueToIncome, rentBurdenPct: r.rentersPaying30PctOrMore,
      homeValueUsd: r.medianHomeValueUsd, rentUsd: r.medianGrossRentUsd, geography: r.geography,
      // Survey margins of error (90 %), shown beside a median when they exceed a tenth of it.
      homeValueMoeUsd: r.medianHomeValueMoeUsd, rentMoeUsd: r.medianGrossRentMoeUsd,
    }])),
  })}\n`);
  console.log(`us-housing: ${matched.size} of ${places.length} US places matched → data/research/us-housing.json`);
  if (unmatched.length) console.log(`unmatched (${unmatched.length}):\n  ${unmatched.join("\n  ")}`);
}

main();
