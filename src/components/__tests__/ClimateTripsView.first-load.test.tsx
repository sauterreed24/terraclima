// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onWideScreen } from "./wide-screen";

// Trips opened before the idle download: the profile files are not in yet (never import places.full here).
beforeEach(() => vi.resetModules());
let narrow = () => {};
afterEach(() => { cleanup(); narrow(); narrow = () => {}; vi.doUnmock("../../data/generated/corpus/groups"); });

async function renderTrips() {
  const { ClimateTripsView } = await import("../ClimateTripsView");
  const { UnitProvider } = await import("../../lib/units");
  render(
    <UnitProvider>
      <ClimateTripsView month={5} onMonthChange={() => {}} onOpenPlace={() => {}} onPickTripTheme={() => {}} onBestInMonth={() => {}} onComparePlaces={() => {}} />
    </UnitProvider>,
  );
  return [...document.querySelectorAll<HTMLElement>(".climate-trip-pick-card > p")];
}
const filler = (story: HTMLElement) => story.querySelector<HTMLElement>("[aria-hidden]");

describe("Climate Trips before the profile files arrive", () => {
  it("shows the short summary, holds the room of the rest, then shows the whole story", async () => {
    narrow = onWideScreen();
    const stories = await renderTrips();
    expect(stories).toHaveLength(9);
    for (const story of stories) {
      expect(story.textContent).not.toContain("undefined");
      expect(filler(story)?.style.visibility).toBe("hidden");
    }
    const first = stories.map(s => s.firstChild!.textContent!);
    await waitFor(() => expect(document.querySelector(".climate-trip-pick-card > p [aria-hidden]")).toBeNull(), { timeout: 20_000 });
    [...document.querySelectorAll(".climate-trip-pick-card > p")].forEach((story, i) => {
      expect(story.textContent!.startsWith(first[i]!)).toBe(true);
      expect(story.textContent!.length).toBeGreaterThan(first[i]!.length + 40);
    });
  }, 30_000);

  it("on a phone, says under More that the notes are on their way until they are", async () => {
    await renderTrips();
    const notes = () => [...document.querySelectorAll(".climate-trip-pick-card > details > p")].map(p => p.textContent!);
    expect(notes()).toEqual(Array(9).fill("Loading the climate notes…"));
    await waitFor(() => { for (const note of notes()) expect(note.length).toBeGreaterThan(80); }, { timeout: 20_000 });
  }, 30_000);

  it("keeps the short summary and drops the empty room when the downloads fail", async () => {
    narrow = onWideScreen();
    vi.doMock("../../data/generated/corpus/groups", async original => {
      const real = await original<typeof import("../../data/generated/corpus/groups")>();
      const fail = () => Promise.reject(new Error("offline"));
      return { ...real, PROFILE_FIELD_LOADERS: Object.fromEntries(real.PLACE_GROUPS.map(g => [g, fail])) };
    });
    await renderTrips();
    await waitFor(() => expect(document.querySelector(".climate-trip-pick-card > p [aria-hidden]")).toBeNull());
    for (const story of document.querySelectorAll(".climate-trip-pick-card > p")) {
      expect(story.textContent!.length).toBeGreaterThan(20);
      expect(story.textContent).not.toContain("undefined");
    }
    expect(screen.getByRole("heading", { name: "Climate Trips" })).toBeInTheDocument();
  }, 30_000);
});
