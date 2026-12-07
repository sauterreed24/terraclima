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
      wetterThanAtlasShare: 0.23694779116465864,
      drierThanAtlasShare: 0.7630522088353414,
      coolerSummersThanAtlasShare: 0.8955823293172691,
      hotterSummersThanAtlasShare: 0.10441767068273092,
      milderWintersThanAtlasShare: 0.5983935742971888,
      colderWintersThanAtlasShare: 0.40160642570281124,
      higherElevationThanAtlasShare: 0.2931726907630522,
      lowerElevationThanAtlasShare: 0.7068273092369478,
      largerDiurnalThanAtlasShare: 0.26104417670682734,
      higherResilienceShare: 0.9116465863453815,
      higherGrowabilityShare: 0.8152610441767069,
      higherUniquenessShare: 0.9839357429718876,
      gddAboveShare: 0.11646586345381527,
      frostAboveShare: 0.5301204819277109,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9919678714859438,
      drierThanAtlasShare: 0.008032128514056224,
      coolerSummersThanAtlasShare: 0.9558232931726908,
      hotterSummersThanAtlasShare: 0.04417670682730924,
      milderWintersThanAtlasShare: 0.6947791164658634,
      colderWintersThanAtlasShare: 0.30120481927710846,
      higherElevationThanAtlasShare: 0.11646586345381527,
      lowerElevationThanAtlasShare: 0.8554216867469879,
      largerDiurnalThanAtlasShare: 0.040160642570281124,
      higherResilienceShare: 0.9397590361445783,
      higherGrowabilityShare: 0.26907630522088355,
      higherUniquenessShare: 0.8313253012048193,
      gddAboveShare: 0.0963855421686747,
      frostAboveShare: 0.678714859437751,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.1927710843373494,
      drierThanAtlasShare: 0.8072289156626506,
      coolerSummersThanAtlasShare: 0.12048192771084337,
      hotterSummersThanAtlasShare: 0.8795180722891566,
      milderWintersThanAtlasShare: 0.5381526104417671,
      colderWintersThanAtlasShare: 0.46184738955823296,
      higherElevationThanAtlasShare: 0.8032128514056225,
      lowerElevationThanAtlasShare: 0.1927710843373494,
      largerDiurnalThanAtlasShare: 0.8714859437751004,
      higherResilienceShare: 0.3453815261044177,
      higherGrowabilityShare: 0.3493975903614458,
      higherUniquenessShare: 0.9799196787148594,
      gddAboveShare: 0.7068273092369478,
      frostAboveShare: 0.5220883534136547,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.14859437751004015,
      drierThanAtlasShare: 0.8514056224899599,
      coolerSummersThanAtlasShare: 0.8835341365461847,
      hotterSummersThanAtlasShare: 0.11646586345381527,
      milderWintersThanAtlasShare: 0.020080321285140562,
      colderWintersThanAtlasShare: 0.9799196787148594,
      higherElevationThanAtlasShare: 0.3493975903614458,
      lowerElevationThanAtlasShare: 0.6506024096385542,
      largerDiurnalThanAtlasShare: 0.5060240963855421,
      higherResilienceShare: 0.13253012048192772,
      higherGrowabilityShare: 0.26907630522088355,
      higherUniquenessShare: 0.9236947791164659,
      gddAboveShare: 0.07228915662650602,
      frostAboveShare: 0.08032128514056225,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.39357429718875503,
      hotterSummersThanAtlasShare: 0.606425702811245,
      milderWintersThanAtlasShare: 0.9718875502008032,
      colderWintersThanAtlasShare: 0.028112449799196786,
      higherElevationThanAtlasShare: 0.18875502008032127,
      lowerElevationThanAtlasShare: 0.8072289156626506,
      largerDiurnalThanAtlasShare: 0.07228915662650602,
      higherResilienceShare: 0.7831325301204819,
      higherGrowabilityShare: 0.9919678714859438,
      higherUniquenessShare: 0.9518072289156626,
      gddAboveShare: 0.9196787148594378,
      frostAboveShare: 0.8273092369477911,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.44176706827309237,
      drierThanAtlasShare: 0.5582329317269076,
      coolerSummersThanAtlasShare: 0.30522088353413657,
      hotterSummersThanAtlasShare: 0.6947791164658634,
      milderWintersThanAtlasShare: 0.8835341365461847,
      colderWintersThanAtlasShare: 0.11646586345381527,
      higherElevationThanAtlasShare: 0.8353413654618473,
      lowerElevationThanAtlasShare: 0.1606425702811245,
      largerDiurnalThanAtlasShare: 0.714859437751004,
      higherResilienceShare: 0.7228915662650602,
      higherGrowabilityShare: 0.8955823293172691,
      higherUniquenessShare: 0.7791164658634538,
      gddAboveShare: 0.8714859437751004,
      frostAboveShare: 0.8273092369477911,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.27710843373493976,
      drierThanAtlasShare: 0.7228915662650602,
      coolerSummersThanAtlasShare: 0.8875502008032129,
      hotterSummersThanAtlasShare: 0.11244979919678715,
      milderWintersThanAtlasShare: 0.10040160642570281,
      colderWintersThanAtlasShare: 0.8955823293172691,
      higherElevationThanAtlasShare: 0.7911646586345381,
      lowerElevationThanAtlasShare: 0.20883534136546184,
      largerDiurnalThanAtlasShare: 0.7389558232931727,
      higherResilienceShare: 0.2971887550200803,
      higherGrowabilityShare: 0.04417670682730924,
      higherUniquenessShare: 0.6666666666666666,
      gddAboveShare: 0.05220883534136546,
      frostAboveShare: 0.03614457831325301,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.2248995983935743,
      drierThanAtlasShare: 0.7751004016064257,
      coolerSummersThanAtlasShare: 0.5381526104417671,
      hotterSummersThanAtlasShare: 0.46184738955823296,
      milderWintersThanAtlasShare: 0.3253012048192771,
      colderWintersThanAtlasShare: 0.6746987951807228,
      higherElevationThanAtlasShare: 0.9558232931726908,
      lowerElevationThanAtlasShare: 0.04417670682730924,
      largerDiurnalThanAtlasShare: 0.678714859437751,
      higherResilienceShare: 0.5220883534136547,
      higherGrowabilityShare: 0.3092369477911647,
      higherUniquenessShare: 0.8313253012048193,
      gddAboveShare: 0.3855421686746988,
      frostAboveShare: 0.37751004016064255,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.4578313253012048,
      drierThanAtlasShare: 0.5421686746987951,
      coolerSummersThanAtlasShare: 0.891566265060241,
      hotterSummersThanAtlasShare: 0.10843373493975904,
      milderWintersThanAtlasShare: 0.714859437751004,
      colderWintersThanAtlasShare: 0.285140562248996,
      higherElevationThanAtlasShare: 0.22088353413654618,
      lowerElevationThanAtlasShare: 0.7751004016064257,
      largerDiurnalThanAtlasShare: 0.1646586345381526,
      higherResilienceShare: 0.9718875502008032,
      higherGrowabilityShare: 0.8955823293172691,
      higherUniquenessShare: 0.7188755020080321,
      gddAboveShare: 0.1646586345381526,
      frostAboveShare: 0.751004016064257,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.4979919678714859,
      drierThanAtlasShare: 0.5020080321285141,
      coolerSummersThanAtlasShare: 0.5662650602409639,
      hotterSummersThanAtlasShare: 0.43373493975903615,
      milderWintersThanAtlasShare: 0.42971887550200805,
      colderWintersThanAtlasShare: 0.570281124497992,
      higherElevationThanAtlasShare: 0.606425702811245,
      lowerElevationThanAtlasShare: 0.39357429718875503,
      largerDiurnalThanAtlasShare: 0.7590361445783133,
      higherResilienceShare: 0.5220883534136547,
      higherGrowabilityShare: 0.6184738955823293,
      higherUniquenessShare: 0.2248995983935743,
      gddAboveShare: 0.3132530120481928,
      frostAboveShare: 0.3413654618473896,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.08433734939759036,
      drierThanAtlasShare: 0.9156626506024096,
      coolerSummersThanAtlasShare: 0.020080321285140562,
      hotterSummersThanAtlasShare: 0.9799196787148594,
      milderWintersThanAtlasShare: 0.7349397590361446,
      colderWintersThanAtlasShare: 0.26506024096385544,
      higherElevationThanAtlasShare: 0.6706827309236948,
      lowerElevationThanAtlasShare: 0.3293172690763052,
      largerDiurnalThanAtlasShare: 0.7911646586345381,
      higherResilienceShare: 0.1646586345381526,
      higherGrowabilityShare: 0.4939759036144578,
      higherUniquenessShare: 0.3132530120481928,
      gddAboveShare: 0.8875502008032129,
      frostAboveShare: 0.7389558232931727,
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
