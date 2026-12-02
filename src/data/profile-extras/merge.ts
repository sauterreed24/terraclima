// ============================================================
// Terraclima — put a place's profile-only fields back on it
// ============================================================
// Run for one place when its profile, Compare or an export needs it:
//   1. authored fields from the place's corpus file;
//   2. the research citation projection first, then authored citations whose
//      URL it does not already carry.
// ============================================================

import type { Citation, Place } from "../../types";
import type { AuthoredProfileExtras } from "./types";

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
    ...place,
    climateChange: authored.climateChange,
    ...(authored.confidenceNotes !== undefined ? { confidenceNotes: authored.confidenceNotes } : {}),
    citations,
    ...(authored.deepSections !== undefined ? { deepSections: authored.deepSections } : {}),
    ...(authored.experience !== undefined ? { experience: authored.experience } : {}),
  };
}
