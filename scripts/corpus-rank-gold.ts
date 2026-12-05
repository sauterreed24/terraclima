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
      wetterThanAtlasShare: 0.23628691983122363,
      drierThanAtlasShare: 0.7637130801687764,
      coolerSummersThanAtlasShare: 0.890295358649789,
      hotterSummersThanAtlasShare: 0.10970464135021098,
      milderWintersThanAtlasShare: 0.5949367088607594,
      colderWintersThanAtlasShare: 0.4050632911392405,
      higherElevationThanAtlasShare: 0.28270042194092826,
      lowerElevationThanAtlasShare: 0.7172995780590717,
      largerDiurnalThanAtlasShare: 0.2489451476793249,
      higherResilienceShare: 0.9071729957805907,
      higherGrowabilityShare: 0.8185654008438819,
      higherUniquenessShare: 0.9831223628691983,
      gddAboveShare: 0.12236286919831224,
      frostAboveShare: 0.5358649789029536,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9915611814345991,
      drierThanAtlasShare: 0.008438818565400843,
      coolerSummersThanAtlasShare: 0.9535864978902954,
      hotterSummersThanAtlasShare: 0.046413502109704644,
      milderWintersThanAtlasShare: 0.6919831223628692,
      colderWintersThanAtlasShare: 0.3037974683544304,
      higherElevationThanAtlasShare: 0.10126582278481013,
      lowerElevationThanAtlasShare: 0.869198312236287,
      largerDiurnalThanAtlasShare: 0.03375527426160337,
      higherResilienceShare: 0.9367088607594937,
      higherGrowabilityShare: 0.2616033755274262,
      higherUniquenessShare: 0.8227848101265823,
      gddAboveShare: 0.10126582278481013,
      frostAboveShare: 0.6751054852320675,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.1940928270042194,
      drierThanAtlasShare: 0.8059071729957806,
      coolerSummersThanAtlasShare: 0.12236286919831224,
      hotterSummersThanAtlasShare: 0.8776371308016878,
      milderWintersThanAtlasShare: 0.540084388185654,
      colderWintersThanAtlasShare: 0.459915611814346,
      higherElevationThanAtlasShare: 0.7974683544303798,
      lowerElevationThanAtlasShare: 0.19831223628691982,
      largerDiurnalThanAtlasShare: 0.8734177215189873,
      higherResilienceShare: 0.32489451476793246,
      higherGrowabilityShare: 0.3459915611814346,
      higherUniquenessShare: 0.9789029535864979,
      gddAboveShare: 0.7088607594936709,
      frostAboveShare: 0.5274261603375527,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.1518987341772152,
      drierThanAtlasShare: 0.8481012658227848,
      coolerSummersThanAtlasShare: 0.8776371308016878,
      hotterSummersThanAtlasShare: 0.12236286919831224,
      milderWintersThanAtlasShare: 0.02109704641350211,
      colderWintersThanAtlasShare: 0.9789029535864979,
      higherElevationThanAtlasShare: 0.34177215189873417,
      lowerElevationThanAtlasShare: 0.6582278481012658,
      largerDiurnalThanAtlasShare: 0.4978902953586498,
      higherResilienceShare: 0.12658227848101267,
      higherGrowabilityShare: 0.2616033755274262,
      higherUniquenessShare: 0.919831223628692,
      gddAboveShare: 0.0759493670886076,
      frostAboveShare: 0.08438818565400844,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.38396624472573837,
      hotterSummersThanAtlasShare: 0.6160337552742616,
      milderWintersThanAtlasShare: 0.9746835443037974,
      colderWintersThanAtlasShare: 0.02531645569620253,
      higherElevationThanAtlasShare: 0.1729957805907173,
      lowerElevationThanAtlasShare: 0.8227848101265823,
      largerDiurnalThanAtlasShare: 0.06329113924050633,
      higherResilienceShare: 0.7721518987341772,
      higherGrowabilityShare: 0.9915611814345991,
      higherUniquenessShare: 0.9493670886075949,
      gddAboveShare: 0.9240506329113924,
      frostAboveShare: 0.8270042194092827,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.45147679324894513,
      drierThanAtlasShare: 0.5485232067510548,
      coolerSummersThanAtlasShare: 0.29535864978902954,
      hotterSummersThanAtlasShare: 0.7046413502109705,
      milderWintersThanAtlasShare: 0.890295358649789,
      colderWintersThanAtlasShare: 0.10970464135021098,
      higherElevationThanAtlasShare: 0.8312236286919831,
      lowerElevationThanAtlasShare: 0.16455696202531644,
      largerDiurnalThanAtlasShare: 0.7130801687763713,
      higherResilienceShare: 0.7088607594936709,
      higherGrowabilityShare: 0.9029535864978903,
      higherUniquenessShare: 0.7721518987341772,
      gddAboveShare: 0.8776371308016878,
      frostAboveShare: 0.8270042194092827,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.27848101265822783,
      drierThanAtlasShare: 0.7215189873417721,
      coolerSummersThanAtlasShare: 0.8818565400843882,
      hotterSummersThanAtlasShare: 0.11814345991561181,
      milderWintersThanAtlasShare: 0.10126582278481013,
      colderWintersThanAtlasShare: 0.8945147679324894,
      higherElevationThanAtlasShare: 0.7848101265822784,
      lowerElevationThanAtlasShare: 0.21518987341772153,
      largerDiurnalThanAtlasShare: 0.7383966244725738,
      higherResilienceShare: 0.28270042194092826,
      higherGrowabilityShare: 0.046413502109704644,
      higherUniquenessShare: 0.6582278481012658,
      gddAboveShare: 0.05485232067510549,
      frostAboveShare: 0.0379746835443038,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.22362869198312235,
      drierThanAtlasShare: 0.7763713080168776,
      coolerSummersThanAtlasShare: 0.5316455696202531,
      hotterSummersThanAtlasShare: 0.46835443037974683,
      milderWintersThanAtlasShare: 0.32489451476793246,
      colderWintersThanAtlasShare: 0.6751054852320675,
      higherElevationThanAtlasShare: 0.9578059071729957,
      lowerElevationThanAtlasShare: 0.04219409282700422,
      largerDiurnalThanAtlasShare: 0.6751054852320675,
      higherResilienceShare: 0.5063291139240507,
      higherGrowabilityShare: 0.3037974683544304,
      higherUniquenessShare: 0.8227848101265823,
      gddAboveShare: 0.3881856540084388,
      frostAboveShare: 0.379746835443038,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.46835443037974683,
      drierThanAtlasShare: 0.5316455696202531,
      coolerSummersThanAtlasShare: 0.8860759493670886,
      hotterSummersThanAtlasShare: 0.11392405063291139,
      milderWintersThanAtlasShare: 0.7130801687763713,
      colderWintersThanAtlasShare: 0.2869198312236287,
      higherElevationThanAtlasShare: 0.20675105485232068,
      lowerElevationThanAtlasShare: 0.7890295358649789,
      largerDiurnalThanAtlasShare: 0.1518987341772152,
      higherResilienceShare: 0.9704641350210971,
      higherGrowabilityShare: 0.9029535864978903,
      higherUniquenessShare: 0.7130801687763713,
      gddAboveShare: 0.1729957805907173,
      frostAboveShare: 0.7510548523206751,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.510548523206751,
      drierThanAtlasShare: 0.48945147679324896,
      coolerSummersThanAtlasShare: 0.5569620253164557,
      hotterSummersThanAtlasShare: 0.4430379746835443,
      milderWintersThanAtlasShare: 0.4345991561181435,
      colderWintersThanAtlasShare: 0.5654008438818565,
      higherElevationThanAtlasShare: 0.5949367088607594,
      lowerElevationThanAtlasShare: 0.4050632911392405,
      largerDiurnalThanAtlasShare: 0.759493670886076,
      higherResilienceShare: 0.5063291139240507,
      higherGrowabilityShare: 0.6160337552742616,
      higherUniquenessShare: 0.21940928270042195,
      gddAboveShare: 0.31645569620253167,
      frostAboveShare: 0.34177215189873417,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.08438818565400844,
      drierThanAtlasShare: 0.9156118143459916,
      coolerSummersThanAtlasShare: 0.02109704641350211,
      hotterSummersThanAtlasShare: 0.9789029535864979,
      milderWintersThanAtlasShare: 0.7341772151898734,
      colderWintersThanAtlasShare: 0.26582278481012656,
      higherElevationThanAtlasShare: 0.6582278481012658,
      lowerElevationThanAtlasShare: 0.34177215189873417,
      largerDiurnalThanAtlasShare: 0.7932489451476793,
      higherResilienceShare: 0.14767932489451477,
      higherGrowabilityShare: 0.4936708860759494,
      higherUniquenessShare: 0.3037974683544304,
      gddAboveShare: 0.890295358649789,
      frostAboveShare: 0.7383966244725738,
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
