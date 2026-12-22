// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { UnitProvider } from "../lib/units";

const TIMEOUT = 30000;

vi.mock("../components/AtlasMap", () => ({ AtlasMap: () => <div /> }));

/** Six cards that remount when a second profile opens, as the windowed list does when it scrolls away. */
vi.mock("../components/VirtualPlaceGrid", () => ({
  VirtualPlaceGrid: ({ ranked, selectedId, openPlace, toggleCompare }: {
    ranked: Array<{ place: { id: string; name: string } }>;
    selectedId: string | null;
    openPlace: (id: string) => void;
    toggleCompare: (id: string) => void;
  }) => (
    <div key={selectedId === ranked[1]?.place.id ? "scrolled" : "start"}>
      {ranked.slice(0, 6).map(({ place }) => (
        <div key={place.id} data-card={place.name}>
          <button type="button" data-open-place={place.id} aria-label={`Open ${place.name} place profile`} onClick={() => openPlace(place.id)} />
          <button type="button" aria-label={`Compare ${place.name}`} onClick={() => toggleCompare(place.id)} />
        </div>
      ))}
      <button type="button" aria-label="hop" onClick={() => openPlace(ranked[1]!.place.id)} />
    </div>
  ),
}));

vi.mock("../components/PlaceDetail", () => ({
  PlaceDetail: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="Place profile"><button type="button" aria-label="Close profile" onClick={onClose} /></div>
  ),
}));

const renderApp = () => render(<UnitProvider><App /></UnitProvider>);
const cardNames = () => [...document.querySelectorAll("[data-card]")].map(el => el.getAttribute("data-card")!);
const compare = (name: string) => fireEvent.click(document.querySelector(`[aria-label="Compare ${name}"]`)!);
const compareStatus = () => document.querySelector("[data-compare-status]");

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});
afterEach(cleanup);

describe("Compare changes are said and can be undone", () => {
  it("announces adding and removing a place", async () => {
    renderApp();
    await waitFor(() => expect(cardNames().length).toBe(6), { timeout: TIMEOUT });
    const [a, b] = cardNames() as [string, string];
    compare(a);
    expect(compareStatus()).toHaveTextContent(`${a} added to Compare, 1 of 4. Press V to open it.`);
    compare(b);
    expect(compareStatus()).toHaveTextContent(`${b} added to Compare, 2 of 4.`);
    compare(a);
    expect(compareStatus()).toHaveTextContent(`${a} removed from Compare, 1 left.`);
  }, TIMEOUT);

  it("shows which place a fifth one replaced in the compare bar, with Undo", async () => {
    renderApp();
    await waitFor(() => expect(cardNames().length).toBe(6), { timeout: TIMEOUT });
    const names = cardNames();
    names.slice(0, 5).forEach(compare);
    const bar = document.querySelector("[data-compare-bar]")!;
    const text = `Compare holds 4 places, so ${names[0]} was replaced with ${names[4]}.`;
    expect(bar).toHaveTextContent(text);
    expect(compareStatus()).toHaveTextContent(text);
    fireEvent.click(screen.getByRole("button", { name: "Undo the last change to Compare" }));
    expect(bar).toHaveTextContent(names.slice(0, 4).join(", "));
    expect(bar).not.toHaveTextContent("was replaced");
    expect(screen.getByRole("button", { name: "Open compare" })).toHaveFocus();
  }, TIMEOUT);
});

describe("focus after an overlay closes", () => {
  it("returns to the control the reader was on after ? and Escape", async () => {
    renderApp();
    await waitFor(() => expect(cardNames().length).toBe(6), { timeout: TIMEOUT });
    const button = document.querySelector<HTMLElement>(`[aria-label="Compare ${cardNames()[2]}"]`)!;
    // A real browser refuses focus() while the page behind is inert, which is
    // when the overlay's own restore runs; only the later retries can succeed.
    const focus = button.focus.bind(button);
    button.focus();
    button.focus = options => { if (!button.closest("[inert]")) focus(options); };
    fireEvent.keyDown(button, { key: "?" });
    await screen.findByRole("dialog", { name: "Keyboard shortcuts" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  }, TIMEOUT);

  it("returns to the starting card after a hop to another profile remounted it", async () => {
    renderApp();
    await waitFor(() => expect(cardNames().length).toBe(6), { timeout: TIMEOUT });
    const label = `Open ${cardNames()[0]} place profile`;
    const opener = screen.getByRole("button", { name: label });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole("dialog", { name: "Place profile" }, { timeout: TIMEOUT });
    fireEvent.click(document.querySelector('[aria-label="hop"]')!);
    await waitFor(() => expect(opener.isConnected).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Close profile" }));
    await waitFor(() => expect(document.activeElement).toHaveAttribute("aria-label", label));
  }, TIMEOUT);

  it("tells two places with the same name apart when a shared link closes", async () => {
    for (const id of ["durango-co", "durango-mx"]) {
      window.history.replaceState(null, "", `/?p=${id}&q=durango`);
      renderApp();
      fireEvent.click(await screen.findByRole("button", { name: "Close profile" }, { timeout: TIMEOUT }));
      await waitFor(() => expect(document.activeElement).toHaveAttribute("data-open-place", id));
      cleanup();
    }
  }, TIMEOUT);

  it("skips a launcher that is hidden by the time the profile closes", async () => {
    renderApp();
    await waitFor(() => expect(cardNames().length).toBe(6), { timeout: TIMEOUT });
    const opener = screen.getByRole("button", { name: `Open ${cardNames()[0]} place profile` });
    const compareButton = document.querySelector<HTMLElement>(`[aria-label="Compare ${cardNames()[0]}"]`)!;
    compareButton.focus();
    opener.click();
    // As a real browser treats a control in a closed panel: focus() does nothing.
    compareButton.blur();
    compareButton.focus = () => undefined;
    fireEvent.click(await screen.findByRole("button", { name: "Close profile" }, { timeout: TIMEOUT }));
    await waitFor(() => expect(opener).toHaveFocus());
  }, TIMEOUT);

  it("lands on the place's own card after closing a shared profile link", async () => {
    renderApp();
    await waitFor(() => expect(cardNames().length).toBe(6), { timeout: TIMEOUT });
    const label = `Open ${cardNames()[0]} place profile`;
    fireEvent.click(document.querySelector(`[aria-label="${label}"]`)!);
    await waitFor(() => expect(window.location.search).toContain("p="));
    const shared = window.location.search;
    cleanup();
    window.history.replaceState(null, "", `/${shared}`);
    renderApp();
    fireEvent.click(await screen.findByRole("button", { name: "Close profile" }, { timeout: TIMEOUT }));
    await waitFor(() => expect(document.activeElement).toHaveAttribute("aria-label", label));
  }, TIMEOUT);
});
