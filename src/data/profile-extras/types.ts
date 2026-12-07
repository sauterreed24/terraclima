import type { AuthoredExperience, Citation, ClimateChangeOutlook, LivedSignals, Place, PlaceDeepSection } from "../../types";

/**
 * Long notes that only the profile, Climate Trips and exports read: risk notes, soil and garden notes and
 * the housing sources. They load with the profile fields instead of on first load (≈44 KB gzip for 244
 * places); scores use counts written at build time, so rankings never wait for them.
 */
export interface PlaceNotes {
  risks?: Partial<Record<keyof Place["risks"], string>>;
  soil?: string;
  orchard?: string;
  homeGarden?: string;
  liveSources?: NonNullable<LivedSignals["sources"]>;
}

/** A place's profile-only fields as written in its corpus file (`data/corpus/places/<id>.json`). */
export interface AuthoredProfileExtras {
  citations: Citation[];
  confidenceNotes?: string;
  climateChange: ClimateChangeOutlook;
  deepSections?: PlaceDeepSection[];
  /** Feel, seasons, fit and texture copy: read by the profile overview and by search. */
  experience?: AuthoredExperience;
  /** Notes moved out of the atlas file by `scripts/corpus/build.ts`. */
  placeNotes?: PlaceNotes;
}
