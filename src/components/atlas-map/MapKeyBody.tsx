import { Home } from "lucide-react";
import { mapColorScale, type MapColorMode } from "../../lib/atlas-map-color";
import { CLIMATE_NORMALS_PERIOD } from "../../lib/atlas-metadata";

/** What the marks on the map mean; shared by the desktop panel and the phone sheet. */
export function MapKeyBody({ mode, rankingLabel, outlookLabel, homeName, touch }: {
  mode: MapColorMode;
  rankingLabel?: string;
  /** Set while the atlas shows a future climate instead of recent averages. */
  outlookLabel?: string;
  /** The reader's home base, when one is set. */
  homeName?: string;
  touch: boolean;
}) {
  const scale = mapColorScale(mode);
  return (
    <div className="map-key">
      <dl>
        <div>
          <dt><i className="map-key__pin" style={{ background: scale.classes[4]!.color }} /></dt>
          <dd>{`One place. Its color shows ${scale.phrase}. ${scale.note}`}</dd>
        </div>
        <div>
          <dt><i className="map-key__pin map-key__pin--rank">1</i></dt>
          <dd>{`Numbers 1 to 5 are the top of the current ranking${rankingLabel ? `, ${rankingLabel}` : ""}.`}</dd>
        </div>
        {homeName ? (
          <div>
            <dt><i className="map-key__pin map-key__pin--home"><Home aria-hidden /></i></dt>
            <dd>{`The house is your home base, ${homeName}.`}</dd>
          </div>
        ) : null}
        <div>
          <dt>
            <i
              className="map-key__group"
              style={{ background: `radial-gradient(#0b1424 0 54%, transparent 56%), conic-gradient(${scale.classes[2]!.color} 0 40%, ${scale.classes[3]!.color} 0 75%, ${scale.classes[4]!.color} 0)` }}
            >
              12
            </i>
          </dt>
          <dd>{`A group of places close together. The ring shows how many have each color. ${touch ? "Tap" : "Click"} it to zoom in.`}</dd>
        </div>
      </dl>
      <p>{`${touch ? "Tap" : "Click"} a color below the “Color pins by” menu to pick out just those places.`}</p>
      <p>
        {touch
          ? "Drag to move the map and pinch to zoom. Tap a pin to open its profile. Use “Scroll page” when the map holds on to your finger."
          : "Drag to move the map. Scroll, double-click, or press + and − to zoom, and 0 to see every pin again. Click a pin to open its profile."}
      </p>
      <details>
        <summary>About the map data</summary>
        <p>{outlookLabel
          ? `Climate figures are estimates for ${outlookLabel}, worked out from the recent averages. They are not forecasts for a given year.`
          : `Climate figures are ${CLIMATE_NORMALS_PERIOD} averages, mostly from Daymet. Each profile names its sources. Nothing here is a live reading.`}</p>
        <p>The land shows real relief lit from the upper left, green for low ground through brown to pale summits. Darker sea is deeper. Terrain: Mapzen and AWS Terrain Tiles (USGS 3DEP, SRTM, GMTED2010, ETOPO1 and others).</p>
        <p>Coasts, borders, rivers, lakes and city names: Natural Earth and the US Census Bureau.</p>
        <p>Albers equal-area projection, so every region is drawn at its true size.</p>
      </details>
    </div>
  );
}
