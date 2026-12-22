// ============================================================
// Profile-only place fields, one small file at a time.
// ============================================================
//
// Sources, confidence notes, the climate-change outlook, In depth chapters and
// the long texts are not needed to draw the atlas list or map.
// They load per group of at most 9 places when a profile opens, and for every group
// once the page is idle. Compare and exports need only counts (profile-stats). `profileExtrasThenable` gives React's `use` a stable
// promise; `withProfileExtras` returns the place with its fields once they
// have arrived (or the place unchanged when they have not, or it already has
// them, as test fixtures do).
//
// Importing `places.full` (tests, scripts) primes every group.
// ============================================================

import type { Place } from "../../types";
import { addDeferredSearchProse, experienceSearchParts } from "../places";
import { PROFILE_FIELD_LOADERS } from "../generated/corpus/groups";
import { SITE_HISTORY_GROUP_BY_ID } from "../site-history/group-index";
import type { SiteHistoryGroup } from "../site-history/registry";
import type { ProfileFields } from "../../lib/profile-stats-compute";
import { cropWordsOf } from "./crop-words";
import { applyPlaceNotes } from "./merge";

type Group = SiteHistoryGroup;
type GroupData = Record<string, ProfileFields>;

// One generated file per group (≈23 places): `npm run corpus:build` writes
// them from the corpus files.
const GROUP_LOADERS: Record<Group, () => Promise<GroupData>> = PROFILE_FIELD_LOADERS;
const ALL_GROUPS = Object.keys(GROUP_LOADERS) as Group[];
const groupOf = (place: Pick<Place, "id">): Group | undefined => SITE_HISTORY_GROUP_BY_ID[place.id];

const loaded = new Map<Group, GroupData>();
const loads = new Map<Group, Promise<boolean>>();
const merged = new WeakMap<Place, Place>();

type Thenable = Promise<boolean> & { status?: "pending" | "fulfilled"; value?: boolean };
const thenables = new Map<Group, Thenable>();
/** Groups whose download failed; their settled thenable is kept until a new open retries. */
const failed = new Set<Group>();

const hasFields = (place: Place) => place.citations !== undefined;

/** Hand a loaded group's experience copy, In depth chapter text and crop list to search. */
function indexChapters(data: GroupData): void {
  for (const [id, fields] of Object.entries(data)) {
    const notes = fields.placeNotes;
    addDeferredSearchProse(
      id,
      experienceSearchParts(fields.experience),
      (fields.deepSections ?? []).map(sec => `${sec.title} ${sec.paragraphs.join(" ")}`),
      notes ? {
        settlement: notes.settlementNotes, activity: notes.activityNotes, contrast: notes.contrastNotes,
        immersive: notes.immersive, distinct: notes.distinct, relief: notes.relief,
      } : undefined,
      cropWordsOf(notes?.growsWell),
    );
  }
}

/** Put every place's finished fields in the cache (tests, scripts via `places.full`). */
export function primeProfileExtras(fieldsById: Record<string, ProfileFields>): void {
  for (const group of ALL_GROUPS) {
    const data: GroupData = {};
    for (const [id, fields] of Object.entries(fieldsById)) if (SITE_HISTORY_GROUP_BY_ID[id] === group) data[id] = fields;
    loaded.set(group, data);
    indexChapters(data);
    thenables.delete(group);
    failed.delete(group);
  }
}

/**
 * 110 shorter entries carry one stock note that credits "published normals
 * (NOAA / ECCC / SMN)" and "PRISM / WorldClim grids" for figures that come from
 * Daymet. Readers get the true source; a note written for one place is kept.
 */
export function readerSourceNote(note: string): string {
  return note.startsWith("Tier C entry — editorial screening grounded in published normals")
    ? "Climate figures come from a daily climate grid (Daymet, 1996–2025), corrected to a weather station where one is close enough. The local detail is an editor’s reading of the place, not a measurement."
    : note;
}

/** The place with its profile-only fields if they have arrived; otherwise the place as given. */
export function withProfileExtras(place: Place): Place {
  if (hasFields(place)) return place;
  const group = groupOf(place);
  const fields = group ? loaded.get(group)?.[place.id] : undefined;
  if (!fields) return place;
  let out = merged.get(place);
  if (!out) {
    const { placeNotes, ...rest } = fields;
    if (rest.confidenceNotes) rest.confidenceNotes = readerSourceNote(rest.confidenceNotes);
    out = applyPlaceNotes({ ...place, ...rest }, placeNotes);
    merged.set(place, out);
  }
  return out;
}

/**
 * Download the group file for `place`. Resolves true once its fields are
 * available, false when the download failed (never rejects). It does not
 * reset a profile's settled failure: only `retryFailedProfileExtras` (a profile
 * opening) does, so background calls never make an open profile re-download.
 */
export function loadProfileExtras(place: Pick<Place, "id">): Promise<boolean> {
  const group = groupOf(place);
  if (!group) return Promise.resolve(false);
  if (loaded.has(group)) return Promise.resolve(true);
  let load = loads.get(group);
  if (!load) {
    load = GROUP_LOADERS[group]().then(
      data => {
        loaded.set(group, data);
        indexChapters(data);
        return true;
      },
      () => {
        loads.delete(group);
        return false;
      },
    );
    loads.set(group, load);
  }
  return load;
}

/** Same as `loadProfileExtras` for several places; each group file is fetched once. */
export async function loadProfileExtrasFor(places: readonly Pick<Place, "id">[]): Promise<boolean> {
  const firstOfGroup = new Map<Group, Pick<Place, "id">>();
  for (const p of places) { const g = groupOf(p); if (g && !firstOfGroup.has(g)) firstOfGroup.set(g, p); }
  const results = await Promise.all([...firstOfGroup.values()].map(loadProfileExtras));
  return results.every(Boolean);
}

/**
 * A promise for React's `use` that is the same object on every render, and
 * already fulfilled when the file is cached (or the place carries its fields),
 * so an open profile does not suspend again.
 */
export function profileExtrasThenable(place: Place): Promise<boolean> {
  const group = groupOf(place);
  if (!group || hasFields(place) || loaded.has(group)) {
    const done = Promise.resolve(true) as Thenable;
    done.status = "fulfilled";
    done.value = true;
    return done;
  }
  const existing = thenables.get(group);
  if (existing) return existing;
  const pending = loadProfileExtras(place) as Thenable;
  pending.status = "pending";
  void pending.then(ok => {
    pending.status = "fulfilled";
    pending.value = ok;
    // Keep a failed thenable: re-renders show the profile without these
    // fields instead of suspending and re-requesting in a loop.
    if (!ok) failed.add(group);
  });
  thenables.set(group, pending);
  return pending;
}

/**
 * Every group's file, for Climate Trips (which shows risk and soil notes for every place). Resolves
 * true when all are in, false if any failed; never rejects. Cached files resolve at once; a group whose
 * download failed is asked for again on the next call (a later visit to Trips).
 */
export function loadAllProfileExtras(): Promise<boolean> {
  return Promise.all(ALL_GROUPS.map(group => {
    const id = Object.keys(SITE_HISTORY_GROUP_BY_ID).find(placeId => SITE_HISTORY_GROUP_BY_ID[placeId] === group);
    return id ? loadProfileExtras({ id }) : Promise.resolve(true);
  })).then(results => results.every(Boolean));
}

/** For a view that rendered without the fields because the download failed: try once more. */
export async function retryFailedProfileExtras(place: Place): Promise<boolean> {
  const group = groupOf(place);
  if (!group || !failed.has(group)) return false;
  failed.delete(group);
  thenables.delete(group);
  const ok = await loadProfileExtras(place);
  if (!ok) {
    // Failed again: keep a settled answer so later re-renders do not download
    // once more; the next open of a profile tries again.
    failed.add(group);
    const settled = Promise.resolve(false) as Thenable;
    settled.status = "fulfilled";
    settled.value = false;
    thenables.set(group, settled);
  }
  return ok;
}
