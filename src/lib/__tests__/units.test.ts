import { describe, expect, it } from "vitest";
import {
  cToF,
  fToC,
  mmToIn,
  cmToIn,
  mToFt,
  kmToMi,
  fmtTemp,
  fmtDelta,
  toFixedClean,
  fmtPrecip,
  fmtPrecipSmall,
  fmtSnow,
  fmtElev,
  fmtDist,
  precipTickStep,
  toTempUnit,
  toDeltaUnit,
  localizeProse,
} from "../units";

describe("conversion primitives", () => {
  it("cToF / fToC are inverses on integer anchors", () => {
    for (const c of [-40, -20, 0, 10, 20, 37, 100]) {
      expect(fToC(cToF(c))).toBeCloseTo(c, 10);
    }
    expect(cToF(0)).toBe(32);
    expect(cToF(100)).toBe(212);
    expect(cToF(-40)).toBe(-40);
  });

  it("distance/length helpers match standard ratios", () => {
    expect(mmToIn(25.4)).toBeCloseTo(1, 6);
    expect(cmToIn(2.54)).toBeCloseTo(1, 6);
    expect(mToFt(1)).toBeCloseTo(3.28084, 5);
    expect(kmToMi(1)).toBeCloseTo(0.621371, 5);
  });
});

describe("fmtTemp", () => {
  it("returns em-dash for null/undefined/Infinity", () => {
    expect(fmtTemp(null, "F")).toBe("—");
    expect(fmtTemp(undefined, "C")).toBe("—");
    expect(fmtTemp(Infinity, "F")).toBe("—");
  });
  it("formats °F by default with no decimals", () => {
    expect(fmtTemp(0, "F")).toBe("32°F");
    expect(fmtTemp(20, "C")).toBe("20°C");
  });
  it("respects digits and unit_symbol options", () => {
    expect(fmtTemp(20, "C", { digits: 1 })).toBe("20.0°C");
    expect(fmtTemp(20, "C", { unit_symbol: false })).toBe("20°");
  });
});

describe("fmtDelta", () => {
  it("uses the 9/5 ratio for °F deltas (no +32 offset)", () => {
    expect(fmtDelta(5, "F")).toBe("+9.0°F");
    expect(fmtDelta(5, "C")).toBe("+5.0°C");
  });
  it("does not prefix '+' when signed:false", () => {
    expect(fmtDelta(2, "C", { signed: false })).toBe("2.0°C");
  });
  it("renders negative deltas with a minus", () => {
    expect(fmtDelta(-3, "C")).toBe("-3.0°C");
  });
});

describe("toTempUnit / toDeltaUnit", () => {
  it("toDeltaUnit applies 9/5 with no offset", () => {
    expect(toDeltaUnit(10, "F")).toBeCloseTo(18, 6);
    expect(toDeltaUnit(10, "C")).toBe(10);
  });
  it("toTempUnit applies the full conversion", () => {
    expect(toTempUnit(0, "F")).toBe(32);
    expect(toTempUnit(0, "C")).toBe(0);
  });
});

describe("formatters with units", () => {
  it("fmtPrecip — imperial uses 1 decimal under 10 inches", () => {
    expect(fmtPrecip(254, "imperial")).toBe("10 in"); // exactly 10 → no decimal
    expect(fmtPrecip(127, "imperial")).toBe("5.0 in");
    expect(fmtPrecip(254, "metric")).toBe("254 mm");
  });
  it("fmtSnow — cm input localized to in", () => {
    expect(fmtSnow(50.8, "imperial")).toBe("20\"");
    expect(fmtSnow(50, "metric")).toBe("50 cm");
  });
  it("fmtElev — formats with locale commas", () => {
    expect(fmtElev(1000, "imperial")).toBe("3,281 ft");
    expect(fmtElev(1000, "metric")).toBe("1,000 m");
  });
  it("fmtDist — switches precision under 10", () => {
    expect(fmtDist(5, "imperial")).toBe("3.1 mi");
    expect(fmtDist(50, "imperial")).toBe("31 mi");
    expect(fmtDist(5, "metric")).toBe("5.0 km");
  });
  it("fmtPrecipSmall — compact monthly form", () => {
    expect(fmtPrecipSmall(50, "metric")).toBe("50");
    expect(fmtPrecipSmall(25.4, "imperial")).toBe("1.0\"");
  });
  it("non-finite inputs return em-dash", () => {
    expect(fmtPrecip(Infinity, "imperial")).toBe("—");
    expect(fmtSnow(NaN, "metric")).toBe("—");
    expect(fmtElev(NaN, "imperial")).toBe("—");
    expect(fmtDist(Infinity, "metric")).toBe("—");
  });
});

describe("precipTickStep", () => {
  it("steps up by data range — imperial", () => {
    expect(precipTickStep(0.5, "imperial")).toBe(0.5);
    expect(precipTickStep(2, "imperial")).toBe(1);
    expect(precipTickStep(5, "imperial")).toBe(2);
    expect(precipTickStep(20, "imperial")).toBe(4);
  });
  it("steps up by data range — metric", () => {
    expect(precipTickStep(20, "metric")).toBe(10);
    expect(precipTickStep(50, "metric")).toBe(20);
    expect(precipTickStep(120, "metric")).toBe(50);
    expect(precipTickStep(300, "metric")).toBe(100);
  });
});

describe("localizeProse — temperatures", () => {
  it("converts a single absolute °C to °F", () => {
    expect(localizeProse("Highs reach 25°C in July.", "F", "metric")).toContain("77°F");
  });
  it("never shows a range as the same number twice", () => {
    expect(localizeProse("almost level at 23 to 24 mm in each", "F", "imperial")).toBe("almost level at 0.91 to 0.94 inches in each");
  });

  it("preserves dash ranges", () => {
    // Use prose with no delta-trigger word ("of", "by", "above", "below"…)
    // before the range, so the converter treats both numbers as absolutes.
    const out = localizeProse("May highs reach 18–22°C.", "F", "metric");
    expect(out).toMatch(/64–72°F|64-72°F/);
  });
  it("treats explicit deltas as 9/5 (no +32)", () => {
    expect(localizeProse("The town runs 3°C cooler than the basin.", "F", "metric")).toContain("5°F cooler");
  });
  it("treats signed Celsius after absolute cues as warm readings, not deltas", () => {
    const chinook = localizeProse(
      "Chinook events can lift January temperatures to +15°C for days at a time.",
      "F",
      "metric"
    );
    expect(chinook).toContain("59°F");
    expect(chinook).not.toMatch(/\+\d+°F/);

    expect(localizeProse("The warm shelf can rise to +10 to +15°C.", "F", "metric")).toContain("50 to 59°F");
  });
  it("treats weather ceilings as absolute readings, not deltas", () => {
    expect(localizeProse("Summer highs up to 40°C.", "F", "metric")).toContain("104°F");
    expect(localizeProse("Summer highs up to +15°C.", "F", "metric")).toContain("59°F");

    const range = localizeProse("Summer highs up to 35–40°C.", "F", "metric");
    expect(range).toContain("95");
    expect(range).toContain("104°F");
  });
  it("still treats signed outlook ranges and warming shorthand as deltas", () => {
    expect(localizeProse("Warmer winters (+3 to +5°C) likely fastest.", "F", "metric")).toMatch(/\+5 to \+9°F/);
    expect(localizeProse("Warming ~+2°C; longer growing season.", "F", "metric")).toMatch(/~\+4°F/);
  });
  it("treats annual ranges and lapse rates as deltas, not absolute readings", () => {
    expect(localizeProse("Annual ranges under 10°C.", "F", "metric")).toBe("Annual ranges under 18°F.");
    expect(localizeProse("Annual temperature ranges exceed 55°C.", "F", "metric")).toBe("Annual temperature ranges exceed 99°F.");
    expect(localizeProse("Elevation lapse rate (~6.5°C / km).", "F", "imperial")).toBe("Elevation lapse rate (~3.6°F per 1,000 ft).");
    expect(localizeProse("Temperature drops roughly 6.5°C per 1000 m of rise.", "F", "imperial")).toBe("Temperature drops roughly 3.6°F per 1,000 ft of rise.");
  });
  it("is a no-op when target unit is C", () => {
    const text = "Highs reach 25°C in July.";
    expect(localizeProse(text, "C", "metric")).toBe(text);
  });
  it("converts decade shorthand (20s °C → mid-60s to mid-70s °F band)", () => {
    expect(localizeProse("Summers stay in the 20s°C.", "F", "metric")).toContain("68–84°F range");
    expect(localizeProse("Highs rarely leave the 20s °C.", "F", "metric")).toBe("Highs rarely leave the 68–84°F range.");
    expect(localizeProse("Daytime highs hover in the low-to-mid 20s year-round.", "F", "metric")).toBe("Daytime highs hover in the 68–79°F range year-round.");
    expect(localizeProse("Nights cool into the single digits in winter, low teens in summer.", "F", "metric")).toBe("Nights cool into the 32–48°F range in winter, 50–55°F range in summer.");
    expect(localizeProse("Summers never warm past the mid-teens on the west coast.", "F", "metric")).toContain("57–61°F range");
    expect(localizeProse("Inland Minnesota climbs toward the high twenties.", "F", "metric")).toBe("Inland Minnesota climbs toward the 81–84°F range.");
    expect(localizeProse("Warm-season afternoons in the low thirties Celsius.", "F", "metric")).toBe("Warm-season afternoons in the 86–91°F range.");
    expect(localizeProse("WorldClim 2.1 uses 30s resolution.", "F", "metric")).toBe("WorldClim 2.1 uses 30s resolution.");
  });
});

describe("localizeProse — distances", () => {
  it("converts growing degree days together with their base (round 31)", () => {
    const f = (s: string) => localizeProse(s, "F", "imperial");
    expect(f("about 1,440 growing degree days (base 10 °C)")).toBe("about 2,590 growing degree days (base 50°F)");
    expect(f("roughly 800 to 930 growing degree days (base 10 °C)")).toBe("roughly 1,440 to 1,670 growing degree days (base 50°F)");
    expect(f("about 569 growing degree days (base 10 °C), against about 774 at Driggs")).toBe("about 1,020 growing degree days (base 50°F), against about 1,390 at Driggs");
    expect(f("820 growing degree days (base 10 °C) and about 236 frost-free days")).toBe("1,480 growing degree days (base 50°F) and about 236 frost-free days");
    expect(localizeProse("about 1,440 growing degree days (base 10 °C)", "C", "metric")).toContain("1,440");
  });

  it("converts metres wherever they stand, not only beside a height word (round 31)", () => {
    const f = (s: string) => localizeProse(s, "F", "imperial");
    expect(f("against about 1.2 m at Spokane’s airport")).toBe("against about 4 ft at Spokane’s airport");
    expect(f("average retreat of about 0.23 m a year from 1886 to 2018 and 0.49 m a year from 2011 to 2018"))
      .toBe("average retreat of about 0.8 ft a year from 1886 to 2018 and 1.6 ft a year from 2011 to 2018");
    expect(f("2.83 m, just past the 2.80 m of 6 March 1962")).toBe("9.3 ft, just past the 9.2 ft of 6 March 1962");
    expect(f("a base about 300 by 315 m")).toBe("a base about 984 by 1,033 ft");
    expect(f("in 2018 and 50 mm in 2019")).toBe("in 2018 and 2 inches in 2019");
    // Metres per second and square metres once stayed metric; only the money must.
    expect(f("winds of 5 m/s over 20 m² for $5 m")).toBe("winds of 11 mph over 220 square feet for $5 m");
  });

  it("converts kilometres in a clearly distance context", () => {
    // Under-10 mile output is rendered with one decimal (10 km ≈ 6.2 mi).
    expect(localizeProse("Drive 10 km north.", "F", "imperial")).toContain("6 mi");
    expect(localizeProse("Drive 50 km north.", "F", "imperial")).toContain("31 mi");
  });
  it("converts millimetres of precip", () => {
    expect(localizeProse("Annual precip averages 1,500 mm.", "F", "imperial")).toContain("59 in");
  });
  it("converts metric ranges with one trailing unit before single-unit passes", () => {
    expect(localizeProse("Annual precip spans 3,375 to 6,096 mm.", "F", "imperial")).toContain("133 to 240 in");
    expect(localizeProse("The hiking belt runs 5–10 km from town.", "F", "imperial")).toContain("3.1–6.2 mi");
    expect(localizeProse("Snow depth often reaches 20-40 cm.", "F", "imperial")).toContain("8-16 in");
  });
  it("converts hyphenated Celsius decade bands", () => {
    const out = localizeProse("afternoons that rarely push past the mid-20s °C", "F", "imperial");
    expect(out).not.toMatch(/mid-\d/);
    expect(out).toMatch(/°F/);
  });

  it("converts areas and spelled-out or vague metric quantities", () => {
    const L = (t: string) => localizeProse(t, "F", "imperial");
    expect(L("covers some 7,000 hectares of marsh")).toContain("17,000 acres");
    expect(L("a 1,300-hectare sand spit")).toContain("3,200-acre");
    expect(L("about 350,000 square kilometres of land")).toContain("135,000 square miles");
    expect(L("more than a thousand hectares")).toContain("2,500 acres");
    expect(L("barely three kilometres wide")).toContain("1.9 miles wide");
    expect(L("a crater 500 metres across")).toContain("1,600 feet across");
    expect(L("travelled thousands of kilometres")).toContain("thousands of miles");
    expect(L("only a few metres deep")).toContain("a few yards deep");
    expect(L("barely more than a metre high")).toContain("a yard high");
    expect(L("two metres of snow")).toContain("7 feet of snow");
    expect(localizeProse("covers some 7,000 hectares", "C", "metric")).toContain("7,000 hectares");
    expect(L("removed about 400,000 tonnes of rock")).toContain("441,000 tons");
    expect(L("About 80 million tonnes of rock")).toContain("88 million tons");
    expect(L("climbs 1800 vertical meters")).toContain("5,900 vertical feet");
    expect(L("twelve-metre tides")).toContain("39-foot tides");
    expect(L("a ski town — 2424 m on the east Sierra flank")).toContain("7,953 ft");
    expect(L("dump meters of snow")).toContain("feet of snow");
    expect(L("Route 5 m")).toBe("Route 5 m");
    // Review regressions: compound numbers, "half a kilometre", km², capitals, ranges, money.
    expect(L("Twenty-five kilometres inland")).toBe("16 miles inland");
    expect(L("two hundred and fifty metres")).toBe("820 feet");
    expect(L("most days, and thirty kilometers inland")).toBe("most days, and 19 miles inland");
    expect(L("a twenty-five-metre cliff")).toBe("an 82-foot cliff");
    expect(L("Less than half a kilometre downstream")).toBe("Less than a third of a mile downstream");
    expect(L("a kilometre-long beach")).toBe("a half-mile-long beach");
    expect(L("roughly 50,000 km² — the largest")).toContain("19,000 square miles");
    expect(L("Metres of snow fall")).toBe("Feet of snow fall");
    expect(L("pine forests 2000–3000 m in the Sierra")).toBe("pine forests 6,600–9,800 ft in the Sierra");
    expect(L("raised $300 m in bonds")).toBe("raised $300 m in bonds");
    expect(L("5 kg/ha")).toBe("5 kg/ha");
    expect(L("0.4°C milder January low")).toBe("0.7°F milder January low");
  });

  it("converts kilogram weights to pounds", () => {
    expect(localizeProse("a cow sculpted from about 270 kg of butter", "F", "imperial")).toContain("595 lb");
    expect(localizeProse("trout can weigh more than 10 kg", "F", "imperial")).toContain("22 lb");
    expect(localizeProse("about 270 kg of butter", "C", "metric")).toContain("270 kg");
  });

  it("converts km/h before bare km", () => {
    expect(localizeProse("Gusts reach 80 km/h.", "F", "imperial")).toContain("50 mph");
  });
  it("converts elevations with vocabulary cues", () => {
    expect(localizeProse("The town sits at 1,500 m.", "F", "imperial")).toContain("4,900 ft");
  });
  it("converts between-and elevation bands without orphaning the first endpoint", () => {
    expect(localizeProse("Highland basins between 1500 and 2500 m.", "F", "imperial")).toBe(
      "Highland basins between 4,900 and 8,200 ft.",
    );
  });
  it("converts spelled-out metre ranges without orphaning the first endpoint", () => {
    expect(localizeProse("Annual snowfall totals of 3–6 meters are normal.", "F", "imperial")).toBe(
      "Annual snowfall totals of 10–20 feet are normal.",
    );
  });
  it("converts qualitative metric distance nouns", () => {
    expect(localizeProse("Sky islands rise thousands of meters above arid basins.", "F", "imperial")).toContain(
      "thousands of feet",
    );
    expect(localizeProse("Influence carries hundreds of kilometers inland.", "F", "imperial")).toContain(
      "hundreds of miles",
    );
    // A few hundred metres is about a thousand feet, never "a few hundred feet".
    expect(localizeProse("Ridgetops only a few hundred meters higher.", "F", "imperial")).toBe(
      "Ridgetops only about a thousand feet higher.",
    );
    expect(localizeProse("lifted hundreds of metres above the floor", "F", "imperial")).toBe(
      "lifted a thousand feet or more above the floor",
    );
    expect(localizeProse("a grove a few hundred metres away", "F", "imperial")).toBe("a grove a few hundred yards away");
    expect(localizeProse("change the hazard in a few hundred metres", "F", "imperial")).toBe(
      "change the hazard in a few hundred yards",
    );
    expect(localizeProse("They can be meters across or kilometers wide.", "F", "imperial")).toBe(
      "They can be feet across or miles wide.",
    );
  });
  it("preserves plus thresholds when localizing spelled metric lengths", () => {
    expect(localizeProse("5+ meters of annual snow.", "F", "imperial")).toContain("16+ feet");
  });
  it("converts threshold elevations and sensor-resolution metre claims", () => {
    expect(localizeProse("At more than 2,200 m, Los Alamos keeps strong night cooling.", "F", "imperial")).toContain("7,200 ft");
    const sensorText = localizeProse(
      "Sentinel-2 MSI emphasizes 10 m VNIR/SWIR for texture; Landsat OLI-TIRS pairs 30 m multispectral with thermal history.",
      "F",
      "imperial"
    );
    expect(sensorText).toContain("33 ft VNIR/SWIR");
    expect(sensorText).toContain("98 ft multispectral");
  });
  it("is a no-op when dist=metric", () => {
    expect(localizeProse("The town sits at 1,500 m.", "C", "metric")).toBe("The town sits at 1,500 m.");
  });
});

describe("localizeProse — chinook-style temperature spikes", () => {
  it("treats spiking temperatures as deltas, not absolute readings", () => {
    expect(localizeProse("sometimes spiking temperatures 20–30°C in hours", "F", "imperial")).toBe(
      "sometimes spiking temperatures 36–54°F in hours",
    );
  });
});

describe("localizeProse — null/empty inputs", () => {
  it("returns empty string for null/undefined/empty", () => {
    expect(localizeProse(null, "F", "imperial")).toBe("");
    expect(localizeProse(undefined, "F", "imperial")).toBe("");
    expect(localizeProse("", "F", "imperial")).toBe("");
  });
});

describe("localizeProse — absolute readings vs differences in corpus sentences", () => {
  const f = (text: string) => localizeProse(text, "F", "metric");
  it.each([
    ["Brutally hot — afternoons near 41°C and often well above 45°C, nights that barely cool.", "near 106°F and often well above 113°F"],
    ["Cold — afternoons struggling near freezing, mornings near −15°C and often far colder.", "mornings near 5°F"],
    ["Hot, dry and blazing — afternoons near 29°C and often above 35°C, nights around 14°C.", "near 84°F and often above 95°F"],
    ["Warm, humid and misty — afternoons near 30°C in town but much cooler up on the ridges.", "near 86°F in town"],
    ["Warm then glorious — September afternoons near 29°C give way to cooler, drier days.", "near 84°F give way"],
    ["Afternoons fall from about 13°C to below freezing by late October.", "about 55°F to below"],
    ["Cool and frosty — nights near 4°C and often dipping below freezing.", "nights near 39°F"],
    ["The great escape — afternoons near 22°C while the basin below tops 35°C.", "near 72°F while the basin below tops 95°F"],
    ["Summer afternoons rarely exceed 25°C above a still-active volcanic caldera.", "exceed 77°F above"],
    ["A furnace — afternoons near 40°C and higher, nights that only fall to about 24°C.", "near 104°F and higher"],
  ])("keeps %j absolute", (text, expected) => {
    expect(f(text)).toContain(expected);
  });

  it.each([
    ["Lapse-rate cooling drops summit temperatures by roughly 10 °C relative to the surrounding desert.", "by roughly 18°F"],
    ["Sierra Vista's elevation shaves 4–6°C off low-desert highs.", "shaves 7–11°F off"],
    ["Elevation supplies on the order of 10 °C of cooling relative to the basin.", "order of 18°F of cooling"],
    ["The trail drops into a fog-dripping redwood cove and the temperature drops 5°C.", "temperature drops 9°F"],
    ["Mean monthly highs span only ~6°C from January to August.", "span only ~11°F"],
    ["Stepping inland 8 km can add 8°C on a summer afternoon.", "can add 14°F"],
    ["A plunge to around 9°C after dark, a swing of nearly 20°C that makes evenings cool.", "swing of nearly 36°F"],
    ["A chinook can lift the temperature 15°C in a few hours.", "lift the temperature 27°F"],
    ["A norther drops the temperature 10°C in a few hours.", "drops the temperature 18°F"],
    ["Summer highs warmer by ~3°C; frost frequency slightly reduced.", "warmer by ~5°F"],
    ["Cold-air drainage nets about a 1°C winter low difference over a few hundred metres.", "about a 2°F winter low difference"],
    ["Warming ~1.5°C; the cloud base rises.", "Warming ~2.7°F"],
    ["Down in the Owens Valley, summer afternoons run about 10°C hotter.", "about 18°F hotter"],
    ["About 7°C colder in winter.", "About 13°F colder"],
    ["Coulee bottoms can run 5 to 10°C colder than the ridgetop town.", "9 to 18°F colder"],
  ])("converts %j as a difference", (text, expected) => {
    expect(f(text)).toContain(expected);
  });

  it("converts a lapse-rate range per 1,000 m", () => {
    expect(localizeProse("Air cools 6–7°C per 1,000 m of climb.", "F", "imperial")).toContain("3.3–3.8°F per 1,000 ft");
  });
});

describe("localizeProse — round metric figures stay round", () => {
  const f = (text: string) => localizeProse(text, "C", "imperial");
  it.each([
    ["Peaks reach more than 3,000 m.", "more than 9,800 ft"],
    ["The bench sits nearly 1,000 m above the valley.", "nearly 3,300 ft"],
    ["Rain totals about 500 mm a year.", "about 20 in"],
    ["The town sits at 2,424 m on the flank.", "7,953 ft"],
    ["Sierra Vista's ~1,400-m elevation shaves heat off.", "~4,600-ft elevation"],
    ["The belt runs 5–10 km from town.", "3.1–6.2 mi"],
  ])("%j", (text, expected) => {
    expect(f(text)).toContain(expected);
  });
});

describe("negative zero", () => {
  it("never prints -0 for small negatives", () => {
    expect(toFixedClean(-0.4)).toBe("0");
    expect(toFixedClean(-0.04, 1)).toBe("0.0");
    expect(toFixedClean(-0.6)).toBe("-1");
    // Whitehorse's January low, −17.98 °C, is −0.4 °F.
    expect(fmtTemp(-17.98, "F")).toBe("0°F");
    expect(fmtTemp(-0.3, "C")).toBe("0°C");
    expect(fmtDelta(-0.02, "C")).toBe("0.0°C");
    expect(fmtDelta(0.02, "C")).toBe("0.0°C");
    expect(fmtDelta(0.3, "C")).toBe("+0.3°C");
  });
});

describe("localizeProse — differences, ranges and leftovers in US units", () => {
  const f = (text: string) => localizeProse(text, "F", "imperial");
  it.each([
    // A temperature difference scales by 9/5; it is not an absolute reading.
    ["Chinooks produce sudden 20°C warm-ups mid-winter.", "sudden 36°F warm-ups"],
    ["Cold fronts often warm 10 to 15°C in a single day.", "warm 18 to 27°F"],
    ["A drive to the lakeshore buys 6–10°C of moderation.", "buys 11–18°F of moderation"],
    ["January and July mean highs differ by only about 9°C.", "by only about 16°F"],
    ["Roughly 70°C between summer maxima and winter minima.", "Roughly 126°F between"],
    ["Models put winter temperatures up 3–5°C by 2050.", "up 5–9°F"],
    ["Foehn events can swing temperatures 20°C in hours.", "swing temperatures 36°F"],
    // An absolute reading stays absolute even when "diurnal swing" shares the clause.
    ["Dramatic diurnal swings (summer highs near 27–29°C) are normal.", "highs near 81–84°F"],
    ["Nights to 15°C keep diurnal swing real.", "Nights to 59°F"],
    // Both ends of a range convert.
    ["The harbor stays between 2 and 16°C year-round.", "between 36 and 61°F"],
    ["The gap wind holds at 40–70 km/h for days.", "25–43 mph"],
    ["Coffee thrives roughly 1,000–1,700 m up.", "3,300–5,600 ft up"],
    // Forms that used to slip through unconverted.
    ["Gusts of 120+ km/h are recorded most winters.", "75+ mph"],
    ["An archipelago 100+ km off the mainland.", "62+ mi"],
    ["The spill released some 41 million litres of crude.", "11 million gallons"],
    ["Summers peak in the high 20s without the humidity.", "81–84°F range"],
    ["Afternoons in the high teens to low 20s.", "63–73°F range"],
    ["Near 31°C instead of mid-40s Phoenix heat.", "111–115°F Phoenix heat"],
    // Grammar after conversion.
    ["Storms can stack 300 mm in a month.", "12 inches in a month"],
    ["The elevation delivers an 8°C cooler afternoon.", "a 14°F cooler afternoon"],
    ["Even a 30°C afternoon feels easy.", "an 86°F afternoon"],
  ])("%j", (text, expected) => {
    expect(f(text)).toContain(expected);
  });

  it("leaves ages, decades and humidity alone", () => {
    expect(f("By afternoon the humidity drops into the teens.")).toContain("into the teens");
    expect(f("People in their 30s move here for the summer.")).toContain("their 30s");
    expect(f("An 1890s hotel anchors the summer colony.")).toContain("An 1890s hotel");
  });
});

describe("localizeProse — open-ended figures", () => {
  const f = (text: string) => localizeProse(text, "F", "imperial");
  it.each([
    ["3000+ mm of rain and almost no seasonal swing.", "120+ in of rain"],
    ["3000+ m peaks immediately north.", "9,800+ ft peaks"],
    ["Drifts of 150+ cm bury the fences.", "59+ in"],
  ])("%j", (text, expected) => {
    expect(f(text)).toContain(expected);
  });
});

describe("localizeProse — glossary difference phrasings", () => {
  const f = (text: string) => localizeProse(text, "F", "imperial");
  it.each([
    ["Humid maritime climates swing 4–8°C.", "swing 7–14°F"],
    ["Ground temperatures can plummet 15°C or more below the daytime high.", "plummet 27°F"],
    ["July afternoons in the teens and low 20s are normal.", "50–73°F range"],
    ["Temperatures swing to 30°C by noon.", "swing to 86°F"],
  ])("%j", (text, expected) => {
    expect(f(text)).toContain(expected);
  });
});

describe("localizeProse — small round rain figures keep a decimal", () => {
  it.each([
    ["about 10 mm of rain", "about 0.4 in of rain"],
    ["less than 30 mm", "less than 1.2 in"],
    ["averages 50 mm", "averages 2 in"],
    ["about 200 mm", "about 8 in"],
    ["30–60 mm a month", "1.2–2.4 in a month"],
    ["300–700 mm", "12–28 in"],
  ])("%j", (text, expected) => {
    expect(localizeProse(text, "F", "imperial")).toBe(expected);
  });
});

describe("localizeProse: warming amounts are differences (round 25)", () => {
  // A bare "warmed", "cool", "a further" or "another" before a °C figure is an amount of change.
  // Before round 25 these read as absolute temperatures ("Arizona has warmed about 34°F").
  it.each([
    ["Arizona has warmed about 1.1 °C in the last century", "Arizona has warmed about 2°F in the last century"],
    ["Connecticut has warmed 1–2°C in the last century", "Connecticut has warmed 2–4°F in the last century"],
    ["EPA expects the Great Lakes to warm a further 1.7–3.9 °C within 70 years", "EPA expects the Great Lakes to warm a further 3–7°F within 70 years"],
    ["the lakes to warm by another 1.7–3.9°C over about 70 years", "the lakes to warm by another 3–7°F over about 70 years"],
    ["Dry air lets nights cool about 15°C below the afternoon high", "Dry air lets nights cool about 27°F below the afternoon high"],
  ])("%s", (c, f) => {
    expect(localizeProse(c, "F", "imperial")).toBe(f);
  });

  it("still reads a warming verb followed by 'to' as an absolute temperature", () => {
    expect(localizeProse("afternoons warm to 25 °C by June", "F", "imperial")).toBe("afternoons warm to 77°F by June");
    expect(localizeProse("nights cool to about 10 °C", "F", "imperial")).toBe("nights cool to about 50°F");
  });
});

describe("localizeProse: agreement, rises and rates are differences (round 28)", () => {
  // Codex found these read as absolute temperatures in Fahrenheit mode
  // ("agree within 34°F", "rose about 36°F", "warmed at about 34°F per century").
  it.each([
    ["monthly temperatures agree within 0.7 °C on average", "monthly temperatures agree within 1.3°F on average"],
    ["monthly temperatures agree within 0.2 °C on average", "monthly temperatures agree within 0.4°F on average"],
    ["highs and lows sit within about 1.5 °C of the station", "highs and lows sit within about 2.7°F of the station"],
    ["mean annual temperature rose about 2.2 °C from 1949 to 2018", "mean annual temperature rose about 4°F from 1949 to 2018"],
    ["Up about 4.5 °C at the airport from 1949 to 2018.", "Up about 8°F at the airport from 1949 to 2018."],
    ["New Mexico has warmed by at least about 0.5°C over the last century", "New Mexico has warmed by at least about 0.9°F over the last century"],
    ["it warmed at about 0.9°C per century from 1895 to 2016", "it warmed at about 1.6°F per century from 1895 to 2016"],
    ["Across the year the gap averages about 16 °C in summer", "Across the year the gap averages about 29°F in summer"],
    ["has warmed about 1.7 °C over the past 60 years, and by about 3.3 °C in winter", "has warmed about 3°F over the past 60 years, and by about 6°F in winter"],
  ])("%s", (c, f) => {
    expect(localizeProse(c, "F", "imperial")).toBe(f);
  });

  it("still reads readings as absolute temperatures", () => {
    expect(localizeProse("September stays warm at about 28 °C", "F", "imperial")).toBe("September stays warm at about 82°F");
    expect(localizeProse("nights near 10 °C in winter and near 17 °C in summer", "F", "imperial")).toBe("nights near 50°F in winter and near 63°F in summer");
    expect(localizeProse("a lowest reading of −36.8°C since 1981", "F", "imperial")).toBe("a lowest reading of −34°F since 1981");
    expect(localizeProse("afternoons rising from about 29°C in March", "F", "imperial")).toBe("afternoons rising from about 84°F in March");
  });
});

describe("localizeProse: swings, gaps and rates are differences; readings are not (round 31)", () => {
  // Real sentences from the atlas, each once shown with the wrong kind of figure
  // ("a day–night swing of only about 45°F", "June afternoons average about 61°F").
  it.each([
    ["the day–night swing is only about 4–6 °C.", "the day–night swing is only about 7–11°F."],
    ["nights fall to about 14 °C, an 18 °C swing;", "nights fall to about 57°F, a 32°F swing;"],
    ["summer day–night swing is only about 6 °C and it sees about three days a year above 35 °C", "summer day–night swing is only about 11°F and it sees about three days a year above 95°F"],
    ["its difference between the warmest and coldest months is about 26°C against about 33°C at Tower", "its difference between the warmest and coldest months is about 47°F against about 59°F at Tower"],
    ["a seasonal temperature range of about 26°C, against about 33°C at Tower", "a seasonal temperature range of about 47°F, against about 59°F at Tower"],
    ["temperature differences of as much as about 14 °C outside the area", "temperature differences of as much as about 25°F outside the area"],
    ["Afternoons near 17 °C and nights near 10 °C, a day–night swing of only about 7 °C, small for summer.", "Afternoons near 63°F and nights near 50°F, a day–night swing of only about 13°F, small for summer."],
    ["afternoon and night differ by about 16 °C in summer and 19 °C in winter.", "afternoon and night differ by about 29°F in summer and 34°F in winter."],
    ["the gap averages about 16 °C in summer and 19 °C in winter", "the gap averages about 29°F in summer and 34°F in winter"],
    ["afternoons near 32 °C and a day–night swing near 18 °C in the dry air", "afternoons near 90°F and a day–night swing near 32°F in the dry air"],
    ["the summer day–night swing is close to 18 °C, against about 9 °C in winter", "the summer day–night swing is close to 32°F, against about 16°F in winter"],
    ["That difference of about 5 °C matches the park’s own", "That difference of about 9°F matches the park’s own"],
    ["a usual difference of about 3–4 °C, with frost", "a usual difference of about 5–7°F, with frost"],
    ["a difference of about 3–4 °C on an average night and as much as about 6 °C, with frost", "a difference of about 5–7°F on an average night and as much as about 11°F, with frost"],
    ["The standard lapse rate of about 6.5 °C per km would explain only about 5 °C of that gap;", "The standard lapse rate of about 3.6°F per 1,000 ft would explain only about 9°F of that gap;"],
    ["That gap of 7–8 °C is more than the roughly 5 °C that the standard lapse rate would give", "That gap of 13–14°F is more than the roughly 9°F that the standard lapse rate would give"],
    ["in winter the swing is about 16 °C, from near 7 °C in the afternoon to near −9 °C before dawn", "in winter the swing is about 29°F, from near 45°F in the afternoon to near 16°F before dawn"],
    ["the summer day-night swing averages about 17 °C.", "the summer day-night swing averages about 31°F."],
    ["The 21 °C summer swing is in the record", "The 38°F summer swing is in the record"],
    ["faster than the 1.5°C rise in the surrounding air", "faster than the 2.7°F rise in the surrounding air"],
    ["coldest and warmest months average about 37 °C apart in the atlas record, against about 12 °C at Sitka.", "coldest and warmest months average about 67°F apart in the atlas record, against about 22°F at Sitka."],
    ["Alaska warmed about 1.7 °C over the past 60 years and about 3.3 °C in winter", "Alaska warmed about 3°F over the past 60 years and about 6°F in winter"],
    ["a cooling of 2–3 °C for every 300 m climbed", "a cooling of 4–5°F for every 980 ft climbed"],
    ["the warmest month averages only about 6 °C more than the coldest", "the warmest month averages only about 11°F more than the coldest"],
    ["the grid ran summer afternoons about 2 °C warm on this fog coast", "the grid ran summer afternoons about 4°F warm on this fog coast"],
    ["summer air that cools by 12 or 13°C overnight", "summer air that cools by 22 or 23°F overnight"],
  ])("difference: %s", (c, f) => {
    expect(localizeProse(c, "F", "imperial")).toBe(f);
  });

  it.each([
    ["June afternoons average about 34°C below the Huachuca Mountains.", "June afternoons average about 93°F below the Huachuca Mountains."],
    ["April afternoons average about 12 °C with nights just below freezing", "April afternoons average about 54°F with nights just below freezing"],
    ["by October afternoons are down to about 10 °C and nights about −4 °C", "by October afternoons are down to about 50°F and nights about 25°F"],
    ["afternoons are down to 24 to 25°C.", "afternoons are down to 75 to 77°F."],
    ["a temperature of −43.9 °C with gusts above 160 km/h produced a wind chill of −77.8 °C, a record", "a temperature of −47°F with gusts above 99 mph produced a wind chill of −108°F, a record"],
    ["The grid’s coldest night of an average year (about 10 °C) sits just above the USDA range", "The grid’s coldest night of an average year (about 50°F) sits just above the USDA range"],
    ["its record low of −36.1 °C is milder than", "its record low of −33°F is milder than"],
    ["The difference appears on the extreme nights: the station has seen −3°C in July and −33°C in January", "The difference appears on the extreme nights: the station has seen 27°F in July and −27°F in January"],
    ["Summer afternoons near 30 °C cool to about 14 °C", "Summer afternoons near 86°F cool to about 57°F"],
  ])("reading: %s", (c, f) => {
    expect(localizeProse(c, "F", "imperial")).toBe(f);
  });

  it.each([
    ["the lowland highs run about 11°C above the Cloudcroft record", "the lowland highs run about 20°F above the Cloudcroft record"],
    ["about 10 °F (10 °C) cooler at the top", "about 10 °F (18°F) cooler at the top"],
  ])("still a difference: %s", (c, f) => {
    expect(localizeProse(c, "F", "imperial")).toBe(f);
  });
});

// The independent review found these: right before round 31, wrong after its
// first version, or plausible in the next batch of prose.
describe("localizeProse: the wider difference rules do not catch readings, or lose differences (round 31 review)", () => {
  it.each([
    ["nights are up to 5 °C colder than at the airport", "nights are up to 9°F colder than at the airport"],
    ["temperatures up to about 8 °C warmer than the valley", "temperatures up to about 14°F warmer than the valley"],
    ["temperatures of 5 °C above normal", "temperatures of 9°F above normal"],
    ["an average low of 2 °C above freezing", "an average low of 4°F above freezing"],
    ["about 5 °C below the Blue Mountains average", "about 9°F below the Blue Mountains average"],
    ["The valley runs 5 °C above the Black Hills.", "The valley runs 9°F above the Black Hills."],
    ["a large day-night swing (30 °C by day, 8 °C at night)", "a large day-night swing (86°F by day, 46°F at night)"],
    ["a wider night gap (1.6 °C) than the grid", "a wider night gap (2.9°F) than the grid"],
    ["soak in the 38 °C warm springs", "soak in the 100°F warm springs"],
    ["a 25 °C warm spell in January", "a 77°F warm spell in January"],
    ["a swing of 16 °C in July and −9 °C nights in January", "a swing of 29°F in July and 16°F nights in January"],
    ["mornings are 3 °C warmer than at the airport and 12 °C in July", "mornings are 5°F warmer than at the airport and 54°F in July"],
    ["exceeds 35 °C a year on average", "exceeds 95°F a year on average"],
    ["it was 35 °C a decade ago", "it was 95°F a decade ago"],
    ["winter highs near 5 °C rise to 25 °C by June", "winter highs near 41°F rise to 77°F by June"],
    ["highs from 10 °C spread across the basin", "highs from 50°F spread across the basin"],
    ["the usual range is 20 °C", "the usual range is 68°F"],
    ["about 3.4–5.9 °C (6.1–10.6 °F) of warming", "about 6–11°F (6.1–10.6 °F) of warming"],
    ["a lapse rate of 6.5 °C per kilometre", "a lapse rate of 3.6°F per 1,000 ft"],
    ["cooling of 1 °C per 100 m climbed", "cooling of 5.5°F per 1,000 ft climbed"],
    ["rain eases from 0.5 to 1 inches", "rain eases from 0.5 to 1 inches"],
  ])("%s", (c, f) => {
    expect(localizeProse(c, "F", "imperial")).toBe(f);
  });
});

describe("localizeProse: small figures keep enough digits (round 31)", () => {
  it.each([
    ["About 0.3–0.6 °C of warming", "About 0.5–1.1°F of warming"],
    ["nearly flat since 1925 (−0.14 ± 0.28 mm a year)", "nearly flat since 1925 (−0.006 ± 0.011 in a year)"],
    ["Rain tapers to about 25 millimetres in May", "Rain tapers to about 1 inch in May"],
    ["with just 0.25 mm.", "with just 0.01 in."],
    ["each bring about 140–150 mm of rain", "each bring about 5.5–5.9 in of rain"],
    ["about 0.6 hectares", "about 1.5 acres"],
    ["for 5 or 6 km downstream", "for 3.1 or 3.7 mi downstream"],
  ])("%s", (c, f) => {
    expect(localizeProse(c, "F", "imperial")).toBe(f);
  });
});

// Each pair is a sentence (or part of one) from the atlas; the wrong reading is in the group's comment.
describe("localizeProse: faults found by reading every converted sentence", () => {
  const check = (name: string, pairs: Array<[string, string]>) =>
    describe(name, () => {
      it.each(pairs)("%s", (source, shown) => {
        expect(localizeProse(source, "F", "imperial")).toBe(shown);
        expect(localizeProse(source, "C", "metric")).toBe(source);
      });
    });

  // "on 2 January 79 and 9 in", "10 January 3675 to −18°F"
  check("a year is not a length, a speed or a temperature", [
    ["measured 240 mm on 2 January 2008 and 230 mm on 20 October 2013", "measured 9.4 in on 2 January 2008 and 9.1 in on 20 October 2013"],
    ["fell from 3 °C on 10 January 2024 to −27.5 °C on 13 January", "fell from 37°F on 10 January 2024 to −17°F on 13 January"],
    ["over 130 km/h in November 2014 and 188 km/h at Clark", "over 81 mph in November 2014 and 117 mph at Clark"],
    ["about 320 mm in 2002 and 2020 to 1,045 mm in 2005", "about 13 inches in 2002 and 2020 to 41 inches in 2005"],
    ["436 mm a year for 1996–2025 and 388 mm for 1991–2020", "17 in a year for 1996–2025 and 15 in for 1991–2020"],
    ["between 1500 and 2500 m", "between 4,900 and 8,200 ft"],
    ["from 1500 to 2500 m", "from 4,900 to 8,200 ft"],
  ]);

  // "1,7 in a year"
  check("a thousands comma and a decimal stay one number", [
    ["1,178.5 mm a year", "46 in a year"],
    ["2,811.6 mm of rain, 1,234.5 km away", "111 in of rain, 767 mi away"],
  ]);

  // "from 41°F down to −7°F", "a cool 29°F summer afternoon"
  check("down to, up to and an adjective before the figure", [
    ["January runs from about 5 °C down to −4 °C.", "January runs from about 41°F down to 25°F."],
    ["the summer rains bring them down to about 27 °C", "the summer rains bring them down to about 81°F"],
    ["Dry, bright and increasingly warm, up to about 27 °C in May.", "Dry, bright and increasingly warm, up to about 81°F in May."],
    ["who like a cool 16 °C summer afternoon", "who like a cool 61°F summer afternoon"],
    ["nights commonly about 3–4 °C colder, up to about 6 °C.", "nights commonly about 5–7°F colder, up to about 11°F."],
    ["can cut sea-surface temperature by up to 5 °C in days", "can cut sea-surface temperature by up to 9°F in days"],
    ["Their January nights are up to 1.2 °C warmer.", "Their January nights are up to 2.2°F warmer."],
    ["nights cool about 15 °C below the afternoon high", "nights cool about 27°F below the afternoon high"],
  ]);

  // "September afternoons near 38°F make it warmer than June"
  check("a comparative about something else leaves a reading alone", [
    ["September afternoons near 21 °C make it warmer than June.", "September afternoons near 70°F make it warmer than June."],
    ["May afternoons stay near 25 °C above a much hotter plain.", "May afternoons stay near 77°F above a much hotter plain."],
    ["August afternoons near 25 °C are warmer than the open coast", "August afternoons near 77°F are warmer than the open coast"],
    ["January mean of −25.5 °C is about 2.5 °C colder than Thompson’s", "January mean of −14°F is about 5°F colder than Thompson’s"],
    ["recorded lows of −12.5 °C and −17.5 °C are far colder", "recorded lows of 10°F and 1°F are far colder"],
    ["averaged 24 °C here and 26.5 °C at the dam above the city", "averaged 75°F here and 80°F at the dam above the city"],
    ["with about 12 °C between the average afternoon of the coldest month and that of the warmest", "with about 22°F between the average afternoon of the coldest month and that of the warmest"],
  ]);

  // "the gap shrinks to about 43°F", "warming at about 34 to 37°F"
  check("gaps, swings and amounts of warming are differences", [
    ["In winter the gap shrinks to about 6 °C.", "In winter the gap shrinks to about 11°F."],
    ["By July the gap has narrowed to about 1.9 °C.", "By July the gap has narrowed to about 3°F."],
    ["the daily swing in winter is about 19 °C", "the daily swing in winter is about 34°F"],
    ["a difference of well under 1 °C in the mean", "a difference of well under 2°F in the mean"],
    ["put Mexico’s warming at about 1.1 to 3.0 °C by 2060", "put Mexico’s warming at about 2 to 5°F by 2060"],
    ["put warming at 1.1 °C to 3.0 °C by 2060", "put warming at 2°F to 5°F by 2060"],
    ["Minnesota warmed by between about 0.6 °C and 1.7 °C", "Minnesota warmed by between about 1.1°F and 3°F"],
    ["warmed by between 0.6 and 1.7 °C", "warmed by between 1 and 3°F"],
    ["puts the rise at Inuvik at 2.3 °C", "puts the rise at Inuvik at 4°F"],
    ["rose 1.7 °C on average between 1948 and 2016, and winters rose more, 3.3 °C.", "rose 3°F on average between 1948 and 2016, and winters rose more, 6°F."],
    ["winters warmed about 3.3 °C between 1948 and 2016 and summers about 1.5 °C.", "winters warmed about 6°F between 1948 and 2016 and summers about 2.7°F."],
    ["Rose about 2.5 °C between 1979 and 2007, against about 1.5 °C in the surrounding air.", "Rose about 5°F between 1979 and 2007, against about 2.7°F in the surrounding air."],
    ["about 1.2 to 1.4 °C of extra warmth", "about 2 to 3°F of extra warmth"],
    ["the station’s nights fell about 3 °C after 2000", "the station’s nights fell about 5°F after 2000"],
    ["The raw 1 km grid ran 2–4 °C too warm at night", "The raw 0.6 mi grid ran 4–7°F too warm at night"],
    ["turned about 3 °C too warm by day and 2 °C by night", "turned about 5°F too warm by day and 4°F by night"],
    ["the airport fell to −27.8 °C", "the airport fell to −18°F"],
    ["the valley floor swings from about −28 °C to about 23 °C", "the valley floor swings from about −18°F to about 73°F"],
  ]);

  // "1,970 growing degree days …, compared with 1,077 at Emerson"
  check("every total in a growing-degree-day comparison converts", [
    ["about 1,096 growing degree days above 10 °C, compared with 1,077 at Emerson, 1,026 at Portage la Prairie, 1,016 at Winnipeg and 845 at Brandon.", "about 1,970 growing degree days above 50°F, compared with 1,940 at Emerson, 1,850 at Portage la Prairie, 1,830 at Winnipeg and 1,520 at Brandon."],
    ["only about 16 growing degree days a year (base 10 °C) in the grid record, and about 31 at the airport", "only about 30 growing degree days a year (base 50°F) in the grid record, and about 60 at the airport"],
    ["about 900 growing degree-days above 10°C and about 164 frost-free days", "about 1,620 growing degree-days above 50°F and about 164 frost-free days"],
  ]);

  // "12 mi³ of water", "4–6 m³/s", "two to 4 centimetres"
  check("volumes, flows, floor areas, speeds and unit words convert", [
    ["a store of 19 km³ of water", "a store of 4.6 cubic miles of water"],
    ["about 64 cubic kilometres of some of the purest water", "about 15 cubic miles of some of the purest water"],
    ["usually carries 4–6 m³/s, ran above 140 m³/s", "usually carries 140–210 cubic feet per second, ran above 4,900 cubic feet per second"],
    ["a flow of about 21,200 m³ per second", "a flow of about 749,000 cubic feet per second"],
    ["dropped about 99,000 m³ of sediment into Reeder Reservoir", "dropped about 129,000 cubic yards of sediment into Reeder Reservoir"],
    ["uses up to about 38,000 m³ of water a day", "uses up to about 10 million gallons of water a day"],
    ["about 490 million m³ of water", "about 129 billion gallons of water"],
    ["about 2,000 m² of floor space", "about 22,000 square feet of floor space"],
    ["about 2.5 m/s at night to about 8 m/s", "about 6 mph at night to about 18 mph"],
    ["2.84 million ha, and three million hectares", "7 million acres, and 7.4 million acres"],
    ["only about half a hectare lies inside", "only about an acre lies inside"],
    ["about 0.4 people per km²", "about 1 person per square mile"],
    ["drops by about 15 mm for every kilometre east", "drops by about 1 in for every mile east"],
    ["heavier with every kilometre up the valleys", "heavier with every mile up the valleys"],
    ["about two to three metres of peat", "about 7 to 10 feet of peat"],
    ["two to four centimetres across", "0.8 to 1.6 inches across"],
    ["8 km inland, another metre of rain", "5 mi inland, another three feet of rain"],
    ["only a centimetre or two is left", "only an inch or less is left"],
    ["stand only metres above the sea", "stand only yards above the sea"],
    ["roughly a dozen kilometres to the northeast", "roughly 7.5 miles to the northeast"],
    ["617.8 µg/m³ of fine particles; the county’s water-meter list; a court ordered meters on its wells", "617.8 µg/m³ of fine particles; the county’s water-meter list; a court ordered meters on its wells"],
  ]);

  // "logged 229, 432, 332, 10 and 12 inches", "at 21.0 and 71°F"
  check("figures sharing one unit all convert", [
    ["logged 229, 432, 332, 246 and 310 mm in 2020 to 2024", "logged 9, 17, 13, 10 and 12 inches in 2020 to 2024"],
    ["24.0, 96.0 and 37.6 mm of rain on 4, 5 and 6 December", "0.9, 3.8 and 1.5 in of rain on 4, 5 and 6 December"],
    ["much alike, at 21.0 and 21.4 °C", "much alike, at 70 and 71°F"],
    ["−23.3 °C at 15:00 and 2.2 °C at 16:00", "−10°F at 15:00 and 36°F at 16:00"],
    ["July 12.7 to 28.5 °C", "July 55 to 83°F"],
  ]);

  // 60 mm as "2 in", 90 mm as "4 in"
  check("a round figure keeps a decimal when a whole inch would be far off", [
    ["60 mm in November", "2.4 inches in November"],
    ["less than 90 mm", "less than 3.5 in"],
    ["100 mm, 200 mm and 10 km", "4 in, 8 in and 6 mi"],
    ["0.1 mm of rain", "0.004 in of rain"],
  ]);

  // "80 mph (about 81 mph)"
  check("a metric aside after a US figure is dropped", [
    ["gusts over 80 mph (about 130 km/h) in the Cody area", "gusts over 80 mph in the Cody area"],
    ["one to four feet (0.3–1.2 m) higher", "one to four feet higher"],
    ["over nine inches (about 23 cm) since 1935", "over nine inches since 1935"],
    ["a gap wind of about 25 m/s (about 90 km/h)", "a gap wind of about 56 mph"],
    ["Tunnel Mountain (1,690 m) rises", "Tunnel Mountain (5,545 ft) rises"],
  ]);

  // "50°F on the grid, just short of the 50°F that would make it Dfb"
  check("two readings compared in one sentence do not print alike", [
    ["averages 22.1 °C, just above the 22 °C line.", "averages 71.8°F, just above the 71.6°F line."],
    ["July afternoons average 25.6 °C, a shade below Winnipeg airport’s 25.8 °C.", "July afternoons average 78.1°F, a shade below Winnipeg airport’s 78.4°F."],
    ["near 22 °C in June. Later it is 22.1 °C.", "near 72°F in June. Later it is 72°F."],
    ["afternoons 1.5 °C cooler and nights 1.8 °C milder", "afternoons 2.7°F cooler and nights 3°F milder"],
  ]);

  // Ranking notes come in inches already: "23 in in Jul–Sep vs 1.0 in in Dec–Feb"
  check("text without a metric figure is tidied too", [
    ["23 in in Jul–Sep vs 1.0 in in Dec–Feb", "23 inches in Jul–Sep vs 1.0 inches in Dec–Feb"],
  ]);

  check("a year before a comma stays a year; two heights both convert", [
    ["On 26 November 2015, 30 and 40 mm fell.", "On 26 November 2015, 1.2 and 1.6 in fell."],
    ["It opened in 2011, 5 and 8 km from town.", "It opened in 2011, 3.1 and 5 mi from town."],
    ["Snow lies until 1800 to 2000 m.", "Snow lies until 5,900 to 6,600 ft."],
  ]);

  check("a small figure after \"rise up to\" is a change, a large one a reading", [
    ["Temperatures can rise up to 5 °C in an hour.", "Temperatures can rise up to 9°F in an hour."],
    ["Afternoons climb up to 35 °C.", "Afternoons climb up to 95°F."],
  ]);
});
