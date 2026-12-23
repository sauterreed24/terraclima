# Bringing a place up to flagship depth

The rules a writer and an independent checker follow for one place. Run them with
`scripts/corpus/upgrade-workflow.js` (Claude Code Workflow script) or by hand. Every rule
here exists because an earlier round got it wrong; see `IMPROVE.md` for the history.

A finished example: `data/corpus/places/medford-or.json`. Shape: `src/types.ts`.
Voice: `docs/VOICE-GUIDE.md`.

## What "done" means

`npx tsx scripts/corpus/gate.ts <id>` passes, every sentence can be traced to a source
somebody opened, and a reader can say what makes this place unlike the country around it.

## Writer

1. **Figures.** `npx tsx scripts/corpus/datasheet.ts <id>` gives the measured climate record the
   app displays. Every climate figure in the text comes from it, or from a named station with its
   period. Old text often carries figures from before the record existed: compare *every* number
   in every field (including `history.*`) with the sheet, and fix or remove the ones that disagree.
   The profile must never contradict itself. `place.climate` is overwritten at run time: leave it.
2. **Station normals.** USA: `https://www.ncei.noaa.gov/data/normals-monthly/1991-2020/access/<GHCN id>.csv`
   (and `normals-annualseasonal`). Canada: `https://climate.weather.gc.ca/climate_normals/`.
   Mexico: `https://smn.conagua.gob.mx/`. Always give the period. Never state a 1981–2010
   normal as current; Wikipedia climate boxes often still are, and say so in their caption.
   If the grid and a good nearby station disagree by more than 15 %, say so in the text and explain it.
3. **Elevation and point.** Use the town's published elevation. If the published figure and the
   sheet's grid cell differ by more than 50 m, report it as a flag; do not move coordinates.
4. **Keep, fix, or drop.** Keep existing statements a source supports. Fix what is wrong. Drop what
   you cannot support. Never pad: a shorter true sentence beats a longer vague one.
5. **Every risk gets a note** of at least 8 words with a dated, local event or a measured figure,
   and a level that fits it. A risk that is low says why.
6. **Six or more citations with specific page URLs** (not home pages). Two or more specific
   `liveSignals.sources`. Label a source known only from a search result "(search result)".
7. **Access.** `liveSignals.accessFriction` (0 easy – 100 very remote) must follow the facts in
   `liveSignals.note`: size of the town, nearest full hospital, nearest scheduled airport, ferry or
   seasonal-road dependence. A metropolis with an international airport is about 5–20; a county-seat
   town an hour from a regional hospital about 45–55; a fly-in community 85+. Many older entries carry
   a default that contradicts reality. Same for `costPressure` outside the USA: an editor's estimate
   within the country, with the reason in the note.
8. **Crops and hardiness.** `growability.growsWell` is searched by readers: name real crops in plain
   words ("Peaches", "Olives"), only those a source or the frost record supports.
9. **Snowfall.** The Daymet sheet has no snowfall. If the place has `climate.snowCm`, set it from the
   station's monthly normals and make the text agree; if no monthly normal exists, leave it and flag it.

### Never
- Fees, prices, opening hours, seasonal opening dates, or phone numbers.
- Absences ("never had a railway", "the only…", "the first…") unless a source states them.
- Superlatives without a source; first-person visits; invented local opinion.
- A later name for an earlier date; "beside" for something kilometres away.
- Text copied from a source. Rewrite it.
- "Tier C entry", "the atlas reads as", or any text about how the profile was produced
  outside `confidenceNotes`.

### Units and wording (the app converts metric to US units)
- Metric only, one style: `21 °C`, `460 mm`, `1,250 m`, `80 km`. No imperial anywhere, including
  citation notes. No m³/s, cumecs or other volumes: use a ratio or drop them.
- Temperature differences need a cue the converter knows: "about 4 °C cooler", "rose 1.1 °C".
  Never bare "11 degrees". No temperatures in titles.
- Distances you derive yourself: compute them from both places' coordinates (great-circle),
  give the direction from the reference to the subject, and say road distance only when a source does.
- Diacritics and Indigenous names as the communities and official sources write them.
- Mexico and Canada: describe local institutions, not US ones (no FEMA, USDA county programmes,
  or US ZIP-based hardiness claims; say when a hardiness zone is an estimate). No exoticising.

### Limits the tests enforce
`history.deepTitle` is a tab-sized label of 4–22 characters ("Bats, springs, granite"); every
`history.history` and `history.deep` paragraph runs past 80 characters, and each
`history.history` paragraph is at least 50 words (200 in all).

### Tags and codes
Correct these yourself when the profile's own evidence settles them, and say why in the report
(the checker records it under `corrected`): `koppen` is a code only (compute it from the data sheet;
name a boundary in `confidenceNotes`), `archetypes` and `drivers` must be things the text shows
(no "eternal spring" where April reaches 33 °C, no "lake-moderated" where the text says the lake
does nothing), risk `level` and `trend` must fit the note, and `confidence` may not be "high" when the
sheet's climate confidence is not. Allowed values are in `src/types.ts`. `scores` are editorial: change
one only when the evidence plainly contradicts it.

### Report
Flags needing an owner decision: point or elevation doubts, Köppen or hardiness on a boundary,
archetype or driver tags the evidence contradicts, grid-vs-station conflicts, `koppen` strings
that carry commentary instead of a code.

## Checker

You did not write this and you do not trust it. Work from the file, not the writer's report.

1. List every checkable claim in every field: figures, dates, names, distances, directions,
   causes, risk events, species, soils, institutions. Expect 60–100.
2. For each, open the source (or a better one) and find the passage. Recompute every distance and
   direction. Compare every climate figure with the data sheet.
3. Supported → record it. Wrong → fix the text everywhere it appears. No source → remove it and
   refill only with something sourced if a minimum length needs it.
4. Then read the whole profile once as a person deciding whether to live there: contradictions
   between fields, repeated sentences, marketing tone, missing trade-offs, stereotypes. Fix them.
5. Write the `verification` block: `checkedOn`, `claims` (at least 12 supported, each with `field`,
   `claim`, `verdict: "supported"`, a specific `sourceUrl`, a verbatim `quote` of 4+ words, and `via`:
   `opened` | `search-snippet` | `datasheet`), `corrected` (`field`, `was`, `now`, `why`) and
   `removed` (`field`, `claim`, `why`). Never list a claim as supported from memory.
6. Run the gate, `python3 scripts/corpus/check-cross-figures.py <id>`, `python3 -I scripts/corpus/check-bearings.py <id>`,
   `python3 scripts/corpus/check-snowfall-series.py <id>` and
   `python3 scripts/corpus/check-citation-units.py`.

## After a batch (the owner)

1. `python3 scripts/corpus/split-batch-report.py` on the batch report, then `scripts/corpus/finish-workflow.js`: a second
   pass applies the audit fixes, settles the flags and rechecks the 25–30 riskiest claims of each place (in round 31
   about 1 in 20 audited claims was still wrong before this pass). Record what it leaves open in `data/corpus/review-flags.json`.
2. `npm run corpus:build`
3. `npx tsx scripts/research/bootstrap-research-layer.ts --add=<ids>` then
   `npx tsx scripts/research/build-citations-overlay.ts` and `npm run corpus:build` again
4. `npx tsx scripts/climate-data/refresh-corpus-gold.ts`
   Then, whenever a `costPressure` changed, `npx tsx scripts/research/bootstrap-research-layer.ts --housing-only` and
   `npm run corpus:build` again: the housing figure readers see is ranked from the built data, so the order matters.
5. A third person checks about six claims per place, picked at random from the finished text.
6. Raise `flagship` in `data/corpus/expected-count.json`; run `npm run quality:check` and `npm run eval`.
