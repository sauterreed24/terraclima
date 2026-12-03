import type { AuthoredExperience, Citation, ClimateChangeOutlook, PlaceDeepSection } from "../../types";

/** A place's profile-only fields as written in its corpus file (`data/corpus/places/<id>.json`). */
export interface AuthoredProfileExtras {
  citations: Citation[];
  confidenceNotes?: string;
  climateChange: ClimateChangeOutlook;
  deepSections?: PlaceDeepSection[];
  /** Feel, seasons, fit and texture copy: read by the profile overview and by search. */
  experience?: AuthoredExperience;
}
