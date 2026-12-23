// @vitest-environment jsdom
import { PLACES, addDeferredSearchProse } from "../data/places";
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

// Hold back the profile text that a search also reads, as a slow connection does.
const deferred = vi.hoisted(() => ({ arrive: () => {} }));
vi.mock("../data/profile-extras/registry", async importOriginal => ({
  ...await importOriginal<typeof import("../data/profile-extras/registry")>(),
  loadProfileExtrasFor: () => new Promise<boolean>(resolve => {
    deferred.arrive = () => {
      const mexican = PLACES.find(p => p.country === "Mexico")!;
      addDeferredSearchProse(mexican.id, ["qwxvlate"], []);
      resolve(true);
    };
  }),
}));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
});

describe("zero-result single removal", () => {
  it("appears when the search text arrives late, works, and does not drop keyboard focus", async () => {
    window.history.replaceState(null, "", "/?c=USA&q=qwxvlate");
    render(<UnitProvider><App /></UnitProvider>);
    const recovery = screen.getByRole("group", { name: "Ways to bring places back" });
    expect(within(recovery).queryByRole("button", { name: /brings back/ })).not.toBeInTheDocument();

    await waitFor(() => expect(deferred.arrive.toString()).toMatch(/addDeferredSearchProse/));
    await act(async () => { deferred.arrive(); });

    const remove = await within(recovery).findByRole("button", { name: /Remove the country filter \(brings back 1\)/ });
    remove.focus();
    await act(async () => { fireEvent.click(remove); });
    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("c")).toBeNull();
      expect(params.get("q")).toBe("qwxvlate");
    });
    expect(screen.queryByRole("group", { name: "Ways to bring places back" })).not.toBeInTheDocument();
    await waitFor(() => expect(document.getElementById("main-content")).toHaveFocus());
  }, 30_000);
});
