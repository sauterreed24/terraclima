/**
 * Authored Place climate *before* the Climate V2 overlay, for shadow diffs.
 */

import type { Place } from "../../src/types";
import atlasUsa from "../../src/data/generated/corpus/atlas-usa.json";
import atlasCanada from "../../src/data/generated/corpus/atlas-canada.json";
import atlasMexico from "../../src/data/generated/corpus/atlas-mexico.json";

/** Authored climate fields as the corpus files hold them, without the Daymet V2 overlay. */
export const AUTHORED_PLACES: Place[] = [...atlasUsa, ...atlasCanada, ...atlasMexico] as unknown as Place[];
