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
      wetterThanAtlasShare: 0.24,
      drierThanAtlasShare: 0.76,
      coolerSummersThanAtlasShare: 0.8844444444444445,
      milderWintersThanAtlasShare: 0.5866666666666667,
      higherElevationThanAtlasShare: 0.29333333333333333,
      largerDiurnalThanAtlasShare: 0.26222222222222225,
      higherResilienceShare: 0.9022222222222223,
      higherGrowabilityShare: 0.8133333333333334,
      higherUniquenessShare: 0.9822222222222222,
      gddAboveShare: 0.1288888888888889,
      frostAboveShare: 0.5244444444444445,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9911111111111112,
      drierThanAtlasShare: 0.008888888888888889,
      coolerSummersThanAtlasShare: 0.9511111111111111,
      milderWintersThanAtlasShare: 0.68,
      higherElevationThanAtlasShare: 0.10666666666666667,
      largerDiurnalThanAtlasShare: 0.035555555555555556,
      higherResilienceShare: 0.9333333333333333,
      higherGrowabilityShare: 0.26666666666666666,
      higherUniquenessShare: 0.8177777777777778,
      gddAboveShare: 0.10666666666666667,
      frostAboveShare: 0.6666666666666666,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.19555555555555557,
      drierThanAtlasShare: 0.8044444444444444,
      coolerSummersThanAtlasShare: 0.12444444444444444,
      milderWintersThanAtlasShare: 0.5288888888888889,
      higherElevationThanAtlasShare: 0.7866666666666666,
      largerDiurnalThanAtlasShare: 0.8755555555555555,
      higherResilienceShare: 0.3244444444444444,
      higherGrowabilityShare: 0.3511111111111111,
      higherUniquenessShare: 0.9777777777777777,
      gddAboveShare: 0.7022222222222222,
      frostAboveShare: 0.5155555555555555,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.1511111111111111,
      drierThanAtlasShare: 0.8488888888888889,
      coolerSummersThanAtlasShare: 0.8711111111111111,
      milderWintersThanAtlasShare: 0.022222222222222223,
      higherElevationThanAtlasShare: 0.35555555555555557,
      largerDiurnalThanAtlasShare: 0.49333333333333335,
      higherResilienceShare: 0.12444444444444444,
      higherGrowabilityShare: 0.26666666666666666,
      higherUniquenessShare: 0.9155555555555556,
      gddAboveShare: 0.08,
      frostAboveShare: 0.08444444444444445,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.37333333333333335,
      milderWintersThanAtlasShare: 0.9733333333333334,
      higherElevationThanAtlasShare: 0.18222222222222223,
      largerDiurnalThanAtlasShare: 0.06666666666666667,
      higherResilienceShare: 0.7733333333333333,
      higherGrowabilityShare: 0.9911111111111112,
      higherUniquenessShare: 0.9466666666666667,
      gddAboveShare: 0.92,
      frostAboveShare: 0.8222222222222222,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.4666666666666667,
      drierThanAtlasShare: 0.5333333333333333,
      coolerSummersThanAtlasShare: 0.29777777777777775,
      milderWintersThanAtlasShare: 0.8844444444444445,
      higherElevationThanAtlasShare: 0.8222222222222222,
      largerDiurnalThanAtlasShare: 0.7066666666666667,
      higherResilienceShare: 0.7066666666666667,
      higherGrowabilityShare: 0.8977777777777778,
      higherUniquenessShare: 0.7688888888888888,
      gddAboveShare: 0.8711111111111111,
      frostAboveShare: 0.8222222222222222,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.28444444444444444,
      drierThanAtlasShare: 0.7155555555555555,
      coolerSummersThanAtlasShare: 0.8755555555555555,
      milderWintersThanAtlasShare: 0.10222222222222223,
      higherElevationThanAtlasShare: 0.7733333333333333,
      largerDiurnalThanAtlasShare: 0.7333333333333333,
      higherResilienceShare: 0.28,
      higherGrowabilityShare: 0.04888888888888889,
      higherUniquenessShare: 0.6488888888888888,
      gddAboveShare: 0.057777777777777775,
      frostAboveShare: 0.04,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.22666666666666666,
      drierThanAtlasShare: 0.7733333333333333,
      coolerSummersThanAtlasShare: 0.52,
      milderWintersThanAtlasShare: 0.3288888888888889,
      higherElevationThanAtlasShare: 0.9555555555555556,
      largerDiurnalThanAtlasShare: 0.6666666666666666,
      higherResilienceShare: 0.5022222222222222,
      higherGrowabilityShare: 0.30666666666666664,
      higherUniquenessShare: 0.8177777777777778,
      gddAboveShare: 0.39555555555555555,
      frostAboveShare: 0.38222222222222224,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.48444444444444446,
      drierThanAtlasShare: 0.5155555555555555,
      coolerSummersThanAtlasShare: 0.88,
      milderWintersThanAtlasShare: 0.7022222222222222,
      higherElevationThanAtlasShare: 0.21777777777777776,
      largerDiurnalThanAtlasShare: 0.16,
      higherResilienceShare: 0.9688888888888889,
      higherGrowabilityShare: 0.8977777777777778,
      higherUniquenessShare: 0.7066666666666667,
      gddAboveShare: 0.18222222222222223,
      frostAboveShare: 0.7422222222222222,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.5288888888888889,
      drierThanAtlasShare: 0.4711111111111111,
      coolerSummersThanAtlasShare: 0.5466666666666666,
      milderWintersThanAtlasShare: 0.43555555555555553,
      higherElevationThanAtlasShare: 0.5866666666666667,
      largerDiurnalThanAtlasShare: 0.7555555555555555,
      higherResilienceShare: 0.5022222222222222,
      higherGrowabilityShare: 0.6088888888888889,
      higherUniquenessShare: 0.21333333333333335,
      gddAboveShare: 0.3244444444444444,
      frostAboveShare: 0.3466666666666667,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.08,
      drierThanAtlasShare: 0.92,
      coolerSummersThanAtlasShare: 0.022222222222222223,
      milderWintersThanAtlasShare: 0.7244444444444444,
      higherElevationThanAtlasShare: 0.6488888888888888,
      largerDiurnalThanAtlasShare: 0.7911111111111111,
      higherResilienceShare: 0.14666666666666667,
      higherGrowabilityShare: 0.49333333333333335,
      higherUniquenessShare: 0.29333333333333333,
      gddAboveShare: 0.8844444444444445,
      frostAboveShare: 0.7288888888888889,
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
      geospatialSignalScore: 45,
      eoObservabilityScore: 69,
      reliefEnergyMPerKm: 1.1,
      hydroSeasonalityRatio: 9.025316,
      terrainExposureIndex: 1.533333,
      analysisConfidence: "high",
      sourceFits: [{"sourceId":"sentinel-2","score":84,"label":"strong"},{"sourceId":"landsat","score":53,"label":"contextual"}],
      spectralSignals: ["Aerosol-aware RGB / turbidity","NDVI / red-edge NDVI","LST anomaly","NDMI","NDSI"],
    },
  },
  {
    id: "tofino-bc",
    expected: {
      geospatialSignalScore: 40,
      eoObservabilityScore: 61,
      reliefEnergyMPerKm: 0.416667,
      hydroSeasonalityRatio: 7.023548,
      terrainExposureIndex: 2.733333,
      analysisConfidence: "high",
      sourceFits: [{"sourceId":"sentinel-2","score":74,"label":"useful"},{"sourceId":"landsat","score":46,"label":"contextual"}],
      spectralSignals: ["Aerosol-aware RGB / turbidity","NDVI / red-edge NDVI","LST anomaly","NDMI"],
    },
  },
  {
    id: "portal-az",
    expected: {
      geospatialSignalScore: 64,
      eoObservabilityScore: 71,
      reliefEnergyMPerKm: 58.4,
      hydroSeasonalityRatio: 19.12766,
      terrainExposureIndex: 3.067538,
      analysisConfidence: "high",
      sourceFits: [{"sourceId":"sentinel-2","score":67,"label":"useful"},{"sourceId":"landsat","score":76,"label":"useful"}],
      spectralSignals: ["NDVI / red-edge NDVI","LST anomaly","NDMI","NBR / dNBR","NDSI"],
    },
  },
  {
    id: "fairbanks-ak",
    expected: {
      geospatialSignalScore: 57,
      eoObservabilityScore: 65,
      reliefEnergyMPerKm: 5.4,
      hydroSeasonalityRatio: 7.208333,
      terrainExposureIndex: 3.546667,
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
