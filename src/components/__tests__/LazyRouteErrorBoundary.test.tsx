// @vitest-environment jsdom

import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LazyRouteErrorBoundary } from "../LazyRouteErrorBoundary";

afterEach(cleanup);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

function ChunkFail(): React.ReactElement {
  throw new Error("Failed to fetch dynamically imported module: https://example.com/chunk.js");
}

function Boom(): React.ReactElement {
  throw new Error("kapow");
}

describe("LazyRouteErrorBoundary", () => {
  it("shows chunk recovery UI for dynamic import failures", () => {
    render(
      <LazyRouteErrorBoundary routeLabel="Climate Trips">
        <ChunkFail />
      </LazyRouteErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load Climate Trips");
    expect(screen.getByRole("button", { name: "Retry download" })).toBeInTheDocument();
  });

  it("says so when the reader is offline, over the page and with a way out", () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const onClose = vi.fn();
    render(
      <LazyRouteErrorBoundary routeLabel="the place profile" onClose={onClose}>
        <ChunkFail />
      </LazyRouteErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("You are offline");
    expect(screen.getByRole("alert")).toHaveTextContent("The place profile is not saved on this device yet");
    expect(screen.getByRole("alert").parentElement).toHaveClass("tc-error-overlay");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    onLine.mockRestore();
  });

  it("shows generic recovery for non-chunk errors", () => {
    render(
      <LazyRouteErrorBoundary routeLabel="Learn">
        <Boom />
      </LazyRouteErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("alert")).toHaveTextContent("Learn ran into an error");
  });
});
