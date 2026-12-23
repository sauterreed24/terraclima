// @vitest-environment jsdom
// No `places.full` import here: the profile files are not primed, as on a cold visit to Trips.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnitProvider } from "../../lib/units";
import { ClimateTripsView } from "../ClimateTripsView";

afterEach(() => cleanup());

describe("ClimateTripsView before the profile files arrive", () => {
  it("draws at once from first-load data, then adds the risk notes when the files load", async () => {
    render(
      <UnitProvider>
        <ClimateTripsView month={5} onMonthChange={() => {}} onOpenPlace={vi.fn()} onPickTripTheme={vi.fn()} onBestInMonth={vi.fn()} onComparePlaces={vi.fn()} />
      </UnitProvider>,
    );
    // No suspense: the stops and their scores are there on the first render.
    expect(screen.getByRole("link", { name: "Jump to 9 recommended stops" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Horseshoe Two Fire/);
    // Portal's wildfire note (the 2011 Horseshoe Two Fire) travels with the profile files.
    await waitFor(() => expect(document.body.textContent).toMatch(/Horseshoe Two Fire/), { timeout: 10_000 });
  });
});
