import { useState, type ComponentProps } from "react";
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLIMATE_TRIP_THEMES } from "../../data/climate-trip-themes";
import { PLACES_BY_ID } from "../../data/places";
// The view waits for every profile file (risk and soil notes); prime them as the idle warm-up does.
import { PLACES_FULL_BY_ID } from "../../data/places.full";
import { getClimateTourismProfile } from "../../lib/climate-tourism";
import { formatMonthRuns } from "../../lib/ranking-calendar";
import { UnitProvider } from "../../lib/units";
import type { Place } from "../../types";
import { ClimateTripsView } from "../ClimateTripsView";
import { onWideScreen } from "./wide-screen";

let narrow = () => {};
afterEach(() => { cleanup(); narrow(); narrow = () => {}; sessionStorage.clear(); });

function renderClimateTripsView(activeThemeId?: string) {
  const onOpenPlace = vi.fn();
  const onPickTripTheme = vi.fn();
  const onComparePlaces = vi.fn();
  const onBestInMonth = vi.fn();
  const result = render(
    <UnitProvider>
      <TripsWithMonth
        onOpenPlace={onOpenPlace}
        onPickTripTheme={onPickTripTheme}
        onComparePlaces={onComparePlaces}
        onBestInMonth={onBestInMonth}
        activeThemeId={activeThemeId}
      />
    </UnitProvider>,
  );
  return { ...result, onOpenPlace, onPickTripTheme, onComparePlaces, onBestInMonth };
}

/** The app keeps the chosen month; so does this stand-in. */
function TripsWithMonth(props: Omit<ComponentProps<typeof ClimateTripsView>, "month" | "onMonthChange">) {
  const [month, setMonth] = useState(() => new Date().getMonth());
  return <ClimateTripsView {...props} month={month} onMonthChange={setMonth} />;
}

describe("ClimateTripsView", () => {
  it("opens the month ranking inside the app, so Compare and the 2050 layer survive; a modified click keeps the link", () => {
    const { onBestInMonth } = renderClimateTripsView();
    fireEvent.change(screen.getByLabelText("When are you going?"), { target: { value: "1" } });
    const link = screen.getByRole("link", { name: "All places, best in February" });
    expect(link).toHaveAttribute("href", "?r=best-this-month&m=2");
    expect(fireEvent.click(link)).toBe(false);
    expect(onBestInMonth).toHaveBeenCalledExactlyOnceWith(1);
  });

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
      name: `Show on map: only the stops of ${firstTheme.title}`,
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

  it("names the lead stop before each long trip read", () => {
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
    // One when-to-go answer per card: the trip's own, not a second window from one stop.
    expect(firstCard).not.toHaveTextContent(`${lead!.profile.bestVisitWindow.label}: ${lead!.profile.bestVisitWindow.range}`);
    expect(actionBlock).not.toBeNull();
    expect(cue.compareDocumentPosition(actionBlock as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cue.compareDocumentPosition(within(firstCard as HTMLElement).getByText(firstTheme.description)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("sorts trips by how many stops are pleasant in the chosen month", () => {
    const { container } = renderClimateTripsView();
    const select = screen.getByRole("combobox", { name: "When are you going?" });
    expect(select).toHaveValue(String(new Date().getMonth()));
    for (const [month, name] of [["1", "February"], ["7", "August"]] as const) {
      fireEvent.change(select, { target: { value: month } });
      const reads = Array.from(container.querySelectorAll(".climate-trip-card__month > strong"), el => el.textContent!);
      expect(reads).toHaveLength(CLIMATE_TRIP_THEMES.length);
      const counts = reads.map(text => {
        const m = text.match(new RegExp(`^Pleasant in ${name}: (\\d+) of \\d+ stops$`));
        expect(m).not.toBeNull();
        return Number(m![1]);
      });
      expect(counts).toEqual([...counts].sort((a, b) => b - a));
      expect(counts[0]).toBeGreaterThan(0);
      expect(screen.getByRole("link", { name: `All places, best in ${name}` })).toHaveAttribute("href", `?r=best-this-month&m=${Number(month) + 1}`);
    }
    // February: the desert and highland stops, with that month's figures.
    fireEvent.change(select, { target: { value: "1" } });
    expect(container.querySelector(".climate-trip-stops tbody tr")!.textContent).toMatch(/\d+°F\d+°F[\d.]+ in$/);
  });

  it("lists every stop with the month's figures, pleasant ones first, and opens it", () => {
    const { onOpenPlace } = renderClimateTripsView();
    fireEvent.change(screen.getByRole("combobox", { name: "When are you going?" }), { target: { value: "5" } });
    const theme = CLIMATE_TRIP_THEMES.find(t => /Appalachian/.test(t.title))!;
    const card = screen.getByRole("heading", { name: theme.title }).closest<HTMLElement>(".climate-trip-card")!;
    const rows = () => within(card).getAllByRole("row").slice(1);
    expect(rows()).toHaveLength(4);
    fireEvent.click(within(card).getByRole("button", { name: `Show all ${theme.placeIds.length} stops of ${theme.title}` }));
    expect(rows()).toHaveLength(theme.placeIds.length);

    const marks = rows().map(row => row.hasAttribute("data-pleasant"));
    expect(marks).toEqual([...marks].sort((a, b) => Number(b) - Number(a)));
    const pleasant = Number(card.querySelector(".climate-trip-card__month strong")!.textContent!.match(/: (\d+) of/)![1]);
    expect(marks.filter(Boolean)).toHaveLength(pleasant);

    // A wet month can still count as pleasant, so its rain is there to see.
    const { precipMm } = PLACES_BY_ID["highlands-nc"]!.climate;
    const highlands = rows().find(row => /Highlands/.test(row.textContent!))!;
    expect(highlands).toHaveTextContent(`${(precipMm[5]! / 25.4).toFixed(1)} in`);
    const open = within(highlands).getByRole("button");
    fireEvent.click(open);
    expect(onOpenPlace).toHaveBeenCalledWith("highlands-nc", { trigger: open });
    expect(document.body).toHaveTextContent(/A wet month can still count, so check the rain/);
  });

  it("names the months with the most pleasant stops", () => {
    const { container } = renderClimateTripsView();
    for (const card of container.querySelectorAll(".climate-trip-card__month")) {
      const counts = [...card.querySelector("[role=img]")!.getAttribute("aria-label")!.matchAll(/[A-Z][a-z]+ (\d+)(?=,|$)/g)].map(m => Number(m[1]));
      expect(counts).toHaveLength(12);
      const most = Math.max(...counts);
      const best = formatMonthRuns(counts.flatMap((n, m) => (n === most ? [m] : [])));
      expect(card).toHaveTextContent(`Highest in ${best}, with ${most} of`);
    }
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

  it("folds the long reads on a phone and loses none of them", () => {
    const place = PLACES_FULL_BY_ID["cuatrocienegas-mx"]!;
    const cardOf = () => screen.getByRole("heading", { level: 3, name: place.name }).closest("article")!;
    const labels = ["Long-term climate and land", "Grow there", "Wildlife", "Top risk", "Vibe", "Soil", "Where to look for lodging"];
    const phone = renderClimateTripsView();
    const [lead, rest] = Array.from(cardOf().querySelectorAll<HTMLElement>("p"));
    expect(lead!.closest("details")).toBeNull();
    expect(rest!.closest("details")).not.toBeNull();
    // On the card the summary, under "More" the whole paragraph: nothing cut, nothing said twice.
    const words = (text: string) => text.replace(/\s+/g, " ").trim();
    const unitFree = (text: string) => words(text).replace(/\d[\d.,]*( (mm|in)\b)?/g, "#");
    expect(unitFree(lead!.textContent!)).toBe(unitFree(place.summaryShort));
    expect(words(rest!.textContent!)).not.toMatch(/\.\.\.$|…$/);
    expect(words(rest!.textContent!).length).toBeGreaterThan(place.whyDistinct!.length * 0.9);
    for (const label of labels) expect(cardOf(), label).toHaveTextContent(label);
    expect(phone.container.querySelectorAll(".collection-curation-card > details")).toHaveLength(CLIMATE_TRIP_THEMES.length);
    cleanup();
    narrow = onWideScreen();
    const wide = renderClimateTripsView();
    expect(wide.container.querySelectorAll(".collection-curation-card > details")).toHaveLength(0);
    for (const label of labels) expect(cardOf(), label).toHaveTextContent(label);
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
