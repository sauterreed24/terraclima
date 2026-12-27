// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONCEPTS } from "../../data/glossary";
import { UnitProvider } from "../../lib/units";
import { LearnMode } from "../LearnMode";

afterEach(() => cleanup());

function renderLearnMode() {
  const onOpenPlace = vi.fn();
  const result = render(
    <UnitProvider>
      <LearnMode onOpenPlace={onOpenPlace} />
    </UnitProvider>,
  );
  return { ...result, onOpenPlace };
}

/** jsdom matches no media query, so without this the page is the phone's. */
function onWideScreen() {
  const real = window.matchMedia;
  window.matchMedia = ((query: string) => ({ ...real(query), matches: true, addEventListener() {}, removeEventListener() {} })) as typeof window.matchMedia;
  return () => { window.matchMedia = real; };
}

describe("LearnMode", () => {
  it("folds each term to its definition on a phone, and opens the one a link names", async () => {
    window.history.replaceState(null, "", "/?v=learn#term-karst");
    const { container } = renderLearnMode();
    const folds = Array.from(container.querySelectorAll<HTMLDetailsElement>(".learn-concept-card > details"));
    expect(folds).toHaveLength(CONCEPTS.length);
    expect(container.querySelector("#term-rain-shadow summary")).toHaveTextContent(/Rain shadow.*downwind of where the storms drop their rain/);
    await waitFor(() => expect(folds.filter(fold => fold.open).map(fold => fold.parentElement!.id)).toEqual(["term-karst"]));
    fireEvent.click(container.querySelector('.jump-index a[href="#term-rain-shadow"]')!);
    expect(container.querySelector<HTMLDetailsElement>("#term-rain-shadow > details")!.open).toBe(true);
    window.history.replaceState(null, "", "/");
  });

  it("shows every term in full on a wide screen", () => {
    const restore = onWideScreen();
    try {
      const { container } = renderLearnMode();
      expect(container.querySelector(".learn-concept-card details")).toBeNull();
      expect(container.querySelectorAll(".learn-concept-card h3")).toHaveLength(CONCEPTS.length);
    } finally { restore(); }
  });

  it("gives repeated example-place chips action-oriented unique names", () => {
    const { container } = renderLearnMode();
    const chips = Array.from(container.querySelectorAll<HTMLButtonElement>(".learn-concept-card .chip-btn"));
    const labels = chips.map(chip => chip.getAttribute("aria-label"));

    expect(chips.length).toBeGreaterThan(20);
    expect(labels.every(label => label?.startsWith("Open "))).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
    expect(
      screen.getByRole("button", {
        name: "Open Huachuca Sky Island profile from Learn concept: Microclimate",
      }),
    ).toHaveAttribute("title", "Open Huachuca Sky Island profile from Learn concept: Microclimate");
  });

  it("opens a place profile with the triggering example chip", () => {
    const { onOpenPlace } = renderLearnMode();
    const chip = screen.getByRole("button", {
      name: "Open Huachuca Sky Island profile from Learn concept: Microclimate",
    });

    fireEvent.click(chip);

    expect(onOpenPlace).toHaveBeenCalledWith("huachuca-az", { trigger: chip });
  });

  it("describes Explorer filters without the legacy sidebar label", () => {
    const { container } = renderLearnMode();
    expect(container.textContent).toMatch(/Filters panel \(the side panel on desktop, the Filters button on a phone\)/);
    expect(container.textContent).not.toMatch(/in the sidebar to reorder/i);
  });

  it("indexes every term once, under a subject, and each link has its card", () => {
    const { container } = renderLearnMode();
    const links = Array.from(container.querySelectorAll(".jump-index a"));
    expect(links.map(link => link.textContent).sort()).toEqual(CONCEPTS.map(c => c.term).sort());
    for (const link of links) expect(container.querySelector(link.getAttribute("href")!)).toHaveTextContent(link.textContent!);
    expect(container.querySelectorAll(".learn-concept-card")).toHaveLength(CONCEPTS.length);
  });

  it("opens at the term in the address, and names the term you jump to", async () => {
    window.history.replaceState({ kept: true }, "", "/?v=learn#term-karst");
    const { container } = renderLearnMode();
    await waitFor(() => expect(container.querySelector("#term-karst")).toHaveFocus());
    const entries = window.history.length;
    fireEvent.click(container.querySelector('.jump-index a[href="#term-rain-shadow"]')!);
    expect(container.querySelector("#term-rain-shadow")).toHaveFocus();
    expect(window.location.search + window.location.hash).toBe("?v=learn#term-rain-shadow");
    expect(window.history.state).toEqual({ kept: true });
    expect(window.history.length).toBe(entries);
    window.history.replaceState(null, "", "/");
  });
});
