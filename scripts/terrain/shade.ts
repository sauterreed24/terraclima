/**
 * Shaded relief for the atlas map: hypsometric tint × multi-directional
 * hillshade, computed from an elevation grid in the map's projected space.
 *
 * Hillshade. Slopes are taken on the ground, not on the image: the Albers
 * projection stretches east–west and north–south distances by different,
 * latitude-dependent amounts, so each block of pixels gets the local Jacobian
 * (how many pixels one metre east / north moves you) and image gradients are
 * converted to true rise-over-run before lighting. The lights are fixed on
 * the SCREEN (main light from the upper left, as relief maps are read), then
 * expressed in local east/north, so Alaska — where north leans well off
 * vertical in this projection — is lit from the same side as Florida.
 *
 * Colour encodes elevation only (no vegetation, no climate).
 */
import type { GeoProjection } from "d3-geo";
import type { ElevationGrid } from "./grid";

const EARTH_RADIUS_M = 6_371_008.8;

type Rgb = [number, number, number];
type Stop = [number, Rgb];

const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/**
 * Land tint, metres → colour. Built for the map's dark palette: lowlands stay
 * in the slate-teal family of the plain land fill, then climb through moss,
 * olive and ochre to rose-brown and pale rock, so higher always reads
 * lighter/warmer and light labels and pins keep their contrast.
 */
export const LAND_RAMP: Stop[] = [
  [-100, hex("#27434f")],
  [0, hex("#2b4a54")],
  [120, hex("#2f5654")],
  [300, hex("#3a6350")],
  [550, hex("#52704c")],
  [850, hex("#727a4a")],
  [1200, hex("#8f7f4a")],
  [1600, hex("#a67a48")],
  [2050, hex("#b1704c")],
  [2500, hex("#b3745e")],
  [3000, hex("#b98c7c")],
  [3500, hex("#c6aca2")],
  [4100, hex("#dcd2cc")],
  [5200, hex("#f2efec")],
];

/** Sea-floor tint, metres (negative) → colour: pale shelf to near-black abyss. */
export const OCEAN_RAMP: Stop[] = [
  [-8000, hex("#060d1b")],
  [-6000, hex("#0a1528")],
  [-4500, hex("#0e1d36")],
  [-3000, hex("#132744")],
  [-1500, hex("#193355")],
  [-500, hex("#1f4066")],
  [-150, hex("#274e78")],
  [0, hex("#2d5a86")],
];

const LUT_STEP_M = 4;

function buildLut(stops: Stop[]): { min: number; lut: Uint8Array; n: number } {
  const min = stops[0]![0];
  const max = stops[stops.length - 1]![0];
  const n = Math.floor((max - min) / LUT_STEP_M) + 1;
  const lut = new Uint8Array(n * 3);
  let s = 0;
  for (let i = 0; i < n; i += 1) {
    const e = min + i * LUT_STEP_M;
    while (s + 2 < stops.length && e > stops[s + 1]![0]) s += 1;
    const [e0, c0] = stops[s]!;
    const [e1, c1] = stops[s + 1]!;
    const t = Math.max(0, Math.min(1, (e - e0) / (e1 - e0)));
    for (let ch = 0; ch < 3; ch += 1) lut[i * 3 + ch] = Math.round(c0[ch]! + (c1[ch]! - c0[ch]!) * t);
  }
  return { min, lut, n };
}

export interface ShadeStyle {
  ramp: Stop[];
  /** Vertical exaggeration applied to ground slope before lighting. */
  exaggeration: number;
  /** Slope compression: lit slope = ln(1 + c·s) / c. Keeps gentle relief visible without burning out mountains. */
  compress: number;
  /** How far shadows darken (0…1) and highlights lighten (0…1). */
  shadow: number;
  highlight: number;
  /** Colour shadows fall toward, and highlights rise toward. */
  shadowColor: Rgb;
  highlightColor: Rgb;
  /** Clamp elevations into this range before tinting and lighting. */
  clampMin: number;
  clampMax: number;
}

/**
 * Lights on the screen: azimuth is measured clockwise from "up", altitude
 * above the horizon. One dominant upper-left light plus two weaker fills so
 * ridges running toward the main light still separate from their valleys.
 */
const LIGHTS: Array<{ azimuth: number; altitude: number; weight: number }> = [
  { azimuth: 315, altitude: 42, weight: 0.6 },
  { azimuth: 258, altitude: 38, weight: 0.2 },
  { azimuth: 12, altitude: 38, weight: 0.2 },
];

const BLOCK = 32;

interface BlockFrame {
  /** Pixels moved per metre east / north. */
  ex: number; ey: number; nx: number; ny: number;
  /** Each light as (east, north, up) unit vector. */
  lights: Float64Array;
}

function blockFrame(unit: GeoProjection, ppu: number, ux: number, uy: number): BlockFrame {
  // Fallback (outside the projection): a north-up, undistorted frame.
  let ex = ppu / EARTH_RADIUS_M, ey = 0, nx = 0, ny = -ppu / EARTH_RADIUS_M;
  const ll = unit.invert?.([ux, uy]);
  if (ll && Math.abs(ll[1]) < 88) {
    const d = 0.01;
    const p0 = unit(ll);
    const pe = unit([ll[0] + d, ll[1]]);
    const pn = unit([ll[0], ll[1] + d]);
    if (p0 && pe && pn && Math.hypot(p0[0] - ux, p0[1] - uy) < 1e-6) {
      const rad = (d * Math.PI) / 180;
      const east = rad * EARTH_RADIUS_M * Math.cos((ll[1] * Math.PI) / 180);
      const north = rad * EARTH_RADIUS_M;
      ex = ((pe[0] - p0[0]) * ppu) / east;
      ey = ((pe[1] - p0[1]) * ppu) / east;
      nx = ((pn[0] - p0[0]) * ppu) / north;
      ny = ((pn[1] - p0[1]) * ppu) / north;
    }
  }
  const det = ex * ny - nx * ey;
  const lights = new Float64Array(LIGHTS.length * 3);
  LIGHTS.forEach((light, i) => {
    const az = (light.azimuth * Math.PI) / 180;
    // Screen direction toward the light (x right, y down).
    const dx = Math.sin(az);
    const dy = -Math.cos(az);
    // Solve [E N]·(le, ln) = d for the same direction in ground east/north.
    let le = (dx * ny - nx * dy) / det;
    let ln = (ex * dy - dx * ey) / det;
    const norm = Math.hypot(le, ln) || 1;
    le /= norm;
    ln /= norm;
    const alt = (light.altitude * Math.PI) / 180;
    lights[i * 3] = le * Math.cos(alt);
    lights[i * 3 + 1] = ln * Math.cos(alt);
    lights[i * 3 + 2] = Math.sin(alt);
  });
  return { ex, ey, nx, ny, lights };
}

const FLAT_LIGHT = LIGHTS.reduce((sum, l) => sum + l.weight * Math.sin((l.altitude * Math.PI) / 180), 0);

/**
 * Render `width × height` pixels starting at global pixel (px0, py0) of the
 * grid's level. Returns RGB bytes. The grid must hold one extra sample on
 * every side of the requested rectangle (for the slope kernel).
 */
export function shadeRegion(
  grid: ElevationGrid,
  unit: GeoProjection,
  style: ShadeStyle,
  px0: number,
  py0: number,
  width: number,
  height: number,
): Buffer {
  const gx0 = px0 - grid.x0;
  const gy0 = py0 - grid.y0;
  if (gx0 < 1 || gy0 < 1 || gx0 + width + 1 > grid.width || gy0 + height + 1 > grid.height) {
    throw new Error(`shadeRegion: (${px0}, ${py0}) ${width}×${height} is outside the level-${grid.level} grid`);
  }
  const { lut, min: lutMin, n: lutN } = buildLut(style.ramp);
  const out = Buffer.alloc(width * height * 3);
  const { data, width: gw } = grid;
  const { clampMin, clampMax, exaggeration, compress, shadow, highlight, shadowColor, highlightColor } = style;
  const elev = (i: number) => {
    const v = data[i]!;
    return v < clampMin ? clampMin : v > clampMax ? clampMax : v;
  };

  for (let by = 0; by < height; by += BLOCK) {
    for (let bx = 0; bx < width; bx += BLOCK) {
      const bw = Math.min(BLOCK, width - bx);
      const bh = Math.min(BLOCK, height - by);
      const frame = blockFrame(
        unit,
        grid.ppu,
        grid.origin[0] + (px0 + bx + bw / 2) / grid.ppu,
        grid.origin[1] + (py0 + by + bh / 2) / grid.ppu,
      );
      const { ex, ey, nx, ny, lights } = frame;
      for (let j = 0; j < bh; j += 1) {
        const y = by + j;
        const row = (gy0 + y) * gw + gx0 + bx;
        for (let i = 0; i < bw; i += 1) {
          const c = row + i;
          // Horn's 3×3 kernel: metres per pixel across and down the image.
          const a = elev(c - gw - 1), b = elev(c - gw), d = elev(c - gw + 1);
          const e = elev(c - 1), f = elev(c + 1);
          const g = elev(c + gw - 1), h = elev(c + gw), k = elev(c + gw + 1);
          const dzdx = (d + 2 * f + k - (a + 2 * e + g)) / 8;
          const dzdy = (g + 2 * h + k - (a + 2 * b + d)) / 8;
          // Chain rule → rise per metre travelled east / north.
          let ze = (dzdx * ex + dzdy * ey) * exaggeration;
          let zn = (dzdx * nx + dzdy * ny) * exaggeration;
          const slope = Math.hypot(ze, zn);
          if (slope > 1e-9) {
            const squeezed = Math.log1p(compress * slope) / compress;
            ze *= squeezed / slope;
            zn *= squeezed / slope;
          }
          const inv = 1 / Math.sqrt(1 + ze * ze + zn * zn);
          let lit = 0;
          for (let l = 0; l < LIGHTS.length; l += 1) {
            const v = (-ze * lights[l * 3]! - zn * lights[l * 3 + 1]! + lights[l * 3 + 2]!) * inv;
            if (v > 0) lit += LIGHTS[l]!.weight * v;
          }

          const z = elev(c);
          let li = Math.round((z - lutMin) / LUT_STEP_M);
          if (li < 0) li = 0;
          if (li >= lutN) li = lutN - 1;
          let r = lut[li * 3]!, gg = lut[li * 3 + 1]!, bl = lut[li * 3 + 2]!;
          if (lit < FLAT_LIGHT) {
            const t = shadow * (1 - lit / FLAT_LIGHT);
            r += (shadowColor[0] - r) * t;
            gg += (shadowColor[1] - gg) * t;
            bl += (shadowColor[2] - bl) * t;
          } else {
            const t = highlight * Math.min(1, (lit - FLAT_LIGHT) / (1 - FLAT_LIGHT));
            r += (highlightColor[0] - r) * t;
            gg += (highlightColor[1] - gg) * t;
            bl += (highlightColor[2] - bl) * t;
          }
          const o = (y * width + bx + i) * 3;
          out[o] = Math.round(r);
          out[o + 1] = Math.round(gg);
          out[o + 2] = Math.round(bl);
        }
      }
    }
  }
  return out;
}

/** Vertical exaggeration by pyramid level: coarser pixels average slopes away, so they need more. */
export const LAND_EXAGGERATION: Record<number, number> = { 0: 22, 1: 14, 2: 9, 3: 6, 4: 4 };
export const OCEAN_EXAGGERATION: Record<number, number> = { 0: 8, 1: 6, 2: 4.5 };

export function landStyle(level: number): ShadeStyle {
  return {
    ramp: LAND_RAMP,
    exaggeration: LAND_EXAGGERATION[level] ?? 4,
    compress: 1.6,
    shadow: 0.78,
    highlight: 0.5,
    shadowColor: [10, 18, 34],
    highlightColor: [255, 244, 222],
    clampMin: -100,
    clampMax: 9000,
  };
}

export function oceanStyle(level: number): ShadeStyle {
  return {
    ramp: OCEAN_RAMP,
    exaggeration: OCEAN_EXAGGERATION[level] ?? 4.5,
    compress: 2.5,
    shadow: 0.5,
    highlight: 0.16,
    shadowColor: [3, 7, 16],
    highlightColor: [150, 200, 235],
    clampMin: -9000,
    clampMax: 0,
  };
}
