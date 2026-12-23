// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SearchSuggestions from "../SearchSuggestions";
import { PLACES } from "../../data/places";
import { suggestPlaceSearches } from "../../lib/place-search";
import { createEmptyFilterState } from "../../lib/scoring";

afterEach(cleanup);

function show(query: string, resultCount: number, extra: { onShowResults?: () => void } = {}) {
  const on = { onPick: vi.fn(), onOpenPlace: vi.fn(), onUseWish: vi.fn() };
  const view = render(
    <SearchSuggestions query={query} pool={PLACES} filters={{ ...createEmptyFilterState(), search: query }} resultCount={resultCount} {...on} {...extra} />,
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

  it.each([["Flagstaff", 1], ["  ", PLACES.length]])("shows nothing for an exact match or a blank query (%s)", (query, count) => {
    show(query, count);
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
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
    show("Flagstaff", 1, { onShowResults });
    fireEvent.click(screen.getByRole("button", { name: "1 place matches. Show it" }));
    expect(onShowResults).toHaveBeenCalled();
  });
});
