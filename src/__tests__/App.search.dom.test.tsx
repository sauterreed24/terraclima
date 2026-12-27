// @vitest-environment jsdom
import { PLACES } from "../data/places";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { UnitProvider } from "../lib/units";

vi.mock("../components/AtlasMap", () => ({
  AtlasMap: () => <div data-testid="atlas-map-stub" />,
}));

vi.mock("../components/VirtualPlaceGrid", () => ({
  VirtualPlaceGrid: () => <div data-testid="place-grid-stub" />,
}));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
});

function renderApp(url: string) {
  window.history.replaceState(null, "", url);
  return render(
    <UnitProvider>
      <App />
    </UnitProvider>,
  );
}

const QUICK_SEARCH = "Quick search by place name, region or climate type";

/** The list's heading: "All 275 places" or "N of 275 places match". */
function visibleCount(): string {
  return (document.querySelector("[data-result-count]")?.textContent ?? "").replace(/\s+/g, " ").trim();
}

async function typeSearch(value: string) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText(QUICK_SEARCH), { target: { value } });
  });
}

describe("Explorer result count", () => {
  it("shows the right count straight after the search is cleared, with another filter on", async () => {
    renderApp("/?c=Mexico");
    const before = visibleCount();
    expect(before).toMatch(new RegExp(`^\\d+ of ${PLACES.length} places match`));

    await typeSearch("oaxaca");
    expect(visibleCount()).not.toBe(before);
    expect(visibleCount()).toMatch(new RegExp(`^\\d+ of ${PLACES.length} places match`));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Clear quick search" }));
    });
    // No timers advanced: the count must not pass through in-between numbers.
    expect(visibleCount()).toBe(before);
  });
});

describe("Explorer search suggestions", () => {
  it("says when only close matches were found and offers the corrected name", async () => {
    renderApp("/");
    await typeSearch("flagstff");

    const group = await screen.findByRole("group", { name: "Search suggestions" }, { timeout: 5000 });
    expect(group).toHaveTextContent("No exact match for “flagstff”. Showing close matches.");
    const status = screen.getAllByRole("status").find(el => /No exact match/.test(el.textContent ?? ""));
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Did you mean Flagstaff");

    const pick = within(group).getByRole("button", { name: "Did you mean Flagstaff?" });
    await act(async () => {
      fireEvent.click(pick);
    });

    const input = screen.getByLabelText(QUICK_SEARCH) as HTMLInputElement;
    expect(input.value).toBe("Flagstaff");
    expect(input).toHaveFocus();
    // Now it names a place, the help is a button that opens it.
    expect(within(screen.getByRole("group", { name: "Search suggestions" })).getAllByRole("button").map(b => b.textContent)).toEqual(["Open Flagstaff, Arizona"]);
  });

  it("stays quiet for an empty search, and opens a named place in one tap", async () => {
    renderApp("/");
    expect(screen.queryByRole("group", { name: "Search suggestions" })).not.toBeInTheDocument();
    await typeSearch("Flagstaff");
    fireEvent.click(await screen.findByRole("button", { name: "Open Flagstaff, Arizona" }, { timeout: 5000 }));
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("p")).toBe("flagstaff-az"));
  });
});

describe("Enter in the search box", () => {
  async function enter(value: string) {
    renderApp("/");
    await typeSearch(value);
    await act(async () => {
      fireEvent.keyDown(screen.getByLabelText(QUICK_SEARCH), { key: "Enter" });
    });
  }
  const openPlaceId = () => new URLSearchParams(window.location.search).get("p");

  it("opens the place that was named", async () => {
    await enter("sequim");
    await waitFor(() => expect(openPlaceId()).toBe("sequim-wa"));
  });

  it.each(["no snow", "phoenix", "zone 9", "beach", "californa"])("goes to the list when the words are not a name (%s)", async query => {
    await enter(query);
    await waitFor(() => expect(document.getElementById("ranked-places-heading")).toHaveFocus());
    expect(openPlaceId()).toBeNull();
  });
});

describe("a wish that matched no words", () => {
  it("goes to the list once it is there, and keeps keyboard focus", async () => {
    renderApp("/");
    await typeSearch("\"4 seasons\"");
    await waitFor(() => expect(document.getElementById("ranked-places-heading")).toBeNull(), { timeout: 5000 });
    const group = await screen.findByRole("group", { name: "Search suggestions" }, { timeout: 5000 });
    fireEvent.click(within(group).getByRole("button", { name: /places?$/ }));
    await waitFor(() => expect(document.getElementById("ranked-places-heading")).toHaveFocus(), { timeout: 5000 });
  });
});

describe("a search on a phone", () => {
  it("goes to the list from the Filters sheet too, not back to the Filters button", async () => {
    renderApp("/");
    fireEvent.click(screen.getByRole("button", { name: /^Open filters and ranking/ }));
    const sheet = document.querySelector<HTMLElement>("dialog.tc-filter-sheet-dialog")!;
    const box = within(sheet).getByPlaceholderText(/^Search places/);
    await act(async () => {
      fireEvent.change(box, { target: { value: "beach" } });
    });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await waitFor(() => expect(sheet).not.toHaveAttribute("open"));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)); });
    expect(document.getElementById("ranked-places-heading")).toHaveFocus();
  });

  it("keeps the search row above the way out, and offers a button to the list", async () => {
    renderApp("/");
    await typeSearch("scottsdale");
    const recovery = screen.getByRole("group", { name: "No results: ways to get places back" });
    const row = document.querySelector("[data-quick-search]")!;
    expect(row.compareDocumentPosition(recovery) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await screen.findByText(/^Scottsdale, Arizona isn’t one of our \d+ places/, { selector: "span" }, { timeout: 5000 })).toBeInTheDocument();
    await typeSearch("beach");
    expect(await screen.findByRole("button", { name: /match(es)?\. Show (it|them)$/ }, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe("Find home base", () => {
  // The phone's step has a box of its own; the atlas search behind it stays as it was.
  const typeHome = (value: string) => act(async () => {
    fireEvent.change(screen.getByLabelText("Your town, city or state"), { target: { value } });
  });
  it("offers a stand-in for a big city the atlas lacks, and says why another place matched", async () => {
    renderApp("/");
    fireEvent.click(await screen.findByRole("button", { name: /^Search for the atlas place closest to where you live/ }));
    await typeHome("phoenix");
    const group = await screen.findByRole("group", { name: "Make one of these places your home base", hidden: true }, { timeout: 5000 });
    const buttons = within(group).getAllByRole("button", { hidden: true });
    expect(buttons[0]).toHaveTextContent(/^Use Tucson .*as a stand-in · Arizona$/);
    expect(group).toHaveTextContent("Phoenix, Arizona isn’t in the atlas");
    expect(buttons[1]).toHaveTextContent(/· Oregon, includes Phoenix$/);
    // Misspelled, the city is still what was meant: no Oregon town without a reason.
    await typeHome("pheonix");
    await waitFor(() => expect(within(group).getAllByRole("button", { hidden: true })).toHaveLength(1));
    expect(group).toHaveTextContent("Use Tucson");
  });
});

it("lists saved places in the site menu", async () => {
  window.localStorage.setItem("terraclima.bookmarks.v1", JSON.stringify(["sedona-az"]));
  renderApp("/");
  fireEvent.click(await screen.findByRole("button", { name: "Saved places (1)", hidden: true }));
  await waitFor(() => expect(document.getElementById("hero-pinned-title")).toHaveFocus());
});
