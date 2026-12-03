import { geoAlbers, type GeoProjection } from "d3-geo";

/**
 * The atlas map's one projection: Albers equal-area conic centred on North
 * America. The map component and the terrain build (`scripts/terrain`) both
 * read these numbers, so the relief images can never drift from the vector
 * coastlines and pins drawn over them.
 */
export const ATLAS_ALBERS = {
  rotate: [100, 0] as [number, number],
  center: [0, 48] as [number, number],
  parallels: [29, 55] as [number, number],
} as const;

/** Projection scale as a fraction of the map's pixel width. */
export const ATLAS_SCALE_PER_WIDTH = 0.95;

/**
 * Unit projection (scale 1, no translation). Its output — "atlas units" — is
 * what the relief pyramid is laid out in; one unit is one Earth radius on the
 * ground along the standard parallels.
 */
export function atlasUnitProjection(): GeoProjection {
  return geoAlbers()
    .rotate(ATLAS_ALBERS.rotate)
    .center(ATLAS_ALBERS.center)
    .parallels(ATLAS_ALBERS.parallels)
    .scale(1)
    .translate([0, 0]);
}

/** The projection the map draws with at a given SVG size. */
export function atlasScreenProjection(width: number, height: number): GeoProjection {
  return geoAlbers()
    .rotate(ATLAS_ALBERS.rotate)
    .center(ATLAS_ALBERS.center)
    .parallels(ATLAS_ALBERS.parallels)
    .scale(width * ATLAS_SCALE_PER_WIDTH)
    .translate([width / 2, height / 2]);
}

/** Atlas units → SVG user space. Note that y also scales by the WIDTH. */
export function atlasUnitToScreen(ux: number, uy: number, width: number, height: number): [number, number] {
  const s = width * ATLAS_SCALE_PER_WIDTH;
  return [width / 2 + ux * s, height / 2 + uy * s];
}
