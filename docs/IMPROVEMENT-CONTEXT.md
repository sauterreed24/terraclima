# Terraclima Improvement Context

Last reconciled: 2026-11-23.

Interface names changed after much of this file was written. Code identifiers keep the older words; the visible names are: **Goals** (Fit Finder, `fit=` presets), **Must-haves** (Live Finder limits), **Summary panels** (Scout tools), **Top-picks summary** (Scout Brief / Scout Board, `explorer-scout-brief.ts`), **Side by side** (decision matrix, `decision-matrix.ts`), **profile** (dossier), **In depth** (field dossier), **Heat and humidity** (comfort precision, `PlaceComfortPrecision`), **Cost and access** (lived indicators), and **Winter low** (January low: the December–February mean low).

## Repo Reality

The checked-out `sauterreed24/terraclima` repository is not the small PHP brochure site described in the Deep Research report. It is a Vite, React, and TypeScript static SPA for the North American Microclimate Atlas.

Do not add PHP entrypoints, Composer tooling, contact-form CSRF handling, or LocalBusiness metadata unless the repository is intentionally replaced with a different application. Those recommendations belong to a different public surface.

## Confirmed Architecture

- `src/App.tsx` owns the top-level app shell, URL synchronization, view switching, search, filters, compare state, and document title updates.
- `src/data/places*.ts`, `src/data/collections.ts`, `src/data/archetypes.ts`, and `src/data/glossary.ts` are the authored corpus.
- **Profile-only fields** (`citations`, `confidenceNotes`, `climateChange`, `deepSections`) are authored in `src/data/profile-extras/{usa,canada,mexico}.ts`, not in the places files, and are not in the first-load bundle. After editing them (or Tier C polish, or the research citation overlay) run `npm run corpus:profile-stats`: it writes `profile-extras/generated/<group>.json` (finished fields, ten groups matching the site-history files) and `profile-extras/stats.json` (counts and 2050 outlook lines the list and rankings use). `profile-extras.test.ts` fails when they are stale, and proves rankings, fit, feel, livability, tourism reads, exports and search are identical with or without the fields. Atlas places (`PLACES`) lack the fields; profiles get them through `profile-extras/registry.ts` (`use` + `withProfileExtras`); tests and scripts that need them import `PLACES_FULL` from `src/data/places.full.ts`. Read counts through `src/lib/profile-stats.ts`, never `place.citations.length` on an atlas place.
- `src/types.ts` is the domain contract for place, climate, risk, citation, and profile data.
- `src/lib/` contains deterministic scoring, URL state, unit localization, metadata, geospatial analysis, and map helpers.
- `scripts/` contains executable corpus and ranking guardrails.
- `index.html`, `public/robots.txt`, `public/sitemap.xml`, `public/site.webmanifest`, and `public/404.html` define static hosting and discovery metadata.
- `.github/workflows/quality*.yml` run the quality gate, `.github/workflows/deploy-pages.yml` publishes the public GitHub Pages app, and `.github/workflows/static-preview.yml` keeps a portable static artifact branch.

## Current Quality Gate

Run:

```bash
npm run quality:check
```

That includes type checking, ESLint, Vitest, prose tests, metadata consistency, corpus audits (including evidence integrity), sanity checks, ranking goldens, a production build, and gzip byte budgets for initial assets.

Browser smoke is separate:

```bash
npm run build && npm run preview -- --host 127.0.0.1 --port 4173
npx playwright install chromium   # once
npm run playtest:browser
```

## Evidence hierarchy (2026-07)

- [`src/lib/evidence-summary.ts`](../src/lib/evidence-summary.ts) classifies profile sections and citations into measured normals, authored context, deterministic derivation, regional projection, screening scores, and field observations.
- The profile surfaces a compact Evidence disclosure and section labels; rankings remain screening aids.
- Compare uses [`placeForCompareSlot`](../src/lib/climate-projection.ts) so out-of-pool slots under `scn≠now` stay on the projected layer.

## Filter state contract

- **`createEmptyFilterState()`** in [`src/lib/scoring.ts`](../src/lib/scoring.ts) is the canonical reset for “clear all filters” (omits optional Must-haves / elevation keys).
- **`filterStateFromValidated()`** hydrates explorer filters from URL-validated fields on first paint and `popstate` — keep in sync with [`validatedStateFromSearch`](../src/lib/app-url.ts), not duplicated in `App.tsx`.
- **`hasActiveExplorerFilters()`** / **`countActiveExplorerFilterSignals()`** are the single source for “filters active” in FilterBar and the mobile filter sheet badge.
- **FilterBar `onClearAll`:** Lens Receipt / sheet Clear all must call App’s `clearAllFilters` (empty filters **and** clear curated `col`). Do not leave FilterBar on a local `createEmptyFilterState()`-only clear.
- **Auto live-fit is transient:** constraint-driven switches to `r=live-fit` must not `persistRankingProfile`; chip dismiss / Clear all restore the pre-constraint ranking snapshot (URL-explicit flag included), falling back to the stored preference (or `most-unique` if storage held `live-fit`) when there is no snapshot.
- **Home-base URL ↔ storage:** explicit `?hb=` writes through to `localStorage` on hydrate/`popstate`; unresolved stored ids are purged so orphans do not resurrect after corpus edits.
- **`npm run playtest:polish`** asserts filter clear restores the full corpus and omits stale live-fit URL params after clear.

## Compare scenario contract

- Active compare columns **and** workbench candidates (shortlist / recent / ranked) resolve through [`placeForCompareSlot`](../src/lib/climate-projection.ts) / [`buildCompareCandidates`](../src/lib/compare-workbench.ts) so `scn≠now` never mixes present-day normals into projected UI.

## Evolution v4.8 (2026-05)

- **Apparent-comfort (UTCI-style) proxy:** [`apparentComfortIndex`](../src/lib/comfort-precision.ts) reuses the existing heat-index + wet-bulb shade math to report a warm-season thermal-strain band. It is explicitly **not** a true UTCI (the corpus has no wind / solar / mean-radiant inputs); the UI carries that caption. Surfaced in `PlaceComfortPrecision` (the profile's **Heat and humidity** section) and a `CompareView` row. Since then the heat index and wet-bulb use the humidity of the afternoon (dew point held constant) with the afternoon high, the heat index is no longer floored at the air temperature, and the band uses each place's warmest three months instead of always June–August.
- **2050 scenario projection:** [`src/lib/climate-projection.ts`](../src/lib/climate-projection.ts) deterministically morphs normals to SSP2-4.5 / SSP5-8.5 mid-century layers from a coarse **sourced regional anomaly table** (country + latitude band; IPCC AR6 Atlas, NASA NEX-GDDP-CMIP6). No per-site fabrication; authored `Place.projection` overrides win. `scn=` URL param; the profile stays present-day. Projected growing degree days scale with the projected temperatures.
- **Compute worker:** [`src/workers/climate-processor.worker.ts`](../src/workers/climate-processor.worker.ts) + [`use-climate-processor`](../src/hooks/use-climate-processor.ts) run the project→filter→rank pipeline off-thread via the pure [`runScenarioRanking`](../src/lib/climate-processor.ts) orchestrator. HONEST SCALE NOTE: at 226 places the synchronous path is ~1 ms, so the worker is architectural headroom (loaded lazily only when a future scenario is engaged), not a measured win; the sync seed is the source of truth and tests run synchronously.
- **Native CSS:** Tailwind v4 `@property`-registered animatable accent (motion-gated), container queries on `.place-card` / `.tc-compare-col` / `.tc-card-grid`, `@starting-style` entry. The window virtualizer still drives card column COUNT in JS (it needs it for row math); container queries handle per-card/per-column internals. The list now loads in batches (`PLACE_GRID_BATCH` = 12; 24 for two-column compact rows) with a **Cards / Compact** switch, and off-screen rows report their measured height.
- **Vite 8:** `server.forwardConsole` forwards browser + worker runtime errors to the dev terminal. `resolve.tsconfigPaths` left off (no `paths` map; would be a no-op).
- **Projection data integrity:** `sanity-check` + `audit-corpus` validate any authored `Place.projection` deltas (finite, plausibility-bounded, pathway ordering) — dormant until per-place overrides are authored.

## Explorer symbiosis (2026-05)

- **Lifestyle bundles:** [`src/lib/lifestyle-bundles.ts`](../src/lib/lifestyle-bundles.ts) — hero quick-picks and FilterBar dock share `applyLifestyleBundle()`; auto **`live-fit`** ranking when constraints are active without a full bundle match.
- **Map ↔ list:** `AtlasMap` pans to the selected pin via `fitMapViewToPoints` (respects `motionPolicy()`); `VirtualPlaceGrid` marks the open place's card but never lengthens or scrolls the list to reach it.
- **Compare → profile:** Compare column titles and highlight strips call `onOpenPlace` with `{ trigger }`; App closes Compare with `restoreFocus: false`, skips Compare-trigger restore while a profile is open, and returns focus to the Explorer Compare launcher (or main) when the profile closes.
- **Visit-now month pin:** `useRankingCalendarMonth` supplies a shared `nowEpochMs` / `referenceMonth` to the climate processor, baseline reshuffle pass, and `VirtualPlaceGrid` cards; refreshes on visibility/focus so month-boundary tabs stay coherent.
- **Share depth:** `CopyPlaceLink` uses `shareUrl()` and preserves `#deep-…` profile section hashes when copying from a scrolled profile.
- **Corpus:** 28 fog-belt / cool-summer-maritime places now ship station-sourced `climate.humidity` (sanity WARNs cleared).

## Improvement Priorities

1. Keep the atlas URL model stable. Changes to `src/lib/app-url.ts` should update `docs/URL-INVARIANTS.md` and tests.
2. Add validation before changing corpus shape. Prefer `scripts/sanity-check.ts`, `scripts/audit-corpus.ts`, or focused Vitest coverage.
3. Keep public metadata centralized through `src/lib/site-metadata.ts` and guarded by `npm run check:metadata`.
4. Preserve phone map behavior: direct one-finger pan, pinch zoom, explicit Scroll page / Use map escape, tap-to-zoom clusters, and leader lines for visually spread pins.
5. Treat climate statements as sourced editorial context, not live weather, parcel appraisal, or forecast claims.
6. Keep UI changes dense, navigable, and inspection-oriented. This is an atlas/tool surface, not a marketing landing page.

## Manual QA (UI / visual)

After visual or map-pin changes, spot-check in the browser:

- **Light beauty pass:** Explorer hero glow → lens receipt chips → place card hover → open place detail; surfaces should feel layered (inset highlights, not flat white slabs in nested blocks).
- **Dark theme:** lens receipt, Must-haves (`.tc-accent-panel`), reading nav, map loading pill, and **climate scenario control** should read as moonlit jewel/chrome — no paper-white flash on `data-theme="dark"`. Hero spectrum bar and map instrument contrast unchanged. In the profile, also spot-check the place-signature panel, At a glance lattice, Field story, and the **In depth** shell (their light defaults are hardcoded paper; dark remaps live near the other `html[data-theme="dark"]` drawer rules).
- **No-blur tier:** with DevTools CPU throttling/save-data (or `html.tc-low-power`), open Compare and the shortcuts overlay — the scrim must fall back to the opaque `--tc-scrim-veil` + tint stack, not a see-through tint. Avoid `!important` on layered component rules that dark mode needs to override: important-in-layer beats the unlayered dark remap.
- **Motion tier:** `document.documentElement.dataset.motion` follows `motionPolicy()` (`full` / `minimal` / `reduced`). With OS reduce motion on, view cross-fade and drawer spring should calm or disable while layout stays usable.
- **Reduced motion:** enable OS “reduce motion”; modals and map topo load should skip blur/long fades (`motionPolicy()` → `reduced` / `minimal`).
- **Map:** one-finger pan, pinch zoom, cluster picker Escape + focus return, leader lines when pins spread.
- **Map ↔ list sync:** select a pin or card — map view should center the pin; virtual grid should scroll the matching card into view. Centering is an **instant** view jump (no animated fly); reduced-motion users get the same snap, which avoids vestibular-unfriendly interpolation on the SVG stage.
- **Lifestyle bundle:** hero Remote Work and dock Remote Work should produce the same URL (`fit=cool-summers,low-fire-smoke`, `sh=26`, ranking `best-for-remote-work`).
- **Scroll page mode:** with the Scroll page / Use map toggle (coarse or hybrid), wheel and one-finger pan must release to the page — the map must not `preventDefault` wheel while in page mode.
- **Page scroll over the map:** a wheel scroll that starts on the page and passes over the map keeps scrolling the page; a wheel that starts over the map, and pinch, zoom it.
- **Intro panel and list:** the Explorer intro panel must not collapse on its own while scrolling (**Map first** compacts it on request); the list shows 12 places per batch, and the scrollbar must not lurch as rows measure.

## Inapplicable Research Items

- PHP route wrappers and `includes/` partials.
- Composer, PHPUnit, and PHPStan.
- Contact form validation, email transport, and CSRF hardening.
- HVAC branding, mission/vision copy, VRF/VRV terminology, and local-service business footer claims.
- LocalBusiness JSON-LD.

## Useful Research Translation

The useful part of the report is the general principle: public facts should be centralized and regression-tested. In this repo that means app metadata, canonical URLs, corpus conventions, URL invariants, and climate/prose audits rather than PHP templates and business-contact copy.
