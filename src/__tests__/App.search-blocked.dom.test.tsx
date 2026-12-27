// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import App from "../App";
import { UnitProvider } from "../lib/units";

// Both search helpers fail to download.
vi.mock("../components/HomeBasePicks", () => { throw new Error("Failed to fetch dynamically imported module: HomeBasePicks.js"); });
vi.mock("../components/SearchSuggestions", () => { throw new Error("Failed to fetch dynamically imported module: SearchSuggestions.js"); });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("keeps the atlas on screen when the search helpers cannot be downloaded", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  render(<UnitProvider><App /></UnitProvider>);
  fireEvent.click(await screen.findByRole("button", { name: /^Search for the atlas place closest to where you live/ }));
  const box = screen.getByLabelText<HTMLInputElement>("Quick search by place name, region or climate type");
  await act(async () => {
    // The atlas search behind the step (suggestions), and the step's own box (the home base buttons).
    fireEvent.change(box, { target: { value: "sequim" } });
    fireEvent.change(screen.getByLabelText("Your town, city or state"), { target: { value: "sequim" } });
  });
  await waitFor(() => expect(document.body).toHaveTextContent(/home base buttons/i));
  expect(box).toBeInTheDocument();
  expect(document.getElementById("ranked-places-heading")).toBeInTheDocument();
});
