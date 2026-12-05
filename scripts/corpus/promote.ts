/**
 * Move finished draft places into the atlas.
 *
 *   npx tsx scripts/corpus/promote.ts <id> [<id>…]
 *
 * A draft (data/corpus/drafts/places/<id>.json) is promoted only when it has
 * no TODO left, passes the flagship gate and carries an independent
 * verification block. Promotion moves the place file, its climate anchor and
 * its station entries into place, appends it to the atlas order and bumps the
 * expected place count. Afterwards run, in this order:
 *
 *   npx tsx scripts/climate-data/generate.ts
 *   npx tsx scripts/research/build-us-housing.ts
 *   TERRACLIMA_HTTP=curl npx tsx scripts/terrain/place-relief.ts   (if the place is not measured yet)
 *   npm run corpus:build
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gateFailures } from "./gate";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DRAFTS = `${ROOT}data/corpus/drafts/`;
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const write = (path: string, value: unknown, indent: number) => writeFileSync(path, `${JSON.stringify(value, null, indent)}\n`);

const ids = process.argv.slice(2);
if (ids.length === 0) {
  console.error("usage: promote.ts <id> [<id>…]");
  process.exit(1);
}

const problems: string[] = [];
for (const id of ids) {
  const path = `${DRAFTS}places/${id}.json`;
  if (!existsSync(path)) { problems.push(`${id}: no draft file`); continue; }
  const text = readFileSync(path, "utf8");
  const entry = JSON.parse(text);
  if (entry.draft !== undefined) problems.push(`${id}: the "draft" block is still present`);
  if (/"TODO/.test(text)) problems.push(`${id}: TODO left in the file`);
  if (entry.draftSources !== undefined) problems.push(`${id}: draftSources still present (checker has not finished)`);
  for (const failure of gateFailures(entry)) problems.push(`${id}: ${failure}`);
}
if (problems.length) {
  console.error(`promote: nothing moved.\n  ${problems.join("\n  ")}`);
  process.exit(1);
}

const order = read(`${ROOT}data/corpus/order.json`);
const anchors = read(`${ROOT}data/climate-v2/anchors.json`);
const draftAnchors = read(`${DRAFTS}anchors.json`);
const draftRecords: Array<{ placeId: string }> = read(`${DRAFTS}climate-records.json`);
const draftStations = read(`${DRAFTS}station-entries.json`);
const stationFiles = [
  ["station-bias", "corrections", 1],
  ["station-map", "stations", 2],
  ["reviewed-exceptions", "exceptions", 2],
] as const;
const stations = Object.fromEntries(stationFiles.map(([name]) => [name, read(`${ROOT}data/climate-v2/stations/${name}.json`)]));

for (const id of ids) {
  const anchor = draftAnchors.anchors.find((a: { id: string }) => a.id === id);
  if (!anchor) throw new Error(`${id}: no draft anchor`);
  anchors.anchors.push(anchor);
  draftAnchors.anchors = draftAnchors.anchors.filter((a: { id: string }) => a.id !== id);
  for (const [name, key] of stationFiles) {
    const entry = draftStations[name]?.[id];
    if (entry) { stations[name][key][id] = entry; delete draftStations[name][id]; }
  }
  order.usa.push(id);
  renameSync(`${DRAFTS}places/${id}.json`, `${ROOT}data/corpus/places/${id}.json`);
}
anchors.count = anchors.anchors.length;

write(`${ROOT}data/corpus/order.json`, order, 1);
write(`${ROOT}data/climate-v2/anchors.json`, anchors, 2);
write(`${DRAFTS}anchors.json`, draftAnchors, 1);
writeFileSync(`${DRAFTS}climate-records.json`, `${JSON.stringify(draftRecords.filter(r => !ids.includes(r.placeId)))}\n`);
write(`${DRAFTS}station-entries.json`, draftStations, 1);
for (const [name, , indent] of stationFiles) write(`${ROOT}data/climate-v2/stations/${name}.json`, stations[name], indent);
// Keep the other fields (the flagship floor that eval S9a ratchets on) and raise that floor
// by the places promoted here: each one passed the flagship gate above.
const expectedPath = `${ROOT}data/corpus/expected-count.json`;
const expected = read(expectedPath) as { places: number; flagship?: number };
write(expectedPath, { ...expected, places: anchors.count, flagship: (expected.flagship ?? 0) + ids.length }, 0);

console.log(`promoted ${ids.length}: ${ids.join(", ")} — atlas now ${anchors.count} places. Next: climate generate, build-us-housing, corpus:build.`);
