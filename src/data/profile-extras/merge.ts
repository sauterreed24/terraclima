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
  // The texts answer for themselves once back, so the build-time clues are dropped.
  const { textClues: _textClues, ...out }: Place = place;
  if (notes.immersive !== undefined) out.summaryImmersive = notes.immersive;
  if (notes.distinct !== undefined) out.whyDistinct = notes.distinct;
  if (notes.relief !== undefined) out.reliefContext = notes.relief;
  if (notes.risks) {
    const risks = { ...place.risks };
    for (const [key, note] of Object.entries(notes.risks) as Array<[keyof Place["risks"], string]>) {
      if (risks[key]) risks[key] = { ...risks[key], note };
    }
    out.risks = risks;
  }
  if (notes.soil !== undefined) out.soil = { ...place.soil, notes: notes.soil };
  if (notes.homeGarden !== undefined || notes.growsWell !== undefined || notes.tricky !== undefined || notes.orchard !== undefined) {
    // The lists answer for themselves once back, so the build-time clues are dropped with them.
    const { clues: _clues, ...growability } = place.growability;
    out.growability = {
      ...growability,
      ...(notes.growsWell !== undefined ? { growsWell: notes.growsWell } : {}),
      ...(notes.tricky !== undefined ? { tricky: notes.tricky } : {}),
      ...(notes.orchard !== undefined ? { orchard: notes.orchard } : {}),
      ...(notes.homeGarden !== undefined ? { homeGarden: notes.homeGarden } : {}),
    };
  }
  if (place.liveSignals && (notes.liveSources !== undefined || notes.livedNote !== undefined)) {
    out.liveSignals = {
      ...place.liveSignals,
      ...(notes.livedNote !== undefined ? { note: notes.livedNote } : {}),
      ...(notes.liveSources !== undefined ? { sources: notes.liveSources } : {}),
    };
  }
  if ((notes.settlementNotes || notes.settlementPopulations) && place.settlementsWithinZone) {
    out.settlementsWithinZone = place.settlementsWithinZone.map((s, i) => {
      const note = notes.settlementNotes?.[i];
      const population = notes.settlementPopulations?.[i];
      return { ...s, ...(population == null ? {} : { population }), ...(note == null ? {} : { note }) };
    });
  }
  if ((notes.activityNotes || notes.activitySeasons) && place.thingsToDo) {
    out.thingsToDo = place.thingsToDo.map((a, i) => {
      const note = notes.activityNotes?.[i];
      const season = notes.activitySeasons?.[i];
      return { ...a, ...(season == null ? {} : { season }), ...(note == null ? {} : { note }) };
    });
  }
  if (notes.contrastNotes && place.nearbyContrasts) {
    out.nearbyContrasts = place.nearbyContrasts.map((c, i) => ({ ...c, note: notes.contrastNotes![i] ?? c.note }));
  }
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
  if (place.growability?.growsWell !== undefined) notes.growsWell = place.growability.growsWell;
  if (place.growability?.tricky !== undefined) notes.tricky = place.growability.tricky;
  if (place.growability?.orchard !== undefined) notes.orchard = place.growability.orchard;
  if (place.liveSignals?.sources !== undefined) notes.liveSources = place.liveSignals.sources;
  if (place.summaryImmersive !== undefined) notes.immersive = place.summaryImmersive;
  if (place.whyDistinct !== undefined) notes.distinct = place.whyDistinct;
  if (place.reliefContext !== undefined) notes.relief = place.reliefContext;
  if (place.liveSignals?.note !== undefined) notes.livedNote = place.liveSignals.note;
  if (place.settlementsWithinZone?.some(s => s.note !== undefined)) notes.settlementNotes = place.settlementsWithinZone.map(s => s.note ?? null);
  if (place.thingsToDo?.some(a => a.note !== undefined)) notes.activityNotes = place.thingsToDo.map(a => a.note ?? null);
  if (place.settlementsWithinZone?.some(s => s.population !== undefined)) notes.settlementPopulations = place.settlementsWithinZone.map(s => s.population ?? null);
  if (place.thingsToDo?.some(a => a.season !== undefined)) notes.activitySeasons = place.thingsToDo.map(a => a.season ?? null);
  if (place.nearbyContrasts?.length) notes.contrastNotes = place.nearbyContrasts.map(c => c.note);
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
