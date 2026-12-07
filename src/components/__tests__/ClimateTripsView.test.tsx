// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLIMATE_TRIP_THEMES } from "../../data/climate-trip-themes";
import { PLACES_BY_ID } from "../../data/places";
// The view waits for every profile file (risk and soil notes); prime them as the idle warm-up does.
import "../../data/places.full";
import { getClimateTourismProfile } from "../../lib/climate-tourism";
import { UnitProvider } from "../../lib/units";
import type { Place } from "../../types";
import { ClimateTripsView } from "../ClimateTripsView";

afterEach(() => cleanup());

function renderClimateTripsView(activeThemeId?: string) {
  const onOpenPlace = vi.fn();
  const onPickTripTheme = vi.fn();
  const onComparePlaces = vi.fn();
  const result = render(
    <UnitProvider>
      <ClimateTripsView
        onOpenPlace={onOpenPlace}
        onPickTripTheme={onPickTripTheme}
        onComparePlaces={onComparePlaces}
        activeThemeId={activeThemeId}
      />
    </UnitProvider>,
  );
  return { ...result, onOpenPlace, onPickTripTheme, onComparePlaces };
}

describe("ClimateTripsView", () => {
  it("gives the Trips hero direct shortcuts to styles, stops, and seasonal windows", () => {
    renderClimateTripsView();

    expect(screen.getByRole("link", { name: `Jump to ${CLIMATE_TRIP_THEMES.length} climate trip styles` })).toHaveAttribute("href", "#trip-styles-heading");
    expect(screen.getByRole("link", { name: "Jump to 9 recommended stops" })).toHaveAttribute("href", "#tourism-picks-heading");
    expect(screen.getByRole("link", { name: "Jump to best months to visit" })).toHaveAttribute("href", "#seasonal-windows-heading");
    const quickRead = screen.getByLabelText("Trips in numbers");
    expect(quickRead).toHaveTextContent(`${CLIMATE_TRIP_THEMES.length} trip styles`);
    expect(quickRead).toHaveTextContent("9 recommended stops");
    expect(quickRead).toHaveTextContent(/Top pick: .+ \d+\/100/);
  });

  it("gives repeated trip style actions unique accessible names", () => {
    const firstTheme = CLIMATE_TRIP_THEMES[0];
    const { onPickTripTheme, onComparePlaces } = renderClimateTripsView();
    const firstCard = screen.getByRole("heading", { name: firstTheme.title }).closest(".climate-trip-card");

    expect(firstCard).not.toBeNull();
    const filterButton = within(firstCard as HTMLElement).getByRole("button", {
      name: `Show only the stops of ${firstTheme.title} in the atlas`,
    });
    expect(filterButton).toHaveAttribute("title", filterButton.getAttribute("aria-label"));
    fireEvent.click(filterButton);

    const compareButton = within(firstCard as HTMLElement).getByRole("button", {
      name: `Compare top stops for ${firstTheme.title}`,
    });
    expect(compareButton).toHaveAttribute("title", compareButton.getAttribute("aria-label"));
    fireEvent.click(compareButton);

    expect(onPickTripTheme).toHaveBeenCalledWith(firstTheme.id);
    expect(onComparePlaces).toHaveBeenCalledTimes(1);
    expect(onComparePlaces.mock.calls[0][0].length).toBeGreaterThan(1);
    expect(onComparePlaces.mock.calls[0][1]).toEqual({ trigger: compareButton });
  });

  it("places trip style actions before the long trip read", () => {
    const firstTheme = CLIMATE_TRIP_THEMES[0];
    renderClimateTripsView();
    const firstCard = screen.getByRole("heading", { name: firstTheme.title }).closest(".climate-trip-card");
    const actionBlock = firstCard?.querySelector(".climate-trip-card__actions");
    const description = within(firstCard as HTMLElement).getByText(firstTheme.description);

    expect(actionBlock).not.toBeNull();
    expect(actionBlock?.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("surfaces the lead stop and visit window before each long trip read", () => {
    const firstTheme = CLIMATE_TRIP_THEMES[0];
    renderClimateTripsView();
    const firstCard = screen.getByRole("heading", { name: firstTheme.title }).closest(".climate-trip-card");
    const actionBlock = firstCard?.querySelector(".climate-trip-card__actions");
    const rows = firstTheme.placeIds
      .map(id => PLACES_BY_ID[id])
      .filter((place): place is Place => place != null)
      .map(place => ({ place, profile: getClimateTourismProfile(place) }))
      .sort((a, b) => b.profile.scores.tourismAppeal - a.profile.scores.tourismAppeal);
    const lead = rows[0];

    expect(firstCard).not.toBeNull();
    expect(lead).toBeDefined();
    const cue = within(firstCard as HTMLElement).getByLabelText(`Top stop for ${firstTheme.title}`);
    expect(cue).toHaveTextContent("Top stop");
    expect(cue).toHaveTextContent(lead!.place.name);
    expect(cue).toHaveTextContent(`${lead!.profile.bestVisitWindow.label}: ${lead!.profile.bestVisitWindow.range}`);
    expect(actionBlock).not.toBeNull();
    expect(cue.compareDocumentPosition(actionBlock as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cue.compareDocumentPosition(within(firstCard as HTMLElement).getByText(firstTheme.description)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("names the active trip action as a clear action", () => {
    const firstTheme = CLIMATE_TRIP_THEMES[0];
    const { onPickTripTheme } = renderClimateTripsView(firstTheme.id);

    const activeButton = screen.getByRole("button", {
      name: `Clear trip filter for ${firstTheme.title}`,
    });
    expect(activeButton).toHaveAttribute("aria-pressed", "true");
    expect(activeButton).toHaveAttribute("title", activeButton.getAttribute("aria-label"));
    expect(activeButton).toHaveTextContent("Clear trip filter");

    fireEvent.click(activeButton);
    expect(onPickTripTheme).toHaveBeenCalledWith(firstTheme.id);
  });

  it("names tourism pick profile buttons by place", () => {
    const { container, onOpenPlace } = renderClimateTripsView();
    const pickCard = container.querySelector(".climate-trip-pick-card");
    expect(pickCard).toHaveTextContent(/Visit appeal \d+\/100/);
    const profileButtons = Array.from(
      container.querySelectorAll<HTMLButtonElement>("button[aria-label*=' profile (']"),
    );
    const labels = profileButtons.map(button => button.getAttribute("aria-label"));

    expect(pickCard).not.toBeNull();
    expect(profileButtons.length).toBeGreaterThan(10);
    expect(new Set(labels).size).toBe(labels.length);
    expect(profileButtons.every(button => button.getAttribute("title") === button.getAttribute("aria-label"))).toBe(true);
    const profileButton = within(pickCard as HTMLElement).getByRole("button", {
      name: /^Open the .+ profile \(recommended stops\)$/,
    });
    expect(profileButton).toHaveAttribute("title", profileButton.getAttribute("aria-label"));
    fireEvent.click(profileButton);

    expect(onOpenPlace).toHaveBeenCalledTimes(1);
    expect(onOpenPlace.mock.calls[0][1]).toEqual({ trigger: profileButton });
  });
});
