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
      wetterThanAtlasShare: 0.23376623376623376,
      drierThanAtlasShare: 0.7662337662337663,
      coolerSummersThanAtlasShare: 0.8874458874458875,
      hotterSummersThanAtlasShare: 0.11255411255411256,
      milderWintersThanAtlasShare: 0.5974025974025974,
      colderWintersThanAtlasShare: 0.4025974025974026,
      higherElevationThanAtlasShare: 0.2857142857142857,
      lowerElevationThanAtlasShare: 0.7142857142857143,
      largerDiurnalThanAtlasShare: 0.2554112554112554,
      higherResilienceShare: 0.9047619047619048,
      higherGrowabilityShare: 0.8181818181818182,
      higherUniquenessShare: 0.9826839826839827,
      gddAboveShare: 0.12554112554112554,
      frostAboveShare: 0.5367965367965368,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9913419913419913,
      drierThanAtlasShare: 0.008658008658008658,
      coolerSummersThanAtlasShare: 0.9523809523809523,
      hotterSummersThanAtlasShare: 0.047619047619047616,
      milderWintersThanAtlasShare: 0.6883116883116883,
      colderWintersThanAtlasShare: 0.30735930735930733,
      higherElevationThanAtlasShare: 0.1038961038961039,
      lowerElevationThanAtlasShare: 0.8658008658008658,
      largerDiurnalThanAtlasShare: 0.03463203463203463,
      higherResilienceShare: 0.935064935064935,
      higherGrowabilityShare: 0.2597402597402597,
      higherUniquenessShare: 0.8225108225108225,
      gddAboveShare: 0.1038961038961039,
      frostAboveShare: 0.6753246753246753,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.19047619047619047,
      drierThanAtlasShare: 0.8095238095238095,
      coolerSummersThanAtlasShare: 0.12121212121212122,
      hotterSummersThanAtlasShare: 0.8787878787878788,
      milderWintersThanAtlasShare: 0.5411255411255411,
      colderWintersThanAtlasShare: 0.4588744588744589,
      higherElevationThanAtlasShare: 0.7922077922077922,
      lowerElevationThanAtlasShare: 0.20346320346320346,
      largerDiurnalThanAtlasShare: 0.8787878787878788,
      higherResilienceShare: 0.3203463203463203,
      higherGrowabilityShare: 0.341991341991342,
      higherUniquenessShare: 0.9783549783549783,
      gddAboveShare: 0.70995670995671,
      frostAboveShare: 0.5281385281385281,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.1471861471861472,
      drierThanAtlasShare: 0.8528138528138528,
      coolerSummersThanAtlasShare: 0.8744588744588745,
      hotterSummersThanAtlasShare: 0.12554112554112554,
      milderWintersThanAtlasShare: 0.021645021645021644,
      colderWintersThanAtlasShare: 0.9783549783549783,
      higherElevationThanAtlasShare: 0.3463203463203463,
      lowerElevationThanAtlasShare: 0.6536796536796536,
      largerDiurnalThanAtlasShare: 0.5021645021645021,
      higherResilienceShare: 0.12121212121212122,
      higherGrowabilityShare: 0.2597402597402597,
      higherUniquenessShare: 0.9177489177489178,
      gddAboveShare: 0.07792207792207792,
      frostAboveShare: 0.08225108225108226,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.3852813852813853,
      hotterSummersThanAtlasShare: 0.6147186147186147,
      milderWintersThanAtlasShare: 0.974025974025974,
      colderWintersThanAtlasShare: 0.025974025974025976,
      higherElevationThanAtlasShare: 0.1774891774891775,
      lowerElevationThanAtlasShare: 0.8181818181818182,
      largerDiurnalThanAtlasShare: 0.06493506493506493,
      higherResilienceShare: 0.7705627705627706,
      higherGrowabilityShare: 0.9913419913419913,
      higherUniquenessShare: 0.948051948051948,
      gddAboveShare: 0.922077922077922,
      frostAboveShare: 0.8268398268398268,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.45454545454545453,
      drierThanAtlasShare: 0.5454545454545454,
      coolerSummersThanAtlasShare: 0.2943722943722944,
      hotterSummersThanAtlasShare: 0.7056277056277056,
      milderWintersThanAtlasShare: 0.8874458874458875,
      colderWintersThanAtlasShare: 0.11255411255411256,
      higherElevationThanAtlasShare: 0.8268398268398268,
      lowerElevationThanAtlasShare: 0.16883116883116883,
      largerDiurnalThanAtlasShare: 0.7142857142857143,
      higherResilienceShare: 0.7056277056277056,
      higherGrowabilityShare: 0.9004329004329005,
      higherUniquenessShare: 0.7748917748917749,
      gddAboveShare: 0.8744588744588745,
      frostAboveShare: 0.8268398268398268,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.27705627705627706,
      drierThanAtlasShare: 0.7229437229437229,
      coolerSummersThanAtlasShare: 0.8787878787878788,
      hotterSummersThanAtlasShare: 0.12121212121212122,
      milderWintersThanAtlasShare: 0.09956709956709957,
      colderWintersThanAtlasShare: 0.8961038961038961,
      higherElevationThanAtlasShare: 0.7792207792207793,
      lowerElevationThanAtlasShare: 0.22077922077922077,
      largerDiurnalThanAtlasShare: 0.7402597402597403,
      higherResilienceShare: 0.27705627705627706,
      higherGrowabilityShare: 0.047619047619047616,
      higherUniquenessShare: 0.658008658008658,
      gddAboveShare: 0.05627705627705628,
      frostAboveShare: 0.03896103896103896,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.22077922077922077,
      drierThanAtlasShare: 0.7792207792207793,
      coolerSummersThanAtlasShare: 0.5324675324675324,
      hotterSummersThanAtlasShare: 0.4675324675324675,
      milderWintersThanAtlasShare: 0.3246753246753247,
      colderWintersThanAtlasShare: 0.6753246753246753,
      higherElevationThanAtlasShare: 0.9567099567099567,
      lowerElevationThanAtlasShare: 0.04329004329004329,
      largerDiurnalThanAtlasShare: 0.6753246753246753,
      higherResilienceShare: 0.5021645021645021,
      higherGrowabilityShare: 0.2987012987012987,
      higherUniquenessShare: 0.8225108225108225,
      gddAboveShare: 0.3852813852813853,
      frostAboveShare: 0.37662337662337664,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.47186147186147187,
      drierThanAtlasShare: 0.5281385281385281,
      coolerSummersThanAtlasShare: 0.8831168831168831,
      hotterSummersThanAtlasShare: 0.11688311688311688,
      milderWintersThanAtlasShare: 0.70995670995671,
      colderWintersThanAtlasShare: 0.29004329004329005,
      higherElevationThanAtlasShare: 0.21212121212121213,
      lowerElevationThanAtlasShare: 0.7835497835497836,
      largerDiurnalThanAtlasShare: 0.15584415584415584,
      higherResilienceShare: 0.9696969696969697,
      higherGrowabilityShare: 0.9004329004329005,
      higherUniquenessShare: 0.7142857142857143,
      gddAboveShare: 0.1774891774891775,
      frostAboveShare: 0.7489177489177489,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.5151515151515151,
      drierThanAtlasShare: 0.48484848484848486,
      coolerSummersThanAtlasShare: 0.5584415584415584,
      hotterSummersThanAtlasShare: 0.44155844155844154,
      milderWintersThanAtlasShare: 0.4329004329004329,
      colderWintersThanAtlasShare: 0.5670995670995671,
      higherElevationThanAtlasShare: 0.5974025974025974,
      lowerElevationThanAtlasShare: 0.4025974025974026,
      largerDiurnalThanAtlasShare: 0.7619047619047619,
      higherResilienceShare: 0.5021645021645021,
      higherGrowabilityShare: 0.6103896103896104,
      higherUniquenessShare: 0.22077922077922077,
      gddAboveShare: 0.31601731601731603,
      frostAboveShare: 0.33766233766233766,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.07792207792207792,
      drierThanAtlasShare: 0.922077922077922,
      coolerSummersThanAtlasShare: 0.021645021645021644,
      hotterSummersThanAtlasShare: 0.9783549783549783,
      milderWintersThanAtlasShare: 0.7316017316017316,
      colderWintersThanAtlasShare: 0.2683982683982684,
      higherElevationThanAtlasShare: 0.658008658008658,
      lowerElevationThanAtlasShare: 0.341991341991342,
      largerDiurnalThanAtlasShare: 0.7965367965367965,
      higherResilienceShare: 0.14285714285714285,
      higherGrowabilityShare: 0.48917748917748916,
      higherUniquenessShare: 0.30303030303030304,
      gddAboveShare: 0.8874458874458875,
      frostAboveShare: 0.7359307359307359,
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
