// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COLLECTIONS } from "../../data/collections";
import { PLACES_BY_ID } from "../../data/places";
import { placeMapColor, placeMapValue } from "../../lib/atlas-map-color";
import { meanSummerHigh } from "../../lib/climate-metrics";
import { UnitProvider } from "../../lib/units";
import { CollectionsView } from "../CollectionsView";
import { onWideScreen } from "./wide-screen";

let narrow = () => {};
afterEach(() => { cleanup(); narrow(); narrow = () => {}; sessionStorage.clear(); });

function renderCollectionsView(activeId?: string) {
  const onOpenPlace = vi.fn();
  const onPick = vi.fn();
  const result = render(
    <UnitProvider>
      <CollectionsView onOpenPlace={onOpenPlace} onPick={onPick} activeId={activeId} />
    </UnitProvider>,
  );
  return { ...result, onOpenPlace, onPick };
}

describe("CollectionsView", () => {
  it("shows each place with its summer high in the map's color, and opens it", () => {
    narrow = onWideScreen();
    const { onOpenPlace, onPick } = renderCollectionsView();
    const card = screen.getByRole("region", { name: "Rain-Shadow Sanctuaries" });
    const sequim = PLACES_BY_ID["sequim-wa"]!;
    const high = placeMapValue(sequim, "summer")!;

    const placeButton = within(card).getByRole("button", { name: `Open Sequim profile from Rain-Shadow Sanctuaries collection: summer highs ${high}` });
    expect(placeButton).toHaveTextContent(`Sequim${high}`);
    expect(placeButton.querySelector(".collection-place-chip__dot")).toHaveStyle({ background: placeMapColor(sequim, "summer") });
    fireEvent.click(placeButton);
    expect(onOpenPlace).toHaveBeenCalledWith("sequim-wa", { trigger: placeButton });

    fireEvent.click(within(card).getByRole("button", { name: "Show on map: only the Rain-Shadow Sanctuaries collection" }));
    expect(onPick).toHaveBeenCalledWith("rain-shadows");
  });

  it("folds long lists and opens them on request", () => {
    narrow = onWideScreen();
    renderCollectionsView();
    const card = screen.getByRole("region", { name: "Rain-Shadow Sanctuaries" });
    const chips = () => card.querySelectorAll(".collection-place-chip").length;
    expect(chips()).toBe(6);
    const more = within(card).getByRole("button", { name: "Show all 25 places in Rain-Shadow Sanctuaries" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(chips()).toBe(25);
    fireEvent.click(within(card).getByRole("button", { name: "Show fewer places in Rain-Shadow Sanctuaries" }));
    expect(chips()).toBe(6);
  });

  it("keeps each card to its headline on a phone, and opens the one tapped or named in a link", () => {
    window.history.replaceState(null, "", "/?v=collections");
    const { container } = renderCollectionsView();
    const card = container.querySelector<HTMLElement>("#collection-rain-shadows")!;
    expect(container.querySelectorAll(".collection-place-chip")).toHaveLength(0);
    expect(card.querySelector(".collection-place-names")).toHaveTextContent(/^Sequim, Port Townsend, .+ and 22 more$/);
    fireEvent.click(within(card).getByRole("button", { name: "Details and 25 places in Rain-Shadow Sanctuaries" }));
    expect(card.querySelectorAll(".collection-place-chip")).toHaveLength(25);
    expect(card).toHaveTextContent("Towns in the lee of the Olympics");
    fireEvent.click(within(card).getByRole("button", { name: "Hide details and 25 places in Rain-Shadow Sanctuaries" }));
    expect(card.querySelectorAll(".collection-place-chip")).toHaveLength(0);

    fireEvent.click(container.querySelector('.jump-index a[href="#collection-sky-islands"]')!);
    expect(container.querySelectorAll("#collection-sky-islands .collection-place-chip").length).toBeGreaterThan(5);
    window.history.replaceState(null, "", "/");

    // Back after a reload: the page is as long as the reader left it.
    cleanup();
    const again = renderCollectionsView();
    expect(again.container.querySelectorAll("#collection-sky-islands .collection-place-chip").length).toBeGreaterThan(5);
    expect(again.container.querySelectorAll("#collection-rain-shadows .collection-place-chip")).toHaveLength(0);
  });

  it("puts what a phone's button opens after the button, so Tab goes on into it", () => {
    const { container } = renderCollectionsView();
    const button = container.querySelector<HTMLElement>("#collection-rain-shadows [data-unfold]")!;
    fireEvent.click(button);
    const chip = container.querySelector("#collection-rain-shadows .collection-place-chip")!;
    expect(button.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.getElementById(button.getAttribute("aria-controls")!)).toContainElement(chip as HTMLElement);
  });

  it("gives the range of figures across a collection, and none for the mixed newest list", () => {
    const { container } = renderCollectionsView();
    for (const { id, placeIds } of COLLECTIONS) {
      const values = Array.from(container.querySelectorAll(`#collection-${id} .collection-ranges dd`), el => el.textContent!);
      if (id === "new-in-the-atlas") { expect(values).toEqual([]); continue; }
      expect(values).toHaveLength(3);
      const n = (text: string) => Number(text.replace("−", "-"));
      const [low, high] = values[0]!.match(/−?\d+/g)!.map(n);
      const highs = placeIds.map(placeId => Math.round(meanSummerHigh(PLACES_BY_ID[placeId]!) * 1.8 + 32));
      expect([low, high ?? low], id).toEqual([Math.min(...highs), Math.max(...highs)]);
    }
  });

  it("links every collection from the list at the top", () => {
    const { container } = renderCollectionsView();
    const links = within(screen.getByRole("navigation", { name: `All ${COLLECTIONS.length} collections` })).getAllByRole("link", { hidden: true });
    expect(links).toHaveLength(COLLECTIONS.length);
    for (const link of links) expect(container.querySelector(link.getAttribute("href")!)).not.toBeNull();
  });

  it("gives repeated place chips collection-specific accessible names", () => {
    narrow = onWideScreen();
    const { container } = renderCollectionsView();
    for (const more of screen.getAllByRole("button", { name: /^Show all \d+ places in / })) fireEvent.click(more);
    const labels = Array.from(container.querySelectorAll(".collection-place-chip"), chip => chip.getAttribute("aria-label"));

    expect(labels).toHaveLength(COLLECTIONS.reduce((n, c) => n + c.placeIds.length, 0));
    expect(labels.every(label => label?.startsWith("Open "))).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toEqual(expect.arrayContaining([
      expect.stringMatching(/^Open Port Townsend profile from Rain-Shadow Sanctuaries collection: summer highs \d+°F$/),
      expect.stringMatching(/^Open Port Townsend profile from Gap & Gorge Wind Corridors collection: /),
      expect.stringMatching(/^Open Durango \(Colorado\) profile from Monsoon-Edge Landscapes collection: /),
      expect.stringMatching(/^Open Durango \(Durango, Mexico\) profile from Monsoon-Edge Landscapes collection: /),
    ]));
  });

  it("names active collection actions as clear actions", () => {
    const { onPick } = renderCollectionsView("rain-shadows");
    const activeButton = screen.getByRole("button", { name: "Clear filter: Rain-Shadow Sanctuaries collection" });

    expect(activeButton).toHaveAttribute("aria-pressed", "true");
    expect(activeButton).toHaveTextContent("Clear filter");

    fireEvent.click(activeButton);
    expect(onPick).toHaveBeenCalledWith("rain-shadows");
  });
});
