/**
 * Builds the map's close-up vector data from Natural Earth (public domain):
 *
 *   src/data/geo/na-coast.json      land outline of the atlas countries, about 1 km fine
 *   src/data/geo/na-reference.json  Canadian and Mexican province/state lines,
 *                                   state and province names, reference cities
 *
 * The outline comes from the installed `world-atlas` package. The other inputs
 * are GeoJSON files of https://github.com/nvkelso/natural-earth-vector in one folder:
 *   ne_10m_admin_1_states_provinces_lines, ne_10m_admin_1_states_provinces,
 *   ne_10m_populated_places_simple
 *
 *   npx tsx scripts/generate-map-detail.ts <folder>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

type Pt = [number, number];
type Arcs = number[] | Arcs[];
interface Geom { type: string; arcs?: Arcs; properties?: { name?: string } }

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "src/data/geo");
const inputDir = process.argv[2];
if (!inputDir) throw new Error("Usage: npx tsx scripts/generate-map-detail.ts <folder with Natural Earth GeoJSON>");
const require = createRequire(import.meta.url);

/** The far north is drawn coarser: few places, very long coasts. */
const tolerance = (lat: number) => (lat > 66 ? 0.045 : lat > 58 ? 0.022 : 0.011);

function simplify(pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: Pt[] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a]!;
    const [bx, by] = pts[b]!;
    const c = Math.cos((ay * Math.PI) / 180);
    const ux = (bx - ax) * c;
    const uy = by - ay;
    const len = ux * ux + uy * uy;
    let best = -1;
    let far = 0;
    for (let i = a + 1; i < b; i += 1) {
      const px = (pts[i]![0] - ax) * c;
      const py = pts[i]![1] - ay;
      const t = len ? Math.max(0, Math.min(1, (px * ux + py * uy) / len)) : 0;
      const d = Math.hypot(px - t * ux, py - t * uy);
      if (d > far) { far = d; best = i; }
    }
    if (best > 0 && far > tolerance(pts[best]![1])) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]).flatMap((p, i, all): Pt[] => {
    // The map draws the great circle between two points, which bows away from
    // a parallel: keep the 49th parallel straight with a point per degree.
    const q = all[i + 1];
    const steps = q ? Math.ceil(Math.abs(q[0] - p[0])) : 1;
    return Array.from({ length: Math.max(1, steps) }, (_, j): Pt => (
      j && q ? [p[0] + ((q[0] - p[0]) * j) / steps, p[1] + ((q[1] - p[1]) * j) / steps] : p
    ));
  });
}

/** Rounded to thousandths of a degree and stored as differences. */
function encode(pts: Pt[]): Pt[] {
  let px = 0;
  let py = 0;
  const out: Pt[] = [];
  for (const [x, y] of pts) {
    const qx = Math.round(x * 1000);
    const qy = Math.round(y * 1000);
    if (out.length && qx === px && qy === py) continue;
    out.push([qx - px, qy - py]);
    px = qx;
    py = qy;
  }
  return out;
}

// --- Coast -----------------------------------------------------------------
const world = JSON.parse(readFileSync(require.resolve("world-atlas/countries-10m.json"), "utf8")) as {
  transform: { scale: Pt; translate: Pt };
  arcs: Pt[][];
  objects: { countries: { geometries: Geom[] } };
};
const { scale, translate } = world.transform;
const decoded = world.arcs.map(arc => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]): Pt => {
    x += dx;
    y += dy;
    return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
  });
});
const FOCUS = ["United States of America", "Canada", "Mexico"];
const NEIGHBOURS = [
  "Guatemala", "Belize", "Honduras", "El Salvador", "Nicaragua", "Costa Rica", "Panama", "Cuba", "Jamaica",
  "Haiti", "Dominican Rep.", "Puerto Rico", "Bahamas", "Greenland", "Colombia", "Venezuela",
];
const arcAt = (i: number) => (i < 0 ? [...decoded[~i]!].reverse() : decoded[i]!);
const ringPoints = (ring: number[]) => ring.flatMap((a, i) => (i ? arcAt(a).slice(1) : arcAt(a)));
function areaKm2(ring: number[]): number {
  const p = ringPoints(ring);
  let s = 0;
  for (let i = 1; i < p.length; i += 1) s += p[i - 1]![0] * p[i]![1] - p[i]![0] * p[i - 1]![1];
  return Math.abs(s / 2) * 111.2 ** 2 * Math.cos((p[0]![1] * Math.PI) / 180);
}
const used = new Map<number, number>();
const arcsOut: Pt[][] = [];
function remap(a: number): number {
  const i = a < 0 ? ~a : a;
  if (!used.has(i)) {
    used.set(i, arcsOut.length);
    arcsOut.push(encode(simplify(decoded[i]!)));
  }
  return a < 0 ? ~used.get(i)! : used.get(i)!;
}
function country(name: string, minKm2: (lat: number) => number): Geom {
  const g = world.objects.countries.geometries.find(x => x.properties?.name === name);
  if (!g) throw new Error(`world-atlas has no country called ${name}`);
  const polygons = (g.type === "Polygon" ? [g.arcs] : g.arcs) as number[][][];
  return {
    type: "MultiPolygon",
    properties: { name },
    arcs: polygons
      .filter(p => areaKm2(p[0]!) >= minKm2(arcAt(p[0]![0]!)[0]![1]))
      .map(p => p.map(ring => ring.map(remap))),
  };
}
const focus = FOCUS.map(n => country(n, lat => (lat > 66 ? 120 : lat > 50 ? 12 : 4)));
const neighbours = NEIGHBOURS.map(n => country(n, () => 400));
writeFileSync(join(OUT, "na-coast.json"), `${JSON.stringify({
  type: "Topology",
  source: "Natural Earth 1:10m via world-atlas 2, simplified (public domain)",
  transform: { scale: [0.001, 0.001], translate: [0, 0] },
  objects: {
    countries: { type: "GeometryCollection", geometries: [...focus, ...neighbours] },
    land: { type: "GeometryCollection", geometries: focus.map(({ type, arcs }) => ({ type, arcs })) },
  },
  arcs: arcsOut,
})}\n`);

// --- Reference layer ---------------------------------------------------------
interface Feature { properties: Record<string, string | number | null>; geometry: { type: string; coordinates: unknown } }
const load = (name: string) => (JSON.parse(readFileSync(join(inputDir, `${name}.json`), "utf8")) as { features: Feature[] }).features;

// US state lines already ship with the map (us-atlas).
const lines = load("ne_10m_admin_1_states_provinces_lines")
  .filter(f => ["CAN", "MEX"].includes(String(f.properties.ADM0_A3 ?? f.properties.adm0_a3)))
  .flatMap(f => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates) as Pt[][])
  .map(l => encode(simplify(l.map(([x, y]): Pt => [x, y]))).flat());

/** The federal districts carry their city's name already. */
const DISTRICTS = ["District of Columbia", "Distrito Federal", "Ciudad de México", "null"];
const states = load("ne_10m_admin_1_states_provinces")
  .filter(f => ["USA", "CAN", "MEX"].includes(String(f.properties.adm0_a3)) && !DISTRICTS.includes(String(f.properties.name)))
  .map(f => [String(f.properties.name), Number(Number(f.properties.longitude).toFixed(2)), Number(Number(f.properties.latitude).toFixed(2))] as const)
  .sort((a, b) => a[0].localeCompare(b[0]));

const cities = load("ne_10m_populated_places_simple")
  .filter(f => ["USA", "CAN", "MEX"].includes(String(f.properties.adm0_a3)) && Number(f.properties.min_zoom) < 6.8 && Number(f.properties.pop_max) >= 60_000)
  .map(f => [String(f.properties.name), Number(Number(f.properties.longitude).toFixed(3)), Number(Number(f.properties.latitude).toFixed(3)), Math.round(Number(f.properties.pop_max) / 1000)] as const)
  .sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0]));

writeFileSync(join(OUT, "na-reference.json"), `${JSON.stringify({
  source: "Natural Earth 1:10m (public domain)",
  encoding: "delta-thousandths",
  lines,
  states,
  cities,
})}\n`);
console.log(`coast: ${arcsOut.length} arcs, ${arcsOut.reduce((n, a) => n + a.length, 0)} points; lines ${lines.length}, names ${states.length}, cities ${cities.length}`);
