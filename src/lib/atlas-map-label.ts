import type { Place } from "../types";

/** Second line under a map name: the state or province, plus the country for Mexico. */
export function placeMapSecondaryLine(place: Place): string {
  const region = place.region?.trim();
  if (!region) return place.country;
  return place.country === "Mexico" ? `${region}, Mexico` : region;
}

export function truncateMapTitle(title: string, maxChars: number): string {
  if (title.length <= maxChars) return title;
  return `${title.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

/** Name as lettered on the map: without the note in brackets, and the town alone when a district follows it. */
export function placeMapTitle(name: string): string {
  const base = name.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;
  const amp = base.indexOf(" & ");
  return truncateMapTitle(amp > 3 && base.length > 20 ? base.slice(0, amp) : base, 26);
}
