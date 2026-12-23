import { memo, type ReactNode } from "react";
import { MAP_COLOR_MODES, mapColorScale, type MapColorMode } from "../../lib/atlas-map-color";

/** Picks what the pin colours stand for, and says what each colour means. */
export const MapColorLegend = memo(function MapColorLegend({ mode, onChange, outlookLabel, children }: {
  mode: MapColorMode;
  onChange: (mode: MapColorMode) => void;
  outlookLabel?: string;
  /** The Key button, on touch screens. */
  children?: ReactNode;
}) {
  const scale = mapColorScale(mode);
  const ramp = scale.edges.length > 0;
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
            <i style={{ background: c.color }} aria-hidden />
            {ramp ? (
              <>
                <span className="sr-only">{`${c.label} ${scale.unit}`}</span>
                {scale.edges[i] ? <b aria-hidden>{scale.edges[i]}</b> : <em aria-hidden>{scale.unit}</em>}
              </>
            ) : c.label}
          </li>
        ))}
      </ul>
      {outlookLabel ? <p>{`Estimate for ${outlookLabel}`}</p> : null}
    </div>
  );
});
