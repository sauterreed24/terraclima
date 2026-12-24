// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLACES } from "../../data/places";
import { rankPlaces } from "../../lib/scoring";
import { PLACE_GRID_BATCH, VirtualPlaceGrid } from "../VirtualPlaceGrid";

afterEach(cleanup);

describe("VirtualPlaceGrid with a place open", () => {
  it("neither lengthens nor scrolls the list to reach the place", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const jumps = () => scrollTo.mock.calls.filter(([to]) => typeof to === "object" && (to.top ?? 0) > 0);
    const ranked = rankPlaces("most-unique", PLACES);
    const last = ranked[ranked.length - 1]!.place.id;
    const grid = (selectedId: string | null) => (
      <VirtualPlaceGrid
        ranked={ranked}
        selectedId={selectedId}
        openPlace={() => undefined}
        toggleCompare={() => undefined}
        compareIds={new Set()}
        resonantWindow={null}
        liveFitFilters={{}}
        rankingProfile="most-unique"
        rankingLabel="Most unique"
      />
    );
    const { rerender } = render(grid(last));
    const count = new RegExp(`Showing ${PLACE_GRID_BATCH} of ${ranked.length} places`);
    const shown = () => document.querySelector(".tc-card-grid__count")?.textContent;
    expect(shown()).toMatch(count);
    await new Promise(resolve => setTimeout(resolve, 120));
    rerender(grid(ranked[0]!.place.id));
    await new Promise(resolve => setTimeout(resolve, 120));
    rerender(grid(null));
    expect(shown()).toMatch(count);
    // The virtualizer writes 0 once when it mounts.
    expect(jumps()).toEqual([]);
    expect(screen.getByRole("button", { name: `Show ${PLACE_GRID_BATCH} more` })).toBeTruthy();
    scrollTo.mockRestore();
  });

  it("starts again from the first batch after another ranking", () => {
    const grid = (profile: "most-unique" | "coolest-summers") => (
      <VirtualPlaceGrid
        ranked={rankPlaces(profile, PLACES)}
        selectedId={null}
        openPlace={() => undefined}
        toggleCompare={() => undefined}
        compareIds={new Set()}
        resonantWindow={null}
        liveFitFilters={{}}
        rankingProfile={profile}
        rankingLabel={profile}
      />
    );
    const shown = () => document.querySelector(".tc-card-grid__count")?.textContent;
    const { rerender } = render(grid("most-unique"));
    fireEvent.click(screen.getByRole("button", { name: /^Show all/ }));
    expect(shown()).toMatch(/Showing all/);
    rerender(grid("coolest-summers"));
    expect(shown()).toMatch(new RegExp(`Showing ${PLACE_GRID_BATCH} of`));
    rerender(grid("most-unique"));
    expect(shown()).toMatch(new RegExp(`Showing ${PLACE_GRID_BATCH} of`));
  });
});
