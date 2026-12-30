// @vitest-environment jsdom
import { PLACES } from "../data/places";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { UnitProvider } from "../lib/units";

const APP_SHELL_TIMEOUT_MS = 30000;
const DEG = "\u00b0";
const CELSIUS_LABEL = "Use Celsius temperatures";
const METRIC_DISTANCE_LABEL = "Use kilometers, meters, and millimeters";

/** Avoid dynamic topojson imports + async map setup leaking past test teardown. */
vi.mock("../components/AtlasMap", () => ({
  AtlasMap: () => <div data-testid="atlas-map-stub" />,
}));

vi.mock("../components/VirtualPlaceGrid", () => ({
  VirtualPlaceGrid: () => <div data-testid="place-grid-stub" />,
}));

vi.mock("../components/ClimateTripsView", () => ({
  ClimateTripsView: () => <div data-testid="climate-trips-view">Climate Trips mocked</div>,
}));

vi.mock("../components/CompareView", () => ({
  CompareView: ({
    places,
    open,
    onClose,
    onRemove,
    onCopyView,
    shareStatus,
    liveFitFilters,
    candidates,
    comparisonLens,
    onComparisonLensChange,
    occluded,
    onOpenPlace,
    scenario,
  }: {
    places: Array<{ id: string }>;
    open: boolean;
    onClose: () => void;
    onRemove: (id: string) => void;
    onCopyView?: () => void;
    shareStatus?: "idle" | "shared" | "copied" | "failed";
    candidates?: Array<{ place: { id: string } }>;
    comparisonLens?: string;
    onComparisonLensChange?: (lens: "risk") => void;
    liveFitFilters?: {
      fitPresets?: Set<string>;
      maxSummerHighC?: number;
    };
    occluded?: boolean;
    onOpenPlace?: (id: string, opts?: { trigger?: HTMLElement | null }) => void;
    scenario?: string;
  }) =>
    open && places.length > 0 ? (
      <div
        role="dialog"
        aria-label={places.length === 1 ? "1 place saved to compare" : `${places.length} places side by side`}
        aria-hidden={occluded ? "true" : undefined}
        data-testid="compare-view-mock"
        data-scenario={scenario ?? "now"}
      >
        <button type="button" aria-label="Close comparison" onClick={onClose}>
          Close comparison
        </button>
        {places.map(place => (
          <button
            key={place.id}
            type="button"
            aria-label={`Remove ${place.id} from comparison`}
            onClick={() => onRemove(place.id)}
          >
            Remove {place.id}
          </button>
        ))}
        {onOpenPlace
          ? places.map(place => (
              <button
                key={`open-${place.id}`}
                type="button"
                aria-label={`Open ${place.id} from comparison`}
                onClick={event => onOpenPlace(place.id, { trigger: event.currentTarget })}
              >
                Open {place.id}
              </button>
            ))
          : null}
        <div data-testid="compare-place-ids">{places.map(place => place.id).join(",")}</div>
        <div data-testid="compare-lens">{comparisonLens}</div>
        <div data-testid="compare-candidate-count">{candidates?.length ?? 0}</div>
        {onComparisonLensChange ? (
          <button type="button" aria-label="Set risk comparison lens" onClick={() => onComparisonLensChange("risk")}>
            Risk lens
          </button>
        ) : null}
        {onCopyView ? (
          <button type="button" aria-label="Copy a link to this comparison" onClick={onCopyView}>
            {shareStatus === "shared" ? "Shared" : shareStatus === "copied" ? "Link copied" : shareStatus === "failed" ? "Copy by hand" : "Copy link"}
          </button>
        ) : null}
        {scenario && scenario !== "now" ? (
          <div data-testid="compare-scenario-banner">Projected layer: {scenario}</div>
        ) : null}
        {(liveFitFilters?.fitPresets?.size ?? 0) > 0 || liveFitFilters?.maxSummerHighC != null ? (
          <div data-testid="compare-live-filters">
            {[...(liveFitFilters?.fitPresets ?? new Set())].join(",") || "no presets"}
            {liveFitFilters?.maxSummerHighC != null ? ` / summer ${liveFitFilters.maxSummerHighC}` : ""}
          </div>
        ) : null}
      </div>
    ) : null,
}));

vi.mock("../components/PlaceDetail", () => ({
  PlaceDetail: ({
    onClose,
    occluded,
    residencyFitContext,
    animateEntry,
    scenario,
    place,
  }: {
    onClose: () => void;
    occluded?: boolean;
    animateEntry?: boolean;
    scenario?: string;
    place?: { id: string };
    residencyFitContext?: {
      rankingLabel: string;
      bundleLabel?: string | null;
      bundleCue?: string | null;
    };
  }) => (
    <div
      role="dialog"
      aria-label="Place profile"
      aria-hidden={occluded ? "true" : undefined}
      data-testid="place-detail-mock"
      data-animate-entry={animateEntry ? "true" : "false"}
      data-place-id={place?.id}
      data-scenario={scenario ?? "now"}
    >
      {residencyFitContext ? (
        <div data-testid="place-detail-fit-context">
          {residencyFitContext.bundleLabel ? `${residencyFitContext.bundleLabel} / ` : ""}
          {residencyFitContext.bundleCue ? `${residencyFitContext.bundleCue} / ` : ""}
          {residencyFitContext.rankingLabel}
        </div>
      ) : null}
      {scenario && scenario !== "now" ? (
        <div data-testid="place-detail-scenario-honesty">
          Explorer uses {scenario}; dossier stays on recent observed normals
        </div>
      ) : null}
      <button type="button" aria-label="Close profile" onClick={onClose} />
    </div>
  ),
}));

function renderApp() {
  return render(
    <UnitProvider>
      <App />
    </UnitProvider>,
  );
}

/** Opens the hero overflow menu so Copy / Summary panels are exposed. */
function openHeroMoreMenu() {
  const more = screen.getByRole("button", { name: "More actions" });
  if (more.getAttribute("aria-expanded") !== "true") {
    fireEvent.click(more);
  }
  expect(more).toHaveAttribute("aria-expanded", "true");
}

/** Scout Board / Living Compass / signal rails stay collapsed until asked for. */
function openScoutTools() {
  openHeroMoreMenu();
  const toggle = screen.getByRole("button", { name: "Show a summary of the top places, plus livability panels" });
  fireEvent.click(toggle);
  openHeroMoreMenu();
  expect(screen.getByRole("button", { name: "Hide the top-picks summary and livability panels" })).toBeInTheDocument();
}

function clickCopyView() {
  openHeroMoreMenu();
  fireEvent.click(screen.getByRole("button", { name: "Copy a link to this view, with its filters and ranking" }));
}

function mockViewport(widthPx: number) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    const minWidth = query.match(/\(min-width:\s*(\d+)px\)/)?.[1];
    const maxWidth = query.match(/\(max-width:\s*(\d+)px\)/)?.[1];
    const matchesMin = minWidth ? widthPx >= Number(minWidth) : true;
    const matchesMax = maxWidth ? widthPx <= Number(maxWidth) : true;
    return {
      matches: matchesMin && matchesMax,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
  }) as unknown as typeof window.matchMedia;
}

describe("App shell", () => {
  let originalMatchMedia: typeof window.matchMedia;

  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    window.localStorage.clear();
    originalMatchMedia = window.matchMedia;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.matchMedia = originalMatchMedia;
  });

  it("applies dark theme when the Dark control is selected", async () => {
    renderApp();
    const darkBtn = screen.getAllByRole("button", { name: /Dark theme/i })[0];
    fireEvent.click(darkBtn);
    await waitFor(() => {
      expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    });
    expect(darkBtn).toHaveAttribute("aria-pressed", "true");
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps lens receipt surfaces moonlit in dark theme", async () => {
    renderApp();
    fireEvent.click(screen.getAllByRole("button", { name: /Dark theme/i })[0]);
    await waitFor(() => {
      expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    });
    const lens = document.querySelector(".lens-receipt");
    expect(lens).not.toBeNull();
    const bg = getComputedStyle(lens!).backgroundColor;
    expect(bg).not.toMatch(/rgb\(25[0-5],\s*25[0-5]/);
    const rMatch = bg.match(/rgba?\(\s*(\d+)/);
    if (rMatch) {
      expect(Number(rMatch[1])).toBeLessThan(140);
    }
  }, APP_SHELL_TIMEOUT_MS);

  it("renders primary branding inside UnitProvider", () => {
    const { container } = renderApp();
    const header = container.querySelector("header.tc-header-bar");
    expect(header).not.toBeNull();
    expect(header!.textContent).toMatch(/Terraclima/);
    expect(header!.textContent).toMatch(/North American Microclimate Atlas/);
  }, APP_SHELL_TIMEOUT_MS);

  it("uses a semantic main landmark as the skip-link target", () => {
    const { container } = renderApp();
    const skipLink = screen.getByText("Skip to main content");
    const main = screen.getByRole("main");

    expect(skipLink).toHaveAttribute("href", "#main-content");
    expect(main).toHaveAttribute("id", "main-content");
    expect(container.querySelector("main#main-content")).toBe(main);
  }, APP_SHELL_TIMEOUT_MS);

  it("gives direct information routes a visible h1 for orientation", () => {
    window.history.replaceState(null, "", "/?v=collections");
    const { unmount } = renderApp();
    expect(screen.getByRole("heading", { level: 1, name: "Collections" })).toBeInTheDocument();
    unmount();

    cleanup();
    window.history.replaceState(null, "", "/?v=learn");
    renderApp();
    expect(screen.getByRole("heading", { level: 1, name: "Field guide" })).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps the app shell from becoming the desktop sticky dock scroll container", () => {
    const { container } = renderApp();
    const shell = container.querySelector(".tc-app-shell");

    expect(shell).not.toBeNull();
    expect(shell!.className).not.toContain("overflow-x-hidden");
  }, APP_SHELL_TIMEOUT_MS);

  it("renders Trips in the primary navigation", () => {
    renderApp();
    expect(screen.getAllByRole("button", { name: "Trips" }).length).toBeGreaterThan(0);
  }, APP_SHELL_TIMEOUT_MS);

  it("opens the Trips view from navigation", async () => {
    renderApp();
    fireEvent.click(screen.getAllByRole("button", { name: "Trips" })[0]);
    expect(await screen.findByTestId("climate-trips-view")).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("loads ?v=trips directly", async () => {
    window.history.replaceState(null, "", "/?v=trips");
    renderApp();
    expect(await screen.findByTestId("climate-trips-view")).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("opens Learn example profiles without leaving the Learn route", async () => {
    window.history.replaceState(null, "", "/?v=learn");
    renderApp();

    // The test's screen is a phone's: the term is folded until it is tapped.
    fireEvent.click(await screen.findByRole("button", { name: "Microclimate" }, { timeout: APP_SHELL_TIMEOUT_MS }));
    fireEvent.click(screen.getByRole("button", { name: "Open Huachuca Sky Island profile from Learn concept: Microclimate" }));

    await waitFor(() => {
      expect(screen.getByTestId("place-detail-mock")).toHaveAttribute("data-animate-entry", "true");
      expect(window.location.search).toContain("v=learn");
      expect(window.location.search).toContain("p=huachuca-az");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("opens Collections place profiles without leaving the Collections route", async () => {
    window.history.replaceState(null, "", "/?v=collections");
    renderApp();

    // The test's screen is a phone's: the card is folded until it is opened.
    fireEvent.click(await screen.findByRole("button", { name: /^Show the details and all \d+ places in Rain-Shadow Sanctuaries/ }, { timeout: APP_SHELL_TIMEOUT_MS }));
    const collectionPlace = screen.getByRole("button", { name: /^Open Sequim profile from Rain-Shadow Sanctuaries collection/ });
    fireEvent.click(collectionPlace);

    await waitFor(() => {
      expect(screen.getByTestId("place-detail-mock")).toHaveAttribute("data-animate-entry", "true");
      expect(window.location.search).toContain("v=collections");
      expect(window.location.search).toContain("p=sequim-wa");
    });

    fireEvent.click(screen.getByRole("button", { name: "Close profile" }));

    await waitFor(() => {
      expect(screen.queryByTestId("place-detail-mock")).not.toBeInTheDocument();
      expect(window.location.search).toContain("v=collections");
      expect(window.location.search).not.toContain("p=sequim-wa");
      expect(collectionPlace).toHaveFocus();
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("lands focus on the active collection clear control after pinning from Collections", async () => {
    renderApp();

    fireEvent.click(screen.getAllByRole("button", { name: "Collections" })[0]);
    const pinButton = await screen.findByRole(
      "button",
      { name: "Show on map: only the Rain-Shadow Sanctuaries collection" },
      { timeout: APP_SHELL_TIMEOUT_MS },
    );
    fireEvent.click(pinButton);

    await waitFor(() => {
      const clear = screen.getByRole("button", { name: /Clear .* collection filter/ });
      expect(clear).toHaveFocus();
      expect(clear).toHaveAttribute("title", clear.getAttribute("aria-label"));
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("shows a pinned trip's intro in the same units as its Trips card", async () => {
    window.history.replaceState(null, "", "/?col=rain-shadow-weekend");
    render(<App />);
    const intro = await screen.findByText(/lee side of the Olympics/);
    expect(intro).toHaveTextContent(/about 5\.?\d* in at Bishop/);
    expect(intro).not.toHaveTextContent(/\d mm\b/);
  });

  it("moves focus to main content after clearing an active collection scope", async () => {
    window.history.replaceState(null, "", "/?col=rain-shadows");

    renderApp();

    const clear = await screen.findByRole(
      "button",
      { name: "Clear Rain-Shadow Sanctuaries collection filter" },
      { timeout: APP_SHELL_TIMEOUT_MS },
    );
    fireEvent.click(clear);

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Clear Rain-Shadow Sanctuaries collection filter" })).not.toBeInTheDocument();
      expect(document.getElementById("main-content")).toHaveFocus();
      expect(window.location.search).toBe("");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("falls back to Explorer for unknown view values", () => {
    window.history.replaceState(null, "", "/?v=garbage");
    renderApp();
    expect(screen.queryByTestId("climate-trips-view")).toBeNull();
    expect(screen.getByTestId("atlas-map-stub")).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("falls back to Explorer for retired Pro links", () => {
    window.history.replaceState(null, "", "/?v=pro");
    renderApp();
    expect(screen.queryByText("Pro")).not.toBeInTheDocument();
    expect(screen.queryByTestId("climate-trips-view")).toBeNull();
    expect(screen.getByTestId("atlas-map-stub")).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("surfaces the active ranking leaders in the Explorer hero", async () => {
    mockViewport(1280);
    window.history.replaceState(null, "", "/?col=places-that-feel-like-another-country&r=live-fit");

    renderApp();
    openScoutTools();

    // The scout panels load on first use (their own chunk).
    expect(await screen.findByText("Top five", undefined, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    expect(screen.getByLabelText("Top-picks summary")).toBeInTheDocument();
    expect(document.querySelector(".panel-hero .scout-brief")).toBeNull();
    expect(screen.getByText("Same list, other priorities")).toBeInTheDocument();
    expect(screen.getByText(/distinct leaders across/)).toBeInTheDocument();
    expect(screen.getAllByText("Side by side").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Bottom line").length).toBeGreaterThan(0);
    expect(screen.getByText(/not a recommendation to move/)).toBeInTheDocument();
    expect(screen.getByText(/^Confidence: /)).toBeInTheDocument();
    expect(screen.getAllByText("Visit plan").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Start here").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Visit .+ months:/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Check in person").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /Check in person:/ }).length).toBeGreaterThan(0);
    expect(screen.getByText("Best for")).toBeInTheDocument();
    expect(screen.getByText("Think twice if")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Re-rank the list by / }).length).toBeGreaterThan(3);
    expect(screen.getAllByText("Easy months").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Felt comfort").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Ranked by/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /Rank 1\./ }).length).toBeGreaterThan(0);
  }, APP_SHELL_TIMEOUT_MS);

  it("prioritizes the desktop scout verdict before broader compass diagnostics", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();
    await screen.findByLabelText("Top-picks summary");
    await screen.findByLabelText(/^Top places for /i);

    const scoutBoard = screen.getByLabelText("Top-picks summary");
    const advisorVerdict = screen.getByText("Bottom line");
    const compactEvidence = screen.getByLabelText("Top places in detail");
    const signalRail = screen.getByLabelText(/^Top places for /i);
    const currentRank = screen.getByText("Top five");
    const contextStress = screen.getByText("Same list, other priorities");

    expect(advisorVerdict.closest(".desktop-scout-board")).toBe(scoutBoard);
    expect(compactEvidence.closest(".desktop-scout-board")).toBe(scoutBoard);
    const leaderButton = within(scoutBoard).getByRole("button", { name: /^Open the top pick, / });
    expect(leaderButton).toHaveAttribute("title", leaderButton.getAttribute("aria-label"));
    expect(within(compactEvidence).getByText("Side by side")).toBeInTheDocument();
    expect(within(compactEvidence).getAllByRole("button", { name: /^Open .+, rank \d+$/ }).length).toBe(3);
    const actions = screen.getByLabelText(/^Summary actions for /);
    expect(actions.closest(".desktop-scout-board")).toBe(scoutBoard);
    const dossierButton = within(actions).getByRole("button", { name: /^Open the profile for / });
    const compareButton = within(actions).getByRole("button", { name: /Compare the top 4 places from the summary/ });
    expect(dossierButton).toBeInTheDocument();
    expect(dossierButton).toHaveAttribute("title", dossierButton.getAttribute("aria-label"));
    expect(compareButton).toBeInTheDocument();
    expect(compareButton).toHaveAttribute("title", "Compare the top 4 places from the summary");
    const saveButton = within(actions).getByRole("button", { name: /Save the top 4 places to your saved places/ });
    expect(saveButton).toBeInTheDocument();
    expect(saveButton).toHaveAttribute("title", saveButton.getAttribute("aria-label"));
    const pinButton = within(actions).getByRole("button", { name: /^Save (?!the top).* to your saved places/ });
    expect(pinButton).toHaveAttribute("aria-pressed", "false");
    expect(pinButton).toHaveAttribute("title", pinButton.getAttribute("aria-label"));
    expect(scoutBoard.compareDocumentPosition(signalRail) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scoutBoard.compareDocumentPosition(currentRank) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scoutBoard.compareDocumentPosition(contextStress) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }, APP_SHELL_TIMEOUT_MS);

  it("starts new sessions with most-unique as the default Explorer ranking", () => {
    mockViewport(1280);
    renderApp();

    expect(screen.getByRole("heading", { name: `${PLACES.length} places with unusual local climates` })).toBeInTheDocument();
    const quickPicks = screen.getByRole("group", { name: "Quick starts" });
    expect(quickPicks).toBeInTheDocument();
    expect(quickPicks).toHaveTextContent("Most unique");
    const quickPickButtons = within(quickPicks).getAllByRole("button");
    expect(quickPickButtons.map(button => button.getAttribute("aria-label"))).toEqual([
      "Most unique: Rank by how far the local climate departs from the region around it.",
      "Most comfortable: Rank by day-to-day comfort: felt temperature, humidity and sky, usable months, hazards and daily hassles.",
      "Hidden gems: Rank lesser-known places with distinctive climates first.",
      "Cool summers: Rank by the lowest summer afternoon highs.",
      "Fog & marine: Filter to fog belts, cool maritime coasts, and upwelling shores.",
      "Another country: Show the trip of places whose climate feels like a different country.",
      "Visit now: Rank by typical weather for the current month (climate normals, not a forecast).",
    ]);
    expect(quickPickButtons[0]).toHaveAttribute("title", "Most unique: Rank by how far the local climate departs from the region around it.");
    expect(document.querySelector(".tc-map-stage__caption strong")).toHaveTextContent("Most unique · top 5");
    expect(screen.queryByLabelText("Top-picks summary")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Top places for /i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();
    openHeroMoreMenu();
    expect(screen.getByRole("button", { name: "Show a summary of the top places, plus livability panels" })).toBeInTheDocument();
    expect(screen.queryByText("2050 mid ranking")).not.toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("explains and visibly marks the unfiltered comfort lens from a shared Explorer URL", () => {
    mockViewport(390);
    window.history.replaceState(null, "", "/?r=most-comfortable");
    renderApp();

    const hero = document.querySelector<HTMLElement>(".panel-hero");
    expect(hero).not.toBeNull();
    expect(within(hero!).getByText("Ranked by comfort · full atlas")).toBeInTheDocument();
    expect(within(hero!).getByText(/Ranked by day-to-day comfort: felt temperature/i)).toBeInTheDocument();
    expect(within(hero!).getByText(/Open a top place to see its score and its main tradeoff/i)).toBeInTheDocument();

    const quickPicks = screen.getByRole("group", { name: "Quick starts" });
    expect(within(quickPicks).getByRole("button", { name: /Most comfortable:/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(quickPicks).getByRole("button", { name: /Most unique:/ })).toHaveAttribute("aria-pressed", "false");
    expect(document.querySelector(".tc-map-stage__caption strong")).toHaveTextContent("Most comfortable · top 5");
  }, APP_SHELL_TIMEOUT_MS);

  it("labels the comfort lens as filtered when a shared URL narrows the atlas", () => {
    mockViewport(390);
    window.history.replaceState(null, "", "/?r=most-comfortable&c=Canada");
    renderApp();

    const hero = document.querySelector<HTMLElement>(".panel-hero");
    expect(hero).not.toBeNull();
    expect(within(hero!).getByText("Ranked by comfort · filtered")).toBeInTheDocument();
    expect(within(hero!).queryByText("Ranked by comfort · full atlas")).not.toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("surfaces the current Scout Brief leader in the Explorer hero", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    const receipt = await screen.findByLabelText(/Current top pick:/);
    expect(receipt).toHaveTextContent("Current top pick");
    expect(receipt).toHaveTextContent(/\/100 Most unique/);
    expect(receipt).toHaveTextContent("top places to compare");
    expect(receipt).toHaveTextContent("Check first");
    expect(within(receipt).getByRole("button", { name: /Open the profile for / })).toBeInTheDocument();

    fireEvent.click(within(receipt).getByRole("button", { name: /Compare the top 4 places/ }));

    expect(await screen.findByRole("dialog", { name: "4 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps a pinned Climate Trips route travel-oriented in the Explorer hero", async () => {
    mockViewport(1280);
    window.history.replaceState(null, "", "/?col=places-that-feel-like-another-country");

    renderApp();

    const receipt = await screen.findByLabelText("Trip: Places That Feel Like Another Country");
    expect(receipt).toHaveTextContent("Top stop on this trip");
    expect(receipt).toHaveTextContent("tourism appeal");
    expect(receipt).toHaveTextContent("stops in view");
    expect(receipt).toHaveTextContent("When to go");
    // One answer to "when": the trip's, not a second window from its top stop.
    expect(receipt).not.toHaveTextContent(/Outdoor comfort:|travel window:/i);
    expect(screen.queryByLabelText(/Current top pick:/)).not.toBeInTheDocument();
    expect(within(receipt).getByRole("button", { name: /Open the top stop:/ })).toBeInTheDocument();
    // The story's second half loads with the top stop's profile file; two lines are held for it.
    const story = receipt.querySelector<HTMLElement>(".fit-journey-receipt__copy")!;
    const short = story.textContent!;
    expect(short.length).toBeGreaterThan(20);
    expect(short).not.toContain("undefined");
    await waitFor(() => expect(story.style.minHeight).toBe(""), { timeout: APP_SHELL_TIMEOUT_MS });
    expect(story.textContent!.length).toBeGreaterThan(200);

    fireEvent.click(within(receipt).getByRole("button", {
      name: "Compare 4 trip stops for Places That Feel Like Another Country",
    }));

    expect(await screen.findByRole("dialog", { name: "4 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("surfaces a future scenario remap when the Explorer opens on a 2050 layer", async () => {
    mockViewport(1280);
    window.history.replaceState(null, "", "/?scn=ssp245&r=live-fit");

    renderApp();

    expect(await screen.findByText("2050 mid ranking")).toBeInTheDocument();
    expect(screen.getByText(/Live-here fit re-ranked on projected 2041–2060 climate \(2050 mid\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText("2050 mid ranking summary")).toHaveTextContent(/2050.*SSP2-4\.5/);
    const projectedLeaders = screen.getByLabelText("2050 mid projected top four");
    expect(within(projectedLeaders).getAllByRole("button", { name: /projected 2050 mid rank/ }).length).toBeGreaterThan(0);
    expect(projectedLeaders).toHaveTextContent("Summer");
    expect(document.body).toHaveTextContent(/ranked by 2050 mid .* Live-here fit/);
  }, APP_SHELL_TIMEOUT_MS);

  it("applies the hero Cool summers path as a discovery ranking", async () => {
    mockViewport(1280);
    renderApp();

    const quickPicks = screen.getByRole("group", { name: "Quick starts" });
    fireEvent.click(within(quickPicks).getByRole("button", { name: /Cool summers/ }));

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("r")).toBe("coolest-summers");
      expect(params.get("fit")).toBeNull();
      expect(params.get("sh")).toBeNull();
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("summarizes the active Fit Finder path in the Explorer hero", async () => {
    mockViewport(1280);
    window.history.replaceState(null, "", "/?r=coolest-summers&fit=cool-summers&sh=26");
    renderApp();

    const receipt = await screen.findByLabelText("Goal applied: Cool Summer Refuge");
    expect(receipt).toHaveTextContent("Goal applied");
    expect(receipt).toHaveTextContent("Cool Summer Refuge");
    expect(receipt).toHaveTextContent("Rank by Coolest summers");
    expect(receipt).toHaveTextContent(new RegExp(`summer <= (26${DEG}C|79${DEG}F)`));
    expect(within(receipt).getByRole("button", { name: /Open the top pick:/ })).toBeInTheDocument();

    fireEvent.click(within(receipt).getByRole("button", { name: /Compare the top 4 places for this goal/ }));

    expect(await screen.findByRole("dialog", { name: "4 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("summarizes the active Fit Finder path in the map caption", async () => {
    mockViewport(1280);
    window.history.replaceState(null, "", "/?r=coolest-summers&fit=cool-summers&sh=26");
    renderApp();

    await screen.findByLabelText("Goal applied: Cool Summer Refuge");

    const caption = document.querySelector(".tc-map-stage__caption");
    expect(caption).toHaveAttribute("data-mode", "fit-path");
    expect(caption).toHaveTextContent("Goal on the map");
    expect(caption).toHaveTextContent("Cool Summer Refuge");
    expect(caption).toHaveTextContent(/Top pick .+ \/ 4 to compare/);
    expect(caption).toHaveAccessibleName(/Map shows the Cool Summer Refuge goal/);
  }, APP_SHELL_TIMEOUT_MS);

  it("passes the active Fit Finder path and ranking context into shared place dossiers", async () => {
    mockViewport(1280);
    window.history.replaceState(
      null,
      "",
      "/?p=real-catorce-mx&c=Mexico%2CUSA&a=eternal-spring-highland%2Chigh-desert-escape%2Cmild-winter-foothills%2Cmonsoon-edge%2Csky-island-refuge%2Cvolcanic-upland&r=best-shoulder-seasons&fit=dry-air%2Cmild-winters&sh=26&wl=-5&temp=C&dist=metric",
    );

    renderApp();

    expect(await screen.findByRole("dialog", { name: "Place profile" })).toBeInTheDocument();
    expect(screen.getByTestId("place-detail-fit-context")).toHaveTextContent("Mexico / Southwest");
    expect(screen.getByTestId("place-detail-fit-context")).toHaveTextContent("Dry highland options");
    expect(screen.getByTestId("place-detail-fit-context")).toHaveTextContent("Best shoulder seasons");

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      // Unit params from older links are dropped: the atlas is US units only.
      expect(params.get("temp")).toBeNull();
      expect(params.get("dist")).toBeNull();
      expect(params.get("r")).toBe("best-shoulder-seasons");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps the mobile Explorer hero compact and defers dense panels until Scout tools open", async () => {
    mockViewport(390);
    renderApp();

    const hero = document.querySelector(".panel-hero");
    const map = screen.getByTestId("atlas-map-stub");

    expect(hero).not.toBeNull();
    expect(hero).toHaveAttribute("data-compact", "false");
    const quickPicks = screen.getByRole("group", { name: "Quick starts" });
    expect(quickPicks).toBeInTheDocument();
    expect(quickPicks).toHaveAccessibleDescription("Swipe or scroll sideways for more quick starts.");
    const surpriseMe = screen.getByRole("button", { name: "Surprise me: open a random place from the current list (R)" });
    const mapFirst = screen.getByRole("button", { name: "Shrink the intro so the map sits higher" });
    expect(mapFirst).toHaveTextContent("Shrink intro");
    fireEvent.click(mapFirst);
    expect(hero).toHaveAttribute("data-compact", "true");
    expect(screen.getByRole("button", { name: "Show the full intro" })).toHaveTextContent("Expand intro");
    // Latched compact must survive scroll/resize noise from the map-first heuristic.
    fireEvent.scroll(window);
    fireEvent(window, new Event("resize"));
    expect(hero).toHaveAttribute("data-compact", "true");
    fireEvent.click(screen.getByRole("button", { name: "Show the full intro" }));
    expect(hero).toHaveAttribute("data-compact", "false");
    fireEvent.click(screen.getByRole("button", { name: "Shrink the intro so the map sits higher" }));
    expect(hero).toHaveAttribute("data-compact", "true");
    openHeroMoreMenu();
    const copyView = screen.getByRole("button", { name: "Copy a link to this view, with its filters and ranking" });
    expect(copyView.closest(".hero-action-stack")).not.toBeNull();
    expect(copyView).toHaveAttribute("title", "Copy a link to this view, with its filters and ranking");
    expect(surpriseMe).toHaveAttribute("title", "Surprise me: open a random place from the current list (R)");
    expect(screen.queryByRole("button", { name: "Jump to the top-picks summary" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Top places for /i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Livability · top ten/)).not.toBeInTheDocument();

    openScoutTools();

    const currentRank = await screen.findByText("Top five");
    await screen.findByLabelText(/^Top places for /i);
    const scoutBrief = screen.getByRole("region", { name: "Top-picks summary" });
    const signalRail = screen.getByLabelText(/^Top places for /i);
    openHeroMoreMenu();
    const scoutBriefJump = screen.getByRole("button", { name: "Jump to the top-picks summary" });
    expect(scoutBriefJump.closest(".hero-action-stack")).not.toBeNull();
    expect(scoutBriefJump).toHaveAttribute("title", "Jump to the top-picks summary");
    expect(signalRail).toBeInTheDocument();
    expect(signalRail).toHaveAccessibleDescription("Swipe or scroll sideways to see more top places.");
    expect(screen.getByLabelText("Top place for each priority")).toHaveAccessibleDescription(
      "Swipe or scroll sideways for more priorities. Apply one to re-rank the list.",
    );
    expect(screen.getByText(/Livability · top ten/)).toBeInTheDocument();
    const livabilityRankOneChips = screen.getAllByRole("button", { name: /Livability rank 1\./ });
    expect(livabilityRankOneChips.length).toBeGreaterThan(0);
    livabilityRankOneChips.forEach(chip => {
      expect(chip).toHaveAttribute("title", chip.getAttribute("aria-label"));
    });
    expect(hero!.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(map.compareDocumentPosition(currentRank) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(map.compareDocumentPosition(scoutBrief) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scoutBrief).toHaveAttribute("id", "explorer-scout-brief");
    expect(scoutBrief).toHaveAttribute("tabindex", "-1");
    fireEvent.click(scoutBriefJump);
    expect(scoutBrief).toHaveFocus();
    expect(screen.getByText("Bottom line")).toBeInTheDocument();
    const scoutBriefSection = scoutBrief.closest(".scout-brief");
    expect(scoutBriefSection).not.toBeNull();
    const openLeader = within(scoutBriefSection as HTMLElement).getByRole("button", { name: /^Open the top pick, / });
    const leaderCard = within(scoutBriefSection as HTMLElement).getByRole("button", { name: /current best match/ });
    const compareLeaders = within(scoutBriefSection as HTMLElement).getByRole("button", { name: "Compare the top 4 places from the summary" });
    const saveFinalists = within(scoutBriefSection as HTMLElement).getByRole("button", { name: /Save the top 4 places to your saved places/ });
    expect(openLeader).toHaveAttribute("title", openLeader.getAttribute("aria-label"));
    expect(leaderCard).toHaveAttribute("title", leaderCard.getAttribute("aria-label"));
    expect(compareLeaders).toHaveAttribute("title", "Compare the top 4 places from the summary");
    expect(saveFinalists).toHaveAttribute("title", "Save the top 4 places to your saved places");
  }, APP_SHELL_TIMEOUT_MS);

  it("anchors the desktop Go to summary jump to the relocation workbench", () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    const scoutBriefJump = screen.getByRole("button", { name: "Jump to the top-picks summary" });
    const workbench = screen.getByLabelText("Top-picks summary");
    expect(workbench).toHaveAttribute("id", "explorer-scout-brief");
    expect(workbench).toHaveAttribute("tabindex", "-1");
    fireEvent.click(scoutBriefJump);
    expect(workbench).toHaveFocus();
    expect(document.querySelectorAll("#explorer-scout-brief")).toHaveLength(1);
  }, APP_SHELL_TIMEOUT_MS);

  it("applies Fog & marine and Another country discovery quick picks", async () => {
    mockViewport(1280);
    renderApp();

    const quickPicks = screen.getByRole("group", { name: "Quick starts" });
    fireEvent.click(within(quickPicks).getByRole("button", { name: /Fog & marine/ }));

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("r")).toBe("coolest-summers");
      expect(params.get("a")).toMatch(/fog-belt-coast/);
      expect(params.get("a")).toMatch(/cool-summer-maritime/);
    });

    fireEvent.click(within(quickPicks).getByRole("button", { name: /Another country/ }));

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("col")).toBe("places-that-feel-like-another-country");
    });
    expect(await screen.findByLabelText("Trip: Places That Feel Like Another Country")).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps the map leader caption synchronized with the selected ranking", () => {
    window.history.replaceState(null, "", "/?r=best-growability");

    renderApp();

    const caption = document.querySelector(".tc-map-stage__caption strong");
    expect(caption).toHaveTextContent("Best growability · top 5");
    expect(caption).toHaveAttribute("title", "Best growability · top 5");
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps the mobile Live Finder trigger outside the animated view subtree", () => {
    renderApp();

    const trigger = screen.getByRole("button", { name: /Open filters and ranking/ });
    expect(trigger.closest(".view-enter")).toBeNull();
  }, APP_SHELL_TIMEOUT_MS);

  it("compares current Explorer leaders from the desktop scout board", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    fireEvent.click(screen.getByRole("button", { name: /Compare the top 4 places from the summary/ }));

    expect(await screen.findByRole("dialog", { name: "4 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("returns focus to the Compare opener after closing Compare", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    const opener = screen.getByRole("button", { name: /Compare the top 4 places from the summary/ });
    fireEvent.click(opener);
    expect(await screen.findByRole("dialog", { name: "4 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close comparison" }));

    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("hands Compare → dossier focus without racing the Compare restore retries", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    const opener = screen.getByRole("button", { name: /Compare the top 4 places from the summary/ });
    fireEvent.click(opener);
    expect(await screen.findByRole("dialog", { name: "4 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();

    const openFromCompare = screen.getByRole("button", { name: "Open death-valley-ca from comparison" });
    fireEvent.click(openFromCompare);

    const profile = await screen.findByRole("dialog", { name: "Place profile" }, { timeout: APP_SHELL_TIMEOUT_MS });
    expect(screen.queryByRole("dialog", { name: "4 places side by side" })).not.toBeInTheDocument();

    // Delayed Compare restore (80ms / 240ms) must not steal focus back to the Compare launcher.
    await act(async () => {
      await new Promise(resolve => window.setTimeout(resolve, 280));
    });
    expect(profile).toBeInTheDocument();
    expect(document.activeElement).not.toBe(opener);

    fireEvent.click(within(profile).getByRole("button", { name: "Close profile" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Place profile" })).not.toBeInTheDocument();
      expect(document.activeElement).toBe(opener);
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("hands Compare → dossier focus under a 2050 scenario without mixing focus restores", async () => {
    mockViewport(1280);
    window.history.replaceState(null, "", "/?scn=ssp245&cmp=sequim-wa,portal-az");
    renderApp();

    const compare = await screen.findByRole("dialog", { name: "2 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS });
    expect(compare).toHaveAttribute("data-scenario", "ssp245");
    expect(screen.getByTestId("compare-scenario-banner")).toHaveTextContent(/ssp245/i);

    const openFromCompare = screen.getByRole("button", { name: "Open sequim-wa from comparison" });
    fireEvent.click(openFromCompare);

    const profile = await screen.findByRole("dialog", { name: "Place profile" }, { timeout: APP_SHELL_TIMEOUT_MS });
    expect(screen.queryByRole("dialog", { name: "2 places side by side" })).not.toBeInTheDocument();
    expect(profile).toHaveAttribute("data-scenario", "ssp245");
    expect(screen.getByTestId("place-detail-scenario-honesty")).toHaveTextContent(/recent observed normals/i);

    await act(async () => {
      await new Promise(resolve => window.setTimeout(resolve, 280));
    });
    expect(profile).toBeInTheDocument();

    fireEvent.click(within(profile).getByRole("button", { name: "Close profile" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Place profile" })).not.toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
    expect(new URLSearchParams(window.location.search).get("scn")).toBe("ssp245");
  }, APP_SHELL_TIMEOUT_MS);

  it("canonicalizes place-id aliases into shared dossier URLs", async () => {
    mockViewport(1280);
    window.history.replaceState(null, "", "/?p=san-miguel-mx");
    renderApp();

    const profile = await screen.findByRole("dialog", { name: "Place profile" }, { timeout: APP_SHELL_TIMEOUT_MS });
    expect(profile).toHaveAttribute("data-place-id", "san-miguel-de-allende-mx");
    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get("p")).toBe("san-miguel-de-allende-mx");
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("localizes Climate Signal rail tooltips in Fahrenheit mode", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    const rail = await screen.findByLabelText(/^Top places for /i, undefined, { timeout: APP_SHELL_TIMEOUT_MS });
    const notes = rail.querySelectorAll(".climate-signal-rail__note");
    expect(notes.length).toBeGreaterThan(0);
    for (const note of Array.from(notes)) {
      const title = note.getAttribute("title") ?? "";
      expect(title).not.toMatch(/\d+\s*°C|\d+\s*°\s*C|\bCelsius\b/i);
      expect(title).not.toMatch(/\b\d+\s*m\b(?!\w)/);
    }
  }, APP_SHELL_TIMEOUT_MS);

  it("saves current Scout Board finalists into the shortlist in ranked order", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    const actions = screen.getByLabelText(/^Summary actions for /);
    fireEvent.click(within(actions).getByRole("button", { name: /Save the top 4 places to your saved places/ }));

    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem("terraclima.bookmarks.v1") ?? "[]") as string[];
      expect(saved).toHaveLength(4);
    });
    expect(screen.getByText(/Saved 4 new places/)).toBeInTheDocument();
    const saved = JSON.parse(window.localStorage.getItem("terraclima.bookmarks.v1") ?? "[]") as string[];
    expect(screen.getByLabelText("Saved places status")).toHaveTextContent("Ready to compare");

    fireEvent.click(screen.getByRole("button", { name: "Compare 4 places from your saved places side by side" }));

    expect(await screen.findByRole("dialog", { name: "4 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    expect(screen.getByTestId("compare-place-ids")).toHaveTextContent(saved.join(","));
  }, APP_SHELL_TIMEOUT_MS);

  it("pins the desktop Scout Board leader into the shortlist", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    const actions = screen.getByLabelText(/^Summary actions for /);
    const pinButton = within(actions).getByRole("button", { name: /^Save (?!the top).* to your saved places/ });
    expect(pinButton).toHaveAttribute("title", pinButton.getAttribute("aria-label"));
    fireEvent.click(pinButton);

    await waitFor(() => expect(pinButton).toHaveAttribute("aria-pressed", "true"));
    const pinnedButton = within(actions).getByRole("button", { name: /Remove .* from your saved places/ });
    expect(pinnedButton).toHaveTextContent("Saved");
    expect(pinnedButton).toHaveAttribute("title", pinnedButton.getAttribute("aria-label"));
    const dismiss = screen.getByRole("button", { name: "Dismiss message" });
    expect(dismiss).toHaveAttribute("title", "Dismiss message");
    fireEvent.click(dismiss);
    expect(screen.queryByText(/Saved .*\./)).not.toBeInTheDocument();
    expect(screen.getByText(/Saved places · 1/)).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("compares distinct context leaders from the stress test", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    const contextRail = screen.getByLabelText("Top place for each priority");
    const currentContextOpen = within(contextRail).getByRole("button", { name: /Open .* from Current setup/ });
    expect(currentContextOpen).toHaveAttribute("title", currentContextOpen.getAttribute("aria-label"));

    fireEvent.click(screen.getByRole("button", { name: /Compare the top picks across priorities/ }));

    expect(await screen.findByRole("dialog", { name: /places side by side/ }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("applies alternate context presets from the Explorer hero", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    fireEvent.click(screen.getByRole("button", { name: "Re-rank the list by Cool summers" }));

    await waitFor(() => {
      expect(window.location.search).toContain("fit=cool-summers");
      expect(window.location.search).toContain("sh=26");
    });
    expect(screen.getByLabelText("Top five places by Live-here fit")).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("copies the current Explorer URL for sharing", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    window.history.replaceState(null, "", "/?q=monterey&r=live-fit");

    renderApp();

    clickCopyView();

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = new URL(writeText.mock.calls[0][0] as string);
    expect(copied.searchParams.get("q")).toBe("monterey");
    expect(copied.searchParams.get("r")).toBe("live-fit");
    const copiedButton = await screen.findByRole("button", { name: "Copied a link to this view" });
    expect(copiedButton).toHaveTextContent("Link copied");
    expect(copiedButton).toHaveAttribute("title", "Copied a link to this view");
  }, APP_SHELL_TIMEOUT_MS);

  it("offers a selectable share URL when browser copy APIs are blocked", async () => {
    const originalExecCommand = document.execCommand;
    const writeText = vi.fn().mockRejectedValue(new Error("blocked"));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    document.execCommand = vi.fn().mockReturnValue(false) as unknown as typeof document.execCommand;
    window.history.replaceState(null, "", "/?q=monterey&temp=C&dist=metric");

    try {
      renderApp();

      clickCopyView();

      const failedButton = await screen.findByRole("button", { name: "Copy failed. Try again, or copy the link shown below" });
      expect(failedButton).toHaveTextContent("Copy by hand");
      const manualUrl = await screen.findByRole("textbox", { name: "Link to this view. Select it and copy." });
      const manualValue = (manualUrl as HTMLInputElement).value;
      expect(manualValue).toContain("q=monterey");
      expect(manualValue).not.toContain("temp=");
      expect(manualValue).not.toContain("dist=");
      await waitFor(() => expect(manualUrl).toHaveFocus());
      await new Promise(resolve => window.setTimeout(resolve, 2400));
      expect(screen.getByRole("textbox", { name: "Link to this view. Select it and copy." })).toHaveValue(manualValue);
      expect(screen.getByRole("button", { name: "Copy failed. Try again, or copy the link shown below" })).toBeInTheDocument();
    } finally {
      document.execCommand = originalExecCommand;
    }
  }, APP_SHELL_TIMEOUT_MS);

  it("returns focus to the Surprise me opener after closing its random profile", async () => {
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      renderApp();

      const opener = screen.getByRole("button", { name: "Surprise me: open a random place from the current list (R)" });
      expect(opener).toHaveAttribute("title", "Surprise me: open a random place from the current list (R)");
      fireEvent.click(opener);

      await screen.findByRole("button", { name: "Close profile" }, { timeout: APP_SHELL_TIMEOUT_MS });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Close profile" }));
        await new Promise(resolve => window.setTimeout(resolve, 300));
      });

      await waitFor(() => {
        expect(screen.queryByRole("button", { name: "Close profile" })).not.toBeInTheDocument();
      }, { timeout: APP_SHELL_TIMEOUT_MS });
      await waitFor(() => {
        expect(document.activeElement).toBe(opener);
      }, { timeout: APP_SHELL_TIMEOUT_MS });
    } finally {
      randomSpy.mockRestore();
    }
  }, APP_SHELL_TIMEOUT_MS);

  it("reports native share completion without claiming the link was copied", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    window.history.replaceState(null, "", "/?q=monterey");

    renderApp();

    clickCopyView();

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const sharedButton = await screen.findByRole("button", { name: "Shared a link to this view" });
    expect(sharedButton).toHaveTextContent("Shared");
    expect(sharedButton).toHaveAttribute("title", "Shared a link to this view");
    expect(screen.queryByText("Link copied")).not.toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("stays idle when the native share sheet is dismissed", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("user cancelled", "AbortError"));
    vi.stubGlobal("navigator", { share });

    renderApp();

    clickCopyView();

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      openHeroMoreMenu();
      const copyView = screen.getByRole("button", { name: "Copy a link to this view, with its filters and ranking" });
      expect(copyView).toHaveTextContent("Copy link");
      expect(copyView).toHaveAttribute("title", "Copy a link to this view, with its filters and ranking");
    });
    expect(screen.queryByText("Link copied")).not.toBeInTheDocument();
    expect(screen.queryByText("Manual copy")).not.toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("shows US units only, even when opened from an older metric link", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    window.history.replaceState(null, "", "/?q=wenatchee&temp=C&dist=metric");

    renderApp();

    expect(screen.queryByRole("button", { name: CELSIUS_LABEL })).toBeNull();
    expect(screen.queryByRole("button", { name: METRIC_DISTANCE_LABEL })).toBeNull();
    expect(document.body.textContent).toMatch(/°F/);
    expect(document.body.textContent).not.toMatch(/\d\s?°C/);

    clickCopyView();

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = new URL(writeText.mock.calls[0][0] as string);
    expect(copied.searchParams.get("q")).toBe("wenatchee");
    expect(copied.searchParams.get("temp")).toBeNull();
    expect(copied.searchParams.get("dist")).toBeNull();
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps live-fit ranking in shared URLs when live-fit controls are active", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    window.history.replaceState(null, "", "/?r=live-fit&fit=cool-summers");

    renderApp();

    clickCopyView();

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = new URL(writeText.mock.calls[0][0] as string);
    expect(copied.searchParams.get("r")).toBe("live-fit");
    expect(copied.searchParams.get("fit")).toBe("cool-summers");
  }, APP_SHELL_TIMEOUT_MS);

  it("opens compare immediately for shared URLs with two or more valid places", async () => {
    window.history.replaceState(null, "", "/?cmp=sequim-wa,port-townsend-wa");

    renderApp();

    expect(await screen.findByRole("dialog", { name: "2 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("isolates the app shell while a shared compare URL is open, then restores it on close", async () => {
    window.history.replaceState(null, "", "/?cmp=sequim-wa,port-townsend-wa");
    const { container } = renderApp();

    expect(await screen.findByRole("dialog", { name: "2 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    const shell = container.querySelector("[data-app-shell]");
    expect(shell).not.toBeNull();

    await waitFor(() => expect(shell).toHaveAttribute("aria-hidden", "true"));
    expect(shell).toHaveAttribute("inert");

    fireEvent.click(screen.getByRole("button", { name: "Close comparison" }));

    await waitFor(() => expect(shell).not.toHaveAttribute("aria-hidden"));
    expect(shell).not.toHaveAttribute("inert");
  }, APP_SHELL_TIMEOUT_MS);

  it("isolates the app shell while a place detail deep link is open", async () => {
    window.history.replaceState(null, "", "/?p=sequim-wa");
    const { container } = renderApp();

    expect(await screen.findByRole("dialog", { name: "Place profile" })).toBeInTheDocument();
    const shell = container.querySelector("[data-app-shell]");
    expect(shell).not.toBeNull();

    await waitFor(() => expect(shell).toHaveAttribute("aria-hidden", "true"));
    expect(shell).toHaveAttribute("inert");
  }, APP_SHELL_TIMEOUT_MS);

  it("opens deep-linked place profiles without the offscreen entry animation", async () => {
    window.history.replaceState(null, "", "/?p=sequim-wa");

    renderApp();

    expect(await screen.findByRole("dialog", { name: "Place profile" })).toHaveAttribute("data-animate-entry", "false");
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps a bare profile deep link clean when a different ranking is persisted locally", async () => {
    window.localStorage.setItem("terraclima.ranking.v1", "most-comfortable");
    window.history.replaceState(null, "", "/?p=sequim-wa");

    renderApp();

    expect(await screen.findByRole("dialog", { name: "Place profile" })).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.search).toBe("?p=sequim-wa");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps the Explorer URL clean after closing a bare profile deep link with a persisted ranking", async () => {
    window.localStorage.setItem("terraclima.ranking.v1", "most-comfortable");
    window.history.replaceState(null, "", "/?p=sequim-wa");

    renderApp();

    fireEvent.click(await screen.findByRole("button", { name: "Close profile" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Place profile" })).not.toBeInTheDocument();
      expect(window.location.search).toBe("");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("moves focus to main content after closing a bare profile deep link", async () => {
    window.history.replaceState(null, "", "/?p=sequim-wa");

    renderApp();

    fireEvent.click(await screen.findByRole("button", { name: "Close profile" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Place profile" })).not.toBeInTheDocument();
      expect(document.getElementById("main-content")).toHaveFocus();
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps an explicit profile ranking in the Explorer URL after closing the deep link", async () => {
    window.localStorage.setItem("terraclima.ranking.v1", "coolest-summers");
    window.history.replaceState(null, "", "/?p=sequim-wa&r=most-comfortable");

    renderApp();

    fireEvent.click(await screen.findByRole("button", { name: "Close profile" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Place profile" })).not.toBeInTheDocument();
      expect(window.location.search).toBe("?r=most-comfortable");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("writes an explicit ?hb= home base through to localStorage on hydrate", async () => {
    window.history.replaceState(null, "", "/?hb=sequim-wa");

    renderApp();

    await screen.findByRole(
      "status",
      { name: "Explorer home base: Sequim" },
      { timeout: APP_SHELL_TIMEOUT_MS },
    );
    expect(JSON.parse(window.localStorage.getItem("terraclima.home-base.v1") ?? "null")).toBe("sequim-wa");
  }, APP_SHELL_TIMEOUT_MS);

  it("purges an unresolved home-base id from localStorage on hydrate", async () => {
    window.localStorage.setItem("terraclima.home-base.v1", JSON.stringify("not-a-real-place-id"));
    window.history.replaceState(null, "", "/");

    renderApp();

    await waitFor(() => {
      expect(window.localStorage.getItem("terraclima.home-base.v1")).toBeNull();
      expect(screen.queryByRole("status", { name: /Explorer home base:/ })).not.toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("moves focus to main content after clearing the Explorer home-base anchor", async () => {
    window.history.replaceState(null, "", "/?hb=sequim-wa");

    renderApp();

    const clearHome = await screen.findByRole(
      "button",
      { name: "Stop comparing against Sequim (clear home base)" },
      { timeout: APP_SHELL_TIMEOUT_MS },
    );
    expect(clearHome).toHaveAttribute("title", clearHome.getAttribute("aria-label"));
    fireEvent.click(clearHome);

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Stop comparing against Sequim (clear home base)" })).not.toBeInTheDocument();
      expect(document.getElementById("main-content")).toHaveFocus();
      expect(window.location.search).toBe("");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("surfaces and clears the active home-base anchor from the Explorer hero", async () => {
    window.history.replaceState(null, "", "/?hb=sequim-wa");

    renderApp();

    const receipt = await screen.findByRole(
      "status",
      { name: "Explorer home base: Sequim" },
      { timeout: APP_SHELL_TIMEOUT_MS },
    );
    expect(receipt).toHaveTextContent("Home base: Sequim");
    expect(receipt).toHaveTextContent("Cards, profiles and Compare show how each place differs from it.");
    expect(screen.queryByRole("button", { name: "Search for the atlas place closest to where you live, then set it as your home base" })).not.toBeInTheDocument();
    openScoutTools();
    const scoutReceipt = screen.getByLabelText(/Current top pick:/);
    expect(receipt.compareDocumentPosition(scoutReceipt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const clearHome = within(receipt).getByRole("button", {
      name: "Clear home base (stop comparing against Sequim)",
    });
    expect(clearHome).toHaveAttribute("title", clearHome.getAttribute("aria-label"));
    fireEvent.click(clearHome);

    await waitFor(() => {
      expect(screen.queryByRole("status", { name: "Explorer home base: Sequim" })).not.toBeInTheDocument();
      expect(document.getElementById("main-content")).toHaveFocus();
      expect(window.location.search).toBe("");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("offers a hero shortcut to find a home-base analog", async () => {
    mockViewport(1280);
    renderApp();

    const findHomeBase = await screen.findByRole(
      "button",
      { name: "Search for the atlas place closest to where you live, then set it as your home base" },
      { timeout: APP_SHELL_TIMEOUT_MS },
    );
    expect(findHomeBase).toHaveTextContent("Find home base");
    expect(findHomeBase).toHaveAttribute("title", findHomeBase.getAttribute("aria-label"));

    fireEvent.click(findHomeBase);

    const search = screen.getByRole("textbox", { name: "Search places by name, region, climate type or Köppen code" });
    expect(search).toHaveFocus();
  }, APP_SHELL_TIMEOUT_MS);

  it("asks only for the home base on a phone, and restores focus to that hero action", async () => {
    mockViewport(390);
    renderApp();

    const findHomeBase = await screen.findByRole(
      "button",
      { name: "Search for the atlas place closest to where you live, then set it as your home base" },
      { timeout: APP_SHELL_TIMEOUT_MS },
    );
    fireEvent.click(findHomeBase);

    const sheet = await screen.findByRole("dialog", { name: "Find your home base" });
    expect(sheet).toHaveAttribute("open");
    const search = within(sheet).getByRole("textbox", { name: "Your town, city or state" });
    await waitFor(() => expect(search).toHaveFocus(), { timeout: 2000 });
    expect(within(sheet).queryByRole("combobox")).toBeNull();
    expect(within(sheet).queryByRole("button", { name: /^Show \d+ places$/ })).toBeNull();
    fireEvent.change(search, { target: { value: "asheville" } });
    expect(await within(sheet).findByRole("button", { name: /^Make Asheville/ }, { timeout: 4000 })).toBeInTheDocument();

    // The answer is not an atlas search: the list and the address stay as they were.
    expect(window.location.search).not.toContain("q=");

    // Closing without a choice leaves no search behind, and Filters is the filter sheet again.
    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Find your home base" })).not.toBeInTheDocument();
      expect(findHomeBase).toHaveFocus();
      expect(window.location.search).not.toContain("q=");
    }, { timeout: 2000 });
    fireEvent.click(screen.getByRole("button", { name: "Open filters and ranking" }));
    expect(await screen.findByRole("dialog", { name: "Filters & ranking" })).toHaveAttribute("open");
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps the drawer entry animation for user-opened place profiles", async () => {
    mockViewport(1280);
    renderApp();
    openScoutTools();

    fireEvent.click(screen.getAllByRole("button", { name: /Rank 1\./ })[0]);

    expect(await screen.findByRole("dialog", { name: "Place profile" })).toHaveAttribute("data-animate-entry", "true");
  }, APP_SHELL_TIMEOUT_MS);

  it("preserves a dossier hash during initial open-place URL sync", async () => {
    window.history.replaceState(null, "", "/?p=sequim-wa#deep-sequim-hydrology");

    renderApp();

    expect(await screen.findByRole("dialog", { name: "Place profile" })).toBeInTheDocument();

    await waitFor(() => {
      expect(window.location.search).toBe("?p=sequim-wa");
      expect(window.location.hash).toBe("#deep-sequim-hydrology");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("marks the place detail layer hidden when compare is stacked above it", async () => {
    window.history.replaceState(null, "", "/?p=sequim-wa&cmp=sequim-wa,port-townsend-wa");
    const { container } = renderApp();

    expect(await screen.findByRole("dialog", { name: "2 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    await waitFor(() => {
      const detail = container.querySelector("[data-testid='place-detail-mock']");
      expect(detail).not.toBeNull();
      expect(detail).toHaveAttribute("aria-hidden", "true");
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("copies comparison URLs from the compare dialog", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    window.history.replaceState(null, "", "/?cmp=sequim-wa,port-townsend-wa&temp=C&dist=metric");

    renderApp();

    fireEvent.click(await screen.findByRole("button", { name: "Copy a link to this comparison" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = new URL(writeText.mock.calls[0][0] as string);
    expect(copied.searchParams.get("cmp")).toBe("sequim-wa,port-townsend-wa");
    expect(copied.searchParams.get("temp")).toBeNull();
    expect(copied.searchParams.get("dist")).toBeNull();
    await waitFor(() => expect(screen.getAllByText("Link copied").length).toBeGreaterThan(0));
  }, APP_SHELL_TIMEOUT_MS);

  it("hydrates, changes, and shares the comparison priority lens", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    window.history.replaceState(null, "", "/?cmp=sequim-wa,port-townsend-wa&clens=move&temp=C");

    renderApp();

    expect(await screen.findByRole("dialog", { name: "2 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    expect(screen.getByTestId("compare-lens")).toHaveTextContent("move");

    fireEvent.click(screen.getByRole("button", { name: "Set risk comparison lens" }));
    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get("clens")).toBe("risk");
    });

    fireEvent.click(screen.getByRole("button", { name: "Copy a link to this comparison" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = new URL(writeText.mock.calls[0][0] as string);
    expect(copied.searchParams.get("cmp")).toBe("sequim-wa,port-townsend-wa");
    expect(copied.searchParams.get("clens")).toBe("risk");
    expect(copied.searchParams.get("temp")).toBeNull();
  }, APP_SHELL_TIMEOUT_MS);

  it("clears all filters from URL and restores results after empty-results clear", async () => {
    window.history.replaceState(
      null,
      "",
      "/?r=live-fit&fit=cool-summers&sh=22&wl=2&grow=75&fire=low&risk=moderate&q=zzzznonexistent",
    );

    renderApp();

    expect(screen.getByText("Nothing matches that search and those filters")).toBeInTheDocument();
    const recovery = screen.getByRole("group", { name: "Ways to bring places back" });
    expect(within(recovery).getByRole("button", { name: /Clear search/ })).toBeInTheDocument();
    expect(within(recovery).getByRole("button", { name: /Clear must-haves/ })).toBeInTheDocument();
    expect(within(recovery).getByRole("button", { name: /Reset the atlas/ })).toBeInTheDocument();

    fireEvent.click(within(recovery).getByRole("button", { name: /Reset the atlas/ }));

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("fit")).toBeNull();
      expect(params.get("sh")).toBeNull();
      expect(params.get("wl")).toBeNull();
      expect(params.get("grow")).toBeNull();
      expect(params.get("fire")).toBeNull();
      expect(params.get("risk")).toBeNull();
      expect(params.get("q")).toBeNull();
      // Auto live-fit from constraints must not stick after a full Explorer reset.
      expect(params.get("r")).toBeNull();
      expect(screen.queryByText("Nothing matches that search and those filters")).not.toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("clears curated collection with filters when Reset the atlas runs", async () => {
    mockViewport(1280);
    window.history.replaceState(
      null,
      "",
      "/?col=rain-shadows&fit=cool-summers&q=zzzznonexistent",
    );

    renderApp();

    expect(screen.getByRole("button", { name: /Clear .* collection filter/ })).toBeInTheDocument();
    const recovery = screen.getByRole("group", { name: "Ways to bring places back" });
    fireEvent.click(within(recovery).getByRole("button", { name: /Reset the atlas/ }));

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("col")).toBeNull();
      expect(params.get("fit")).toBeNull();
      expect(params.get("q")).toBeNull();
      expect(screen.queryByRole("button", { name: /Clear .* collection filter/ })).not.toBeInTheDocument();
      expect(screen.queryByText("Nothing matches that search and those filters")).not.toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("Lens Receipt Clear all clears curated collection together with filters", async () => {
    mockViewport(1280);
    window.history.replaceState(null, "", "/?col=rain-shadows&fit=cool-summers&c=USA");

    renderApp();

    expect(screen.getByRole("button", { name: /Clear .* collection filter/ })).toBeInTheDocument();
    const lens = screen.getByRole("region", { name: "Current ranking and filters" });
    fireEvent.click(within(lens).getByRole("button", { name: "Clear all filters" }));

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("col")).toBeNull();
      expect(params.get("fit")).toBeNull();
      expect(params.get("c")).toBeNull();
      expect(screen.queryByRole("button", { name: /Clear .* collection filter/ })).not.toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("preserves explicit live-fit ranking on popstate after auto live-fit snapshot", async () => {
    mockViewport(1280);
    window.history.replaceState(null, "", "/?r=most-comfortable&fit=cool-summers");

    renderApp();

    const lens = await screen.findByRole("region", { name: "Current ranking and filters" }, { timeout: APP_SHELL_TIMEOUT_MS });
    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get("r")).toBe("live-fit");
      expect(within(lens).getByText("Live-here fit")).toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });

    // Simulate Back/Forward to a history entry that explicitly requests
    // live-fit without Live Finder constraints.
    window.history.replaceState(null, "", "/?r=live-fit");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("r")).toBe("live-fit");
      expect(params.get("fit")).toBeNull();
      expect(within(lens).getByText("Live-here fit")).toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("restores the pre-constraint URL ranking after auto live-fit chip dismiss", async () => {
    mockViewport(1280);
    // Persisted preference differs from the shared URL ranking so a naive
    // loadPersistedRanking() restore would leave the wrong lens.
    window.localStorage.setItem("terraclima.ranking.v1", "coolest-summers");
    window.history.replaceState(null, "", "/?r=most-comfortable&fit=cool-summers");

    renderApp();

    const lens = await screen.findByRole("region", { name: "Current ranking and filters" }, { timeout: APP_SHELL_TIMEOUT_MS });
    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get("r")).toBe("live-fit");
      expect(within(lens).getByText("Live-here fit")).toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });

    fireEvent.click(within(lens).getByRole("button", { name: "Remove filter: Cool summers" }));

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("fit")).toBeNull();
      expect(params.get("r")).toBe("most-comfortable");
      expect(window.localStorage.getItem("terraclima.ranking.v1")).toBe("coolest-summers");
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("relaxes Live Finder constraints from the empty state without losing the search", async () => {
    window.history.replaceState(
      null,
      "",
      "/?r=live-fit&fit=cool-summers&sh=22&wl=2&grow=75&fire=low&risk=moderate&q=zzzznonexistent",
    );

    renderApp();

    const recovery = screen.getByRole("group", { name: "Ways to bring places back" });
    fireEvent.click(within(recovery).getByRole("button", { name: /Clear must-haves/ }));

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("fit")).toBeNull();
      expect(params.get("sh")).toBeNull();
      expect(params.get("wl")).toBeNull();
      expect(params.get("grow")).toBeNull();
      expect(params.get("fire")).toBeNull();
      expect(params.get("risk")).toBeNull();
      expect(params.get("q")).toBe("zzzznonexistent");
      expect(screen.getByText("No places match “zzzznonexistent”")).toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("clears geography from the empty state while preserving the query", async () => {
    window.history.replaceState(
      null,
      "",
      "/?c=Mexico&a=sky-island-refuge&q=zzzznonexistent",
    );

    renderApp();

    const recovery = screen.getByRole("group", { name: "Ways to bring places back" });
    fireEvent.click(within(recovery).getByRole("button", { name: /Clear country \/ climate type/ }));

    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get("c")).toBeNull();
      expect(params.get("a")).toBeNull();
      expect(params.get("q")).toBe("zzzznonexistent");
      expect(screen.getByText("No places match “zzzznonexistent”")).toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("surfaces the search keyboard shortcut in the desktop tips", async () => {
    window.history.replaceState(null, "", "/");

    renderApp();

    // ⌘K on Mac, "Ctrl K" elsewhere (jsdom is non-Mac) — either way the search
    // shortcut must be discoverable, not just "/".
    expect(screen.getByText(/⌘K|Ctrl K/)).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("shows a search-specific empty state when only a search is active", async () => {
    window.history.replaceState(null, "", "/?q=zzzznonexistent");

    renderApp();

    // Search-only: blame the query, not "filters", and offer to clear the search.
    expect(screen.getByText("No places match “zzzznonexistent”")).toBeInTheDocument();
    const recovery = screen.getByRole("group", { name: "Ways to bring places back" });
    expect(within(recovery).getByRole("button", { name: /Clear search/ })).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("surfaces immediate hero recovery when a search leaves zero visible places", async () => {
    window.history.replaceState(null, "", "/?q=zzzznonexistent");

    renderApp();

    const heroRecovery = screen.getByRole("group", { name: "No results: ways to get places back" });
    expect(heroRecovery).toHaveTextContent('No matches for "zzzznonexistent"');
    // No filter is on, so none is blamed.
    expect(heroRecovery).toHaveTextContent("Try a town or state");
    expect(heroRecovery).not.toHaveTextContent("Loosen one filter");
    expect(within(heroRecovery).getByRole("button", { name: "Reset the atlas (no results)" })).toBeInTheDocument();

    fireEvent.click(within(heroRecovery).getByRole("button", { name: "Clear search (no results)" }));

    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get("q")).toBeNull();
      expect(screen.queryByRole("group", { name: "No results: ways to get places back" })).not.toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("passes active Live Finder filters into shared compare views", async () => {
    window.history.replaceState(null, "", "/?cmp=sequim-wa,portal-az&r=live-fit&fit=cool-summers&sh=22");

    renderApp();

    expect(await screen.findByRole("dialog", { name: "2 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    expect(screen.getByTestId("compare-live-filters")).toHaveTextContent("cool-summers / summer 22");
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps a one-place compare URL saved without opening the compare dialog", () => {
    window.history.replaceState(null, "", "/?cmp=sequim-wa");

    renderApp();

    expect(screen.queryByRole("dialog", { name: "1 place side by side" })).not.toBeInTheDocument();
    const compareTriggers = screen.getAllByRole("button", { name: "Open compare (1 place)" });
    expect(compareTriggers.length).toBeGreaterThan(0);
    compareTriggers.forEach(trigger => {
      expect(trigger).toHaveClass("tc-compare-open-trigger");
      expect(trigger).toHaveAttribute("title", "Open compare (1 place)");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("opens one-place Compare setup from the mobile Explorer hero action", async () => {
    window.history.replaceState(null, "", "/?cmp=sequim-wa");

    renderApp();

    const heroCompare = screen.getByRole("button", { name: "Open Compare (1 place)" });
    expect(heroCompare.closest(".hero-action-stack")).not.toBeNull();
    expect(heroCompare).toHaveAttribute("title", "Open Compare (1 place)");

    fireEvent.click(heroCompare);

    expect(await screen.findByRole("dialog", { name: "1 place saved to compare" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    expect(screen.getByTestId("compare-place-ids")).toHaveTextContent("sequim-wa");
    fireEvent.click(screen.getByRole("button", { name: "Close comparison" }));

    await waitFor(() => {
      expect(document.activeElement).toBe(heroCompare);
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("closes Compare when its final saved place is removed", async () => {
    window.history.replaceState(null, "", "/?cmp=sequim-wa");
    renderApp();

    const heroCompare = screen.getByRole("button", { name: "Open Compare (1 place)" });
    fireEvent.click(heroCompare);
    expect(await screen.findByRole("dialog", { name: "1 place saved to compare" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove sequim-wa from comparison" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "1 place saved to compare" })).not.toBeInTheDocument();
      expect(document.querySelector("[data-app-shell]")).not.toHaveAttribute("aria-hidden");
      expect(new URLSearchParams(window.location.search).has("cmp")).toBe(false);
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("returns focus to the visible site-menu trigger after opening Compare from the mobile menu", async () => {
    window.history.replaceState(null, "", "/?cmp=sequim-wa");

    renderApp();

    const menuTrigger = screen.getAllByRole("button", { name: "Open site menu" })[0]!;
    fireEvent.click(menuTrigger);

    const menu = await screen.findByRole("dialog", { name: "Navigate" });
    const menuCompare = within(menu).getByRole("button", { name: "Open compare (1 place)" });
    expect(menuCompare).toHaveAttribute("title", "Open compare (1 place)");
    fireEvent.click(menuCompare);

    expect(await screen.findByRole("dialog", { name: "1 place saved to compare" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    expect(menu).not.toHaveAttribute("open");

    fireEvent.click(screen.getByRole("button", { name: "Close comparison" }));

    await waitFor(() => {
      expect(document.activeElement).toBe(menuTrigger);
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("exposes only the visible close button in the mobile site menu", async () => {
    renderApp();

    fireEvent.click(screen.getAllByRole("button", { name: "Open site menu" })[0]);

    const dialog = await screen.findByRole("dialog", { name: "Navigate" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.querySelector("button[aria-hidden='true']")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Close menu" })).toHaveLength(1));
    const close = screen.getByRole("button", { name: "Close menu" });
    expect(close).toHaveClass("tc-site-menu-dialog__close");
    expect(close).toHaveAttribute("title", "Close menu");
    await waitFor(() => expect(close).toHaveFocus());
    fireEvent.click(dialog);
    await waitFor(() => expect(dialog).not.toHaveAttribute("open"));
  }, APP_SHELL_TIMEOUT_MS);

  it("labels the mobile site-menu trigger as a close action while expanded", async () => {
    renderApp();

    const menuTrigger = screen.getAllByRole("button", { name: "Open site menu" })[0]!;
    expect(menuTrigger).toHaveAttribute("aria-expanded", "false");
    expect(menuTrigger).toHaveAttribute("title", "Open site menu");

    fireEvent.click(menuTrigger);

    const dialog = await screen.findByRole("dialog", { name: "Navigate" });
    expect(menuTrigger).toHaveAccessibleName("Close site menu");
    expect(menuTrigger).toHaveAttribute("aria-expanded", "true");
    expect(menuTrigger).toHaveAttribute("title", "Close site menu");

    fireEvent.click(menuTrigger);

    await waitFor(() => expect(dialog).not.toHaveAttribute("open"));
    expect(menuTrigger).toHaveAccessibleName("Open site menu");
    expect(menuTrigger).toHaveAttribute("aria-expanded", "false");
    expect(menuTrigger).toHaveAttribute("title", "Open site menu");
  }, APP_SHELL_TIMEOUT_MS);

  it("isolates Explorer content while the mobile site menu is open", async () => {
    const { container } = renderApp();

    const skipLink = screen.getByText("Skip to main content");
    const appContent = container.querySelector("[data-app-content]");
    const footerRegion = container.querySelector("[data-footer-region]");
    expect(skipLink).not.toHaveAttribute("aria-hidden");
    expect(skipLink).not.toHaveAttribute("inert");
    expect(appContent).not.toBeNull();
    expect(appContent).not.toHaveAttribute("aria-hidden");
    expect(appContent).not.toHaveAttribute("inert");
    expect(footerRegion).not.toBeNull();
    expect(footerRegion).not.toHaveAttribute("aria-hidden");
    expect(footerRegion).not.toHaveAttribute("inert");

    fireEvent.click(screen.getAllByRole("button", { name: "Open site menu" })[0]!);

    const dialog = await screen.findByRole("dialog", { name: "Navigate" });
    await waitFor(() => {
      expect(skipLink).toHaveAttribute("aria-hidden", "true");
      expect(skipLink).toHaveAttribute("inert");
      expect(appContent).toHaveAttribute("aria-hidden", "true");
      expect(appContent).toHaveAttribute("inert");
      expect(footerRegion).toHaveAttribute("aria-hidden", "true");
      expect(footerRegion).toHaveAttribute("inert");
    });
    expect(dialog).not.toHaveAttribute("aria-hidden");
    expect(dialog).not.toHaveAttribute("inert");

    fireEvent.click(within(dialog).getByRole("button", { name: "Close menu" }));

    await waitFor(() => {
      expect(dialog).not.toHaveAttribute("open");
      expect(skipLink).not.toHaveAttribute("aria-hidden");
      expect(skipLink).not.toHaveAttribute("inert");
      expect(appContent).not.toHaveAttribute("aria-hidden");
      expect(appContent).not.toHaveAttribute("inert");
      expect(footerRegion).not.toHaveAttribute("aria-hidden");
      expect(footerRegion).not.toHaveAttribute("inert");
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("exposes only the visible close button in the mobile filter sheet", async () => {
    renderApp();

    const trigger = screen.getAllByRole("button", { name: "Open filters and ranking" })[0]!;
    fireEvent.click(trigger);

    expect(await screen.findByRole("dialog", { name: "Filters & ranking" })).toHaveAttribute("aria-modal", "true");
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Close filters" })).toHaveLength(1));
    expect(screen.getByLabelText("Search places by name, region, climate type or Köppen code")).toHaveAttribute("placeholder", "Search places");
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps the map climate layer control in the mobile filter sheet only", async () => {
    mockViewport(390);
    renderApp();
    expect(screen.queryByRole("group", { name: "Climate scenario layer" })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Open filters and ranking" })[0]!);
    expect(await screen.findByRole("dialog", { name: "Filters & ranking" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Climate scenario layer" })).toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("isolates page chrome and Explorer content while the mobile filter sheet is open", async () => {
    const { container } = renderApp();

    const topBarRegion = container.querySelector("[data-topbar-region]");
    const appViewContent = container.querySelector("[data-app-view-content]");
    const footerRegion = container.querySelector("[data-footer-region]");
    const triggerShell = container.querySelector("[data-filter-sheet-trigger-shell]");

    expect(topBarRegion).not.toBeNull();
    expect(appViewContent).not.toBeNull();
    expect(footerRegion).not.toBeNull();
    expect(triggerShell).not.toBeNull();

    const trigger = screen.getAllByRole("button", { name: "Open filters and ranking" })[0]!;
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Filters & ranking" });
    await waitFor(() => {
      expect(topBarRegion).toHaveAttribute("aria-hidden", "true");
      expect(topBarRegion).toHaveAttribute("inert");
      expect(appViewContent).toHaveAttribute("aria-hidden", "true");
      expect(appViewContent).toHaveAttribute("inert");
      expect(footerRegion).toHaveAttribute("aria-hidden", "true");
      expect(footerRegion).toHaveAttribute("inert");
      expect(triggerShell).toHaveAttribute("aria-hidden", "true");
      expect(triggerShell).toHaveAttribute("inert");
    });
    expect(dialog).not.toHaveAttribute("aria-hidden");
    expect(dialog).not.toHaveAttribute("inert");

    fireEvent.click(within(dialog).getByRole("button", { name: "Close filters" }));

    await waitFor(() => {
      expect(dialog).not.toHaveAttribute("open");
      expect(topBarRegion).not.toHaveAttribute("aria-hidden");
      expect(topBarRegion).not.toHaveAttribute("inert");
      expect(appViewContent).not.toHaveAttribute("aria-hidden");
      expect(appViewContent).not.toHaveAttribute("inert");
      expect(footerRegion).not.toHaveAttribute("aria-hidden");
      expect(footerRegion).not.toHaveAttribute("inert");
      expect(triggerShell).not.toHaveAttribute("aria-hidden");
      expect(triggerShell).not.toHaveAttribute("inert");
      expect(trigger).toHaveFocus();
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("returns focus to the shortcuts opener after closing help", async () => {
    renderApp();

    const opener = screen.getByRole("button", { name: "Show keyboard shortcuts and tips" });
    expect(opener).toHaveAttribute("title", "Show keyboard shortcuts and tips");
    expect(screen.getByRole("button", { name: "Show keyboard shortcuts" })).toHaveAttribute(
      "title",
      "Show keyboard shortcuts",
    );
    fireEvent.click(opener);

    expect(await screen.findByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close keyboard shortcuts help" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).not.toBeInTheDocument();
      expect(opener).toHaveFocus();
    });
  }, APP_SHELL_TIMEOUT_MS);

  it("does not crash when bookmark persistence throws on toggle", () => {
    window.localStorage.setItem(
      "terraclima.bookmarks.v1",
      JSON.stringify(["sequim-wa"]),
    );
    const originalSetItem = window.localStorage.setItem.bind(window.localStorage);
    window.localStorage.setItem = ((key: string, value: string) => {
      if (key === "terraclima.bookmarks.v1") throw new Error("quota");
      return originalSetItem(key, value);
    }) as typeof window.localStorage.setItem;

    renderApp();

    expect(screen.getByText(/Saved places · 1/)).toBeInTheDocument();
    try {
      expect(() => {
        fireEvent.click(screen.getByRole("button", { name: "Remove Sequim from your saved places" }));
      }).not.toThrow();
    } finally {
      window.localStorage.setItem = originalSetItem;
    }
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Sequim from your saved places" })).not.toBeInTheDocument();
  }, APP_SHELL_TIMEOUT_MS);

  it("moves focus to main content after removing the last pinned rail place", async () => {
    window.localStorage.setItem(
      "terraclima.bookmarks.v1",
      JSON.stringify(["sequim-wa"]),
    );
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: "Remove Sequim from your saved places" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Remove Sequim from your saved places" })).not.toBeInTheDocument();
      expect(screen.getByRole("main")).toHaveFocus();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("keeps focus on the next pinned rail remove button when more shortlist places remain", async () => {
    mockViewport(1280);
    window.localStorage.setItem(
      "terraclima.bookmarks.v1",
      JSON.stringify(["sequim-wa", "port-townsend-wa", "forks-wa"]),
    );
    renderApp();

    const sequimRemove = screen.getByRole("button", { name: "Remove Sequim from your saved places" });
    sequimRemove.focus();
    expect(sequimRemove).toHaveFocus();
    fireEvent.click(sequimRemove);

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Remove Sequim from your saved places" })).not.toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });

    const nextRemove = await screen.findByRole("button", {
      name: "Remove Port Townsend from your saved places",
    }, { timeout: APP_SHELL_TIMEOUT_MS });

    await waitFor(() => {
      expect(nextRemove).toHaveFocus();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("opens Compare setup from a one-place shortlist while keeping the decision cue hidden", async () => {
    window.localStorage.setItem(
      "terraclima.bookmarks.v1",
      JSON.stringify(["sequim-wa"]),
    );

    renderApp();

    const readiness = screen.getByLabelText("Saved places status");
    expect(readiness).toHaveTextContent("1 place saved");
    expect(readiness).toHaveTextContent("Save a second place to compare");
    expect(screen.queryByLabelText("Where to start in your saved places")).not.toBeInTheDocument();

    const compareSetup = screen.getByRole("button", { name: "Open Compare with Sequim and add a second place" });
    expect(compareSetup).toHaveAttribute("title", compareSetup.getAttribute("aria-label"));
    fireEvent.click(compareSetup);

    expect(await screen.findByRole("dialog", { name: "1 place saved to compare" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    expect(screen.getByTestId("compare-place-ids")).toHaveTextContent("sequim-wa");
  }, APP_SHELL_TIMEOUT_MS);

  it("renders the pinned shortlist rail when bookmarks exist in localStorage", () => {
    window.localStorage.setItem(
      "terraclima.bookmarks.v1",
      JSON.stringify(["sequim-wa", "port-townsend-wa"]),
    );
    renderApp();
    expect(screen.getByText(/Saved places · 2/)).toBeInTheDocument();
    const readiness = screen.getByLabelText("Saved places status");
    expect(readiness).toHaveTextContent("Ready to compare");
    expect(readiness).toHaveTextContent("Compare these 2 places, or export a visit plan");
    const packet = screen.getByLabelText("Where to start in your saved places");
    expect(packet).toHaveTextContent("Saved places");
    expect(packet).toHaveTextContent(/Start with/);
    expect(packet).toHaveTextContent("Watch:");
    const firstDossier = within(packet).getByRole("button", { name: /Open the first saved place:/ });
    const contrastDossier = within(packet).getByRole("button", { name: /Open the most different saved place:/ });
    expect(firstDossier).toBeInTheDocument();
    expect(firstDossier).toHaveAttribute("title", firstDossier.getAttribute("aria-label"));
    expect(contrastDossier).toBeInTheDocument();
    expect(contrastDossier).toHaveAttribute("title", contrastDossier.getAttribute("aria-label"));
    expect(screen.getByLabelText(/^Saved places\. Select a place/)).toHaveAccessibleDescription(
      "Swipe or scroll horizontally to browse your saved places; each place also has a remove button.",
    );
    const openSequim = screen.getByRole("button", { name: "Open Sequim from your saved places" });
    const unpinSequim = screen.getByRole("button", { name: "Remove Sequim from your saved places" });
    expect(openSequim).toHaveClass("hero-mini-rail__chip-open");
    expect(openSequim).toHaveAttribute("title", "Open Sequim from your saved places");
    expect(unpinSequim).toHaveClass("hero-mini-rail__chip-remove");
    expect(unpinSequim).toHaveAttribute("title", "Remove Sequim from your saved places");
    const comparePinned = screen.getByRole("button", { name: "Compare 2 places from your saved places side by side" });
    expect(comparePinned).toHaveAttribute("title", comparePinned.getAttribute("aria-label"));
  }, APP_SHELL_TIMEOUT_MS);

  it("places returning-user continuity after the map and outside the Explorer hero", () => {
    window.localStorage.setItem(
      "terraclima.bookmarks.v1",
      JSON.stringify(["sequim-wa", "port-townsend-wa"]),
    );
    window.localStorage.setItem(
      "terraclima.recent-places.v1",
      JSON.stringify(["forks-wa"]),
    );
    const { container } = renderApp();

    const explorerMain = container.querySelector(".tc-explorer-main");
    const hero = container.querySelector(".panel-hero");
    const map = container.querySelector(".tc-map-stage");
    const continuity = container.querySelector(".tc-explorer-continuity");

    expect(explorerMain).not.toBeNull();
    expect(hero).not.toBeNull();
    expect(map).not.toBeNull();
    expect(continuity).not.toBeNull();
    expect(continuity).toHaveClass("panel-thin");
    expect(continuity?.parentElement).toBe(explorerMain);
    expect(hero?.contains(continuity)).toBe(false);
    expect(hero!.compareDocumentPosition(map!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(map!.compareDocumentPosition(continuity!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }, APP_SHELL_TIMEOUT_MS);

  it("compares pinned shortlist finalists in pinned order", async () => {
    window.localStorage.setItem(
      "terraclima.bookmarks.v1",
      JSON.stringify(["sequim-wa", "port-townsend-wa", "portal-az"]),
    );
    renderApp();

    const comparePinned = screen.getByRole("button", { name: "Compare 3 places from your saved places side by side" });
    expect(comparePinned).toHaveAttribute("title", comparePinned.getAttribute("aria-label"));
    fireEvent.click(comparePinned);

    expect(await screen.findByRole("dialog", { name: "3 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    expect(screen.getByTestId("compare-place-ids")).toHaveTextContent("sequim-wa,port-townsend-wa,portal-az");
  }, APP_SHELL_TIMEOUT_MS);

  it("opens a 5-place shortlist with four active slots and all pins as workbench candidates", async () => {
    window.localStorage.setItem(
      "terraclima.bookmarks.v1",
      JSON.stringify(["sequim-wa", "port-townsend-wa", "portal-az", "real-catorce-mx", "valle-de-bravo-mx"]),
    );
    renderApp();

    const comparePinned = screen.getByRole("button", { name: "Compare 4 places from your saved places side by side" });
    expect(comparePinned).toHaveAttribute("title", comparePinned.getAttribute("aria-label"));
    fireEvent.click(comparePinned);

    expect(await screen.findByRole("dialog", { name: "4 places side by side" }, { timeout: APP_SHELL_TIMEOUT_MS })).toBeInTheDocument();
    expect(screen.getByTestId("compare-place-ids")).toHaveTextContent("sequim-wa,port-townsend-wa,portal-az,real-catorce-mx");
    expect(Number(screen.getByTestId("compare-candidate-count").textContent ?? "0")).toBeGreaterThanOrEqual(5);
  }, APP_SHELL_TIMEOUT_MS);

  it("renders the recently viewed rail when recents exist in localStorage", () => {
    window.localStorage.setItem(
      "terraclima.recent-places.v1",
      JSON.stringify(["sequim-wa"]),
    );
    renderApp();
    expect(screen.getByText(/Recently viewed · 1/)).toBeInTheDocument();
    expect(screen.getByLabelText("Recently opened place profiles")).toHaveAccessibleDescription(
      "Swipe or scroll sideways for more recently opened places.",
    );
    const recentSequim = screen.getByRole("button", { name: /Open Sequim \(recently viewed\)/ });
    expect(recentSequim).toBeInTheDocument();
    expect(recentSequim).toHaveAttribute("title", "Open Sequim (recently viewed)");
    expect(screen.getByRole("button", { name: "Clear recently viewed list (1 place shown)" })).toHaveAttribute(
      "title",
      "Clear recently viewed list (1 place shown)",
    );
  }, APP_SHELL_TIMEOUT_MS);

  it("moves focus to main content after clearing the recently viewed rail", async () => {
    window.localStorage.setItem(
      "terraclima.recent-places.v1",
      JSON.stringify(["sequim-wa"]),
    );
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: "Clear recently viewed list (1 place shown)" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Clear recently viewed list (1 place shown)" })).not.toBeInTheDocument();
      expect(screen.getByRole("main")).toHaveFocus();
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("returns focus to the recently viewed opener after closing its profile", async () => {
    window.localStorage.setItem(
      "terraclima.recent-places.v1",
      JSON.stringify(["sequim-wa"]),
    );
    renderApp();

    const opener = screen.getByRole("button", { name: /Open Sequim \(recently viewed\)/ });
    fireEvent.click(opener);
    await screen.findByRole("button", { name: "Close profile" }, { timeout: APP_SHELL_TIMEOUT_MS });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close profile" }));
      await new Promise(resolve => window.setTimeout(resolve, 300));
    });

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Close profile" })).not.toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });

    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("returns focus to the shortlist opener after closing its profile", async () => {
    window.localStorage.setItem(
      "terraclima.bookmarks.v1",
      JSON.stringify(["sequim-wa", "port-townsend-wa"]),
    );
    renderApp();

    const opener = screen.getByRole("button", { name: /Open Sequim from your saved places/ });
    fireEvent.click(opener);
    await screen.findByRole("button", { name: "Close profile" }, { timeout: APP_SHELL_TIMEOUT_MS });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close profile" }));
      await new Promise(resolve => window.setTimeout(resolve, 300));
    });

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Close profile" })).not.toBeInTheDocument();
    }, { timeout: APP_SHELL_TIMEOUT_MS });

    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("does not mark deep-linked place history as in-app navigation after URL sync", async () => {
    window.history.replaceState(null, "", "/?p=sequim-wa");
    renderApp();

    fireEvent.click(await screen.findByRole("button", { name: "Close profile" }, { timeout: APP_SHELL_TIMEOUT_MS }));
    expect((window.history.state as { tcPlace?: boolean } | null)?.tcPlace).toBeFalsy();

    fireEvent.click(screen.getAllByRole("button", { name: "Open filters and ranking" })[0]);
    await screen.findByLabelText("Search places by name, region, climate type or Köppen code", {}, { timeout: APP_SHELL_TIMEOUT_MS });
    fireEvent.click(screen.getAllByRole("button", { name: "Filter to United States places" })[0]);

    await waitFor(() => {
      expect(window.location.search).toMatch(/c=USA/);
    }, { timeout: APP_SHELL_TIMEOUT_MS });

    expect((window.history.state as { tcPlace?: boolean } | null)?.tcPlace).toBeFalsy();
  }, APP_SHELL_TIMEOUT_MS);

  it("clears a non-empty Explorer search on Escape without closing anything else", async () => {
    renderApp();

    const search = screen.getByLabelText(
      "Search places by name, region, climate type or Köppen code",
    ) as HTMLInputElement;
    fireEvent.change(search, { target: { value: "sequim" } });
    expect(search.value).toBe("sequim");

    search.focus();
    fireEvent.keyDown(search, { key: "Escape" });

    await waitFor(() => {
      expect(search.value).toBe("");
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("focuses the Explorer search on Ctrl+K from outside the dock", async () => {
    renderApp();

    const search = screen.getByLabelText(
      "Search places by name, region, climate type or Köppen code",
    ) as HTMLInputElement;
    expect(document.activeElement).not.toBe(search);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    await waitFor(() => {
      expect(document.activeElement).toBe(search);
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("restores a body-opened mobile search shortcut to the visible Filters trigger", async () => {
    mockViewport(390);
    renderApp();

    const trigger = screen.getAllByRole("button", { name: "Open filters and ranking" })[0]!;
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    const sheet = await screen.findByRole("dialog", { name: "Filters & ranking" }, { timeout: APP_SHELL_TIMEOUT_MS });
    const search = within(sheet).getByRole("textbox", { name: "Search places by name, region, climate type or Köppen code" });
    await waitFor(() => expect(search).toHaveFocus(), { timeout: APP_SHELL_TIMEOUT_MS });

    fireEvent.click(within(sheet).getByRole("button", { name: "Close filters" }));
    await waitFor(() => expect(trigger).toHaveFocus(), { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);

  it("selects existing search text when Ctrl+K focuses the search input", async () => {
    renderApp();

    const search = screen.getByLabelText(
      "Search places by name, region, climate type or Köppen code",
    ) as HTMLInputElement;
    fireEvent.change(search, { target: { value: "rain shadow" } });
    // Move focus away so the shortcut has somewhere to land from.
    (document.body as HTMLElement).focus();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    await waitFor(() => {
      expect(document.activeElement).toBe(search);
      // Select-on-focus: the entire value is selected so the next keystroke replaces it.
      expect(search.selectionStart).toBe(0);
      expect(search.selectionEnd).toBe("rain shadow".length);
    }, { timeout: APP_SHELL_TIMEOUT_MS });
  }, APP_SHELL_TIMEOUT_MS);
});
