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
      wetterThanAtlasShare: 0.23684210526315788,
      drierThanAtlasShare: 0.7631578947368421,
      coolerSummersThanAtlasShare: 0.8909774436090225,
      hotterSummersThanAtlasShare: 0.10902255639097744,
      milderWintersThanAtlasShare: 0.6015037593984962,
      colderWintersThanAtlasShare: 0.39849624060150374,
      higherElevationThanAtlasShare: 0.2894736842105263,
      lowerElevationThanAtlasShare: 0.7105263157894737,
      largerDiurnalThanAtlasShare: 0.2669172932330827,
      higherResilienceShare: 0.9172932330827067,
      higherGrowabilityShare: 0.8120300751879699,
      higherUniquenessShare: 0.9849624060150376,
      gddAboveShare: 0.12406015037593984,
      frostAboveShare: 0.5413533834586466,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9924812030075187,
      drierThanAtlasShare: 0.007518796992481203,
      coolerSummersThanAtlasShare: 0.9473684210526315,
      hotterSummersThanAtlasShare: 0.05263157894736842,
      milderWintersThanAtlasShare: 0.6954887218045113,
      colderWintersThanAtlasShare: 0.3007518796992481,
      higherElevationThanAtlasShare: 0.11654135338345864,
      lowerElevationThanAtlasShare: 0.8533834586466166,
      largerDiurnalThanAtlasShare: 0.045112781954887216,
      higherResilienceShare: 0.943609022556391,
      higherGrowabilityShare: 0.2932330827067669,
      higherUniquenessShare: 0.8270676691729323,
      gddAboveShare: 0.10526315789473684,
      frostAboveShare: 0.6804511278195489,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.19548872180451127,
      drierThanAtlasShare: 0.8045112781954887,
      coolerSummersThanAtlasShare: 0.12030075187969924,
      hotterSummersThanAtlasShare: 0.8796992481203008,
      milderWintersThanAtlasShare: 0.5413533834586466,
      colderWintersThanAtlasShare: 0.45864661654135336,
      higherElevationThanAtlasShare: 0.8007518796992481,
      lowerElevationThanAtlasShare: 0.19548872180451127,
      largerDiurnalThanAtlasShare: 0.8609022556390977,
      higherResilienceShare: 0.37593984962406013,
      higherGrowabilityShare: 0.3684210526315789,
      higherUniquenessShare: 0.981203007518797,
      gddAboveShare: 0.706766917293233,
      frostAboveShare: 0.5338345864661654,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.15413533834586465,
      drierThanAtlasShare: 0.8458646616541353,
      coolerSummersThanAtlasShare: 0.8759398496240601,
      hotterSummersThanAtlasShare: 0.12406015037593984,
      milderWintersThanAtlasShare: 0.018796992481203006,
      colderWintersThanAtlasShare: 0.981203007518797,
      higherElevationThanAtlasShare: 0.34210526315789475,
      lowerElevationThanAtlasShare: 0.6578947368421053,
      largerDiurnalThanAtlasShare: 0.5037593984962406,
      higherResilienceShare: 0.13909774436090225,
      higherGrowabilityShare: 0.2932330827067669,
      higherUniquenessShare: 0.9210526315789473,
      gddAboveShare: 0.07894736842105263,
      frostAboveShare: 0.08270676691729323,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.40601503759398494,
      hotterSummersThanAtlasShare: 0.5939849624060151,
      milderWintersThanAtlasShare: 0.9699248120300752,
      colderWintersThanAtlasShare: 0.03007518796992481,
      higherElevationThanAtlasShare: 0.18796992481203006,
      lowerElevationThanAtlasShare: 0.8082706766917294,
      largerDiurnalThanAtlasShare: 0.07518796992481203,
      higherResilienceShare: 0.7969924812030075,
      higherGrowabilityShare: 0.9924812030075187,
      higherUniquenessShare: 0.9473684210526315,
      gddAboveShare: 0.9210526315789473,
      frostAboveShare: 0.8308270676691729,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.44360902255639095,
      drierThanAtlasShare: 0.556390977443609,
      coolerSummersThanAtlasShare: 0.31203007518796994,
      hotterSummersThanAtlasShare: 0.6879699248120301,
      milderWintersThanAtlasShare: 0.8834586466165414,
      colderWintersThanAtlasShare: 0.11654135338345864,
      higherElevationThanAtlasShare: 0.8308270676691729,
      lowerElevationThanAtlasShare: 0.16541353383458646,
      largerDiurnalThanAtlasShare: 0.7030075187969925,
      higherResilienceShare: 0.7368421052631579,
      higherGrowabilityShare: 0.8947368421052632,
      higherUniquenessShare: 0.7744360902255639,
      gddAboveShare: 0.8759398496240601,
      frostAboveShare: 0.8308270676691729,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.2781954887218045,
      drierThanAtlasShare: 0.7218045112781954,
      coolerSummersThanAtlasShare: 0.8796992481203008,
      hotterSummersThanAtlasShare: 0.12030075187969924,
      milderWintersThanAtlasShare: 0.09398496240601503,
      colderWintersThanAtlasShare: 0.9022556390977443,
      higherElevationThanAtlasShare: 0.7857142857142857,
      lowerElevationThanAtlasShare: 0.21428571428571427,
      largerDiurnalThanAtlasShare: 0.7255639097744361,
      higherResilienceShare: 0.32706766917293234,
      higherGrowabilityShare: 0.04887218045112782,
      higherUniquenessShare: 0.650375939849624,
      gddAboveShare: 0.06015037593984962,
      frostAboveShare: 0.03383458646616541,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.22556390977443608,
      drierThanAtlasShare: 0.7744360902255639,
      coolerSummersThanAtlasShare: 0.5413533834586466,
      hotterSummersThanAtlasShare: 0.45864661654135336,
      milderWintersThanAtlasShare: 0.3157894736842105,
      colderWintersThanAtlasShare: 0.6842105263157895,
      higherElevationThanAtlasShare: 0.9548872180451128,
      lowerElevationThanAtlasShare: 0.045112781954887216,
      largerDiurnalThanAtlasShare: 0.6691729323308271,
      higherResilienceShare: 0.5451127819548872,
      higherGrowabilityShare: 0.3308270676691729,
      higherUniquenessShare: 0.8270676691729323,
      gddAboveShare: 0.37969924812030076,
      frostAboveShare: 0.37593984962406013,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.45864661654135336,
      drierThanAtlasShare: 0.5413533834586466,
      coolerSummersThanAtlasShare: 0.8872180451127819,
      hotterSummersThanAtlasShare: 0.11278195488721804,
      milderWintersThanAtlasShare: 0.7142857142857143,
      colderWintersThanAtlasShare: 0.2857142857142857,
      higherElevationThanAtlasShare: 0.21804511278195488,
      lowerElevationThanAtlasShare: 0.7781954887218046,
      largerDiurnalThanAtlasShare: 0.16917293233082706,
      higherResilienceShare: 0.9736842105263158,
      higherGrowabilityShare: 0.8947368421052632,
      higherUniquenessShare: 0.706766917293233,
      gddAboveShare: 0.16917293233082706,
      frostAboveShare: 0.7556390977443609,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.5,
      drierThanAtlasShare: 0.5,
      coolerSummersThanAtlasShare: 0.5676691729323309,
      hotterSummersThanAtlasShare: 0.4323308270676692,
      milderWintersThanAtlasShare: 0.42857142857142855,
      colderWintersThanAtlasShare: 0.5714285714285714,
      higherElevationThanAtlasShare: 0.5902255639097744,
      lowerElevationThanAtlasShare: 0.40977443609022557,
      largerDiurnalThanAtlasShare: 0.7443609022556391,
      higherResilienceShare: 0.5451127819548872,
      higherGrowabilityShare: 0.6203007518796992,
      higherUniquenessShare: 0.21428571428571427,
      gddAboveShare: 0.31203007518796994,
      frostAboveShare: 0.34210526315789475,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.08270676691729323,
      drierThanAtlasShare: 0.9172932330827067,
      coolerSummersThanAtlasShare: 0.022556390977443608,
      hotterSummersThanAtlasShare: 0.9774436090225563,
      milderWintersThanAtlasShare: 0.7406015037593985,
      colderWintersThanAtlasShare: 0.2593984962406015,
      higherElevationThanAtlasShare: 0.6541353383458647,
      lowerElevationThanAtlasShare: 0.3458646616541353,
      largerDiurnalThanAtlasShare: 0.7744360902255639,
      higherResilienceShare: 0.17293233082706766,
      higherGrowabilityShare: 0.5037593984962406,
      higherUniquenessShare: 0.29699248120300753,
      gddAboveShare: 0.8909774436090225,
      frostAboveShare: 0.7443609022556391,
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
