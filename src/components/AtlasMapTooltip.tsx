import { memo, type CSSProperties } from "react";
import type { Place } from "../types";
import { ARCHETYPE_BY_ID } from "../data/archetypes";
import { mapColorScale, placeMapColor, placeMapValue, type MapColorMode } from "../lib/atlas-map-color";
import { placeMapSecondaryLine } from "../lib/atlas-map-label";

const FIGURES = ["summer", "winter", "rain"] as const;
const FIGURE_LABEL = { summer: "Summer high", winter: "Winter low", rain: "Rain and snow" } as const;

/** Quick look at a pin on hover or focus; a click still opens the profile. */
export const AtlasMapTooltip = memo(function AtlasMapTooltip({
  place, xPct, yPct, mapWidth, featuredRank, featuredLabel, colorMode, home,
}: {
  place: Place;
  xPct: number;
  yPct: number;
  mapWidth: number;
  featuredRank?: number;
  featuredLabel?: string;
  colorMode: MapColorMode;
  home: Place | null;
}) {
  const compactMap = mapWidth < 420;
  const onRight = xPct <= 50;
  const onTop = yPct >= 50;
  const style: CSSProperties = {
    left: compactMap ? "0.5rem" : `${xPct}%`,
    top: `${yPct}%`,
    transform: `translate(${compactMap ? "0" : onRight ? "12px" : "calc(-100% - 12px)"}, ${onTop ? "calc(-100% - 20px)" : "20px"})`,
    maxWidth: "min(17rem, calc(100% - 1rem))",
  };
  const type = ARCHETYPE_BY_ID[place.archetypes[0]!]?.label;
  // The figure behind the colour is only worth a line of its own when the
  // three standard ones do not already show it.
  const extra = colorMode !== "type" && !FIGURES.some(f => f === colorMode)
    ? { label: mapColorScale(colorMode).label, value: placeMapValue(place, colorMode, home) }
    : null;

  return (
    <div
      role="tooltip"
      id="tc-map-hover-preview"
      className="tc-map-hover-card tc-map-hover-card-enter absolute pointer-events-none z-10 text-left"
      data-variant="compact"
      data-horizontal={onRight ? "right" : "left"}
      data-vertical={onTop ? "above" : "below"}
      style={style}
    >
      <p className="tc-map-hover-title">
        <i style={{ background: placeMapColor(place, colorMode, home) }} aria-hidden />
        {place.name}
      </p>
      <p>{placeMapSecondaryLine(place)}</p>
      {home?.id === place.id ? <p>Your home base</p> : null}
      {type ? <p>{type}</p> : null}
      <dl className="tc-map-hover-climate-line">
        {FIGURES.map(f => (
          <div key={f}><dt>{FIGURE_LABEL[f]}</dt><dd>{placeMapValue(place, f)}</dd></div>
        ))}
        {extra?.value ? <div><dt>{extra.label}</dt><dd>{extra.value}</dd></div> : null}
      </dl>
      {featuredRank ? <p>{`Number ${featuredRank}${featuredLabel ? ` by ${featuredLabel}` : ""}`}</p> : null}
    </div>
  );
});
