// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FootprintPanel } from "../FootprintPanel";
import { PLACE_COUNTS } from "../../data/places";

afterEach(cleanup);

describe("FootprintPanel", () => {
  it("renders the three-country headline and a count for each country", () => {
    render(<FootprintPanel />);
    expect(screen.getByRole("heading", { name: "The atlas in three countries" })).toBeInTheDocument();
    for (const label of ["USA", "Canada", "Mexico"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    // All places have full profiles now, so nothing sorts them by depth.
    expect(screen.queryByText(/flagship|spotlight|index/i)).toBeNull();
  });

  it("surfaces the live corpus counts so the panel never drifts from the data", () => {
    render(<FootprintPanel />);
    const expected = [
      String(PLACE_COUNTS.usa),
      String(PLACE_COUNTS.canada),
      String(PLACE_COUNTS.mexico),
    ];
    for (const v of expected) {
      expect(screen.getAllByText(v).length).toBeGreaterThan(0);
    }
  });
});
