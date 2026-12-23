import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const COLD_HTML_PRELOAD_CHUNK_STEMS = [
  "motion",
  "PlaceDetail",
  "CompareView",
  "ClimateTripsView",
  "CollectionsView",
  "LearnMode",
  "atlas-data",
  "atlas-hydro",
  "atlas-reference",
  "atlas-coast",
  "atlas-relief",
  "site-history",
  "profile-fields",
  "terrain-sections",
  "data-glossary",
];

// Country corpus chunks are the app's reality payload; suffix deploy builds so
// returning browsers cannot reuse a stale place-data chunk after a main push.
const REVISIONED_PLACE_DATA_CHUNKS = new Set([
  "places-usa",
  "places-canada",
  "places-mexico",
]);

/**
 * Writes `asset-manifest.json`: every file this build puts under assets/
 * (workers included, which Vite's own manifest leaves out). The service worker
 * drops cached files of earlier deploys that are not on it (public/sw.js).
 */
function buildFileList(): Plugin {
  return {
    name: "terraclima-build-file-list",
    apply: "build",
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter(name => name.startsWith("assets/")).sort();
      this.emitFile({ type: "asset", fileName: "asset-manifest.json", source: `${JSON.stringify({ files }, null, 1)}\n` });
    },
  };
}

function vitePublicBase(): string {
  const raw = process.env.VITE_BASE_PATH?.trim();
  if (raw === undefined) return "/";
  if (raw === "/") return "/";
  // Empty string or "./" → relative-path build (portable: serves from any URL).
  if (raw === "" || raw === "./") return "./";
  return raw.endsWith("/") ? raw : `${raw}/`;
}

function viteBuildRevision(): string {
  const raw = process.env.VITE_BUILD_REVISION?.trim();
  if (!raw) return "";
  return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12);
}

const buildRevision = viteBuildRevision();

/**
 * Terraclima Vite configuration.
 *
 * Tuned to run efficiently on low-memory hardware (e.g. Surface Pro 5, 8 GB):
 *   - Heavy atlas JSON (us-atlas, world-atlas) and large libs are pulled out
 *     into their own chunks so the main entry parses quickly and the browser
 *     (and Vite's dev transform cache) can reuse them between reloads.
 *   - Dev-server warms up the hot-path modules so the first navigation doesn't
 *     pay the full transform cost.
 *   - Prod sourcemaps are off by default — they double the build's memory
 *     footprint and are rarely needed for this static SPA.
 */
export default defineConfig({
  /** GitHub Project Pages: set `VITE_BASE_PATH=/repo-name/` when building (see `build:pages` script). */
  base: vitePublicBase(),

  plugins: [react(), buildFileList()],

  server: {
    port: 5173,
    host: true,
    // Vite 8: forward browser + Web Worker runtime errors and warnings to the
    // dev-server terminal. Makes climate-processor.worker failures and type
    // mismatches visible in the CLI (and to coding agents that can't open
    // DevTools) instead of only in the browser console. Dev-only; no effect on
    // the production build or `quality:check`.
    forwardConsole: {
      unhandledErrors: true,
      logLevels: ["error", "warn"],
    },
    // NB: `resolve.tsconfigPaths` (also new in Vite 8) is intentionally NOT
    // enabled — this repo uses relative imports with no `compilerOptions.paths`
    // map, so it would be a no-op. Add it together with a `@/*` alias if path
    // aliases are introduced later.
    warmup: {
      clientFiles: [
        "./src/main.tsx",
        "./src/App.tsx",
        "./src/components/AtlasMap.tsx",
        "./src/lib/scoring.ts",
        "./src/lib/units.ts",
        "./src/data/places.ts",
      ],
    },
  },

  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "framer-motion",
      "lucide-react",
      "d3-geo",
      "topojson-client",
    ],
  },

  build: {
    target: "es2022",
    sourcemap: false,
    modulePreload: {
      resolveDependencies(_filename, deps, context) {
        if (context.hostType !== "html") return deps;
        return deps.filter(dep => !COLD_HTML_PRELOAD_CHUNK_STEMS.some(stem => dep.includes(stem)));
      },
    },
    /** Faster CI / low-RAM builds; gzip sizes are predictable from chunk names. */
    reportCompressedSize: false,
    cssCodeSplit: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        chunkFileNames(chunkInfo) {
          if (buildRevision && REVISIONED_PLACE_DATA_CHUNKS.has(chunkInfo.name)) {
            return `assets/[name]-[hash]-${buildRevision}.js`;
          }
          return "assets/[name]-[hash].js";
        },
        // Split the bundle so the main entry stays lean and big, cacheable
        // libraries live in their own long-lived chunks.
        //
        // Place-data chunks are by far the heaviest thing the app ships
        // (500 kB+ of rich per-place prose, climate arrays, and scoring
        // metadata). Isolating them into per-country chunks lets the
        // browser:
        //   1. Download the three countries *in parallel* alongside the
        //      tiny main entry, instead of serialising everything through
        //      one huge index.js.
        //   2. Cache each country independently — tweaking USA prose
        //      doesn't invalidate the Canada / Mexico payloads.
        //   3. Parse/compile each chunk on a separate task, which keeps the
        //      main thread free for React hydration on the Surface Pro 5.
        // rolldown's native grouping (manualChunks is its deprecated shim). The
        // React group runs first at a higher priority: with manualChunks alone the
        // CommonJS JSX runtime was captured as a dependency of the lazy relief layer,
        // which then had to load at start-up (IMPROVE.md backlog 0d).
        codeSplitting: {
          groups: [
            { name: "react", test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/, priority: 2 },
            // The map projection is shared by the first-paint atlas and the lazy relief
            // layer; claim it for the geometry chunk before the relief group can.
            { name: "geo", test: /[\\/]src[\\/]lib[\\/]atlas-map-projection\.ts$|[\\/]node_modules[\\/](?:d3-geo|d3-array|topojson-client)[\\/]/, priority: 2 },
            // Vite's preload helper is used by the entry itself; left ungrouped it was
            // captured into the lazy site-history index, which then loaded at start-up.
            { name: "preload-helper", test: /vite[\\/]preload-helper/, priority: 3 },
            { name: (id: string) => chunkName(id) ?? null, priority: 1 },
          ],
        },
      },
    },
  },
});

function chunkName(id: string): string | undefined {
          // Place data — per country, so we get three parallel downloads
          // instead of one 500 kB blob.
          const atlasCountry = /\/data\/generated\/corpus\/atlas-(usa|canada|mexico)\.json$/.exec(id)?.[1];
          if (atlasCountry) return `places-${atlasCountry}`;
          // Site history: one chunk per group file, so a profile downloads only the
          // file holding its place (src/data/site-history/registry.ts).
          const sectionFile = /\/data\/generated\/corpus\/sections-((?:usa|canada|mexico)-\d+)\.json$/.exec(id)?.[1];
          if (sectionFile) return `terrain-sections-${sectionFile}`;
          const siteHistoryFile = /\/data\/generated\/corpus\/history-((?:usa|canada|mexico)-\d+)\.json$/.exec(id)?.[1];
          if (siteHistoryFile) return `site-history-${siteHistoryFile}`;
          // Its id → file index and loaders: a few KB, fetched when a profile opens, never on first load.
          if (/\/data\/site-history\/(?:registry|group-index)\.ts$/.test(id) || /\/data\/generated\/corpus\/groups\.ts$/.test(id)) return "site-history-index";
          // Profile-only place fields: one chunk per generated group file, loaded with profiles.
          const profileFile = /\/data\/profile-extras\/generated\/((?:usa|canada|mexico)-\d+)\.json$/.exec(id)?.[1];
          if (profileFile) return `profile-fields-${profileFile}`;
          // Hero photo table — only the place page reads it; ships beside it.
          if (id.includes("/data/place-hero-photos") || id.includes("/data/generated/corpus/hero.json")) return "hero-photos";
          // Tiny helpers the entry and the lazy views share: one small file instead of three.
          if (/\/src\/lib\/(?:place-name|top-hazard|decision-matrix)\.ts$/.test(id)) return "shared-reads";
          // Natural Earth rivers + lakes for the atlas map — decorative, lazy.
          // State lines, states and cities load after the rest of the map; the fine coast when zoomed in.
          if (id.includes("/data/geo/na-reference.json")) return "atlas-reference";
          if (id.includes("/data/geo/na-coast.json")) return "atlas-coast";
          if (id.includes("/data/geo/")) return "atlas-hydro";
          // Shaded-relief layer: component, image URL table and manifest — lazy, after the borders.
          if (id.includes("/data/terrain/") || id.includes("AtlasReliefLayer") || id.includes("atlas-map-relief")) return "atlas-relief";
          // Compact climate overlay rides with place assembly; full provenance
          // records stay in a separate lazy chunk for evidence surfaces.
          if (id.includes("/data/generated/climate-v2/records")) return "climate-v2-records";
          if (id.includes("/data/generated/climate-v2/overlay")) return "climate-v2-overlay";
          // Curated / reference data — smaller, but still belongs out of
          // the main entry so the entry compiles fast and these can be
          // cached independently as the rest of the UI evolves.
          // The glossary (~14 KB gzip) is read only by the profile and Learn, both lazy: its own chunk.
          if (id.includes("/data/glossary")) return "data-glossary";
          if (
            id.includes("/data/collections") ||
            id.includes("/data/archetypes") ||
            id.includes("/data/climate-trip-themes")
          ) return "data-curated";

          if (!id.includes("node_modules")) return undefined;
          if (id.includes("world-atlas") || id.includes("us-atlas")) return "atlas-data";
          if (id.includes("d3-geo") || id.includes("topojson-client")) return "geo";
          if (id.includes("framer-motion")) return "motion";
          if (id.includes("lucide-react")) return "icons";
          if (id.includes("react-dom") || id.includes("scheduler") || id.includes("/react/")) return "react";
          return "vendor";
}
