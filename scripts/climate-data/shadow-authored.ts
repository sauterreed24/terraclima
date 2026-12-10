/**
 * Authored Place climate *before* the Climate V2 overlay, for shadow diffs.
 *
 * Read from the corpus source files: the built first-load atlas files leave out the climate
 * fields the overlay replaces (scripts/corpus/build.ts), so they no longer hold the authored values.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Place } from "../../src/types";

const CORPUS = fileURLToPath(new URL("../../data/corpus/", import.meta.url));
const ORDER = JSON.parse(readFileSync(`${CORPUS}order.json`, "utf8")) as Record<"usa" | "canada" | "mexico", string[]>;

/** Authored climate fields as the corpus files hold them, without the Daymet V2 overlay, in atlas order. */
export const AUTHORED_PLACES: Place[] = [...ORDER.usa, ...ORDER.canada, ...ORDER.mexico]
  .map(id => (JSON.parse(readFileSync(`${CORPUS}places/${id}.json`, "utf8")) as { place: Place }).place);
