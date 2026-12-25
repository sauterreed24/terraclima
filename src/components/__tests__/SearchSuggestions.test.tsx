// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SearchSuggestions from "../SearchSuggestions";
import { PLACES } from "../../data/places";
import { suggestPlaceSearches } from "../../lib/place-search";
import { createEmptyFilterState } from "../../lib/scoring";

afterEach(cleanup);

function show(query: string, resultCount: number, extra: { onShowResults?: () => void; homeBaseSearch?: boolean; countries?: ("USA" | "Canada" | "Mexico")[] } = {}) {
  const on = { onPick: vi.fn(), onOpenPlace: vi.fn(), onUseWish: vi.fn() };
  const { countries = [], ...props } = extra;
  const view = render(
    <SearchSuggestions query={query} pool={PLACES} filters={{ ...createEmptyFilterState(), search: query, countries: new Set(countries) }} resultCount={resultCount} {...on} {...props} />,
  );
  return { ...on, view };
}

describe("SearchSuggestions", () => {
  it("offers up to three suggestions when nothing matches", () => {
    const query = "flagstxf";
    const expected = suggestPlaceSearches(query, PLACES, 3);
    expect(expected.length).toBeGreaterThan(0);
    const { onPick } = show(query, 0);

    const buttons = screen.getAllByRole("button");
    expect(buttons.length).toBe(expected.length);
    expect(buttons.length).toBeLessThanOrEqual(3);
    expect(buttons[0]).toHaveTextContent(`Did you mean ${expected[0]!.text}?`);
    fireEvent.click(buttons[0]!);
    expect(onPick).toHaveBeenCalledWith(expected[0]!.text);
    expect(screen.getByRole("status")).toHaveTextContent(`Did you mean ${expected[0]!.text}?`);
  });

  it("keeps an empty polite status and no buttons when nothing is close", () => {
    show("qqqqzzzzxxxx", 0);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toBeEmptyDOMElement();
  });

  it.each([["  ", PLACES.length], ["harbor", 40], ["san", 60]])("shows nothing for a blank query, a word in the profiles or the start of many names (%s)", (query, count) => {
    show(query, count);
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });

  it("opens the place a search names in one click", () => {
    const { onOpenPlace } = show("flagst", 3);
    const open = screen.getByRole("button", { name: "Open Flagstaff, Arizona" });
    fireEvent.click(open);
    expect(onOpenPlace).toHaveBeenCalledWith("flagstaff-az", open);
    expect(screen.getByRole("status")).toHaveTextContent("Open Flagstaff, Arizona");
  });

  it("offers only places the other filters let through, and none while choosing a home", () => {
    show("santa", 9);
    expect(screen.getAllByRole("button").map(b => b.textContent)).toEqual(expect.arrayContaining(["Open Santa Fe, New Mexico", "Open Santa Barbara, California"]));
    cleanup();
    show("santa", 2, { countries: ["Mexico"] });
    expect(screen.queryByRole("button", { name: "Open Santa Fe, New Mexico" })).not.toBeInTheDocument();
    cleanup();
    // The home-base buttons answer these; a second answer that opens profiles would mislead.
    for (const query of ["flagstaff", "phoenix", "like asheville", "no snow"]) {
      show(query, 1, { homeBaseSearch: true });
      expect(screen.queryByRole("button"), query).not.toBeInTheDocument();
      cleanup();
    }
  });

  it("knows every place by its own button's name, and what Enter would open", () => {
    // Every eleventh place: 25 of them, with and without the comma.
    const sample = PLACES.filter((_, i) => i % 11 === 0);
    expect(sample.length).toBeGreaterThan(20);
    for (const place of sample) {
      const name = `${place.name.replace(/\s*\(.*\)$/, "")}, ${place.region}`;
      const { onOpenPlace } = show(name, 5);
      fireEvent.click(screen.getByRole("button", { name: `Open ${name}` }));
      expect(onOpenPlace, name).toHaveBeenCalledWith(place.id, expect.anything());
      cleanup();
    }
    show("flagstaff az", 5);
    expect(screen.getByRole("button", { name: "Open Flagstaff, Arizona" })).toBeInTheDocument();
  });

  it("says a big city is not in the atlas and opens the nearest places", () => {
    const { onOpenPlace, onPick } = show("denver", 9);
    const group = screen.getByRole("group", { name: "Search suggestions" });
    expect(group).toHaveTextContent(`Denver, Colorado isn’t one of our ${PLACES.length} places. Nearest:`);
    const first = within(group).getAllByRole("button")[0]!;
    expect(first).toHaveTextContent(/^Boulder · 2\d mi$/);
    fireEvent.click(first);
    expect(onOpenPlace).toHaveBeenCalledWith("boulder-co", first);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("offers the must-have a wish asks for, and keeps the words it can use", () => {
    const wish = show("no snow", 36);
    fireEvent.click(screen.getByRole("button", { name: /^Average winter low above 32°F · \d+ places$/ }));
    expect(wish.onUseWish).toHaveBeenCalledWith(expect.objectContaining({ presets: [], limits: { minWinterLowC: 0 }, search: "" }));
    cleanup();
    const mixed = show("cool summers oregon", 4);
    fireEvent.click(screen.getByRole("button", { name: /^Average summer high under 79°F in “oregon” · \d+ places?$/ }));
    expect(mixed.onUseWish).toHaveBeenCalledWith(expect.objectContaining({ limits: { maxSummerHighC: 26 }, search: "oregon" }));
    cleanup();
    const cheap = show("cheap", 3);
    fireEvent.click(screen.getByRole("button", { name: /^Housing pressure 35 or less · \d+ places$/ }));
    expect(cheap.onUseWish).toHaveBeenCalledWith(expect.objectContaining({ limits: { maxHousingPressure: 35 }, search: "" }));
  });

  it("makes the climate figures the way on when no profile has the words", () => {
    show("somewhere dry with no snow", 0);
    expect(screen.getByRole("group")).toHaveTextContent("No profile has all of those words. These places fit by their climate figures:");
    expect(screen.getByRole("button", { name: /^Average winter low above 32°F \+ Dry air · \d+ places$/ })).toHaveClass("btn-primary");
  });

  it("leads \"like Asheville but drier\" to Asheville's climate twins", () => {
    const { onOpenPlace } = show("somewhere like Asheville but drier", 0);
    fireEvent.click(screen.getByRole("button", { name: "See places like Asheville" }));
    expect(onOpenPlace).toHaveBeenCalledWith("asheville-nc", expect.anything());
  });

  it("offers the English word for a Spanish or French one", () => {
    const { onPick } = show("nieve", 0);
    fireEvent.click(screen.getByRole("button", { name: "Search “snow”" }));
    expect(onPick).toHaveBeenCalledWith("snow");
  });

  it("gives phones one button to the list", () => {
    const onShowResults = vi.fn();
    show("harbor", 1, { onShowResults });
    fireEvent.click(screen.getByRole("button", { name: "1 place matches. Show it" }));
    expect(onShowResults).toHaveBeenCalled();
    cleanup();
    // A named place comes first, and the list button only when the list holds more.
    show("Flagstaff", 3, { onShowResults });
    expect(screen.getAllByRole("button").map(b => b.textContent)).toEqual(["Open Flagstaff, Arizona", "3 places match. Show them"]);
    cleanup();
    show("Flagstaff", 1, { onShowResults });
    expect(screen.getAllByRole("button").map(b => b.textContent)).toEqual(["Open Flagstaff, Arizona"]);
  });
});
