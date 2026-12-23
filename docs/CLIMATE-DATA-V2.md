# Climate Data V2 — methodology

Terraclima’s default “Now” layer is a **rolling 1996–2025 climatology** derived from Daymet V4 R1 daily 1 km data. It is **not** a WMO standard normal. The official **1991–2020** WMO normal is retained as the same-source comparison/reference period.

## Sources and roles

| Role | Source | Policy |
|------|--------|--------|
| Canonical cross-border climate | Daymet V4 R1 (ORNL DAAC) | Single Pixel API; record software version, grid elevation, response hashes |
| Official validation | NOAA/GHCN-D & normals (USA); ECCC (Canada); SMN/WMO (Mexico) | Validate the grid. A reviewed station correction (below) is the only way a station changes it, and the profile names the station |
| Humidity reference | NOAA ISD hourly dew points | Scale Daymet vapour pressure month by month (below) |
| Fallback / QA | ERA5-Land | Only for Daymet failure, offshore/land-mask exceptions, or independent QA |
| US diagnostic | PRISM | May validate difficult US terrain; not cross-border truth |
| Historical comparator | WorldClim 2.1 (1970–2000) | Not used as “current” provenance |
| Future scenarios | NASA NEX-GDDP-CMIP6 | Ensemble median + P10/P90; research/screening only |

## Aggregation formulas

- **Monthly high/low:** mean of daily `tmax` / `tmin`
- **Monthly precipitation:** each year’s monthly total, then average yearly totals
- **`annualPrecipMm`:** always equals the sum of the twelve monthly normals
- **Relative humidity:** from Daymet vapor pressure + daily mean temperature (Magnus); clamp only after flagging impossible inputs. Daymet's vapour pressure runs too dry wherever moist air outlasts the rain, so it is first scaled month by month to hourly dew points from a representative ISD station (`scripts/climate-data/station-humidity.ts`, `data/climate-v2/stations/humidity-bias.json`): within 40 km for 183 places, a reviewed regional station for 17 more
- **Heat index and wet-bulb** (the profile's **Heat and humidity** section; `src/lib/comfort-precision.ts`): the afternoon high paired with the humidity of the afternoon, found by holding the dew point constant, not with the daily-mean humidity. The heat index is the NWS formula and is not floored at the air temperature, so in very dry air it reads a little below the thermometer
- **Solar resource:** `srad × dayl ÷ 1_000_000` → MJ/m²/day (not observed sunshine hours)
- **Sunshine share:** station sunshine records where a place has one. Elsewhere the share of possible sunshine is estimated from the clearness index (solar energy at the ground ÷ top-of-atmosphere radiation), with a line fitted to the 1,542 place-months that have both (`estimatedSunshinePct` in `src/lib/climate-metrics.ts`); mean error against station records is 8.7 points. The “Sunniest winters” ranking says which basis each figure rests on
- **Frost-free season:** the median, over the years, of the season between the last spring freeze and the first autumn freeze (not 365 minus a count of frosty days)
- **Growing degree days:** base 10°C in source, shown as base 50°F
- **Snowpack:** Daymet `swe` → snowpack days / mean / max SWE — **never** relabeled as snowfall cm
- **Chill hours:** not generated from daily data; keep hourly-source values or mark unavailable
- Daymet years always have **365** days (leap day kept; Dec 31 dropped in leap years)

## Periods

- `rolling-1996-2025` — default Now / Recent
- `wmo-1991-2020` — comparison receipt (JJA high, winter low, annual precip change). The winter figure (`janLowDeltaC`) is the January mean low, labelled **January low** in the interface

## Validation

Station candidates: ≤75 km, ≤300 m elevation delta, ≥24 usable years, ≥80% valid days for included months. Prefer ≤25 km / ≤150 m. Validated when annual temperature MAE ≤2°C and precip bias ≤30%; otherwise `reviewed-exception` or `grid-only` (Tier C).

## Station corrections

The 1 km grid smooths away the local effects the atlas is about: cold-air pools, fog coasts, lake shores, rain shadows. A place is corrected only where a representative GHCN-Daily station sits beside it: within 15 km and 100 m of elevation, with 15 or more overlapping years and no disagreeing neighbour. The station-minus-grid difference for each calendar month is added to the grid's daily Tmax/Tmin, and precipitation is scaled by the station/grid ratio, before normals are aggregated, so frost days, growing degree days and the rest follow (`scripts/climate-data/lib/station-correction.ts`, `data/climate-v2/stations/station-bias.json`). `precipFromYear` limits a precipitation ratio to the years after a grid drifted from its station (Whitehorse, Palenque). Where only the nights disagree, the Tmax differences are set to zero (Ojai, Jackson, Prescott, Port Townsend). A monthly shift moves every night of a month equally, so it closes most of a gap in frost nights but not all of a gap in frost-free days, which depends on a few very still nights; the place text then quotes the station’s own season too. 110 places carry a correction, with the station named; 62 of them show “validated”, 43 “reviewed-exception” and 5 “grid-only” (see the confidence rule below); 123 more are validated without one, because the grid already agrees with a station (`station-map.json`). A station outside the tolerances does not correct the grid, even when it disagrees (Lone Pine against Independence, 25 km away).

### Grids that break part-way through the record

NOAA's copies of many Mexican station files end around 2012. Daymet reads those copies, so from then on it fills the gap from farther away. In the pixels of most of the 44 Mexican places (39 now carry a correction for it) its temperature or its rain changes at that point while the stations themselves, whose full files the Servicio Meteorológico Nacional (SMN) still publishes, show no such change. Across Mexico the gauges' rain after 2012 was about 5 % higher than before; Daymet's fell to a quarter at Xilitla, a third at Álamos and half at Cuernavaca. Afternoons and nights jump by 1 to 9 °C (Creel most of all). The United States and most of Canada show no systematic break, but single pixels have one: Atlin, Haida Gwaii, Juneau (rain, from about 2003) and Avalon (summers and rain, 1997 to 2003).

`grid-breaks.json` holds the reviewed plan: which station, which method, and why. `scripts/climate-data/period-bias.py` works out the figures and writes them to `station-bias.json` (`precipPeriods`, `tempPeriods`):

- **Years are split at the break**, found as the year between 2010 and 2016 that best separates the station/grid series into two levels, or given in the plan. Each side gets its own correction.
- **Rain has twelve ratios per period** (gauge total ÷ grid total over the same days, months with 25 or more valid days, five or more gauge years in every month; three for Palenque). Each month leans on the period's annual ratio with the weight of 25 mm of grid rain, so a nearly rainless month cannot swing it, and the twelve are scaled to keep the period's total.
- **Temperature has a monthly difference per period**, from 90 or more paired days in each month. It is corrected where a station within the rules shows the grid stepping by 1 °C or more at the break, in the yearly mean, in June–August afternoons or in December–February nights. Parras and La Ventosa have no such step, so one difference serves the whole record. Where stations agree about nights but not about afternoons, only the nights are corrected (Taxco, Puerto Vallarta).
- **The size of a temperature step can come from many stations** (`stepFromNeighbours`). A single station can move, change its hours or its instrument, and then its own step is copied into the place's record. Where the corrected record still stepped by 1 °C or more against the other stations within 40 km, the place's station keeps the level over the whole record and the median of all of them gives the step, month by month (smoothed over three months). This is used at San Miguel de Allende, Zacatlán and Valle de Guadalupe (day and night), at Cuernavaca, Xilitla, Valle de Bravo, Ajijic, Bacalar, Cuatro Ciénegas, Tapalpa and Toluca (afternoons), and at Taxco, San Cristóbal and Puerto Vallarta (nights). La Paz's nights make no step at all (`oneLevel`).
- **Single days are left out of a rain ratio** (`excludeDays`) when a gauge's total cannot be believed: 75 mm or more, at least 8 % of all the rain it gives that month in the period, while three or more other gauges within 30 km and the grid had a quarter of it or less. Monterrey's 533 mm of 26 July 2020 (Hurricane Hanna; the other gauges had 34 to 360 mm) and one April day at Mazatlán are named exceptions.
- **SMN's own daily files are used** rather than NOAA's shortened copies. Puerto Vallarta's nights come from NOAA's daily summaries of the airport's round-the-clock reports (`GSOD` ids). Totals above 600 mm in a day and months that repeat another month's daily rain are dropped. Coordinates come from SMN's file headers; Ensenada's longitude misprint is corrected in the plan. The distance, height and neighbour rules above still apply.
- **Drift only** (`"method": "drift"`): where no single gauge represents the place (Puerto Vallarta, Pátzcuaro, Durango, Haida Gwaii), only the change in the station/grid ratio at the break is repaired, from gauges within 30 km, and the place keeps the grid's own level.
- **Held at gauge level** (`"basis": "held-at-gauge-level"`): Atlin's gauge stopped in 2021 and the grid then doubled its precipitation. Those years are scaled, month by month, to the corrected mean of 2011–2020, so they add no information.
- **Changes since 1991–2020 that come from an unrepaired break are withheld** (`shiftWithheld` in `grid-breaks.json`, which gives the tests and the reason for each place). `recentShift` is then `null` for that figure: the profile says that it is not shown, and the 2050 scenarios subtract nothing. It covers breaks that nobody could repair, and changes that rest on how the break was repaired: every figure the checks below put in doubt, before or after the repair. 34 places have at least one figure withheld; the list with reasons is in the file.

### Three checks on every correction

`python3 -I scripts/climate-data/period-bias.py --check --write` compares every corrected place with the other stations within 40 km (up to 55 in Mexico) and writes `break-check.json`. A test fails if a finding has no answer in the plan.

1. **Single faulty years.** Grid minus station, and grid and station each minus every neighbour, are compared with the same difference in the six years either side. If the grid leaves its own level by 4 °C or more over a year, against at least three neighbours (or one, if the place's own station agrees), the year is a **grid fault** (`gridFaultYears`): Hermosillo 2022 and 2025, Phantom Ranch 2008, Cuatro Ciénegas 2011, Mazamitla 2012, Creel 2011. Such a year stays out of the fit and out of every temperature average and count, and out of humidity, sunshine energy and snow water, which Daymet derives from its temperatures. Rain keeps it. The averages then rest on 28 or 29 years, and the record's `completeness` says so. If the station leaves its level by 4 °C or more in the year or any season while the grid does not, it is a **station fault** and only the fit leaves it out (`excludeYears`): Álamos 2019, San Miguel 2006–2007, Bacalar 2014–2016, La Ventosa in six years, Todos Santos in four, and single years at Tequila, Zacatecas, Toluca, Valle de Guadalupe and Felton.
2. **Steps that remain.** For each neighbour with four or more years of every month on both sides of the break, the change in record minus neighbour is worked out before and after correction; the median counts. A remaining step of 1 °C in June–August afternoons or December–February nights, or of 15 % in rain, puts the matching change since 1991–2020 in doubt, and it is withheld. This applies to Mexico and to the Canadian places with a rain break. The other corrected places in the United States and Canada carry one correction for the whole record, which cannot make a step.
3. **The change itself** (`changeError`). The step check compares only the means before and after the break, so it misses a grid that moves again inside one correction period. The two climate periods differ only in 1991–1995 and 2021–2025, so for places corrected in two periods the change in record minus station between those five-year means, divided by six, is the error in the published change (three or more years of every month at each end). The change is withheld when the place's own station puts the error at 0.3 °C or more and the median neighbour does not point the other way, or when no neighbour can test the correction at all. This finds two places the step check passed. At Ensenada the grid's summer afternoons rise by about 4 °C against the dam near 2019; the record showed +0.5 °C where the dam shows no change. At Creel the grid also drops in 1999, and no other station lies within 40 km; its −0.4 °C in summer and +0.2 °C in January were both of the opposite sign to most stations 97 to 127 km away.

| Remaining step, °C (grid → one station → now) | June–August afternoons | December–February nights |
|---|---|---|
| San Miguel de Allende | +0.8 → −1.2 → +0.1 | +1.4 → −0.9 → 0.0 |
| La Paz (nights) | | +0.5 → +1.9 → +0.5 |
| Valle de Bravo | +3.0 → +1.4 → +0.3 | |
| La Ventosa | +0.5 → −3.6 → +0.6 | −0.6 → −3.0 → −0.4 |
| Tapalpa | +3.2 → +2.7 → +0.6 | |
| Cuernavaca | +1.4 → +1.8 → +0.1 | |
| Zacatlán | +3.4 → −1.4 → +0.1 | +0.6 → −1.4 → −0.2 |
| Taxco (nights) | | −3.0 → +1.4 → 0.0 |
| Puerto Vallarta (nights) | | +0.8 → −1.2 → −0.6 |

The third figure is small wherever the neighbours set the step, so it shows that the repair was carried out, not that it is right; for that reason those changes stay withheld too. What the checks cannot settle is the level. At Valle de Bravo and Tapalpa the station's own afternoons rose by about 3 °C against its neighbours, so afternoons there are uncertain by about 1 °C, and both are held at moderate (`tempDoubt`). Rain keeps each gauge's own level even where a step remains. At Mazamitla and Orizaba that step is large and `precipDoubt` says so. Tapalpa's rain has one ratio for the whole record, because two made a step the grid does not have. Seasons in which the grid is off by 3 to 5 °C are common in central Mexico after 2012 (spring 2023, winter 2025); they are part of the later level and are not left out.

*Why twelve ratios, and how sure that is.* Twelve ways of forming the ratio were compared on 64 gauge periods (32 before a break, 32 after). The error is the mean monthly miss as a share of the year's rain. Predicting years the fit never saw, the chosen method does about as well as one ratio per period (16.4 % against 16.0 % before the break, 33.8 % against 31.9 % after it), and raw monthly ratios do worse (20.4 % and 47.4 %). Predicting the whole period's monthly means from the share of years each gauge really covers, it does much better than one ratio (6.2 % against 10.9 %, and 11.5 % against 22.5 %). That second test includes the fitted years, because they make up most of the period being described. So the monthly means are sound where the gauge covers most years, and the filled-in years are no better than a single ratio would make them. The method was picked after seeing both tests.

**Confidence.** A place whose rain needed a correction beyond the 30 % allowed for “validated”, whose ratios rest on fewer than eight gauge years in some month, or which has a drift-only or held correction, is “reviewed-exception” (moderate). `precipDoubt` marks rain that stays doubtful: Qualicum Beach (four gauges within 15 km give 770 to 1,290 mm), Creel (too few gauge years) and Haida Gwaii (the village's own gauge, about 1,730 mm a year, closed in 1948) are “grid-only” (low), as are Puerto Escondido, Real de Catorce and Cuauhtémoc, where nothing usable is near enough. `tempDoubt` does the same for temperature: Mazamitla and Durango, where the grid turns 1.4 to 2.3 °C too warm and no station can correct it, are low; Valle de Bravo and Tapalpa are moderate. Creel's temperature is doubtful too: its corrected summer days and nights run 2 to 3 °C below the town's station in 1999–2012, but no January days and few winter ones remain to correct those years on their own, so its thirty-year summer figures are probably about 1 °C too low (it is low already, for its rain). Zacatlán, Xalapa, the Sunshine Coast and Churchill are held at moderate because their gauges cover few years, stand outside the town or closed. The 30 % limit applies to every correction, so thirteen places in the United States and Canada moved from high to moderate with unchanged figures.

**Humidity.** Daymet's vapour pressure comes from its nights, so it breaks with them. Mexican places have separate dew-point ratios for 1991–2012 and 2013–2025 (`periods` in `humidity-bias.json`). Twelve that had none, and so showed 20–30 % humidity in the dry season, now follow a reviewed regional station, up to 140 km away or 750 m higher or lower. On ten Mexican station pairs 315 to 763 m apart in height, moving vapour pressure with the 2.5 km scale height missed the measured value by 12.5 % on average and by 22 % at the 90th percentile, against a factor of two to three in the uncorrected grid. Real de Catorce has no station within 150 km and stays uncorrected.

## Pipeline commands

```bash
npm run climate:data:update -- --through=2025   # fetch + generate + verify + audit
python3 -I scripts/climate-data/period-bias.py --write  # refit places in grid-breaks.json (needs numpy)
npm run climate:data:verify                     # offline hash/manifest checks
npm run climate:data:audit                      # shadow-diff + human audit report
```

Raw Daymet CSVs live in `.cache/daymet/` (gitignored). Committed artifacts: `data/climate-v2/manifest.json`, `src/data/generated/climate-v2/records.json`, and audit reports under `data/climate-v2/audit/`.

## Freshness

A monthly read-only workflow checks whether Daymet’s latest complete calendar year advanced. When it advances, regenerate a candidate rolling window and open a PR only if checks pass. Never auto-merge.

## Known limitations

- Ensenada's two correction periods match the dam's thirty-year monthly means within 0.2 °C but not its single years: summer afternoons run about 2 °C below the dam in 2013–2018 and 2 °C above it in 2019–2025. Its record shows 5.5 frost nights, 28.8 nights above 20 °C and 2.6 days above 35 °C a year; the dam had two nights at or below 0 °C in thirty years, about 7 warm nights and 1.4 hot days a year. A split at 2019 would not rescue the change, because 1991–1995 also stands about 1 °C below the dam
- 1 km Daymet pixels can misrepresent steep terrain, gorge floors, and coastal exposure
- A monthly rain ratio scales every wet day, so the wettest-day and five-day figures of places with a large ratio are rough; the number of dry days still comes from the grid
- A monthly temperature difference fits the mean of the nights, not the few coldest ones: San Miguel de Allende's corrected record shows 1.5 frost nights a year and a frost-free year, while its station, counted the same way (below 0 °C), gives about 3.7 nights and 357 days
- Zacatlán's rainy-season humidity (up to 95 %) combines its cool station days with dew points from Tulancingo, 45 km away, and may be a few points high
- Humidity is grid vapour pressure scaled to a station's dew points, not a station RH record at the place itself
- Solar resource is not observed sunshine hours; the sunshine share estimated from it carries a mean error of about 9 points
- NEX-GDDP ensemble deltas require authenticated/open ingest; places may show `projection.status = unavailable` until ensemble assets are committed
- Risk fields (flood, coastal, wildfire, smoke, landslide) remain editorially sourced in this program
