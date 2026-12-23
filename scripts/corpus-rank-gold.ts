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
      wetterThanAtlasShare: 0.22992700729927007,
      drierThanAtlasShare: 0.7700729927007299,
      coolerSummersThanAtlasShare: 0.8868613138686131,
      hotterSummersThanAtlasShare: 0.11313868613138686,
      milderWintersThanAtlasShare: 0.6094890510948905,
      colderWintersThanAtlasShare: 0.3905109489051095,
      higherElevationThanAtlasShare: 0.28102189781021897,
      lowerElevationThanAtlasShare: 0.718978102189781,
      largerDiurnalThanAtlasShare: 0.29927007299270075,
      higherResilienceShare: 0.9197080291970803,
      higherGrowabilityShare: 0.8211678832116789,
      higherUniquenessShare: 0.9854014598540146,
      gddAboveShare: 0.12043795620437957,
      frostAboveShare: 0.5401459854014599,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9927007299270073,
      drierThanAtlasShare: 0.0072992700729927005,
      coolerSummersThanAtlasShare: 0.948905109489051,
      hotterSummersThanAtlasShare: 0.051094890510948905,
      milderWintersThanAtlasShare: 0.6970802919708029,
      colderWintersThanAtlasShare: 0.29927007299270075,
      higherElevationThanAtlasShare: 0.11313868613138686,
      lowerElevationThanAtlasShare: 0.8722627737226277,
      largerDiurnalThanAtlasShare: 0.04744525547445255,
      higherResilienceShare: 0.9452554744525548,
      higherGrowabilityShare: 0.29927007299270075,
      higherUniquenessShare: 0.8321167883211679,
      gddAboveShare: 0.10218978102189781,
      frostAboveShare: 0.6788321167883211,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.19708029197080293,
      drierThanAtlasShare: 0.8029197080291971,
      coolerSummersThanAtlasShare: 0.11313868613138686,
      hotterSummersThanAtlasShare: 0.8868613138686131,
      milderWintersThanAtlasShare: 0.551094890510949,
      colderWintersThanAtlasShare: 0.4489051094890511,
      higherElevationThanAtlasShare: 0.8102189781021898,
      lowerElevationThanAtlasShare: 0.1897810218978102,
      largerDiurnalThanAtlasShare: 0.8613138686131386,
      higherResilienceShare: 0.38321167883211676,
      higherGrowabilityShare: 0.3722627737226277,
      higherUniquenessShare: 0.9817518248175182,
      gddAboveShare: 0.7116788321167883,
      frostAboveShare: 0.5364963503649635,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.15328467153284672,
      drierThanAtlasShare: 0.8467153284671532,
      coolerSummersThanAtlasShare: 0.8686131386861314,
      hotterSummersThanAtlasShare: 0.13138686131386862,
      milderWintersThanAtlasShare: 0.01824817518248175,
      colderWintersThanAtlasShare: 0.9817518248175182,
      higherElevationThanAtlasShare: 0.34306569343065696,
      lowerElevationThanAtlasShare: 0.656934306569343,
      largerDiurnalThanAtlasShare: 0.5328467153284672,
      higherResilienceShare: 0.1386861313868613,
      higherGrowabilityShare: 0.29927007299270075,
      higherUniquenessShare: 0.9233576642335767,
      gddAboveShare: 0.07664233576642336,
      frostAboveShare: 0.08029197080291971,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.40145985401459855,
      hotterSummersThanAtlasShare: 0.5912408759124088,
      milderWintersThanAtlasShare: 0.9671532846715328,
      colderWintersThanAtlasShare: 0.032846715328467155,
      higherElevationThanAtlasShare: 0.18248175182481752,
      lowerElevationThanAtlasShare: 0.8138686131386861,
      largerDiurnalThanAtlasShare: 0.072992700729927,
      higherResilienceShare: 0.3284671532846715,
      higherGrowabilityShare: 0.9927007299270073,
      higherUniquenessShare: 0.948905109489051,
      gddAboveShare: 0.9197080291970803,
      frostAboveShare: 0.8284671532846716,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.42700729927007297,
      drierThanAtlasShare: 0.572992700729927,
      coolerSummersThanAtlasShare: 0.30656934306569344,
      hotterSummersThanAtlasShare: 0.6934306569343066,
      milderWintersThanAtlasShare: 0.8722627737226277,
      colderWintersThanAtlasShare: 0.12773722627737227,
      higherElevationThanAtlasShare: 0.8357664233576643,
      lowerElevationThanAtlasShare: 0.16423357664233576,
      largerDiurnalThanAtlasShare: 0.7116788321167883,
      higherResilienceShare: 0.7481751824817519,
      higherGrowabilityShare: 0.9014598540145985,
      higherUniquenessShare: 0.7737226277372263,
      gddAboveShare: 0.8686131386861314,
      frostAboveShare: 0.8284671532846716,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.2664233576642336,
      drierThanAtlasShare: 0.7335766423357665,
      coolerSummersThanAtlasShare: 0.8722627737226277,
      hotterSummersThanAtlasShare: 0.12773722627737227,
      milderWintersThanAtlasShare: 0.0948905109489051,
      colderWintersThanAtlasShare: 0.9051094890510949,
      higherElevationThanAtlasShare: 0.791970802919708,
      lowerElevationThanAtlasShare: 0.20802919708029197,
      largerDiurnalThanAtlasShare: 0.7335766423357665,
      higherResilienceShare: 0.3284671532846715,
      higherGrowabilityShare: 0.04744525547445255,
      higherUniquenessShare: 0.656934306569343,
      gddAboveShare: 0.058394160583941604,
      frostAboveShare: 0.032846715328467155,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.21897810218978103,
      drierThanAtlasShare: 0.781021897810219,
      coolerSummersThanAtlasShare: 0.5364963503649635,
      hotterSummersThanAtlasShare: 0.4635036496350365,
      milderWintersThanAtlasShare: 0.31386861313868614,
      colderWintersThanAtlasShare: 0.6861313868613139,
      higherElevationThanAtlasShare: 0.9562043795620438,
      lowerElevationThanAtlasShare: 0.043795620437956206,
      largerDiurnalThanAtlasShare: 0.6788321167883211,
      higherResilienceShare: 0.551094890510949,
      higherGrowabilityShare: 0.3357664233576642,
      higherUniquenessShare: 0.8321167883211679,
      gddAboveShare: 0.3795620437956204,
      frostAboveShare: 0.3759124087591241,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.44525547445255476,
      drierThanAtlasShare: 0.5547445255474452,
      coolerSummersThanAtlasShare: 0.8832116788321168,
      hotterSummersThanAtlasShare: 0.11678832116788321,
      milderWintersThanAtlasShare: 0.7153284671532847,
      colderWintersThanAtlasShare: 0.2846715328467153,
      higherElevationThanAtlasShare: 0.20802919708029197,
      lowerElevationThanAtlasShare: 0.791970802919708,
      largerDiurnalThanAtlasShare: 0.17518248175182483,
      higherResilienceShare: 0.9781021897810219,
      higherGrowabilityShare: 0.9014598540145985,
      higherUniquenessShare: 0.7116788321167883,
      gddAboveShare: 0.16423357664233576,
      frostAboveShare: 0.7664233576642335,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.4781021897810219,
      drierThanAtlasShare: 0.5218978102189781,
      coolerSummersThanAtlasShare: 0.5620437956204379,
      hotterSummersThanAtlasShare: 0.43795620437956206,
      milderWintersThanAtlasShare: 0.4343065693430657,
      colderWintersThanAtlasShare: 0.5656934306569343,
      higherElevationThanAtlasShare: 0.6021897810218978,
      lowerElevationThanAtlasShare: 0.3978102189781022,
      largerDiurnalThanAtlasShare: 0.7518248175182481,
      higherResilienceShare: 0.551094890510949,
      higherGrowabilityShare: 0.6277372262773723,
      higherUniquenessShare: 0.2116788321167883,
      gddAboveShare: 0.30656934306569344,
      frostAboveShare: 0.34306569343065696,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.08394160583941605,
      drierThanAtlasShare: 0.916058394160584,
      coolerSummersThanAtlasShare: 0.021897810218978103,
      hotterSummersThanAtlasShare: 0.9781021897810219,
      milderWintersThanAtlasShare: 0.7408759124087592,
      colderWintersThanAtlasShare: 0.2591240875912409,
      higherElevationThanAtlasShare: 0.656934306569343,
      lowerElevationThanAtlasShare: 0.34306569343065696,
      largerDiurnalThanAtlasShare: 0.7773722627737226,
      higherResilienceShare: 0.17518248175182483,
      higherGrowabilityShare: 0.5072992700729927,
      higherUniquenessShare: 0.291970802919708,
      gddAboveShare: 0.8868613138686131,
      frostAboveShare: 0.7518248175182481,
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
      geospatialSignalScore: 56,
      eoObservabilityScore: 69,
      reliefEnergyMPerKm: 75.1,
      hydroSeasonalityRatio: 9.025316,
      terrainExposureIndex: 2.238679,
      analysisConfidence: "moderate",
      sourceFits: [{"sourceId":"sentinel-2","score":84,"label":"strong"},{"sourceId":"landsat","score":53,"label":"contextual"}],
      spectralSignals: ["Aerosol-aware RGB / turbidity","NDVI / red-edge NDVI","LST anomaly","NDMI"],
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
      geospatialSignalScore: 74,
      eoObservabilityScore: 67,
      reliefEnergyMPerKm: 130.8,
      hydroSeasonalityRatio: 19.12766,
      terrainExposureIndex: 3.318154,
      analysisConfidence: "moderate",
      sourceFits: [{"sourceId":"sentinel-2","score":67,"label":"useful"},{"sourceId":"landsat","score":66,"label":"useful"}],
      spectralSignals: ["NDVI / red-edge NDVI","LST anomaly","NDMI","NBR / dNBR","NDSI"],
    },
  },
  {
    id: "fairbanks-ak",
    expected: {
      geospatialSignalScore: 60,
      eoObservabilityScore: 65,
      reliefEnergyMPerKm: 33.4,
      hydroSeasonalityRatio: 7.208333,
      terrainExposureIndex: 3.461,
      analysisConfidence: "high",
      sourceFits: [{"sourceId":"sentinel-2","score":54,"label":"contextual"},{"sourceId":"landsat","score":76,"label":"useful"}],
      spectralSignals: ["NDVI / red-edge NDVI","LST anomaly","NDMI","NBR / dNBR","NDSI"],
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
