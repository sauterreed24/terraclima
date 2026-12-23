// ============================================================
// Terraclima — Place Intelligence Schema
// ============================================================
// This schema models a single "place" at sufficient depth to
// power microclimate analysis, relocation scouting, hidden-gem
// discovery, growability guidance, and climate-risk briefing.
// All numeric climate fields use metric: °C, mm, m, km/h.
// ============================================================

import type { PlaceTextClues } from "./lib/place-text-clues";

export type Country = "USA" | "Mexico" | "Canada";

export type Confidence = "high" | "moderate" | "low";

export type Tier = "A" | "B" | "C";
// A = flagship deep dive (full narrative + charts)
// B = spotlight place (concise but structured)
// C = broad searchable index (short descriptor)

export type MicroclimateArchetype =
  | "rain-shadow-sanctuary"
  | "sky-island-refuge"
  | "eternal-spring-highland"
  | "cool-summer-maritime"
  | "fog-belt-coast"
  | "orchard-valley"
  | "basin-inversion"
  | "cold-air-pool"
  | "thermal-belt"
  | "lake-moderated"
  | "lake-effect-snowbelt"
  | "chinook-corridor"
  | "santa-ana-corridor"
  | "gap-wind-corridor"
  | "high-desert-escape"
  | "canyon-sheltered"
  | "coastal-upwelling"
  | "monsoon-edge"
  | "humidity-refuge"
  | "mild-winter-foothills"
  | "mediterranean-pocket"
  | "cloud-forest"
  | "volcanic-upland"
  | "limestone-karst"
  | "river-valley-moderation"
  | "urban-heat-contrast"
  | "desert-oasis"
  | "hyper-maritime"
  | "fjord-inlet"
  | "driftless-relief"
  | "piedmont-transition"
  | "alpine-tundra"
  | "subarctic-continental"
  | "tropical-isothermal"
  | "tropical-dry"
  | "hurricane-coast"
  | "frost-hollow"
  | "badland-steppe";

export type TopographicDriver =
  | "orographic-lift"
  | "rain-shadow"
  | "elevation-lapse-rate"
  | "cold-air-drainage"
  | "marine-layer"
  | "upwelling"
  | "chinook-foehn"
  | "lake-effect"
  | "gap-winds"
  | "inversion"
  | "aspect-slope"
  | "monsoon-lift"
  | "karst-infiltration"
  | "river-moderation"
  | "santa-ana"
  | "katabatic-flow"
  | "sea-breeze"
  | "continentality"
  | "polar-jet-exposure"
  | "tropical-convection"
  | "trade-wind"
  | "hurricane-track";

export type RiskLevel = "very-low" | "low" | "moderate" | "elevated" | "high" | "very-high";

export type RiskDirection = "improving" | "stable" | "worsening" | "mixed";

export interface RiskAssessment {
  level: RiskLevel;
  note?: string;
  /** Direction of change under current warming trajectories. */
  trend?: RiskDirection;
}

/** Twelve monthly values, Jan..Dec. */
export type Monthly12 = [number, number, number, number, number, number, number, number, number, number, number, number];

export interface ClimateProfile {
  /** Mean daily high by month (°C). */
  tempHighC: Monthly12;
  /** Mean daily low by month (°C). */
  tempLowC: Monthly12;
  /** Mean precipitation by month (mm). */
  precipMm: Monthly12;
  /**
   * Mean snowfall by month (cm). Optional.
   * Station-sourced normals only — never Daymet SWE relabeled as snowfall.
   */
  snowCm?: Monthly12;
  /** Relative humidity mean by month (%). Optional. May be estimated from vapor pressure. */
  humidity?: Monthly12;
  /**
   * @deprecated Legacy sunshine % of possible. Prefer `solarEnergyMjM2Day`
   * (Daymet solar resource). Retained temporarily for authored corpus migration.
   */
  sunshinePct?: Monthly12;
  /** Mean daily solar resource by month (MJ/m²/day). Not observed sunshine hours. */
  solarEnergyMjM2Day?: Monthly12;
  /** Annual precipitation (mm), computed or given directly. */
  annualPrecipMm?: number;
  /** Approximate frost-free days per year. */
  frostFreeDays?: number;
  /** Growing degree days (base 10°C) rough estimate. */
  gdd10?: number;
  /** USDA hardiness zone or Canadian equivalent. */
  hardinessZone?: string;
  /** Est. chill hours below 7.2°C. Requires hourly source; omit when unavailable. */
  chillHours?: number;
  /** Typical diurnal swing (°C) — summer midpoint. */
  diurnalSummerC?: number;
  /** Typical diurnal swing (°C) — winter midpoint. */
  diurnalWinterC?: number;
}

export interface SoilProfile {
  texture: string;                // e.g. "sandy loam over gravel"
  drainage: "excessive" | "good" | "moderate" | "imperfect" | "poor";
  phRange: [number, number];
  organicMatterPct?: [number, number];
  waterHolding: "low" | "moderate" | "high";
  notes?: string;                 // regional soils, parent material, etc.
}

export interface Growability {
  score: number;                  // 0..100
  hardinessZone?: string;
  // The lists and the orchard and garden notes load with the profile (rounds 19 and 24); first load
  // carries `clues` instead. Read the lists with `?? []` and the clues through growabilityClues().
  growsWell?: string[];
  tricky?: string[];
  orchard?: string;               // vineyard / orchard analog
  homeGarden?: string;            // home-gardener-oriented note
  /** Written at build time from the lists (src/lib/growability-clues.ts); atlas copies only. */
  clues?: { food: boolean; vibeFood: boolean };
}

export interface ClimateChangeOutlook {
  /** Short text on mid-century (~2050) direction. */
  outlook2050: string;
  /** Short text on late-century (~2100) direction. */
  outlook2100: string;
  /** Variables expected to shift the most, with direction. */
  keyShifts: { variable: string; direction: "up" | "down" | "mixed"; note?: string }[];
  /** Rough resilience read: does terrain/position insulate this place? */
  resilienceNote: string;
}

/**
 * Climate-scenario layers for the projection ("time machine") engine. `now`
 * is the authored 1991–2020 normal; the SSP layers morph it by a mid-century
 * (~2050) anomaly vector. See `src/lib/climate-projection.ts`.
 */
export type ScenarioId = "now" | "ssp245" | "ssp585";

/**
 * Mid-century (~2050) anomaly vector applied to a place's normals. Values are
 * deltas *relative to* the 1991–2020 baseline, never absolute climate values.
 * The default resolver derives these from a coarse, sourced regional table
 * (country + latitude band); a place MAY override with an authored, cited
 * `Place.projection` vector. This is an illustrative regional projection, not
 * a downscaled per-site forecast.
 */
export interface ClimateDelta {
  /** Δ mean Jun–Aug daily high vs baseline (°C). */
  deltaJJAHighC: number;
  /** Δ mean Dec–Feb daily low vs baseline (°C). */
  deltaJANLowC: number;
  /** Δ annual precipitation as a percent of baseline (+10 = 10% wetter). */
  deltaPrecipPct: number;
}

/** Optional per-place authored projection override (cited), by SSP scenario. */
export interface ProjectionDeltas {
  /** SSP2-4.5 "middle of the road" ~2050. */
  ssp245?: ClimateDelta;
  /** SSP5-8.5 "high emissions" ~2050. */
  ssp585?: ClimateDelta;
}

/** Local contrast vs nearby surrounding ring. */
export interface LocalContrast {
  radiusKm: number;
  summerHighDeltaC?: number;     // + = warmer than surroundings
  winterLowDeltaC?: number;
  precipDeltaPct?: number;       // relative annual precip delta
  humidityDeltaPct?: number;
  growingSeasonDeltaDays?: number;
  note?: string;
}

export interface ScoreBundle {
  hiddenGem: number;              // 0..100
  microclimateUniqueness: number; // 0..100
  comfort: number;                // 0..100 (habitability for typical adult)
  resilience: number;             // 0..100 (climate-change resilience)
  growability: number;            // 0..100
  tradeoff: number;               // 0..100 (higher = more significant tradeoffs)
}

/**
 * Factual lived indicators that climate normals alone cannot capture.
 *
 * Replaces the deprecated social-stress / review-sentiment model. Indices are
 * generated only from visible dated inputs; missing data stays missing (no
 * imputation). Used by Live-fit and Livability to keep climatically "perfect"
 * but expensive or remote places from monopolising rankings.
 *
 * Not appraisals or insurance underwriting.
 */
export type ServiceHubClass = "local" | "regional" | "remote" | "isolated";

export type TransportConstraint =
  | "ferry-only"
  | "seasonal-road"
  | "single-access-road"
  | "none";

export interface LivedSignals {
  /** Share of renter households spending ≥30% of income on rent (0..100). */
  housingCostBurdenPct?: number;
  /** Data year for housingCostBurdenPct. */
  housingCostBurdenYear?: number;
  /** Median home value ÷ median household income where definitions match. */
  homeValueToIncomeRatio?: number;
  /** Data year for homeValueToIncomeRatio. */
  homeValueToIncomeYear?: number;
  /** One-way route minutes to nearest verified acute-care hospital. */
  hospitalRouteMinutes?: number;
  /** One-way route minutes to nearest commercial-service airport. */
  airportRouteMinutes?: number;
  /** Verified local/regional service-hub classification. */
  serviceHubClass?: ServiceHubClass;
  /** Material transport constraints (ferry-only, seasonal road, etc.). */
  transportConstraints?: TransportConstraint[];
  /**
   * Within-country housing-pressure percentile (0..100) from comparable
   * housing inputs only. Definition and source year must be shown in UI.
   */
  housingPressureIndex?: number;
  /**
   * Access remoteness (0..100) from documented absolute travel-time
   * thresholds (hospital / airport), not from sentiment.
   */
  accessRemotenessIndex?: number;
  /**
   * What the housing figures rest on. "census-acs": Census Bureau survey
   * medians for `housingGeography`. Absent: an editor's estimate, not measured.
   */
  housingBasis?: "census-acs";
  /** The town or county the survey figures describe (not the climate zone). */
  housingGeography?: string;
  /** Survey period label, e.g. "2020–2024". */
  housingPeriod?: string;
  /** Median value of owner-occupied homes (USD), same survey. */
  medianHomeValueUsd?: number;
  /** Median gross rent (USD a month), same survey. */
  medianGrossRentUsd?: number;
  /** The survey's 90 % margin of error for the median home value (USD). */
  medianHomeValueMoeUsd?: number;
  /** The survey's 90 % margin of error for the median rent (USD a month). */
  medianGrossRentMoeUsd?: number;
  /** Short clause naming the dominant dated driver. */
  note?: string;
  /** Citations for the indicators above. Profile-only: they arrive with the place's profile fields. */
  sources?: { label: string; url?: string }[];

  /**
   * @deprecated Prefer housingPressureIndex / housingCostBurdenPct.
   * Retained only while authored files migrate; stripped from ranking when
   * housingPressureIndex is present.
   */
  costPressure?: number;
  /**
   * @deprecated Removed from UI, ranking, prose, and schema consumers.
   * Must not be published.
   */
  socialStress?: number;
  /**
   * @deprecated Prefer accessRemotenessIndex / hospitalRouteMinutes.
   */
  accessFriction?: number;
}

export interface Citation {
  label: string;
  kind: "noaa" | "prism" | "usda" | "usgs" | "fema" | "epa" | "eccc" | "climate-atlas-canada" | "smn" | "inegi" | "inecc" | "atlas-riesgos" | "worldclim" | "daymet" | "era5" | "soilgrids" | "nasa-nex" | "cmip6" | "sentinel-2" | "landsat" | "oss-data" | "academic" | "field-observation" | "other";
  note?: string;
  url?: string;
}

/**
 * A populated settlement that shares this microclimate zone. Keeps both
 * structured attributes (population, role) and a light prose note so the
 * detail panel can surface human context alongside terrain & climate.
 */
export interface ZoneSettlement {
  name: string;
  /** What role this settlement plays within the zone. */
  role: "hub" | "town" | "village" | "hamlet" | "resort" | "ranching" | "tribal" | "waypoint" | "ghost-town";
  /** Rough population — kept as a string so we can say "~3,500" etc. */
  population?: string;
  /** Optional one-liner: what makes this settlement noteworthy in-zone. */
  note?: string;
}

/**
 * A curated activity or attraction within the microclimate zone. We group
 * things loosely by cadence so the UI can theme accordingly (e.g. a
 * seasonal icon for "summer-only" experiences).
 */
/**
 * Optional research-grade subsections for the place detail panel. Keeps long
 * narrative out of the core schema fields while remaining typed and auditable.
 */
export interface PlaceDeepSection {
  /** Stable id for anchors / analytics (kebab-case). */
  id: string;
  title: string;
  /** Metric °C / mm / km in source where applicable — passed through prose(). */
  paragraphs: string[];
}

/**
 * Optional hand-authored "what it actually feels like" overrides for the
 * overview spotlight. When absent (the default for most of the corpus), the
 * `composePlaceExperience` engine derives a rich, season-by-season read from
 * the structured climate record so every place still gets a humanistic
 * overview. Authored fields win over the derived equivalents field-by-field,
 * letting flagship places carry deeper, voice-driven prose without forcing
 * every entry to be written by hand.
 *
 * Prose convention matches the rest of the corpus: temperatures are written in
 * °C and localized at render by `localizeProse`. Keep each field a tight,
 * readable unit (one to three sentences) — the spotlight handles layout.
 */
export interface AuthoredExperience {
  /** One vivid line: the skin-level "what it feels like" headline. */
  feel?: string;
  /** Per-season sensory detail overrides (1–2 sentences each). */
  seasons?: Partial<Record<"winter" | "spring" | "summer" | "autumn", string>>;
  /** What draws travelers here, in human terms. */
  travelerFit?: string;
  /** What full-time residency rewards, in human terms. */
  residentFit?: string;
  /** Honest "what to expect / what to weigh" texture line. */
  texture?: string;
  /**
   * Optional 1–3 paragraph human history (settlement, land use, people).
   * A string is treated as one paragraph; pass an array for several.
   */
  history?: string | readonly string[];
  /** Optional overview override for the mechanism explanation (defaults to whyDistinct). */
  why?: string;
}

export interface ZoneActivity {
  label: string;
  /** Functional category — UI chip + future filtering. */
  kind:
    | "nature"
    | "trail"
    | "vista"
    | "water"
    | "stargazing"
    | "wildlife"
    | "culture"
    | "food-drink"
    | "seasonal"
    | "winter-sport"
    | "urban"
    | "historic";
  /** When it's best: "year-round", "summer", "winter", "shoulder seasons", etc. */
  season?: string;
  note?: string;
}

export interface Place {
  id: string;
  tier: Tier;

  // Location
  country: Country;
  region: string;                    // State / province / territory
  municipality?: string;             // Nearest town / municipality
  name: string;                      // Place display name
  lat: number;
  lon: number;
  elevationM: number;
  /** Loaded with the profile, like the two summaries below: absent on the atlas list (see `textClues`). */
  reliefContext?: string;            // e.g. "Cochise / Chiricahua uplift, 1500 m above surrounding desert"

  // Classification
  biome: string;                     // e.g. "Madrean pine-oak woodland"
  koppen: string;                    // e.g. "Csb", "BSk", "Cfb", "Cwb"
  archetypes: MicroclimateArchetype[];
  drivers: TopographicDriver[];

  // Narrative
  summaryShort: string;              // 1 sentence
  /**
   * 1 rich paragraph (Tier A/B). This and `whyDistinct` load with the profile and are absent on the
   * atlas list: use `withProfileExtras` to show them, `placeTextClues` to score from them.
   */
  summaryImmersive?: string;
  whyDistinct?: string;              // Explicit mechanism-based explanation
  /** Written by the corpus build in place of the texts that load with the profile. */
  textClues?: PlaceTextClues;

  // Data profiles
  climate: ClimateProfile;
  soil: SoilProfile;
  growability: Growability;
  /** Profile-only: loaded with the profile (`src/data/profile-extras`), absent on the atlas list. */
  climateChange?: ClimateChangeOutlook;

  /**
   * Optional authored, cited mid-century projection override. When absent the
   * projection engine falls back to a coarse sourced regional anomaly table
   * (see `src/lib/climate-projection.ts`). Numbers are deltas vs the 1991–2020
   * normals, not absolute values.
   */
  projection?: ProjectionDeltas;

  // Risk matrix
  risks: {
    wildfire: RiskAssessment;
    flood: RiskAssessment;
    drought: RiskAssessment;
    extremeHeat: RiskAssessment;
    extremeCold: RiskAssessment;
    smoke: RiskAssessment;
    storm: RiskAssessment;        // severe conv. storms / winter storms / tropical
    landslide: RiskAssessment;
    coastal: RiskAssessment;      // SLR + surge; use "very-low" for inland
  };

  // Local contrast
  localContrast?: LocalContrast[];
  nearbyContrasts?: { placeId?: string; label: string; note: string }[];

  // Scoring
  scores: ScoreBundle;

  // Fit tags
  relocationFit: string[];           // e.g. ["retirees", "remote workers", "young families"]
  travelFit: string[];               // e.g. ["spring wildflowers", "dark-sky observers"]
  whoWouldLove: string;
  whoMightNot: string;

  // Integrity
  /**
   * Legacy single confidence field. Prefer `editorialConfidence` +
   * `climateDataConfidence` (Climate Data V2). When only `confidence` is
   * authored, runtime treats it as editorial confidence.
   */
  confidence: Confidence;
  /** Editorial / narrative confidence (citations, screening notes). */
  editorialConfidence?: Confidence;
  /**
   * Climate-grid / station validation confidence. Grid-only Tier C cannot
   * inherit “high” from citation count alone.
   */
  climateDataConfidence?: Confidence;
  confidenceNotes?: string;
  /** Profile-only: loaded with the profile (`src/data/profile-extras`), absent on the atlas list. */
  citations?: Citation[];

  /**
   * Populated places that share this microclimate zone — helps anchor the
   * abstract climate signal in lived context (e.g. "Sierra Vista, Hereford,
   * Bisbee all share the Huachuca sky-island influence").
   */
  settlementsWithinZone?: ZoneSettlement[];
  /**
   * Curated things to do inside the zone. Optional; when present the detail
   * panel renders a compact grid with kind/season chips.
   */
  thingsToDo?: ZoneActivity[];

  /**
   * Curated deep dives (air masses, hydrology, biogeography, human history).
   * Rendered in the detail panel when present; omitted in cards and list views.
   */
  deepSections?: PlaceDeepSection[];

  /**
   * Optional lived-experience signals (affordability, social-fabric, access).
   * Defaults to neutral when absent so unannotated places are not penalised;
   * see `livedFrictionScore` in `src/lib/livability-score.ts`.
   */
  liveSignals?: LivedSignals;
  /**
   * How many lived-signal sources the entry lists (counted at build time the way the livability score
   * counts them), so scores never wait for the list, which loads with the profile. Kept outside
   * liveSignals so it is never read as a cost or access figure.
   */
  livedSourceCount?: number;
  /**
   * People in the town the place is named after, read at build time from its settlement list (whose
   * population notes load with the profile). Absent when no listed settlement shares the name.
   */
  mainTownPopulation?: number;

  /**
   * Optional hand-authored overrides for the overview spotlight. Layered over
   * the always-on derived experience read (`composePlaceExperience`).
   */
  experience?: AuthoredExperience;
}

/** Derived helpers. */
export const MONTHS: readonly string[] = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export const ARCHETYPE_LABELS: Record<MicroclimateArchetype, string> = {
  "rain-shadow-sanctuary": "Rain-Shadow Sanctuary",
  "sky-island-refuge": "Sky-Island Refuge",
  "eternal-spring-highland": "Eternal-Spring Highland",
  "cool-summer-maritime": "Cool-Summer Maritime",
  "fog-belt-coast": "Fog-Belt Coast",
  "orchard-valley": "Orchard Valley",
  "basin-inversion": "Basin Inversion",
  "cold-air-pool": "Cold-Air Pool",
  "thermal-belt": "Thermal Belt",
  "lake-moderated": "Lake-Moderated",
  "lake-effect-snowbelt": "Lake-Effect Snowbelt",
  "chinook-corridor": "Chinook Corridor",
  "santa-ana-corridor": "Santa Ana / Sundowner Corridor",
  "gap-wind-corridor": "Gap / Gorge Wind Corridor",
  "high-desert-escape": "High-Desert Escape",
  "canyon-sheltered": "Canyon-Sheltered",
  "coastal-upwelling": "Coastal-Upwelling Belt",
  "monsoon-edge": "Monsoon-Edge Zone",
  "humidity-refuge": "Humidity Refuge",
  "mild-winter-foothills": "Mild-Winter Foothills",
  "mediterranean-pocket": "Mediterranean Pocket",
  "cloud-forest": "Cloud Forest",
  "volcanic-upland": "Volcanic Upland",
  "limestone-karst": "Limestone / Karst Pocket",
  "river-valley-moderation": "River-Valley Moderation",
  "urban-heat-contrast": "Urban Heat Contrast",
  "desert-oasis": "Desert Oasis",
  "hyper-maritime": "Hyper-Maritime",
  "fjord-inlet": "Fjord / Inlet Coast",
  "driftless-relief": "Driftless Relief Pocket",
  "piedmont-transition": "Piedmont Transition",
  "alpine-tundra": "Alpine Tundra",
  "subarctic-continental": "Subarctic Continental",
  "tropical-isothermal": "Tropical Isothermal Coast",
  "tropical-dry": "Tropical Wet-Dry",
  "hurricane-coast": "Hurricane-Exposed Coast",
  "frost-hollow": "Frost Hollow",
  "badland-steppe": "Badland / Steppe Pocket",
};

export const DRIVER_LABELS: Record<TopographicDriver, string> = {
  "orographic-lift": "Orographic lift",
  "rain-shadow": "Rain shadow",
  "elevation-lapse-rate": "Elevation lapse rate",
  "cold-air-drainage": "Cold-air drainage",
  "marine-layer": "Marine layer",
  "upwelling": "Coastal upwelling",
  "chinook-foehn": "Chinook / foehn downslope",
  "lake-effect": "Lake effect",
  "gap-winds": "Gap winds",
  "inversion": "Temperature inversion",
  "aspect-slope": "Slope / aspect",
  "monsoon-lift": "Monsoon convective lift",
  "karst-infiltration": "Karst infiltration",
  "river-moderation": "River-valley moderation",
  "santa-ana": "Santa Ana / sundowner downslope",
  "katabatic-flow": "Katabatic drainage flow",
  "sea-breeze": "Diurnal sea breeze",
  "continentality": "Continental extremity",
  "polar-jet-exposure": "Polar jet / arctic front",
  "tropical-convection": "Tropical convective regime",
  "trade-wind": "Trade-wind regime",
  "hurricane-track": "Tropical-cyclone exposure",
};
