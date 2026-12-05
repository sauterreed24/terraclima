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
      wetterThanAtlasShare: 0.2345679012345679,
      drierThanAtlasShare: 0.7654320987654321,
      coolerSummersThanAtlasShare: 0.8930041152263375,
      hotterSummersThanAtlasShare: 0.10699588477366255,
      milderWintersThanAtlasShare: 0.6008230452674898,
      colderWintersThanAtlasShare: 0.3991769547325103,
      higherElevationThanAtlasShare: 0.2880658436213992,
      lowerElevationThanAtlasShare: 0.7119341563786008,
      largerDiurnalThanAtlasShare: 0.2551440329218107,
      higherResilienceShare: 0.9094650205761317,
      higherGrowabilityShare: 0.8189300411522634,
      higherUniquenessShare: 0.9835390946502057,
      gddAboveShare: 0.11934156378600823,
      frostAboveShare: 0.5308641975308642,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9917695473251029,
      drierThanAtlasShare: 0.00823045267489712,
      coolerSummersThanAtlasShare: 0.9547325102880658,
      hotterSummersThanAtlasShare: 0.04526748971193416,
      milderWintersThanAtlasShare: 0.6954732510288066,
      colderWintersThanAtlasShare: 0.3004115226337449,
      higherElevationThanAtlasShare: 0.1111111111111111,
      lowerElevationThanAtlasShare: 0.8600823045267489,
      largerDiurnalThanAtlasShare: 0.03292181069958848,
      higherResilienceShare: 0.9382716049382716,
      higherGrowabilityShare: 0.26337448559670784,
      higherUniquenessShare: 0.8271604938271605,
      gddAboveShare: 0.09876543209876543,
      frostAboveShare: 0.6790123456790124,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.1934156378600823,
      drierThanAtlasShare: 0.8065843621399177,
      coolerSummersThanAtlasShare: 0.12345679012345678,
      hotterSummersThanAtlasShare: 0.8765432098765432,
      milderWintersThanAtlasShare: 0.5390946502057613,
      colderWintersThanAtlasShare: 0.4609053497942387,
      higherElevationThanAtlasShare: 0.7983539094650206,
      lowerElevationThanAtlasShare: 0.19753086419753085,
      largerDiurnalThanAtlasShare: 0.8724279835390947,
      higherResilienceShare: 0.3333333333333333,
      higherGrowabilityShare: 0.345679012345679,
      higherUniquenessShare: 0.9794238683127572,
      gddAboveShare: 0.7078189300411523,
      frostAboveShare: 0.522633744855967,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.1522633744855967,
      drierThanAtlasShare: 0.8477366255144033,
      coolerSummersThanAtlasShare: 0.8806584362139918,
      hotterSummersThanAtlasShare: 0.11934156378600823,
      milderWintersThanAtlasShare: 0.0205761316872428,
      colderWintersThanAtlasShare: 0.9794238683127572,
      higherElevationThanAtlasShare: 0.345679012345679,
      lowerElevationThanAtlasShare: 0.654320987654321,
      largerDiurnalThanAtlasShare: 0.5020576131687243,
      higherResilienceShare: 0.13168724279835392,
      higherGrowabilityShare: 0.26337448559670784,
      higherUniquenessShare: 0.9218106995884774,
      gddAboveShare: 0.07407407407407407,
      frostAboveShare: 0.0823045267489712,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.39094650205761317,
      hotterSummersThanAtlasShare: 0.6090534979423868,
      milderWintersThanAtlasShare: 0.9753086419753086,
      colderWintersThanAtlasShare: 0.024691358024691357,
      higherElevationThanAtlasShare: 0.18106995884773663,
      lowerElevationThanAtlasShare: 0.8148148148148148,
      largerDiurnalThanAtlasShare: 0.06584362139917696,
      higherResilienceShare: 0.7777777777777778,
      higherGrowabilityShare: 0.9917695473251029,
      higherUniquenessShare: 0.9506172839506173,
      gddAboveShare: 0.9218106995884774,
      frostAboveShare: 0.8271604938271605,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.4444444444444444,
      drierThanAtlasShare: 0.5555555555555556,
      coolerSummersThanAtlasShare: 0.3045267489711934,
      hotterSummersThanAtlasShare: 0.6954732510288066,
      milderWintersThanAtlasShare: 0.8888888888888888,
      colderWintersThanAtlasShare: 0.1111111111111111,
      higherElevationThanAtlasShare: 0.831275720164609,
      lowerElevationThanAtlasShare: 0.1646090534979424,
      largerDiurnalThanAtlasShare: 0.7160493827160493,
      higherResilienceShare: 0.7160493827160493,
      higherGrowabilityShare: 0.9012345679012346,
      higherUniquenessShare: 0.7736625514403292,
      gddAboveShare: 0.8765432098765432,
      frostAboveShare: 0.8271604938271605,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.2757201646090535,
      drierThanAtlasShare: 0.7242798353909465,
      coolerSummersThanAtlasShare: 0.8847736625514403,
      hotterSummersThanAtlasShare: 0.11522633744855967,
      milderWintersThanAtlasShare: 0.102880658436214,
      colderWintersThanAtlasShare: 0.8930041152263375,
      higherElevationThanAtlasShare: 0.7860082304526749,
      lowerElevationThanAtlasShare: 0.2139917695473251,
      largerDiurnalThanAtlasShare: 0.7407407407407407,
      higherResilienceShare: 0.29218106995884774,
      higherGrowabilityShare: 0.04526748971193416,
      higherUniquenessShare: 0.6625514403292181,
      gddAboveShare: 0.053497942386831275,
      frostAboveShare: 0.037037037037037035,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.2222222222222222,
      drierThanAtlasShare: 0.7777777777777778,
      coolerSummersThanAtlasShare: 0.5349794238683128,
      hotterSummersThanAtlasShare: 0.46502057613168724,
      milderWintersThanAtlasShare: 0.32098765432098764,
      colderWintersThanAtlasShare: 0.6790123456790124,
      higherElevationThanAtlasShare: 0.9547325102880658,
      lowerElevationThanAtlasShare: 0.04526748971193416,
      largerDiurnalThanAtlasShare: 0.6790123456790124,
      higherResilienceShare: 0.5102880658436214,
      higherGrowabilityShare: 0.3045267489711934,
      higherUniquenessShare: 0.8271604938271605,
      gddAboveShare: 0.38271604938271603,
      frostAboveShare: 0.37448559670781895,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.4609053497942387,
      drierThanAtlasShare: 0.5390946502057613,
      coolerSummersThanAtlasShare: 0.8888888888888888,
      hotterSummersThanAtlasShare: 0.1111111111111111,
      milderWintersThanAtlasShare: 0.7160493827160493,
      colderWintersThanAtlasShare: 0.2839506172839506,
      higherElevationThanAtlasShare: 0.2139917695473251,
      lowerElevationThanAtlasShare: 0.7818930041152263,
      largerDiurnalThanAtlasShare: 0.15637860082304528,
      higherResilienceShare: 0.9711934156378601,
      higherGrowabilityShare: 0.9012345679012346,
      higherUniquenessShare: 0.7160493827160493,
      gddAboveShare: 0.16872427983539096,
      frostAboveShare: 0.7530864197530864,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.5020576131687243,
      drierThanAtlasShare: 0.49794238683127573,
      coolerSummersThanAtlasShare: 0.5637860082304527,
      hotterSummersThanAtlasShare: 0.43621399176954734,
      milderWintersThanAtlasShare: 0.4279835390946502,
      colderWintersThanAtlasShare: 0.5720164609053497,
      higherElevationThanAtlasShare: 0.6008230452674898,
      lowerElevationThanAtlasShare: 0.3991769547325103,
      largerDiurnalThanAtlasShare: 0.7613168724279835,
      higherResilienceShare: 0.5102880658436214,
      higherGrowabilityShare: 0.6172839506172839,
      higherUniquenessShare: 0.22633744855967078,
      gddAboveShare: 0.31275720164609055,
      frostAboveShare: 0.3374485596707819,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.08641975308641975,
      drierThanAtlasShare: 0.9135802469135802,
      coolerSummersThanAtlasShare: 0.0205761316872428,
      hotterSummersThanAtlasShare: 0.9794238683127572,
      milderWintersThanAtlasShare: 0.7366255144032922,
      colderWintersThanAtlasShare: 0.26337448559670784,
      higherElevationThanAtlasShare: 0.6625514403292181,
      lowerElevationThanAtlasShare: 0.3374485596707819,
      largerDiurnalThanAtlasShare: 0.7942386831275721,
      higherResilienceShare: 0.15637860082304528,
      higherGrowabilityShare: 0.4897119341563786,
      higherUniquenessShare: 0.31275720164609055,
      gddAboveShare: 0.8888888888888888,
      frostAboveShare: 0.7407407407407407,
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
