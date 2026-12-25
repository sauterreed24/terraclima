import { memo, type ReactNode } from "react";
import { MAP_COLOR_MODES, mapColorScale, type MapColorMode } from "../../lib/atlas-map-color";

/** Picks what the pin colours stand for, says what each colour means, and picks one colour out on the map. */
export const MapColorLegend = memo(function MapColorLegend({ mode, onChange, outlookLabel, counts, only, onOnly, children }: {
  mode: MapColorMode;
  onChange: (mode: MapColorMode) => void;
  outlookLabel?: string;
  /** Places on the map in each class. */
  counts: readonly number[];
  /** The class picked out, or null for all of them. */
  only: number | null;
  onOnly: (index: number | null) => void;
  /** The Key button, on touch screens. */
  children?: ReactNode;
}) {
  const scale = mapColorScale(mode);
  const ramp = scale.edges.length > 0;
  const name = (i: number) => `${scale.classes[i]!.label}${scale.unit.startsWith("°") || scale.unit === "%" ? "" : " "}${scale.unit}`.trim();
  const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;
  return (
    <div className="map-legend" data-map-hud="">
      <div className="map-legend__pick">
        <span id="tc-map-color-label">Color pins by</span>
        <select id="tc-map-color" aria-labelledby="tc-map-color-label" value={mode} onChange={e => onChange(e.target.value as MapColorMode)}>
          {MAP_COLOR_MODES.map(id => <option key={id} value={id}>{mapColorScale(id).label}</option>)}
        </select>
        {children}
      </div>
      <ul className="map-legend__classes" data-ramp={ramp} aria-label={`${scale.label}: what the colors mean`}>
        {scale.classes.map((c, i) => (
          <li key={c.label}>
            <button
              type="button"
              aria-pressed={only === i}
              data-dim={only != null && only !== i}
              disabled={counts[i] === 0 && only !== i}
              title={only === i ? "Show every color" : `Pick out ${places(counts[i]!)}: ${name(i)}`}
              onClick={() => onOnly(only === i ? null : i)}
            >
              <i style={{ background: c.color }} aria-hidden />
              {ramp ? (
                <>
                  <span className="sr-only">{`${c.label} ${scale.unit}`}</span>
                  {scale.edges[i] ? <b aria-hidden>{scale.edges[i]}</b> : <em aria-hidden>{scale.unit}</em>}
                </>
              ) : c.label}
            </button>
          </li>
        ))}
      </ul>
      <p className="map-legend__only" role="status">
        {only == null ? null : `${places(counts[only]!)}, ${name(only)}`}
      </p>
      {only == null ? null : (
        <button type="button" className="map-legend__all" onClick={() => onOnly(null)}>Show all</button>
      )}
      {outlookLabel ? <p>{`Estimate for ${outlookLabel}`}</p> : null}
    </div>
  );
});
