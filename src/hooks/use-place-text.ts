import { useEffect, useState } from "react";
import type { Place } from "../types";

/**
 * The place with the texts that load with its profile file (`whyDistinct`, notes), for a view that shows
 * them without opening a profile. Starts the one group download, never throws: `pending` is true until it
 * settles, and after a failure the place comes back as given.
 */
export function usePlaceWithText(place: Place | undefined): { place: Place | undefined; pending: boolean } {
  const [arrived, setArrived] = useState<Place | null>(null);
  const waits = place !== undefined && place.whyDistinct === undefined;
  useEffect(() => {
    if (!waits) return;
    let live = true;
    void import("../data/profile-extras/registry")
      .then(async registry => {
        await registry.loadProfileExtras(place);
        return registry.withProfileExtras(place);
      })
      .catch(() => place)
      .then(result => { if (live) setArrived(result); });
    return () => { live = false; };
  }, [place, waits]);
  if (!waits) return { place, pending: false };
  return arrived?.id === place.id ? { place: arrived, pending: false } : { place, pending: true };
}
