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
      wetterThanAtlasShare: 0.23371647509578544,
      drierThanAtlasShare: 0.7662835249042146,
      coolerSummersThanAtlasShare: 0.89272030651341,
      hotterSummersThanAtlasShare: 0.10727969348659004,
      milderWintersThanAtlasShare: 0.6015325670498084,
      colderWintersThanAtlasShare: 0.39846743295019155,
      higherElevationThanAtlasShare: 0.2950191570881226,
      lowerElevationThanAtlasShare: 0.7049808429118773,
      largerDiurnalThanAtlasShare: 0.26436781609195403,
      higherResilienceShare: 0.9157088122605364,
      higherGrowabilityShare: 0.8160919540229885,
      higherUniquenessShare: 0.9846743295019157,
      gddAboveShare: 0.12260536398467432,
      frostAboveShare: 0.5402298850574713,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9923371647509579,
      drierThanAtlasShare: 0.007662835249042145,
      coolerSummersThanAtlasShare: 0.9501915708812261,
      hotterSummersThanAtlasShare: 0.04980842911877394,
      milderWintersThanAtlasShare: 0.6973180076628352,
      colderWintersThanAtlasShare: 0.2988505747126437,
      higherElevationThanAtlasShare: 0.11877394636015326,
      lowerElevationThanAtlasShare: 0.8505747126436781,
      largerDiurnalThanAtlasShare: 0.04597701149425287,
      higherResilienceShare: 0.9425287356321839,
      higherGrowabilityShare: 0.28735632183908044,
      higherUniquenessShare: 0.8314176245210728,
      gddAboveShare: 0.10344827586206896,
      frostAboveShare: 0.6819923371647509,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.19157088122605365,
      drierThanAtlasShare: 0.8084291187739464,
      coolerSummersThanAtlasShare: 0.11877394636015326,
      hotterSummersThanAtlasShare: 0.8812260536398467,
      milderWintersThanAtlasShare: 0.5440613026819924,
      colderWintersThanAtlasShare: 0.4559386973180077,
      higherElevationThanAtlasShare: 0.8007662835249042,
      lowerElevationThanAtlasShare: 0.19540229885057472,
      largerDiurnalThanAtlasShare: 0.8620689655172413,
      higherResilienceShare: 0.367816091954023,
      higherGrowabilityShare: 0.36398467432950193,
      higherUniquenessShare: 0.9808429118773946,
      gddAboveShare: 0.7088122605363985,
      frostAboveShare: 0.5325670498084292,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.14942528735632185,
      drierThanAtlasShare: 0.8505747126436781,
      coolerSummersThanAtlasShare: 0.8773946360153256,
      hotterSummersThanAtlasShare: 0.12260536398467432,
      milderWintersThanAtlasShare: 0.019157088122605363,
      colderWintersThanAtlasShare: 0.9808429118773946,
      higherElevationThanAtlasShare: 0.3486590038314176,
      lowerElevationThanAtlasShare: 0.6513409961685823,
      largerDiurnalThanAtlasShare: 0.5019157088122606,
      higherResilienceShare: 0.13793103448275862,
      higherGrowabilityShare: 0.28735632183908044,
      higherUniquenessShare: 0.9272030651340997,
      gddAboveShare: 0.07662835249042145,
      frostAboveShare: 0.08045977011494253,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.4061302681992337,
      hotterSummersThanAtlasShare: 0.5938697318007663,
      milderWintersThanAtlasShare: 0.9693486590038314,
      colderWintersThanAtlasShare: 0.03065134099616858,
      higherElevationThanAtlasShare: 0.19157088122605365,
      lowerElevationThanAtlasShare: 0.8045977011494253,
      largerDiurnalThanAtlasShare: 0.07662835249042145,
      higherResilienceShare: 0.7931034482758621,
      higherGrowabilityShare: 0.9923371647509579,
      higherUniquenessShare: 0.9540229885057471,
      gddAboveShare: 0.9195402298850575,
      frostAboveShare: 0.8314176245210728,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.4444444444444444,
      drierThanAtlasShare: 0.5555555555555556,
      coolerSummersThanAtlasShare: 0.3103448275862069,
      hotterSummersThanAtlasShare: 0.6896551724137931,
      milderWintersThanAtlasShare: 0.8850574712643678,
      colderWintersThanAtlasShare: 0.11494252873563218,
      higherElevationThanAtlasShare: 0.8314176245210728,
      lowerElevationThanAtlasShare: 0.16475095785440613,
      largerDiurnalThanAtlasShare: 0.7049808429118773,
      higherResilienceShare: 0.735632183908046,
      higherGrowabilityShare: 0.89272030651341,
      higherUniquenessShare: 0.7777777777777778,
      gddAboveShare: 0.8735632183908046,
      frostAboveShare: 0.8314176245210728,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.27586206896551724,
      drierThanAtlasShare: 0.7241379310344828,
      coolerSummersThanAtlasShare: 0.8812260536398467,
      hotterSummersThanAtlasShare: 0.11877394636015326,
      milderWintersThanAtlasShare: 0.09578544061302682,
      colderWintersThanAtlasShare: 0.9003831417624522,
      higherElevationThanAtlasShare: 0.7854406130268199,
      lowerElevationThanAtlasShare: 0.21455938697318008,
      largerDiurnalThanAtlasShare: 0.7279693486590039,
      higherResilienceShare: 0.3218390804597701,
      higherGrowabilityShare: 0.04597701149425287,
      higherUniquenessShare: 0.6551724137931034,
      gddAboveShare: 0.05747126436781609,
      frostAboveShare: 0.034482758620689655,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.2222222222222222,
      drierThanAtlasShare: 0.7777777777777778,
      coolerSummersThanAtlasShare: 0.5440613026819924,
      hotterSummersThanAtlasShare: 0.4559386973180077,
      milderWintersThanAtlasShare: 0.3218390804597701,
      colderWintersThanAtlasShare: 0.6781609195402298,
      higherElevationThanAtlasShare: 0.9540229885057471,
      lowerElevationThanAtlasShare: 0.04597701149425287,
      largerDiurnalThanAtlasShare: 0.6704980842911877,
      higherResilienceShare: 0.5402298850574713,
      higherGrowabilityShare: 0.32567049808429116,
      higherUniquenessShare: 0.8314176245210728,
      gddAboveShare: 0.3831417624521073,
      frostAboveShare: 0.37547892720306514,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.45977011494252873,
      drierThanAtlasShare: 0.5402298850574713,
      coolerSummersThanAtlasShare: 0.8888888888888888,
      hotterSummersThanAtlasShare: 0.1111111111111111,
      milderWintersThanAtlasShare: 0.7164750957854407,
      colderWintersThanAtlasShare: 0.2835249042145594,
      higherElevationThanAtlasShare: 0.2222222222222222,
      lowerElevationThanAtlasShare: 0.7739463601532567,
      largerDiurnalThanAtlasShare: 0.1685823754789272,
      higherResilienceShare: 0.9731800766283525,
      higherGrowabilityShare: 0.89272030651341,
      higherUniquenessShare: 0.7126436781609196,
      gddAboveShare: 0.1685823754789272,
      frostAboveShare: 0.7547892720306514,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.5019157088122606,
      drierThanAtlasShare: 0.49808429118773945,
      coolerSummersThanAtlasShare: 0.5708812260536399,
      hotterSummersThanAtlasShare: 0.42911877394636017,
      milderWintersThanAtlasShare: 0.42911877394636017,
      colderWintersThanAtlasShare: 0.5708812260536399,
      higherElevationThanAtlasShare: 0.5977011494252874,
      lowerElevationThanAtlasShare: 0.40229885057471265,
      largerDiurnalThanAtlasShare: 0.7471264367816092,
      higherResilienceShare: 0.5402298850574713,
      higherGrowabilityShare: 0.6206896551724138,
      higherUniquenessShare: 0.21839080459770116,
      gddAboveShare: 0.31417624521072796,
      frostAboveShare: 0.34099616858237547,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.08045977011494253,
      drierThanAtlasShare: 0.9195402298850575,
      coolerSummersThanAtlasShare: 0.019157088122605363,
      hotterSummersThanAtlasShare: 0.9808429118773946,
      milderWintersThanAtlasShare: 0.7394636015325671,
      colderWintersThanAtlasShare: 0.26053639846743293,
      higherElevationThanAtlasShare: 0.6590038314176245,
      lowerElevationThanAtlasShare: 0.34099616858237547,
      largerDiurnalThanAtlasShare: 0.7777777777777778,
      higherResilienceShare: 0.1724137931034483,
      higherGrowabilityShare: 0.5019157088122606,
      higherUniquenessShare: 0.30268199233716475,
      gddAboveShare: 0.8888888888888888,
      frostAboveShare: 0.7432950191570882,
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
