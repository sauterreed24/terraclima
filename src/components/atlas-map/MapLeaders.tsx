import { memo, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Place } from "../../types";
import { placeMapValue, type MapColorMode } from "../../lib/atlas-map-color";
import { placeMapSecondaryLine, placeMapTitle } from "../../lib/atlas-map-label";

/** The numbered pins as a list: names, the figure on show, and a way in. */
export const MapLeaders = memo(function MapLeaders({ places, mode, home, rankingLabel, onSelect, onPoint, onLeave }: {
  places: readonly Place[];
  mode: MapColorMode;
  home: Place | null;
  rankingLabel?: string;
  onSelect: (id: string) => void;
  /** Pointing at a row shows that place on the map. */
  onPoint: (id: string) => void;
  onLeave: () => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="map-leaders" data-map-hud="" aria-label={`Top ${places.length} on the map${rankingLabel ? `, ${rankingLabel}` : ""}`}>
      <button
        type="button"
        className="map-leaders__toggle"
        aria-expanded={open}
        title={open ? "Hide the list" : "Show the list"}
        onClick={() => setOpen(v => !v)}
      >
        <strong>{rankingLabel ? `${rankingLabel} \u00b7 top ${places.length}` : `Top ${places.length}`}</strong>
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
                <em>{placeMapValue(place, mode, home)}</em>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
});
