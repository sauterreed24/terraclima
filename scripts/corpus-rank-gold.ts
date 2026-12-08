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
      wetterThanAtlasShare: 0.23921568627450981,
      drierThanAtlasShare: 0.7607843137254902,
      coolerSummersThanAtlasShare: 0.8941176470588236,
      hotterSummersThanAtlasShare: 0.10588235294117647,
      milderWintersThanAtlasShare: 0.6039215686274509,
      colderWintersThanAtlasShare: 0.396078431372549,
      higherElevationThanAtlasShare: 0.2901960784313726,
      lowerElevationThanAtlasShare: 0.7098039215686275,
      largerDiurnalThanAtlasShare: 0.25882352941176473,
      higherResilienceShare: 0.9137254901960784,
      higherGrowabilityShare: 0.8117647058823529,
      higherUniquenessShare: 0.984313725490196,
      gddAboveShare: 0.11764705882352941,
      frostAboveShare: 0.5411764705882353,
    },
  },
  {
    id: "tofino-bc",
    label: "Tofino — very wet, tiny diurnal, oceanic",
    expected: {
      wetterThanAtlasShare: 0.9921568627450981,
      drierThanAtlasShare: 0.00784313725490196,
      coolerSummersThanAtlasShare: 0.9529411764705882,
      hotterSummersThanAtlasShare: 0.047058823529411764,
      milderWintersThanAtlasShare: 0.7019607843137254,
      colderWintersThanAtlasShare: 0.29411764705882354,
      higherElevationThanAtlasShare: 0.11372549019607843,
      lowerElevationThanAtlasShare: 0.8588235294117647,
      largerDiurnalThanAtlasShare: 0.0392156862745098,
      higherResilienceShare: 0.9411764705882353,
      higherGrowabilityShare: 0.2784313725490196,
      higherUniquenessShare: 0.8352941176470589,
      gddAboveShare: 0.09803921568627451,
      frostAboveShare: 0.6862745098039216,
    },
  },
  {
    id: "portal-az",
    label: "Portal — dry sky island, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.19607843137254902,
      drierThanAtlasShare: 0.803921568627451,
      coolerSummersThanAtlasShare: 0.12156862745098039,
      hotterSummersThanAtlasShare: 0.8784313725490196,
      milderWintersThanAtlasShare: 0.5450980392156862,
      colderWintersThanAtlasShare: 0.4549019607843137,
      higherElevationThanAtlasShare: 0.803921568627451,
      lowerElevationThanAtlasShare: 0.19215686274509805,
      largerDiurnalThanAtlasShare: 0.8627450980392157,
      higherResilienceShare: 0.3568627450980392,
      higherGrowabilityShare: 0.3568627450980392,
      higherUniquenessShare: 0.9803921568627451,
      gddAboveShare: 0.7137254901960784,
      frostAboveShare: 0.5333333333333333,
    },
  },
  {
    id: "fairbanks-ak",
    label: "Fairbanks — very cold winter, dry, GDD sub-pool can be null",
    expected: {
      wetterThanAtlasShare: 0.15294117647058825,
      drierThanAtlasShare: 0.8470588235294118,
      coolerSummersThanAtlasShare: 0.8823529411764706,
      hotterSummersThanAtlasShare: 0.11764705882352941,
      milderWintersThanAtlasShare: 0.0196078431372549,
      colderWintersThanAtlasShare: 0.9803921568627451,
      higherElevationThanAtlasShare: 0.34509803921568627,
      lowerElevationThanAtlasShare: 0.6549019607843137,
      largerDiurnalThanAtlasShare: 0.4980392156862745,
      higherResilienceShare: 0.13333333333333333,
      higherGrowabilityShare: 0.2784313725490196,
      higherUniquenessShare: 0.9254901960784314,
      gddAboveShare: 0.07450980392156863,
      frostAboveShare: 0.0784313725490196,
    },
  },
  {
    id: "hilo-hi",
    label: "Hilo — wet tropical, mild, huge growability in pool",
    expected: {
      wetterThanAtlasShare: 1,
      drierThanAtlasShare: 0,
      coolerSummersThanAtlasShare: 0.4,
      hotterSummersThanAtlasShare: 0.6,
      milderWintersThanAtlasShare: 0.9725490196078431,
      colderWintersThanAtlasShare: 0.027450980392156862,
      higherElevationThanAtlasShare: 0.1843137254901961,
      lowerElevationThanAtlasShare: 0.8117647058823529,
      largerDiurnalThanAtlasShare: 0.07058823529411765,
      higherResilienceShare: 0.788235294117647,
      higherGrowabilityShare: 0.9921568627450981,
      higherUniquenessShare: 0.9529411764705882,
      gddAboveShare: 0.9215686274509803,
      frostAboveShare: 0.8313725490196079,
    },
  },
  {
    id: "oaxaca-mx",
    label: "Oaxaca — Mexico highland, mild winter, strong growability share",
    expected: {
      wetterThanAtlasShare: 0.4470588235294118,
      drierThanAtlasShare: 0.5529411764705883,
      coolerSummersThanAtlasShare: 0.30980392156862746,
      hotterSummersThanAtlasShare: 0.6901960784313725,
      milderWintersThanAtlasShare: 0.8862745098039215,
      colderWintersThanAtlasShare: 0.11372549019607843,
      higherElevationThanAtlasShare: 0.8352941176470589,
      lowerElevationThanAtlasShare: 0.1607843137254902,
      largerDiurnalThanAtlasShare: 0.7019607843137254,
      higherResilienceShare: 0.7294117647058823,
      higherGrowabilityShare: 0.8901960784313725,
      higherUniquenessShare: 0.7843137254901961,
      gddAboveShare: 0.8745098039215686,
      frostAboveShare: 0.8313725490196079,
    },
  },
  {
    id: "banff-ab",
    label: "Banff — cold winter, high elevation, low growability share",
    expected: {
      wetterThanAtlasShare: 0.2784313725490196,
      drierThanAtlasShare: 0.7215686274509804,
      coolerSummersThanAtlasShare: 0.8862745098039215,
      hotterSummersThanAtlasShare: 0.11372549019607843,
      milderWintersThanAtlasShare: 0.09803921568627451,
      colderWintersThanAtlasShare: 0.8980392156862745,
      higherElevationThanAtlasShare: 0.788235294117647,
      lowerElevationThanAtlasShare: 0.21176470588235294,
      largerDiurnalThanAtlasShare: 0.7254901960784313,
      higherResilienceShare: 0.30980392156862746,
      higherGrowabilityShare: 0.043137254901960784,
      higherUniquenessShare: 0.6666666666666666,
      gddAboveShare: 0.054901960784313725,
      frostAboveShare: 0.03529411764705882,
    },
  },
  {
    id: "los-alamos-pajarito-plateau-nm",
    label: "Los Alamos — sky-island plateau, high elevation & diurnal",
    expected: {
      wetterThanAtlasShare: 0.22745098039215686,
      drierThanAtlasShare: 0.7725490196078432,
      coolerSummersThanAtlasShare: 0.5411764705882353,
      hotterSummersThanAtlasShare: 0.4588235294117647,
      milderWintersThanAtlasShare: 0.3254901960784314,
      colderWintersThanAtlasShare: 0.6745098039215687,
      higherElevationThanAtlasShare: 0.9568627450980393,
      lowerElevationThanAtlasShare: 0.043137254901960784,
      largerDiurnalThanAtlasShare: 0.6666666666666666,
      higherResilienceShare: 0.5333333333333333,
      higherGrowabilityShare: 0.3176470588235294,
      higherUniquenessShare: 0.8352941176470589,
      gddAboveShare: 0.3843137254901961,
      frostAboveShare: 0.3803921568627451,
    },
  },
  {
    id: "victoria-bc",
    label: "Victoria — maritime BC, high resilience & growability",
    expected: {
      wetterThanAtlasShare: 0.4627450980392157,
      drierThanAtlasShare: 0.5372549019607843,
      coolerSummersThanAtlasShare: 0.8901960784313725,
      hotterSummersThanAtlasShare: 0.10980392156862745,
      milderWintersThanAtlasShare: 0.7215686274509804,
      colderWintersThanAtlasShare: 0.2784313725490196,
      higherElevationThanAtlasShare: 0.21568627450980393,
      lowerElevationThanAtlasShare: 0.7803921568627451,
      largerDiurnalThanAtlasShare: 0.16470588235294117,
      higherResilienceShare: 0.9725490196078431,
      higherGrowabilityShare: 0.8901960784313725,
      higherUniquenessShare: 0.7215686274509804,
      gddAboveShare: 0.16470588235294117,
      frostAboveShare: 0.7568627450980392,
    },
  },
  {
    id: "nelson-bc",
    label: "Nelson — interior BC, strong diurnal, mid growability",
    expected: {
      wetterThanAtlasShare: 0.5058823529411764,
      drierThanAtlasShare: 0.49411764705882355,
      coolerSummersThanAtlasShare: 0.5686274509803921,
      hotterSummersThanAtlasShare: 0.43137254901960786,
      milderWintersThanAtlasShare: 0.43529411764705883,
      colderWintersThanAtlasShare: 0.5647058823529412,
      higherElevationThanAtlasShare: 0.6,
      lowerElevationThanAtlasShare: 0.4,
      largerDiurnalThanAtlasShare: 0.7450980392156863,
      higherResilienceShare: 0.5333333333333333,
      higherGrowabilityShare: 0.6196078431372549,
      higherUniquenessShare: 0.2196078431372549,
      gddAboveShare: 0.3137254901960784,
      frostAboveShare: 0.34509803921568627,
    },
  },
  {
    id: "tucson-az",
    label: "Tucson — hot summer, GDD can be null in sub-pool",
    expected: {
      wetterThanAtlasShare: 0.08235294117647059,
      drierThanAtlasShare: 0.9176470588235294,
      coolerSummersThanAtlasShare: 0.0196078431372549,
      hotterSummersThanAtlasShare: 0.9803921568627451,
      milderWintersThanAtlasShare: 0.7411764705882353,
      colderWintersThanAtlasShare: 0.25882352941176473,
      higherElevationThanAtlasShare: 0.6627450980392157,
      lowerElevationThanAtlasShare: 0.33725490196078434,
      largerDiurnalThanAtlasShare: 0.7764705882352941,
      higherResilienceShare: 0.16470588235294117,
      higherGrowabilityShare: 0.4980392156862745,
      higherUniquenessShare: 0.3058823529411765,
      gddAboveShare: 0.8901960784313725,
      frostAboveShare: 0.7450980392156863,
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
