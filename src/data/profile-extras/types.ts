import type { AuthoredExperience, Citation, ClimateChangeOutlook, LivedSignals, Place, PlaceDeepSection } from "../../types";

/**
 * Long notes that only the profile, Climate Trips and exports read: risk notes, soil and garden notes and
 * the housing sources. They load with the profile fields instead of on first load (≈44 KB gzip for 244
 * places); scores use counts written at build time, so rankings never wait for them.
 */
export interface PlaceNotes {
  risks?: Partial<Record<keyof Place["risks"], string>>;
  soil?: string;
  homeGarden?: string;
  /** The grows-well and tricky lists and the orchard note (round 24; first load keeps `growability.clues`). */
  growsWell?: string[];
  tricky?: string[];
  orchard?: string;
  liveSources?: NonNullable<LivedSignals["sources"]>;
  /**
   * The one-line notes of the zone's settlements, things to do and nearby contrasts, index by index
   * (null where an entry has none). The lists themselves (names, kinds, seasons, labels) stay on
   * first load for counts, chips and search names (round 19).
   */
  settlementNotes?: (string | null)[];
  activityNotes?: (string | null)[];
  contrastNotes?: string[];
  /** Settlement populations and activity seasons, index by index: only an open profile shows them (round 31). */
  settlementPopulations?: (string | null)[];
  activitySeasons?: (string | null)[];
  /** The long texts themselves and the housing-and-access note (round 31; first load keeps `textClues`). */
  immersive?: string;
  distinct?: string;
  relief?: string;
  livedNote?: string;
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
