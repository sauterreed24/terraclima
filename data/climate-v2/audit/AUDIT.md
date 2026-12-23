# Climate Data V2 Audit Report

Generated: 2026-12-23T00:32:56.515Z

## Coverage
- Authored places: 275
- Generated V2 records: 275
- Missing: none

## Validation status
- validated: 185
- grid-only: 40
- reviewed-exception: 50

## Shadow diff (authored vs Daymet 1996–2025)
- Temperature outliers (|Δ| > 2°C annual high or low): **68**
- Precipitation outliers (|bias| > 30%): **18**
- Elevation outliers (|Δ| > 250 m): **0**

Large differences are a **review queue**, not automatic proof either value is wrong.

## Template retirement
- Exact duplicate humidity array groups: 0
- Exact duplicate solar array groups: 0

## Unexplained items
- none (elevation mismatches have documented climate-anchor overrides; temp/precip deltas are the reviewed queue below)

## Review queue policy
Authored-vs-Daymet outliers are **not** auto-corrected. Runtime uses Daymet 1996–2025, except where a reviewed GHCN-Daily station beside the place shows the grid missing a local effect (cold-air pool, fog coast, lake shore, rain shadow): those places use Daymet bias-corrected month by month to that station (`stations/station-bias.json`, status "validated"; a regional stand-in for rain or a coastal stand-in for temperature is a "reviewed-exception"). Relative humidity uses Daymet vapour pressure scaled month by month to the nearest representative ISD station's hourly dew points where one exists (`stations/humidity-bias.json`); Daymet's aridity correction otherwise runs far too dry on fog coasts and through dry seasons. See `stations/reviewed-exceptions.json` for named causes (terrain, coastal-exposure, zone-vs-town, elevation-mismatch, authored-blend-divergence, station-mapping-pending).

## Priority review IDs
- honolulu-hi
- mount-charleston-nv
- lone-pine-ca
- real-catorce-mx
- ensenada-mx
- iqaluit-nu
- prince-rupert-bc
- bishop-ca
- silver-city-nm
- driggs-id
- traverse-city-mi
- ithaca-ny
- boulder-co
- grand-marais-mi
- santa-cruz-felton-ca
- point-reyes-ca
- truckee-ca
- mammoth-lakes-ca
- fort-davis-tx
- marfa-tx
- cloudcroft-nm
- crested-butte-co
- hood-river-gorge
- redfield-ny
- stanley-id
- friday-harbor-wa
- leavenworth-wa
- tucson-az
- juneau-ak
- kailua-kona-hi
- alta-ut

See `shadow-diff.json` for full outlier tables and `RANK-DIFF.md` for lens movement >25 places.
