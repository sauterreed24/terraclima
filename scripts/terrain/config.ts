/**
 * Geometry of the relief pyramid (see `src/lib/atlas-map-relief.ts` for the
 * layout rules). Changing anything here means regenerating every image.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const CACHE_DIR = join(ROOT, ".cache/terrain");
export const OUT_DIR = join(ROOT, "src/data/terrain");

/**
 * Global pixel-grid origin in atlas units. Chosen so that the three focus
 * countries (Attu and Kauaʻi in the west, Newfoundland in the east, Ellesmere
 * to Chiapas) fall inside whole level-1 tiles: columns 1–5, rows 1–4.
 */
export const ORIGIN: [number, number] = [-1.32, -0.92];
/** Level 0 (overview): 800 px per unit ≈ 8 km per pixel. */
export const BASE_PPU = 800;
export const TILE_SIZE = 512;
export const GUTTER = 1;
/** Land: level 4 = 12 800 px per unit ≈ 500 m per pixel. */
export const LAND_FINEST = 4;
/** Sea floor: level 2 ≈ 2 km per pixel, the resolution of its ETOPO1 source. */
export const OCEAN_FINEST = 2;

/** Land elevation grid, in level-0 pixels of the global grid (x0, y0, x1, y1). */
export const LAND_REGION_L0: [number, number, number, number] = [256, 256, 1536, 1280];
/** Sea-floor frame in atlas units; its outer `OCEAN_FEATHER` fades into the map's plain ocean. */
export const OCEAN_FRAME: [number, number, number, number] = [-1.2, -0.72, 0.88, 0.76];
export const OCEAN_FEATHER = 0.1;
/** Extra samples kept around a grid, in level-0 pixels (slope kernel + tile apron at every level). */
export const GRID_MARGIN_L0 = 2;

/**
 * Tiles are made wherever the focus countries' vector outline — grown by this
 * many level-0 pixels (≈ 50 km) — meets real land. The margin covers islands
 * and capes the simplified outline misses today, and a finer outline later.
 */
export const FOCUS_DILATE_L0 = 6;

/**
 * Land below sea level, as lon/lat boxes: [west, south, east, north]. In the
 * land layer the sea is flattened to 0 m (the vector coast, not the DEM,
 * decides where land ends), so real basins must be named to keep their floor.
 */
export const BELOW_SEA_LEVEL_LAND: Array<[number, number, number, number]> = [
  [-117.3, 35.6, -116.5, 36.9], // Death Valley
  [-116.3, 32.0, -115.0, 33.8], // Salton Trough, Imperial and Mexicali valleys, Laguna Salada
];

export const WEBP_QUALITY = { landOverview: 86, land: 80, oceanOverview: 82, ocean: 74 } as const;

export const ATTRIBUTION = "Terrain: Mapzen / AWS Terrain Tiles (USGS 3DEP, SRTM, GMTED2010, ETOPO1 and others)";
