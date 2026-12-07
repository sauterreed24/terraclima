// ============================================================
// Terraclima — put a place's profile-only fields back on it
// ============================================================
// Run for one place when its profile, Compare or an export needs it:
//   1. authored fields from the place's corpus file;
//   2. the research citation projection first, then authored citations whose
//      URL it does not already carry.
// ============================================================

import type { Citation, Place } from "../../types";
import type { AuthoredProfileExtras, PlaceNotes } from "./types";

/**
 * Lay a place's notes back into its own objects. Never replaces a risk, soil, growability or
 * lived-signals object wholesale: a 2050-projected copy keeps its projected levels, and lived
 * signals keep the Census figures added at start-up.
 */
export function applyPlaceNotes(place: Place, notes: PlaceNotes | undefined): Place {
  if (!notes) return place;
  const out: Place = { ...place };
  if (notes.risks) {
    const risks = { ...place.risks };
    for (const [key, note] of Object.entries(notes.risks) as Array<[keyof Place["risks"], string]>) {
      if (risks[key]) risks[key] = { ...risks[key], note };
    }
    out.risks = risks;
  }
  if (notes.soil !== undefined) out.soil = { ...place.soil, notes: notes.soil };
  if (notes.orchard !== undefined || notes.homeGarden !== undefined) {
    out.growability = {
      ...place.growability,
      ...(notes.orchard !== undefined ? { orchard: notes.orchard } : {}),
      ...(notes.homeGarden !== undefined ? { homeGarden: notes.homeGarden } : {}),
    };
  }
  if (notes.liveSources !== undefined && place.liveSignals) out.liveSignals = { ...place.liveSignals, sources: notes.liveSources };
  return out;
}

/** The notes a full place carries, in the shape the profile files store them. */
export function placeNotesOf(place: Place): PlaceNotes | undefined {
  const notes: PlaceNotes = {};
  const risks: NonNullable<PlaceNotes["risks"]> = {};
  for (const [key, risk] of Object.entries(place.risks) as Array<[keyof Place["risks"], { note?: string }]>) {
    if (risk?.note !== undefined) risks[key] = risk.note;
  }
  if (Object.keys(risks).length) notes.risks = risks;
  if (place.soil?.notes !== undefined) notes.soil = place.soil.notes;
  if (place.growability?.homeGarden !== undefined) notes.homeGarden = place.growability.homeGarden;
  if (place.liveSignals?.sources !== undefined) notes.liveSources = place.liveSignals.sources;
  return Object.keys(notes).length ? notes : undefined;
}

export function mergeProfileExtras(
  place: Place,
  authored: AuthoredProfileExtras | undefined,
  researchCitations: readonly Citation[] | undefined,
): Place {
  if (!authored) return place;
  let citations = authored.citations;
  if (researchCitations?.length) {
    const projectedUrls = new Set(researchCitations.map(c => (c.url ?? "").toLowerCase()));
    const authoredExtras = citations.filter(c => {
      const url = (c.url ?? "").toLowerCase();
      return !url || !projectedUrls.has(url);
    });
    citations = [...researchCitations, ...authoredExtras];
  }
  return {
    ...applyPlaceNotes(place, authored.placeNotes),
    climateChange: authored.climateChange,
    ...(authored.confidenceNotes !== undefined ? { confidenceNotes: authored.confidenceNotes } : {}),
    citations,
    ...(authored.deepSections !== undefined ? { deepSections: authored.deepSections } : {}),
    ...(authored.experience !== undefined ? { experience: authored.experience } : {}),
  };
}
