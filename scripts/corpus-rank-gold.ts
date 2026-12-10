/**
 * Regression: atlas corpus rank shares for known places.
 *
 * If this fails after editing place climate data, update the `expected` objects
 * (re-dump with the one-liner in the repo wiki / comment below).
 */
import { assertAtlasCorpusHealthy, getPlaceCorpusRanks, type PlaceCorpusRanks } from "../src/lib/atlas-corpus-stats";
import { PLACES_BY_ID } from "../src/data/places";
import { buildGeospatialAnalysis } from "../src/lib/geospatial-analysis";

const TOL = 1e-5;

const GOLD: { id: string; label: string; expected: Partial<PlaceCorpusRanks> }[] = [
  {
    id: "sequim-wa",
    label: "Sequim — cool maritime, moderate wet, high uniqueness",
    expected: {
      wetterThanAtlasShare: 0.23703703703703705,
      drierThanAtlasShare: 0.762962962962963,
      coolerSummersThanAtlasShare: 0.8925925925925926,
      hotterSummersThanAtlasShare: 0.10740740740740741,
      milderWintersThanAtlasShare: 0.6037037037037037,
      colderWintersThanAtlasShare: 0.3962962962962963,
      higherElevationThanAtlasShare: 0.28888888888888886,
      lowerElevationThanAtlasShare: 0.7111111111111111,
      largerDiurnalThanAtlasShare: 0.27037037037037037,
      higherResilienceShare: 0.9185185185185185,
      higherGrowabilityShare: 0.8148148148148148,
      higherUniquenessShare: 0.9851851851851852,
      gddAboveShare: 0.12222222222222222,
      frostAboveShare: 0.5444444444444444,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9925925925925926,
      drierThanAtlasShare: 0.007407407407407408,
      coolerSummersThanAtlasShare: 0.9481481481481482,
      hotterSummersThanAtlasShare: 0.05185185185185185,
      milderWintersThanAtlasShare: 0.6962962962962963,
      colderWintersThanAtlasShare: 0.3,
      higherElevationThanAtlasShare: 0.11851851851851852,
      lowerElevationThanAtlasShare: 0.8518518518518519,
      largerDiurnalThanAtlasShare: 0.04814814814814815,
      higherResilienceShare: 0.9444444444444444,
      higherGrowabilityShare: 0.29259259259259257,
      higherUniquenessShare: 0.8296296296296296,
      gddAboveShare: 0.1037037037037037,
      frostAboveShare: 0.6814814814814815,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.1962962962962963,
      drierThanAtlasShare: 0.8037037037037037,
      coolerSummersThanAtlasShare: 0.11851851851851852,
      hotterSummersThanAtlasShare: 0.8814814814814815,
      milderWintersThanAtlasShare: 0.5444444444444444,
      colderWintersThanAtlasShare: 0.45555555555555555,
      higherElevationThanAtlasShare: 0.8037037037037037,
      lowerElevationThanAtlasShare: 0.1925925925925926,
      largerDiurnalThanAtlasShare: 0.8629629629629629,
      higherResilienceShare: 0.37777777777777777,
      higherGrowabilityShare: 0.36666666666666664,
      higherUniquenessShare: 0.9814814814814815,
      gddAboveShare: 0.7111111111111111,
      frostAboveShare: 0.5370370370370371,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.15555555555555556,
      drierThanAtlasShare: 0.8444444444444444,
      coolerSummersThanAtlasShare: 0.8740740740740741,
      hotterSummersThanAtlasShare: 0.1259259259259259,
      milderWintersThanAtlasShare: 0.018518518518518517,
      colderWintersThanAtlasShare: 0.9814814814814815,
      higherElevationThanAtlasShare: 0.34074074074074073,
      lowerElevationThanAtlasShare: 0.6592592592592592,
      largerDiurnalThanAtlasShare: 0.5074074074074074,
      higherResilienceShare: 0.14074074074074075,
      higherGrowabilityShare: 0.29259259259259257,
      higherUniquenessShare: 0.9222222222222223,
      gddAboveShare: 0.07777777777777778,
      frostAboveShare: 0.08148148148148149,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.40370370370370373,
      hotterSummersThanAtlasShare: 0.5962962962962963,
      milderWintersThanAtlasShare: 0.9703703703703703,
      colderWintersThanAtlasShare: 0.02962962962962963,
      higherElevationThanAtlasShare: 0.18888888888888888,
      lowerElevationThanAtlasShare: 0.8074074074074075,
      largerDiurnalThanAtlasShare: 0.07777777777777778,
      higherResilienceShare: 0.8,
      higherGrowabilityShare: 0.9925925925925926,
      higherUniquenessShare: 0.9481481481481482,
      gddAboveShare: 0.9222222222222223,
      frostAboveShare: 0.8296296296296296,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.44074074074074077,
      drierThanAtlasShare: 0.5592592592592592,
      coolerSummersThanAtlasShare: 0.3111111111111111,
      hotterSummersThanAtlasShare: 0.6888888888888889,
      milderWintersThanAtlasShare: 0.8814814814814815,
      colderWintersThanAtlasShare: 0.11851851851851852,
      higherElevationThanAtlasShare: 0.8333333333333334,
      lowerElevationThanAtlasShare: 0.16296296296296298,
      largerDiurnalThanAtlasShare: 0.7074074074074074,
      higherResilienceShare: 0.7407407407407407,
      higherGrowabilityShare: 0.8962962962962963,
      higherUniquenessShare: 0.7777777777777778,
      gddAboveShare: 0.8777777777777778,
      frostAboveShare: 0.8296296296296296,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.2777777777777778,
      drierThanAtlasShare: 0.7222222222222222,
      coolerSummersThanAtlasShare: 0.8777777777777778,
      hotterSummersThanAtlasShare: 0.12222222222222222,
      milderWintersThanAtlasShare: 0.09259259259259259,
      colderWintersThanAtlasShare: 0.9037037037037037,
      higherElevationThanAtlasShare: 0.7888888888888889,
      lowerElevationThanAtlasShare: 0.2111111111111111,
      largerDiurnalThanAtlasShare: 0.7296296296296296,
      higherResilienceShare: 0.32592592592592595,
      higherGrowabilityShare: 0.04814814814814815,
      higherUniquenessShare: 0.6555555555555556,
      gddAboveShare: 0.05925925925925926,
      frostAboveShare: 0.03333333333333333,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.22592592592592592,
      drierThanAtlasShare: 0.774074074074074,
      coolerSummersThanAtlasShare: 0.5370370370370371,
      hotterSummersThanAtlasShare: 0.46296296296296297,
      milderWintersThanAtlasShare: 0.3148148148148148,
      colderWintersThanAtlasShare: 0.6851851851851852,
      higherElevationThanAtlasShare: 0.9555555555555556,
      lowerElevationThanAtlasShare: 0.044444444444444446,
      largerDiurnalThanAtlasShare: 0.674074074074074,
      higherResilienceShare: 0.5481481481481482,
      higherGrowabilityShare: 0.3296296296296296,
      higherUniquenessShare: 0.8296296296296296,
      gddAboveShare: 0.37777777777777777,
      frostAboveShare: 0.37407407407407406,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.45555555555555555,
      drierThanAtlasShare: 0.5444444444444444,
      coolerSummersThanAtlasShare: 0.8888888888888888,
      hotterSummersThanAtlasShare: 0.1111111111111111,
      milderWintersThanAtlasShare: 0.7148148148148148,
      colderWintersThanAtlasShare: 0.2851851851851852,
      higherElevationThanAtlasShare: 0.21851851851851853,
      lowerElevationThanAtlasShare: 0.7777777777777778,
      largerDiurnalThanAtlasShare: 0.17037037037037037,
      higherResilienceShare: 0.9740740740740741,
      higherGrowabilityShare: 0.8962962962962963,
      higherUniquenessShare: 0.7111111111111111,
      gddAboveShare: 0.16666666666666666,
      frostAboveShare: 0.7555555555555555,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.4962962962962963,
      drierThanAtlasShare: 0.5037037037037037,
      coolerSummersThanAtlasShare: 0.5666666666666667,
      hotterSummersThanAtlasShare: 0.43333333333333335,
      milderWintersThanAtlasShare: 0.43333333333333335,
      colderWintersThanAtlasShare: 0.5666666666666667,
      higherElevationThanAtlasShare: 0.5962962962962963,
      lowerElevationThanAtlasShare: 0.40370370370370373,
      largerDiurnalThanAtlasShare: 0.7481481481481481,
      higherResilienceShare: 0.5481481481481482,
      higherGrowabilityShare: 0.6222222222222222,
      higherUniquenessShare: 0.21481481481481482,
      gddAboveShare: 0.3074074074074074,
      frostAboveShare: 0.34074074074074073,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.08518518518518518,
      drierThanAtlasShare: 0.9148148148148149,
      coolerSummersThanAtlasShare: 0.022222222222222223,
      hotterSummersThanAtlasShare: 0.9777777777777777,
      milderWintersThanAtlasShare: 0.7407407407407407,
      colderWintersThanAtlasShare: 0.25925925925925924,
      higherElevationThanAtlasShare: 0.6592592592592592,
      lowerElevationThanAtlasShare: 0.34074074074074073,
      largerDiurnalThanAtlasShare: 0.7777777777777778,
      higherResilienceShare: 0.17407407407407408,
      higherGrowabilityShare: 0.5,
      higherUniquenessShare: 0.2962962962962963,
      gddAboveShare: 0.8925925925925926,
      frostAboveShare: 0.7444444444444445,
    },
  },
];

type GeospatialGold = {
  geospatialSignalScore: number;
  eoObservabilityScore: number;
  reliefEnergyMPerKm: number;
  hydroSeasonalityRatio: number;
  terrainExposureIndex: number;
  analysisConfidence: string;
  sourceFits: { sourceId: string; score: number; label: string }[];
  spectralSignals: string[];
};

const GEOSPATIAL_GOLD: { id: string; expected: GeospatialGold }[] = [
  {
    id: "sequim-wa",
    expected: {
      geospatialSignalScore: 55,
      eoObservabilityScore: 69,
      reliefEnergyMPerKm: 75.1,
      hydroSeasonalityRatio: 9.025316,
      terrainExposureIndex: 1.758679,
      analysisConfidence: "high",
      sourceFits: [{"sourceId":"sentinel-2","score":84,"label":"strong"},{"sourceId":"landsat","score":53,"label":"contextual"}],
      spectralSignals: ["Aerosol-aware RGB / turbidity","NDVI / red-edge NDVI","LST anomaly","NDMI","NDSI"],
    },
  },
  {
    id: "tofino-bc",
    expected: {
      geospatialSignalScore: 49,
      eoObservabilityScore: 61,
      reliefEnergyMPerKm: 73.8,
      hydroSeasonalityRatio: 7.023548,
      terrainExposureIndex: 2.954179,
      analysisConfidence: "high",
      sourceFits: [{"sourceId":"sentinel-2","score":74,"label":"useful"},{"sourceId":"landsat","score":46,"label":"contextual"}],
      spectralSignals: ["Aerosol-aware RGB / turbidity","NDVI / red-edge NDVI","LST anomaly","NDMI"],
    },
  },
  {
    id: "portal-az",
    expected: {
      geospatialSignalScore: 75,
      eoObservabilityScore: 71,
      reliefEnergyMPerKm: 130.8,
      hydroSeasonalityRatio: 19.12766,
      terrainExposureIndex: 3.318154,
      analysisConfidence: "high",
      sourceFits: [{"sourceId":"sentinel-2","score":67,"label":"useful"},{"sourceId":"landsat","score":76,"label":"useful"}],
      spectralSignals: ["NDVI / red-edge NDVI","LST anomaly","NDMI","NBR / dNBR","NDSI"],
    },
  },
  {
    id: "fairbanks-ak",
    expected: {
      geospatialSignalScore: 61,
      eoObservabilityScore: 65,
      reliefEnergyMPerKm: 33.4,
      hydroSeasonalityRatio: 7.208333,
      terrainExposureIndex: 3.627667,
      analysisConfidence: "high",
      sourceFits: [{"sourceId":"sentinel-2","score":54,"label":"contextual"},{"sourceId":"landsat","score":76,"label":"useful"}],
      spectralSignals: ["NDVI / red-edge NDVI","LST anomaly","NBR / dNBR","NDSI"],
    },
  },
];

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= TOL;
}

const KEYS = [
  "wetterThanAtlasShare",
  "drierThanAtlasShare",
  "coolerSummersThanAtlasShare",
  "milderWintersThanAtlasShare",
  "higherElevationThanAtlasShare",
  "largerDiurnalThanAtlasShare",
  "higherResilienceShare",
  "higherGrowabilityShare",
  "higherUniquenessShare",
  "gddAboveShare",
  "frostAboveShare",
] as const satisfies readonly (keyof PlaceCorpusRanks)[];

function main() {
  assertAtlasCorpusHealthy();
  let failed = 0;
  for (const row of GOLD) {
    const place = PLACES_BY_ID[row.id];
    if (!place) {
      console.error(`FAIL: unknown place id "${row.id}" (${row.label})`);
      failed++;
      continue;
    }
    const act = getPlaceCorpusRanks(place);
    for (const k of KEYS) {
      const ev = row.expected[k];
      if (ev === undefined) continue;
      const av = act[k];
      if (ev == null) {
        if (av != null) {
          console.error(`FAIL ${row.id} ${k}: expected null, got ${av} (${row.label})`);
          failed++;
        }
        continue;
      }
      if (av == null) {
        console.error(`FAIL ${row.id} ${k}: expected ${ev}, got null (${row.label})`);
        failed++;
        continue;
      }
      if (!close(av, ev)) {
        console.error(
          `FAIL ${row.id} ${k}: expected ${ev}, got ${av} (Δ${(av - ev).toExponential(3)}) — ${row.label}`,
        );
        failed++;
      }
    }
  }
  for (const row of GEOSPATIAL_GOLD) {
    const place = PLACES_BY_ID[row.id];
    if (!place) {
      console.error(`FAIL: unknown place id "${row.id}" (geospatial gold)`);
      failed++;
      continue;
    }
    const act = buildGeospatialAnalysis(place);
    const numericPairs = [
      ["geospatialSignalScore", act.geospatialSignalScore, row.expected.geospatialSignalScore],
      ["eoObservabilityScore", act.eoObservabilityScore, row.expected.eoObservabilityScore],
      ["reliefEnergyMPerKm", Number(act.reliefEnergyMPerKm.toFixed(6)), row.expected.reliefEnergyMPerKm],
      ["hydroSeasonalityRatio", Number(act.hydroSeasonalityRatio.toFixed(6)), row.expected.hydroSeasonalityRatio],
      ["terrainExposureIndex", Number(act.terrainExposureIndex.toFixed(6)), row.expected.terrainExposureIndex],
    ] as const;
    for (const [k, av, ev] of numericPairs) {
      if (!close(av, ev)) {
        console.error(`FAIL ${row.id} geo ${k}: expected ${ev}, got ${av}`);
        failed++;
      }
    }
    if (act.analysisConfidence !== row.expected.analysisConfidence) {
      console.error(`FAIL ${row.id} geo analysisConfidence: expected ${row.expected.analysisConfidence}, got ${act.analysisConfidence}`);
      failed++;
    }
    const sourceFits = act.sourceFits.map(s => ({ sourceId: s.sourceId, score: s.score, label: s.label }));
    if (JSON.stringify(sourceFits) !== JSON.stringify(row.expected.sourceFits)) {
      console.error(`FAIL ${row.id} geo sourceFits: expected ${JSON.stringify(row.expected.sourceFits)}, got ${JSON.stringify(sourceFits)}`);
      failed++;
    }
    const spectralSignals = act.spectralSignals.map(s => s.index);
    if (JSON.stringify(spectralSignals) !== JSON.stringify(row.expected.spectralSignals)) {
      console.error(`FAIL ${row.id} geo spectralSignals: expected ${JSON.stringify(row.expected.spectralSignals)}, got ${JSON.stringify(spectralSignals)}`);
      failed++;
    }
  }
  if (failed > 0) {
    console.error(
      `\n${failed} regression mismatch(es). If you edited climate JSON on purpose, update expected[] in scripts/corpus-rank-gold.ts ` +
        `(re-dump ranks: see comment at bottom of that file).\n`,
    );
    process.exit(1);
  }
  console.log(`OK  corpus-rank-gold: ${GOLD.length} rank snapshots + ${GEOSPATIAL_GOLD.length} geospatial snapshots`);
}

main();

/*
Re-dump one place, then paste 0..1 shares into GOLD above:

  npm run dump:corpus-rank -- sequim-wa
*/
