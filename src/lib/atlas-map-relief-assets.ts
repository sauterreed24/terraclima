import manifestJson from "../data/terrain/manifest.json";
import { assertReliefManifest, type ReliefManifest } from "./atlas-map-relief";

/**
 * The generated relief pyramid as the app sees it: the manifest plus a URL for
 * every image. `import.meta.glob` makes Vite fingerprint each file into
 * `dist/assets` and prefix the deploy base path; `?no-inline` keeps small
 * (flat-country) tiles as files rather than base64 inside this chunk.
 *
 * This module is only ever reached through the lazy relief chunk
 * (`AtlasReliefLayer`), so none of it rides in the first download.
 */
const urlByPath = import.meta.glob<string>("../data/terrain/*.webp", {
  eager: true,
  query: "?no-inline",
  import: "default",
});

const urlByFile = new Map<string, string>(
  Object.entries(urlByPath).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1), url]),
);

/** Parsed once per session; throws if the generated manifest is malformed. */
let cached: ReliefManifest | null = null;
export function getReliefManifest(): ReliefManifest {
  if (!cached) {
    const raw: unknown = manifestJson;
    assertReliefManifest(raw);
    cached = raw;
  }
  return cached;
}

/** URL of a relief image, or null when the manifest names a file that was not shipped. */
export function reliefImageUrl(file: string): string | null {
  return urlByFile.get(file) ?? null;
}

export function reliefImageCount(): number {
  return urlByFile.size;
}
