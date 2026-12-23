// @vitest-environment jsdom
import { Suspense } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LazyRouteErrorBoundary } from "../../components/LazyRouteErrorBoundary";
import { lazyView } from "../lazy-view";

afterEach(cleanup);

it("downloads a view again when it is opened after a failed download", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const load = vi.fn<() => Promise<{ default: () => React.JSX.Element }>>()
    .mockRejectedValueOnce(new Error("Failed to fetch dynamically imported module: x.js"))
    .mockResolvedValue({ default: () => <p>The profile</p> });
  const View = lazyView(load);
  const opened = (onClose: () => void) => (
    <LazyRouteErrorBoundary routeLabel="the place profile" onClose={onClose}>
      <Suspense fallback={<p>Loading</p>}><View /></Suspense>
    </LazyRouteErrorBoundary>
  );
  const { rerender } = render(opened(() => rerender(<p>Closed</p>)));
  fireEvent.click(await screen.findByRole("button", { name: "Close" }));
  // One failure is one download: the message does not keep asking in the background.
  expect(load).toHaveBeenCalledTimes(1);
  rerender(opened(() => undefined));
  expect(await screen.findByText("The profile")).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});
