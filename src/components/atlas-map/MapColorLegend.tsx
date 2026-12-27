import { memo, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { HOME_COLOR_MODES, MAP_COLOR_MODES, mapColorScale, type MapColorMode } from "../../lib/atlas-map-color";

/** Picks what the pin colours stand for, says what each colour means, and picks one colour out on the map. */
export const MapColorLegend = memo(function MapColorLegend({ mode, onChange, outlookLabel, counts, only, onOnly, hasHome, children }: {
  mode: MapColorMode;
  onChange: (mode: MapColorMode) => void;
  outlookLabel?: string;
  /** Places on the map in each class. */
  counts: readonly number[];
  /** The class picked out, or null for all of them. */
  only: number | null;
  onOnly: (index: number | null) => void;
  /** A home base is set, so the differences from it can be shown. */
  hasHome?: boolean;
  /** The Key button, on touch screens. */
  children?: ReactNode;
}) {
  const scale = mapColorScale(mode);
  const ramp = scale.edges.length > 0;
  const name = (i: number) => scale.classes[i]!.name ?? `${scale.classes[i]!.label}${scale.unit.startsWith("°") || scale.unit === "%" ? "" : " "}${scale.unit}`.trim();
  const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;
  const said = only == null ? "" : `${places(counts[only]!)}, ${name(only)}`;
  const list = useRef<HTMLUListElement>(null);
  const showAll = () => {
    // The button goes away with the pick, so hand focus back to the colour it came from.
    if (only != null) list.current?.querySelectorAll("button")[only]?.focus({ preventScroll: true });
    onOnly(null);
  };
  return (
    <>
    <div className="map-legend" data-map-hud="" data-kind={ramp ? "ramp" : "types"}>
      <div className="map-legend__pick">
        <span id="tc-map-color-label">Color pins by</span>
        <select id="tc-map-color" aria-labelledby="tc-map-color-label" value={mode} onChange={e => onChange(e.target.value as MapColorMode)}>
          {[...MAP_COLOR_MODES, ...(hasHome ? HOME_COLOR_MODES : [])].map(id => <option key={id} value={id}>{mapColorScale(id).label}</option>)}
        </select>
        {children}
      </div>
      <ul ref={list} className="map-legend__classes" data-ramp={ramp} style={ramp ? { gridTemplateColumns: `repeat(${scale.classes.length}, 1fr)` } : undefined} aria-label={`${scale.label}: what the colors mean`}>
        {scale.classes.map((c, i) => (
          <li key={c.label}>
            <button
              type="button"
              aria-pressed={only === i}
              data-dim={only != null && only !== i}
              aria-disabled={counts[i] === 0 || undefined}
              title={only === i ? "Show every color" : `Pick out ${places(counts[i]!)}: ${name(i)}`}
              onClick={() => {
                if (only === i) onOnly(null);
                else if (counts[i]) onOnly(i);
              }}
            >
              <i style={{ background: c.color }} aria-hidden />
              {ramp ? (
                <>
                  <span className="sr-only">{c.name ?? `${c.label} ${scale.unit}`}</span>
                  {scale.edges[i] ? <b aria-hidden>{scale.edges[i]}</b> : <em aria-hidden>{scale.unit}</em>}
                </>
              ) : c.label}
            </button>
          </li>
        ))}
      </ul>
      {outlookLabel ? <p>{`Estimate for ${outlookLabel}`}</p> : null}
    </div>
    {/* Its own chip, so the legend keeps its height and stays clear of the pins. */}
    <span className="sr-only" role="status">{said}</span>
    {only == null ? null : (
      <button type="button" className="map-pick" data-map-hud="" aria-label={`${said}. Show all`} title="Show every color" onClick={showAll}>
        <i style={{ background: scale.classes[only]!.color }} aria-hidden />
        <span>{said}</span>
        <X className="w-3.5 h-3.5" aria-hidden />
      </button>
    )}
    </>
  );
});
