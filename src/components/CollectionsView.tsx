import { ROOMY_SCREEN, useMediaQuery } from "../hooks/use-media-query";
import { useOpenedCards } from "../hooks/use-opened-cards";
import { COLLECTIONS } from "../data/collections";
import { PLACES_BY_ID } from "../data/places";
import { useProse } from "../lib/units";
import { mapColorScale, placeMapColor, placeMapValue, type MapColorMode } from "../lib/atlas-map-color";
import { placeMapSecondaryLine } from "../lib/atlas-map-label";
import type { Collection } from "../data/collections";
import type { Place } from "../types";
import { FoldButton } from "./chrome/FoldButton";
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
/** Places named in a card that is folded to its headline, on a phone. */
const NAMED_STOPS = 3;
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

function CollectionCard({ row: { collection: c, stops, ranges }, wide, expanded, onExpand, isActive, onOpenPlace, onPick }: {
  row: CollectionRow;
  /** All 24 cards ran to 18,000 px on a phone, so there each one opens on request. */
  wide: boolean;
  expanded: boolean;
  onExpand: (id: string, open: boolean) => void;
  isActive: boolean;
  onOpenPlace: Props["onOpenPlace"];
  onPick: Props["onPick"];
}) {
  const prose = useProse();
  const folds = !wide || stops.length > FOLDED_STOPS + 1;
  const placesId = `collection-${c.id}-places`;
  const chips = (shown: readonly CollectionStop[]) => (
    <div className="collection-place-chip-grid">
      {shown.map(stop => <CollectionPlaceChip key={stop.place.id} stop={stop} collectionTitle={c.title} onOpenPlace={onOpenPlace} />)}
    </div>
  );
  const about = <p className="text-sm text-frost leading-relaxed mt-2">{prose(c.description)}</p>;
  return (
    <section
      id={`collection-${c.id}`}
      aria-labelledby={`collection-${c.id}-title`}
      className={`panel collection-curation-card p-4 anim-fade-in ${isActive ? "glow-glacier tc-curated-card--active" : ""}`}
      data-tone={c.tone}
    >
      <h2 id={`collection-${c.id}-title`} className="font-atlas text-xl text-ice leading-tight">{c.title}</h2>
      <p className="text-sm text-stone-readable mt-0.5">{prose(c.subtitle)}</p>
      {wide ? about : null}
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
      {wide ? <div id={placesId}>{chips(folds && !expanded ? stops.slice(0, FOLDED_STOPS) : stops)}</div> : (
        <p className="collection-place-names">
          {stops.slice(0, NAMED_STOPS).map(stop => stop.place.name).join(", ")}
          {stops.length > NAMED_STOPS ? ` and ${stops.length - NAMED_STOPS} more` : ""}
        </p>
      )}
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
          <FoldButton
            className="collection-pin-button"
            expanded={expanded}
            onToggle={() => onExpand(c.id, !expanded)}
            controls={placesId}
            noun="places"
            count={stops.length}
            of={`places in ${c.title}`}
            withDetails={!wide}
          />
        ) : (
          <span className="text-xs text-stone-readable">{stops.length} places</span>
        )}
      </div>
      {/* On a phone the button comes first, so Tab and a screen reader go on into what it opened. */}
      {wide ? null : <div id={placesId} className="space-y-3" hidden={!expanded}>{expanded ? <>{about}{chips(stops)}</> : null}</div>}
    </section>
  );
}

export function CollectionsView({ onOpenPlace, onPick, activeId }: Props) {
  const wide = useMediaQuery(ROOMY_SCREEN);
  const [opened, setOpen] = useOpenedCards("collections");
  return (
    <div className="space-y-4">
      <JumpIndex title={`All ${COLLECTIONS.length} collections`} groups={COLLECTION_INDEX} />
      <p className="text-xs text-stone-readable">
        The figure beside each place is its average summer high. The dot has the color of the map’s Summer highs view.
      </p>
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        {COLLECTION_ROWS.map(row => (
          <CollectionCard
            key={row.collection.id}
            row={row}
            wide={wide}
            expanded={opened.has(row.collection.id)}
            onExpand={setOpen}
            isActive={row.collection.id === activeId}
            onOpenPlace={onOpenPlace}
            onPick={onPick}
          />
        ))}
      </div>
    </div>
  );
}
