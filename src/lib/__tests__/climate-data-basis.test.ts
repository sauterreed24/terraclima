import { describe, expect, it } from "vitest";
import { CLIMATE_V2_OVERLAY_BY_ID } from "../../data/generated/climate-v2";
import { climateDataBasis } from "../climate-data-basis";

describe("climateDataBasis", () => {
  it("blames only the rain when only the rain is doubtful, and never denies a station that was used", () => {
    for (const { placeId, validationStatus, exceptionReason } of Object.values(CLIMATE_V2_OVERLAY_BY_ID)) {
      const { detail } = climateDataBasis({ id: placeId });
      const rain = /precipitation|gauge/.test(exceptionReason ?? "");
      if (validationStatus === "reviewed-exception") expect(/Rainfall/.test(detail), placeId).toBe(rain);
      if (rain) expect(detail, placeId).not.toMatch(/degrees/);
      if (validationStatus === "grid-only") expect(/no weather station/.test(detail), placeId).toBe(!exceptionReason);
      if (exceptionReason === "temperature-doubtful") expect(detail, placeId).not.toMatch(/terrain|no weather station/);
    }
  });
});
