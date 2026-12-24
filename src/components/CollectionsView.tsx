import { useState } from "react";
import { COLLECTIONS } from "../data/collections";
import { PLACES_BY_ID } from "../data/places";
import { useProse } from "../lib/units";
import { mapColorScale, placeMapColor, placeMapValue, type MapColorMode } from "../lib/atlas-map-color";
import { placeMapSecondaryLine } from "../lib/atlas-map-label";
import type { Collection } from "../data/collections";
import type { Place } from "../types";
import { JumpIndex } from "./chrome/JumpIndex";

interface Props {
  onOpenPlace: (id: string, opts?: { trigger?: HTMLElement | null }) => void;
  onPick: (id: string) => void;
  activeId?: string;
}

interface CollectionStop {
  place: Place;
  /** Average summer high and its color on the map. */
  summerHigh: string | null;
  color: string;
  disambiguator?: string;
}

interface CollectionRow {
  collection: Collection;
  stops: CollectionStop[];
  ranges: { label: string; value: string }[];
}

/** Places shown before "Show all". */
const FOLDED_STOPS = 6;
/** Not a climate group, so a range over it says nothing. */
const MIXED_COLLECTION_ID = "new-in-the-atlas";

const RANGE_FIGURES: readonly { mode: MapColorMode; label: string }[] = [
  { mode: "summer", label: "Summer highs" },
  { mode: "winter", label: "Winter lows" },
  { mode: "rain", label: "Rain and snow a year" },
];

/** Lowest to highest figure among the places, e.g. "63–88°F". */
function figureRange(places: readonly Place[], mode: MapColorMode): string | null {
  const unit = mapColorScale(mode).unit;
  const figures = places.flatMap(place => {
    const shown = placeMapValue(place, mode);
    return shown ? [Number.parseInt(shown.replace("−", "-").replace(/,/g, ""), 10)] : [];
  });
  if (figures.length === 0) return null;
  const text = (n: number) => String(n).replace("-", "−");
  const [low, high] = [Math.min(...figures), Math.max(...figures)];
  const suffix = unit === "in" ? " in" : unit;
  if (low === high) return `${text(low)}${suffix}`;
  // "−15 to −2": a dash between two minus signs cannot be read.
  return `${text(low)}${low < 0 ? " to " : "–"}${text(high)}${suffix}`;
}

const COLLECTION_ROWS: CollectionRow[] = COLLECTIONS.map(collection => {
  const places = collection.placeIds.flatMap(id => PLACES_BY_ID[id] ?? []);
  const nameCounts = new Map<string, number>();
  for (const { name } of places) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  return {
    collection,
    stops: places.map(place => ({
      place,
      summerHigh: placeMapValue(place, "summer"),
      color: placeMapColor(place, "summer"),
      disambiguator: nameCounts.get(place.name)! > 1 ? placeMapSecondaryLine(place) : undefined,
    })),
    ranges: collection.id === MIXED_COLLECTION_ID ? [] : RANGE_FIGURES.flatMap(({ mode, label }) => {
      const value = figureRange(places, mode);
      return value ? [{ label, value }] : [];
    }),
  };
});

const COLLECTION_INDEX = [{
  items: COLLECTION_ROWS.map(({ collection }) => ({ id: `collection-${collection.id}`, label: collection.title })),
}];

function CollectionPlaceChip({
  stop: { place, summerHigh, color, disambiguator },
  collectionTitle,
  onOpenPlace,
}: {
  stop: CollectionStop;
  collectionTitle: string;
  onOpenPlace: Props["onOpenPlace"];
}) {
  const label = disambiguator ? `${place.name} (${disambiguator})` : place.name;
  const openProfileLabel = `Open ${label} profile from ${collectionTitle} collection${summerHigh ? `: summer highs ${summerHigh}` : ""}`;
  return (
    <button
      type="button"
      onClick={event => onOpenPlace(place.id, { trigger: event.currentTarget })}
      className="collection-place-chip"
      aria-label={openProfileLabel}
      title={openProfileLabel}
    >
      <span className="collection-place-chip__dot" style={{ background: color }} aria-hidden="true" />
      <span className="collection-place-chip__name">{label}</span>
      {summerHigh ? <span className="collection-place-chip__figure">{summerHigh}</span> : null}
    </button>
  );
}

function CollectionCard({ row: { collection: c, stops, ranges }, isActive, onOpenPlace, onPick }: {
  row: CollectionRow;
  isActive: boolean;
  onOpenPlace: Props["onOpenPlace"];
  onPick: Props["onPick"];
}) {
  const prose = useProse();
  const [expanded, setExpanded] = useState(false);
  const folds = stops.length > FOLDED_STOPS + 1;
  const placesId = `collection-${c.id}-places`;
  return (
    <section
      id={`collection-${c.id}`}
      aria-labelledby={`collection-${c.id}-title`}
      className={`panel collection-curation-card p-4 anim-fade-in ${isActive ? "glow-glacier tc-curated-card--active" : ""}`}
      data-tone={c.tone}
    >
      <h2 id={`collection-${c.id}-title`} className="font-atlas text-xl text-ice leading-tight">{c.title}</h2>
      <p className="text-sm text-stone-readable mt-0.5">{prose(c.subtitle)}</p>
      <p className="text-sm text-frost leading-relaxed mt-2">{prose(c.description)}</p>
      {ranges.length > 0 ? (
        <dl className="collection-ranges">
          {ranges.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div id={placesId} className="collection-place-chip-grid">
        {(folds && !expanded ? stops.slice(0, FOLDED_STOPS) : stops).map(stop => (
          <CollectionPlaceChip key={stop.place.id} stop={stop} collectionTitle={c.title} onOpenPlace={onOpenPlace} />
        ))}
      </div>
      <div className="collection-card__actions">
        <button
          type="button"
          onClick={() => onPick(c.id)}
          className={`collection-pin-button ${isActive ? "btn-primary" : "btn-ghost"} !text-xs`}
          aria-pressed={isActive}
          aria-label={isActive ? `Clear filter: ${c.title} collection` : `Show on map: only the ${c.title} collection`}
        >
          {isActive ? "Clear filter" : "Show on map"}
        </button>
        {folds ? (
          <button
            type="button"
            className="collection-pin-button btn-ghost !text-xs"
            aria-expanded={expanded}
            aria-controls={placesId}
            aria-label={expanded ? `Show fewer places in ${c.title}` : `Show all ${stops.length} places in ${c.title}`}
            onClick={() => setExpanded(open => !open)}
          >
            {expanded ? "Show fewer" : `Show all ${stops.length} places`}
          </button>
        ) : (
          <span className="text-xs text-stone-readable">{stops.length} places</span>
        )}
      </div>
    </section>
  );
}

export function CollectionsView({ onOpenPlace, onPick, activeId }: Props) {
  return (
    <div className="space-y-4">
      <JumpIndex title={`All ${COLLECTIONS.length} collections`} groups={COLLECTION_INDEX} />
      <p className="text-xs text-stone-readable">
        The figure beside each place is its average summer high, and the dot has the same color as on the map.
      </p>
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        {COLLECTION_ROWS.map(row => (
          <CollectionCard
            key={row.collection.id}
            row={row}
            isActive={row.collection.id === activeId}
            onOpenPlace={onOpenPlace}
            onPick={onPick}
          />
        ))}
      </div>
    </div>
  );
}
