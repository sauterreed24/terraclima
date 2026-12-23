import { describe, expect, it } from "vitest";
import { CLIMATE_V2_OVERLAY_BY_ID } from "../../data/generated/climate-v2";
import { climateDataBasis } from "../climate-data-basis";

describe("climateDataBasis", () => {
  const basis = (id: string) => climateDataBasis({ id });

  it("names the doubtful figure, and never denies a station", () => {
    for (const { placeId, exceptionReason = "" } of Object.values(CLIMATE_V2_OVERLAY_BY_ID)) {
      const { detail } = basis(placeId);
      expect(/^Rainfall/.test(detail), placeId).toBe(/precipitation|gauge|stand-in/.test(exceptionReason) && exceptionReason !== "coastal-stand-in");
      expect(detail, placeId).not.toMatch(/no weather station/);
      if (/^temperature|^grid-break/.test(exceptionReason)) expect(detail, placeId).toMatch(/Treat/);
    }
  });

  it("calls a place whose station check is still pending a grid estimate", () => {
    expect(basis("portal-az").label).toBe("grid estimate");
    expect(basis("hood-river-or").label).toBe("grid estimate");
    expect(basis("page-az").label).toBe("station-checked");
    expect(basis("honolulu-hi").label).toBe("checked, with caveats");
  });
});
