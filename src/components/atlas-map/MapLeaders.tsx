import { memo, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Place } from "../../types";
import { placeMapValue, type MapColorMode } from "../../lib/atlas-map-color";
import { placeMapSecondaryLine, placeMapTitle } from "../../lib/atlas-map-label";

/** The numbered pins as a list: names, the figure on show, and a way in. */
export const MapLeaders = memo(function MapLeaders({ places, mode, rankingLabel, onSelect, onPoint, onLeave }: {
  places: readonly Place[];
  mode: MapColorMode;
  rankingLabel?: string;
  onSelect: (id: string) => void;
  /** Pointing at a row shows that place on the map. */
  onPoint: (id: string) => void;
  onLeave: () => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="map-leaders" data-map-hud="" aria-label={`Top ${places.length} on the map${rankingLabel ? `, ${rankingLabel}` : ""}`}>
      <button type="button" className="map-leaders__toggle" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        {open ? "Hide the list" : `List the top ${places.length}`}
        <ChevronDown className="w-3.5 h-3.5" aria-hidden />
      </button>
      {open ? (
        <ol>
          {places.map((place, i) => (
            <li key={place.id}>
              <button
                type="button"
                title={`${place.name}, ${placeMapSecondaryLine(place)}`}
                onClick={() => onSelect(place.id)}
                onPointerEnter={() => onPoint(place.id)}
                onPointerLeave={onLeave}
                onFocus={() => onPoint(place.id)}
                onBlur={onLeave}
              >
                <b>{i + 1}</b>
                <span>{placeMapTitle(place.name)}</span>
                <em>{placeMapValue(place, mode)}</em>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
});
