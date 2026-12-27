// @vitest-environment jsdom
import profileAuthored from "../../data/generated/corpus/profile-authored.json";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLACES, PLACES_BY_ID } from "../../data/places";
import { UnitProvider } from "../../lib/units";
import { PlaceDetail } from "../PlaceDetail";
// Prime every site-history entry, as an opened profile has its file already.
import "../../data/places.site-history";
// Prime every country's profile fields, as an opened profile has its file already.
import { PLACES_FULL } from "../../data/places.full";

vi.mock("framer-motion", async () => {
  const React = await import("react");
  const motionKeys = new Set(["animate", "exit", "initial", "transition", "whileHover", "whileTap", "layout"]);
  type MotionElementProps = Record<string, unknown> & { children?: React.ReactNode };
  const serializeMotionProp = (value: unknown) => {
    if (value === undefined) return undefined;
    return JSON.stringify(value);
  };
  const passthrough = (tag: "div" | "aside") =>
    React.forwardRef<HTMLElement, MotionElementProps>((props, ref) => {
      const domProps = Object.fromEntries(
        Object.entries(props).filter(([key]) => key !== "children" && !motionKeys.has(key)),
      );
      return React.createElement(
        tag,
        {
          ...domProps,
          ref,
          "data-motion-animate": serializeMotionProp(props.animate),
          "data-motion-exit": serializeMotionProp(props.exit),
          "data-motion-initial": serializeMotionProp(props.initial),
        },
        props.children as React.ReactNode,
      );
    });

  return {
    AnimatePresence: ({ children }: { children?: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    motion: {
      aside: passthrough("aside"),
      div: passthrough("div"),
    },
    useReducedMotion: () => true,
  };
});

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function renderSequim() {
  return render(
    <UnitProvider>
      <PlaceDetail place={PLACES_BY_ID["sequim-wa"]!} onClose={() => undefined} animateEntry={false} />
    </UnitProvider>,
  );
}

describe("PlaceDetail growability rationale", () => {
  it("names the loaded drawer as a climate profile for assistive technology", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    expect(screen.getByRole("dialog", { name: "Sequim climate profile" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sequim", level: 2 })).toBeInTheDocument();
    expect(document.querySelector("figure")).toBeTruthy();
    expect(document.querySelector("figure img")).toBeTruthy();
    expect(document.querySelector("figure img")).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it("falls back to the temperature palette when a place photo fails to load", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    const img = document.querySelector("figure img");
    expect(img).toBeTruthy();
    fireEvent.error(img!);
    expect(document.querySelector("figure .tc-hero-fallback")).toBeTruthy();
    expect(
      screen.getByRole("img", { name: /no photo available/i }),
    ).toBeInTheDocument();
  });

  it("renders the computed Why this score read inside Soil & growability", () => {
    const place = PLACES_BY_ID["yuma-az"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    expect(screen.getByRole("heading", { name: "Agriculture & soil" })).toBeInTheDocument();
    expect(screen.getByText("Why this score?")).toBeInTheDocument();
    expect(screen.getByText(/^Bioclim basis: Selianinov HTC/)).toBeInTheDocument();
    expect(screen.getByText(/Thornthwaite PET .* frame this 74\/100 score/)).toBeInTheDocument();
    expect(screen.getByText(/read irrigation, soil storage, and drought trend/)).toBeInTheDocument();
  });
});

describe("PlaceDetail overview spotlight", () => {
  it("leads with the 'what it actually feels like' overview, four seasons, and fit framing", () => {
    const place = PLACES_BY_ID["bishop-ca"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    // The humanistic eyebrow + the four-season walkthrough.
    expect(screen.getByText("Summer high")).toBeInTheDocument();
    expect(screen.getByText("Winter low")).toBeInTheDocument();
    expect(screen.queryByText("Solar resource")).not.toBeInTheDocument();
    expect(screen.queryByText("JJA high")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Why it feels different" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Nearby contrast" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "A short history" })).toBeInTheDocument();
    const maps = screen.getByRole("group", { name: "See this area on a live map" });
    const mapLinks = within(maps).getAllByRole("link");
    expect(mapLinks.map(link => link.textContent)).toEqual(["Google Maps", "Apple Maps", "OpenStreetMap"]);
    for (const link of mapLinks) {
      expect(link).toHaveClass("tc-detail-map-link");
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("href")).toMatch(/^https:\/\//);
    }
    expect(screen.getByText("The year, season by season")).toBeInTheDocument();
    for (const season of ["Winter", "Spring", "Summer", "Autumn"]) {
      expect(screen.getByText(season)).toBeInTheDocument();
    }

    // Who-it-fits framing.
    expect(screen.getByText("Why people visit")).toBeInTheDocument();
    expect(screen.getByText("Who lives here happily")).toBeInTheDocument();
    expect(screen.getByText("Who might not")).toBeInTheDocument();

    // The dossier is segmented into five reading chapters — the chapter
    // names appear both as reading-nav top-level links and as in-body zone
    // dividers between chapters.
    expect(screen.getAllByText("Live or Visit").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Climate & Land").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Risks & Future").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Evidence & Methods").length).toBeGreaterThan(0);

    expect(document.querySelector("figure")).toBeTruthy();
    expect(document.querySelector("figure img")).toBeTruthy();
    expect(document.querySelector("figure .tc-hero-fallback")).toBeFalsy();

    const glance = document.getElementById("pd-at-a-glance");
    const feel = document.getElementById("pd-place-feel");
    const signature = document.getElementById("pd-signature");
    expect(glance?.tagName).toBe("DETAILS");
    expect(feel?.tagName).toBe("DETAILS");
    expect(signature?.tagName).toBe("DETAILS");
    expect(glance).not.toHaveAttribute("open");
    expect(feel).not.toHaveAttribute("open");
    expect(signature).not.toHaveAttribute("open");
  });
});

describe("PlaceDetail residency fit context", () => {
  it("keeps active Fit Finder path and Live Finder constraints visible in the residency brief", () => {
    const place = PLACES_BY_ID["real-catorce-mx"] ?? PLACES_BY_ID["yuma-az"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail
          place={place}
          onClose={() => undefined}
          liveFitFilters={{
            fitPresets: new Set(["mild-winters", "dry-air"]),
            maxSummerHighC: 26,
            minWinterLowC: -5,
          }}
          residencyFitContext={{
            rankingLabel: "Best shoulder seasons",
            bundleLabel: "Mexico / Southwest",
            bundleCue: "Dry highland options",
          }}
        />
      </UnitProvider>,
    );

    const context = screen.getByLabelText("What this score is based on");
    expect(context).toHaveTextContent("Based on");
    expect(context).toHaveTextContent("Mexico / Southwest goal (Dry highland options)");
    expect(context).toHaveTextContent("Best shoulder seasons");
    expect(context).toHaveTextContent("Scored for Mild winters + Dry air");
    expect(context).toHaveTextContent("summer ≤ 79°F");
    expect(context).toHaveTextContent("winter ≥ 23°F");
  });

  it("names the active ranking lens for your must-have limits", () => {
    const place = PLACES_BY_ID["yuma-az"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail
          place={place}
          onClose={() => undefined}
          liveFitFilters={{ maxOverallRisk: "moderate" }}
          residencyFitContext={{ rankingLabel: "Live-here fit" }}
        />
      </UnitProvider>,
    );

    const context = screen.getByLabelText("What this score is based on");
    expect(context).toHaveTextContent("Live-here fit ranking");
    expect(context).toHaveTextContent("Scored for your must-have limits");
    expect(context).toHaveTextContent("overall risk ≤ Moderate");
  });

  it("does not add context clutter to plain direct dossiers", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail
          place={place}
          onClose={() => undefined}
          residencyFitContext={{ rankingLabel: "Live-here fit" }}
        />
      </UnitProvider>,
    );

    expect(screen.queryByLabelText("What this score is based on")).toBeNull();
  });
});

describe("PlaceDetail header accessibility", () => {
  it("exposes a semantic h1 for the dossier while keeping the visible title", () => {
    const place = PLACES_BY_ID["yuma-az"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    expect(screen.getByRole("heading", { level: 1, name: `${place.name} climate profile` })).toHaveClass("sr-only");
    expect(screen.getByRole("heading", { level: 2, name: place.name })).toBeInTheDocument();
  });

  it("moves initial focus to the close control when the drawer mounts", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );

    const close = screen.getByRole("button", { name: "Close profile" });
    expect(document.activeElement).toBe(close);
    expect(close).toHaveAttribute("title", "Close profile");
  });

  it("leaves focus alone once the reader has moved on", () => {
    vi.useFakeTimers();
    renderSequim();
    const close = screen.getByRole("button", { name: "Close profile" });
    expect(close).toHaveFocus();
    const next = screen.getByRole("link", { name: /Open Sequim in Google Maps/ });
    fireEvent.keyDown(close, { key: "Tab" });
    next.focus();
    vi.advanceTimersByTime(800);
    expect(next).toHaveFocus();
  });

  it("keeps the reader's place when the shortcuts list over the profile closes", () => {
    vi.useFakeTimers();
    const drawer = (occluded: boolean) => (
      <UnitProvider>
        <PlaceDetail place={PLACES_BY_ID["sequim-wa"]!} onClose={() => undefined} animateEntry={false} occluded={occluded} />
      </UnitProvider>
    );
    const { rerender } = render(drawer(false));
    const panel = document.querySelector<HTMLElement>("[data-place-detail]")!;
    panel.scrollTop = 900;
    rerender(drawer(true));
    rerender(drawer(false));
    const link = screen.getByRole("link", { name: /Open Sequim in Google Maps/ });
    link.focus();
    vi.advanceTimersByTime(800);
    expect(panel.scrollTop).toBe(900);
    expect(link).toHaveFocus();
  });

  it("opens at the section it was asked for, and folded at the top otherwise", () => {
    vi.useFakeTimers();
    Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
    window.history.replaceState(null, "", "/?p=sequim-wa");
    const twinsOpen = (openAtSection?: string) => {
      const { unmount } = render(
        <UnitProvider>
          <PlaceDetail place={PLACES_BY_ID["sequim-wa"]!} onClose={() => undefined} animateEntry={false} openAtSection={openAtSection} />
        </UnitProvider>,
      );
      act(() => { vi.advanceTimersByTime(800); });
      const open = document.querySelector<HTMLDetailsElement>("details#pd-similar")!.open;
      unmount();
      return open;
    };
    expect(twinsOpen()).toBe(false);
    expect(twinsOpen("pd-similar")).toBe(true);
    window.history.replaceState(null, "", "/");
  });

  it("starts normally when it first mounts under the shortcuts list", () => {
    vi.useFakeTimers();
    const drawer = (occluded: boolean) => (
      <UnitProvider>
        <PlaceDetail place={PLACES_BY_ID["sequim-wa"]!} onClose={() => undefined} animateEntry={false} occluded={occluded} />
      </UnitProvider>
    );
    Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
    window.history.replaceState(null, "", "/?p=sequim-wa#pd-risk");
    const { rerender } = render(drawer(true));
    const scrollTo = vi.fn();
    document.querySelector<HTMLElement>("[data-place-detail]")!.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo;
    rerender(drawer(false));
    vi.advanceTimersByTime(800);
    expect(scrollTo).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Close profile" })).toHaveFocus();
    window.history.replaceState(null, "", "/");
  });

  it("starts the Overview link at the overview's opening, not at its first sub-heading", () => {
    renderSequim();
    Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
    fireEvent.click(document.querySelector<HTMLElement>('.tc-reading-nav-mobile a[href="#pd-overview"]')!);
    expect(document.activeElement).toHaveAttribute("id", "pd-overview-title");
  });

  it("scrolls only the desktop list, so Close stays in view", () => {
    renderSequim();
    const nav = document.querySelector<HTMLElement>(".tc-reading-nav-desktop")!;
    const scroller = nav.querySelector(".overflow-y-auto")!;
    expect(nav).not.toHaveClass("overflow-y-auto");
    expect(scroller).not.toContainElement(within(nav).getByRole("button", { name: "Close this profile" }));
  });

  it("moves focus into the section when an On this page or Fit link is used", () => {
    renderSequim();
    // Left in place: the nav scrolls its own strip on a timer after the click.
    Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
    const nav = document.querySelector<HTMLElement>(".tc-reading-nav-mobile")!;
    const link = [...nav.querySelectorAll("a")].at(-1)!;
    fireEvent.click(link);
    expect(document.querySelector(link.getAttribute("href")!)).toContainElement(document.activeElement as HTMLElement);
    const fit = document.querySelector<HTMLAnchorElement>(".detail-drawer-header__actions a")!;
    fireEvent.click(fit);
    expect(document.querySelector(fit.getAttribute("href")!)).toContainElement(document.activeElement as HTMLElement);
  });

  it("keeps Close and Save in the bar that stays on screen", () => {
    const onClose = vi.fn();
    const onBookmarkToggle = vi.fn();
    render(
      <UnitProvider>
        <PlaceDetail place={PLACES_BY_ID["sequim-wa"]!} onClose={onClose} onBookmarkToggle={onBookmarkToggle} animateEntry={false} />
      </UnitProvider>,
    );
    const bar = within(document.querySelector<HTMLElement>(".tc-reading-nav-mobile")!);
    fireEvent.click(bar.getByRole("button", { name: /^Save Sequim/ }));
    expect(onBookmarkToggle).toHaveBeenCalledWith("sequim-wa");
    fireEvent.click(bar.getByRole("button", { name: "Close this profile" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows chill hours only where a figure exists", () => {
    const withHours = PLACES.find(p => p.climate.chillHours != null)!;
    const without = PLACES.find(p => p.climate.chillHours == null)!;
    for (const [place, shown] of [[withHours, true], [without, false]] as const) {
      render(<UnitProvider><PlaceDetail place={place} onClose={() => undefined} animateEntry={false} /></UnitProvider>);
      expect(/chill hours/i.test(document.body.textContent ?? "")).toBe(shown);
      cleanup();
    }
  });

  it("converts units in chapter titles and their jump links like the text below them", () => {
    const metricTitle = /\d\s?(?:km|m|mm|cm)\b|°C/;
    const place = PLACES_FULL.find(p => p.deepSections?.some(sec => metricTitle.test(sec.title)))!;
    expect(place).toBeTruthy();
    render(<UnitProvider><PlaceDetail place={place} onClose={() => undefined} animateEntry={false} /></UnitProvider>);
    const texts = [...document.querySelectorAll("[data-deep-chapter-title], .detail-dossier-jump, .detail-dossier-chapter-toggle")]
      .map(el => el.textContent ?? "");
    expect(texts.length).toBeGreaterThan(3);
    expect(texts.filter(text => metricTitle.test(text))).toEqual([]);
  });

  it("describes horizontally scrollable dossier navigation strips", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );

    const mobileReadingNav = document.querySelector(".tc-reading-nav-mobile");
    expect(mobileReadingNav).toHaveAccessibleDescription("Swipe or scroll sideways for more sections.");
    expect(screen.getByLabelText("Jump to a chapter of In depth")).toHaveAccessibleDescription(
      "Swipe or scroll sideways for more chapters.",
    );
  });

  it("opens the overview on fit and seasons, then the why, and folds the later history", () => {
    render(
      <UnitProvider>
        <PlaceDetail place={PLACES_BY_ID["bend-or"]!} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );
    const order = [...document.querySelectorAll("#pd-overview > *")].map(el => el.id || el.className.split(" ")[0]);
    const at = (name: string) => order.indexOf(name);
    expect(at("place-overview__fit")).toBeGreaterThan(at("place-overview__immersive"));
    expect(order.slice(at("pd-seasons"))).toEqual(["pd-seasons", "pd-why-different", "pd-history"]);

    const history = document.getElementById("pd-history")!;
    const rest = history.querySelector("details")!;
    expect(rest.open).toBe(false);
    expect(history.querySelectorAll(":scope > p")).toHaveLength(1);
    expect(rest.querySelectorAll("p").length).toBeGreaterThanOrEqual(1);
    for (const id of ["pd-why-different", "pd-history"]) {
      expect(document.querySelector(`.tc-reading-nav-desktop a[href="#${id}"]`), id).toBeInTheDocument();
    }
  });

  describe("folded sections", () => {
    const FOLDED = "details.place-score-details";
    const previewOf = (id: string) => document.querySelector(`#${id} .place-score-details__preview`)?.textContent;
    const evidenceOpen = () => document.querySelector("#pd-evidence > button")!.getAttribute("aria-expanded");
    const show = (id = "bend-or") => {
      render(
        <UnitProvider>
          <PlaceDetail place={PLACES_BY_ID[id]!} onClose={() => undefined} animateEntry={false} />
        </UnitProvider>,
      );
      return [...document.querySelectorAll<HTMLDetailsElement>(FOLDED)];
    };
    const closedChapters = () => document.querySelectorAll(".detail-dossier-chapter:not([data-open])").length;

    it("starts reference sections closed on a wide screen, each saying what it holds", () => {
      const folded = show();
      const ids = folded.map(d => d.id);
      for (const id of ["pd-similar", "pd-lived-signals", "pd-practical-read", "pd-climate-tourism", "pd-soil-grow", "pd-outlook", "pd-verdict"]) {
        expect(ids).toContain(id);
      }
      expect(folded.every(d => !d.open)).toBe(true);
      for (const d of folded) expect(d.querySelector("summary .place-score-details__preview")?.textContent, d.id).toMatch(/^\S.{5,}/);
      // The reads a first visit needs stay open.
      for (const id of ["pd-risk", "pd-seasonal-rhythm", "pd-best-months", "pd-who-fits"]) expect(document.getElementById(id)?.tagName, id).toBe("SECTION");
      expect(document.querySelectorAll(".detail-dossier-chapter[data-open]")).toHaveLength(1);
    });

    it("opens and closes every section and chapter from one button", async () => {
      const folded = show();
      expect(closedChapters()).toBeGreaterThan(0);
      fireEvent.click(screen.getAllByRole("button", { name: "Open all sections" })[0]!);
      expect(folded.every(d => d.open)).toBe(true);
      expect(closedChapters()).toBe(0);
      expect(document.querySelectorAll("[data-place-detail] details:not([open])")).toHaveLength(0);
      expect(evidenceOpen()).toBe("true");
      fireEvent.click((await screen.findAllByRole("button", { name: "Close all sections" }))[0]!);
      expect(evidenceOpen()).toBe("false");
      expect(folded.some(d => d.open)).toBe(false);
      expect(document.querySelectorAll(".detail-dossier-chapter[data-open]")).toHaveLength(0);
    });

    it("prints every section, then puts back the ones that were closed", () => {
      const folded = show();
      folded[0]!.open = true;
      const chapters = closedChapters();
      fireEvent(window, new Event("beforeprint"));
      expect(document.querySelectorAll("[data-place-detail] details:not([open])")).toHaveLength(0);
      expect(evidenceOpen()).toBe("true");
      expect(folded.every(d => d.open)).toBe(true);
      expect(closedChapters()).toBe(0);
      fireEvent(window, new Event("afterprint"));
      expect(folded.map(d => d.open)).toEqual(folded.map((_, i) => i === 0));
      expect(closedChapters()).toBe(chapters);
      expect(evidenceOpen()).toBe("false");
    });

    it("names the button after what is still folded, however it was opened", async () => {
      const folded = show();
      fireEvent.click(screen.getAllByRole("button", { name: "Open all sections" })[0]!);
      await screen.findAllByRole("button", { name: "Close all sections" });
      folded[2]!.open = false;
      await screen.findAllByRole("button", { name: "Open all sections" });
      folded[2]!.open = true;
      await screen.findAllByRole("button", { name: "Close all sections" });
      // The Evidence panel folds without a <details>.
      fireEvent.click(document.querySelector("#pd-evidence > button")!);
      fireEvent.click((await screen.findAllByRole("button", { name: "Open all sections" }))[0]!);
      expect(evidenceOpen()).toBe("true");
    });

    it("previews a home value only with its town, and not a county's or a loose one", () => {
      show("bend-or");
      expect(previewOf("pd-lived-signals")).toBe(`Median home $${PLACES_BY_ID["bend-or"]!.liveSignals!.medianHomeValueUsd!.toLocaleString("en-US")} in Bend`);
      // A whole county's figure, then a town's with a margin near its own size.
      for (const id of ["phantom-ranch-az", "stowe-vt"]) {
        cleanup();
        show(id);
        expect(previewOf("pd-lived-signals"), id).toMatch(/^Housing pressure \d+\/100, remoteness \d+\/100$/);
      }
    });

    it("keeps the nav on a section near the end after its link is followed", () => {
      show();
      fireEvent.click(document.querySelector<HTMLAnchorElement>('a[href="#pd-evidence"]')!);
      expect(document.querySelector("[data-place-detail]")).toHaveAttribute("data-jump-target", "pd-evidence");
      expect(document.querySelector('.tc-reading-nav-desktop a.tc-reading-nav-nested-link[href="#pd-evidence"]')).toHaveAttribute("aria-current", "location");
      fireEvent.wheel(document.querySelector("[data-place-detail]")!);
      expect(document.querySelector("[data-place-detail]")).not.toHaveAttribute("data-jump-target");
    });
  });

  it("surfaces the decision lens in the reading nav once its chapter is open", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );

    expect(document.querySelector("#pd-residency-brief")).toHaveTextContent("Living here");

    // Only the five chapter links show initially; nested section links
    // (like "Fit summary") stay collapsed until their chapter is active.
    expect(screen.queryAllByRole("link", { name: "Fit summary" })).toHaveLength(0);

    const chapterLinks = screen.getAllByRole("link", { name: "Live or Visit" });
    expect(chapterLinks.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(chapterLinks[0]);

    expect(screen.getAllByRole("link", { name: "Fit summary" })).toHaveLength(2);
    expect(document.querySelector(".tc-reading-nav-mobile a[href='#pd-residency-brief']")).toBeInTheDocument();
    expect(document.querySelector(".tc-reading-nav-desktop a[href='#pd-residency-brief']")).toBeInTheDocument();
  });

  it("scrolls dossier navigation inside the drawer", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );

    const drawer = document.querySelector<HTMLElement>("[data-place-detail]");
    const residency = document.querySelector<HTMLElement>("#pd-residency-brief");
    const desktopResidencyLink = document.querySelector<HTMLAnchorElement>(
      ".tc-reading-nav-desktop a[href='#pd-residency-brief']",
    );
    expect(drawer).toBeTruthy();
    expect(residency).toBeTruthy();
    expect(desktopResidencyLink).toBeTruthy();

    const scrollTo = vi.fn();
    drawer!.scrollTop = 100;
    Object.defineProperty(drawer, "scrollTo", { configurable: true, value: scrollTo });
    Object.defineProperty(drawer, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ top: 20, bottom: 720, left: 0, right: 900, width: 900, height: 700 }),
    });
    Object.defineProperty(residency, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ top: 350, bottom: 650, left: 0, right: 700, width: 700, height: 300 }),
    });

    fireEvent.click(desktopResidencyLink!);

    expect(scrollTo).toHaveBeenCalledWith({ top: 418, behavior: "auto" });
    expect(window.location.hash).toBe("");

    scrollTo.mockClear();
    fireEvent.click(screen.getByRole("link", { name: "Jump to the fit summary for Sequim" }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 418, behavior: "auto" });
  });

  it("keeps animated drawer entry in the viewport on first paint", () => {
    const place = PLACES_BY_ID["morelia-mx"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry />
      </UnitProvider>,
    );

    const drawer = document.querySelector("[data-place-detail]");
    expect(drawer).not.toHaveAttribute("data-motion-initial", expect.stringContaining("\"x\""));
    expect(drawer).not.toHaveAttribute("data-motion-animate", expect.stringContaining("\"x\""));
    expect(drawer).toHaveAttribute("data-motion-initial", expect.stringContaining("\"opacity\""));
  });

  it("moves deep-link focus to the shared field-dossier chapter", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();
    // An authored In depth chapter of Sequim's (its ids follow the corpus file).
    const chapterId = (profileAuthored as unknown as Record<string, { deepSections: { id: string }[] }>)["sequim-wa"]!.deepSections[1]!.id;
    window.history.replaceState(null, "", `/?p=sequim-wa#deep-${chapterId}`);
    const scrollTo = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: scrollTo,
    });

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );

    const target = document.getElementById(`deep-${chapterId}`);
    const heading = target?.querySelector("[data-deep-chapter-title]");
    expect(target).toHaveAttribute("aria-labelledby", heading?.id);
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(heading);
    expect(scrollTo).toHaveBeenCalled();
  });

  it("scrolls to a legacy pre-reorg #pd-* section hash on open", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();
    // "#pd-risk" is a stable anchor id that predates the five-chapter reorg
    // (it now lives inside the Risks & Future chapter).
    window.history.replaceState(null, "", "/?p=sequim-wa#pd-risk");
    const scrollTo = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: scrollTo,
    });

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );

    expect(document.getElementById("pd-risk")).toBeTruthy();
    expect(scrollTo).toHaveBeenCalled();
    // The hash itself is left untouched (unlike stale #deep-* hashes) since
    // the section it points to always exists once the drawer has rendered.
    expect(window.location.hash).toBe("#pd-risk");
  });

  it("opens a collapsed score section when the drawer loads on its #pd-* hash", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();
    window.history.replaceState(null, "", "/?p=sequim-wa#pd-signature");
    const scrollTo = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: scrollTo,
    });

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );

    const signature = document.getElementById("pd-signature");
    expect(signature?.tagName).toBe("DETAILS");
    expect(signature).toHaveAttribute("open");
    expect(scrollTo).toHaveBeenCalled();
    expect(window.location.hash).toBe("#pd-signature");
  });

  it("reflects compare membership on the Compare button via aria-pressed", () => {
    const place = PLACES_BY_ID["yuma-az"];
    expect(place).toBeTruthy();

    const { rerender } = render(
      <UnitProvider>
        <PlaceDetail
          place={place}
          onClose={() => undefined}
          onCompareToggle={() => undefined}
          inCompareIds={new Set()}
        />
      </UnitProvider>,
    );

    const addBtn = screen.getByRole("button", { name: `Add ${place.name} to compare` });
    expect(addBtn).toHaveAttribute("aria-pressed", "false");
    expect(addBtn).toHaveAttribute("title", `Add ${place.name} to compare`);

    rerender(
      <UnitProvider>
        <PlaceDetail
          place={place}
          onClose={() => undefined}
          onCompareToggle={() => undefined}
          inCompareIds={new Set([place.id])}
        />
      </UnitProvider>,
    );

    const removeBtn = screen.getByRole("button", { name: `Remove ${place.name} from compare` });
    expect(removeBtn).toHaveAttribute("aria-pressed", "true");
    expect(removeBtn).toHaveAttribute("title", `Remove ${place.name} from compare`);
    expect(removeBtn).toHaveClass("compare-toggle--active");
  });

  it("surfaces shortlist and compare actions inside the residency brief", () => {
    const place = PLACES_BY_ID["yuma-az"];
    expect(place).toBeTruthy();
    const onCompareToggle = vi.fn();
    const onBookmarkToggle = vi.fn();

    const { rerender } = render(
      <UnitProvider>
        <PlaceDetail
          place={place}
          onClose={() => undefined}
          onCompareToggle={onCompareToggle}
          inCompareIds={new Set()}
          bookmarked={false}
          onBookmarkToggle={onBookmarkToggle}
        />
      </UnitProvider>,
    );

    expect(screen.getByLabelText(`Actions for ${place.name}`)).toHaveTextContent("Next step");

    const pinBtn = screen.getByRole("button", { name: `Save ${place.name} to your saved places from the fit summary` });
    expect(pinBtn).toHaveAttribute("title", `Save ${place.name} to your saved places from the fit summary`);
    fireEvent.click(pinBtn);
    expect(onBookmarkToggle).toHaveBeenCalledWith(place.id);

    const compareBtn = screen.getByRole("button", { name: `Add ${place.name} to Compare from the fit summary` });
    expect(compareBtn).toHaveAttribute("aria-pressed", "false");
    expect(compareBtn).toHaveAttribute("title", `Add ${place.name} to Compare from the fit summary`);
    fireEvent.click(compareBtn);
    expect(onCompareToggle).toHaveBeenCalledWith(place.id);

    rerender(
      <UnitProvider>
        <PlaceDetail
          place={place}
          onClose={() => undefined}
          onCompareToggle={onCompareToggle}
          inCompareIds={new Set([place.id])}
          bookmarked={false}
          onBookmarkToggle={onBookmarkToggle}
        />
      </UnitProvider>,
    );
    const activeCompareBtn = screen.getByRole("button", { name: `Remove ${place.name} from Compare from the fit summary` });
    expect(activeCompareBtn).toHaveAttribute("title", `Remove ${place.name} from Compare from the fit summary`);
    expect(activeCompareBtn).toHaveClass("compare-toggle--active");
  });

  it("does not render residency actions when the dossier has no action callbacks", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    expect(screen.queryByLabelText(`Actions for ${place.name}`)).toBeNull();
  });
});

describe("PlaceDetail bioclimatic edge reads", () => {
  it("explains undefined growing-season indices without hiding annual reads", () => {
    const place = PLACES_BY_ID["iqaluit-nu"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    const edgeNote = screen.getByText("Not defined here").closest(".tc-accent-panel");
    expect(edgeNote).not.toBeNull();
    expect(edgeNote!).toHaveTextContent("Growing-season moisture (Selianinov coefficient) cannot be calculated here");
    expect(edgeNote!).toHaveTextContent("The other indices still apply");
    expect(screen.getByText("Seasonal swing (Conrad continentality index)")).toBeInTheDocument();
    expect(screen.getByText("Rain vs evaporation (UNEP aridity index)")).toBeInTheDocument();
  });
});

describe("PlaceDetail glossary driver chip a11y", () => {
  it("wires aria-expanded + aria-controls on driver chips that have a concept", () => {
    // Eureka is one of the entries that always has drivers with concepts (e.g.
    // marine layer, rain shadow). We only need a place with at least one
    // driver that maps into DRIVER_CONCEPT_MAP.
    const place = PLACES_BY_ID["eureka-ca"] ?? PLACES_BY_ID["yuma-az"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    // All driver chips have data-tone="ochre" — they live in the "Why this
    // climate is different here" section and are the only ochre chips inside
    // the dossier body. The ones with concepts must expose aria-expanded.
    const chips = Array.from(document.querySelectorAll<HTMLButtonElement>(
      'button.chip-btn[data-tone="ochre"]',
    ));
    expect(chips.length).toBeGreaterThan(0);

    const chipsWithConcept = chips.filter(c => c.hasAttribute("aria-expanded"));
    expect(chipsWithConcept.length).toBeGreaterThan(0);
    for (const chip of chipsWithConcept) {
      expect(chip.getAttribute("aria-expanded")).toBe("false");
      expect(chip).toHaveAttribute("aria-label", expect.stringMatching(/^Explain .+/));
      expect(chip).toHaveAttribute("title", chip.getAttribute("aria-label"));
    }
  });

  it("renders the glossary reveal close control with its touch-target class", () => {
    const place = PLACES_BY_ID["eureka-ca"] ?? PLACES_BY_ID["yuma-az"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    const chip = Array.from(document.querySelectorAll<HTMLButtonElement>(
      'button.tc-driver-chip[data-tone="ochre"][aria-expanded]',
    ))[0];
    expect(chip).toBeTruthy();

    fireEvent.click(chip!);

    expect(chip!).toHaveAttribute("aria-expanded", "true");
    const closeGlossary = screen.getByRole("button", { name: "Close explanation" });
    expect(closeGlossary).toHaveClass("tc-driver-glossary-close");
    expect(closeGlossary).toHaveAttribute("title", "Close explanation");
  });

  it("closes only the driver glossary on Escape and returns focus to the chip", () => {
    vi.useFakeTimers();
    const place = PLACES_BY_ID["eureka-ca"] ?? PLACES_BY_ID["yuma-az"];
    expect(place).toBeTruthy();
    const onClose = vi.fn();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={onClose} />
      </UnitProvider>,
    );
    vi.runOnlyPendingTimers();

    const chip = Array.from(document.querySelectorAll<HTMLButtonElement>(
      'button.tc-driver-chip[data-tone="ochre"][aria-expanded]',
    ))[0];
    expect(chip).toBeTruthy();

    fireEvent.click(chip!);
    expect(chip!).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Close explanation" })).toBeInTheDocument();

    expect(fireEvent.keyDown(chip!, { key: "Escape" })).toBe(false);
    vi.runOnlyPendingTimers();

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: `${place!.name} climate profile` })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close explanation" })).not.toBeInTheDocument();
    expect(chip!).toHaveAttribute("aria-expanded", "false");
    expect(chip!).toHaveFocus();
  });

  it("wires header bookmark and compare toggles", () => {
    const place = PLACES_BY_ID["sequim-wa"]!;
    const onBookmarkToggle = vi.fn();
    const onCompareToggle = vi.fn();

    render(
      <UnitProvider>
        <PlaceDetail
          place={place}
          onClose={() => undefined}
          bookmarked={false}
          onBookmarkToggle={onBookmarkToggle}
          onCompareToggle={onCompareToggle}
          inCompareIds={new Set()}
          animateEntry={false}
        />
      </UnitProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: `Save ${place.name} to your saved places` }));
    expect(onBookmarkToggle).toHaveBeenCalledWith(place.id);

    fireEvent.click(screen.getByRole("button", { name: `Add ${place.name} to compare` }));
    expect(onCompareToggle).toHaveBeenCalledWith(place.id);
  });
});

describe("PlaceDetail scenario honesty banner", () => {
  it("shows a present-day normals note when scn≠now", () => {
    const place = PLACES_BY_ID["boulder-co"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} scenario="ssp585" />
      </UnitProvider>,
    );

    expect(screen.getByRole("note")).toHaveTextContent("SSP5-8.5");
    expect(screen.getByRole("note")).toHaveTextContent(/always shows recent averages/i);
  });

  it("hides the banner when scenario is present-day", () => {
    const place = PLACES_BY_ID["boulder-co"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} scenario="now" />
      </UnitProvider>,
    );

    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
});

describe("PlaceDetail home-base anchor", () => {
  it("renders the vs-home section and an active header toggle when a home base is set", () => {
    const place = PLACES_BY_ID["boulder-co"];
    const home = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();
    expect(home).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail
          place={place}
          onClose={() => undefined}
          homePlace={home}
          onHomeBaseToggle={() => undefined}
        />
      </UnitProvider>,
    );

    expect(
      screen.getByRole("heading", { name: `Versus your home base · ${home.name}` }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Compared with Sequim/)).toBeInTheDocument();

    const toggle = screen.getByRole("button", { name: `Set ${place.name} as your home base, to compare other places against it` });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveAttribute("title", `Set ${place.name} as your home base, to compare other places against it`);
  });

  it("flips into the baseline explainer when the open dossier IS the home base", () => {
    const home = PLACES_BY_ID["sequim-wa"];
    const onHomeBaseToggle = vi.fn();

    render(
      <UnitProvider>
        <PlaceDetail
          place={home}
          onClose={() => undefined}
          homePlace={home}
          onHomeBaseToggle={onHomeBaseToggle}
        />
      </UnitProvider>,
    );

    expect(screen.getByRole("heading", { name: "Your home base" })).toBeInTheDocument();
    const clearButtons = screen.getAllByRole("button", { name: `Clear ${home.name} as your home base` });
    const headerToggle = clearButtons.find(button => button.getAttribute("aria-pressed") === "true");
    expect(headerToggle).toHaveAttribute("aria-pressed", "true");

    const sectionClear = clearButtons.find(button => button.textContent?.includes("Clear home base"));
    expect(sectionClear).toHaveClass("tc-home-base-clear");
    expect(sectionClear).toHaveAttribute("title", `Clear ${home.name} as your home base`);

    fireEvent.click(sectionClear!);
    expect(onHomeBaseToggle).toHaveBeenCalledWith(home.id);
  });

  it("renders a vs-home placeholder when no home base is set", () => {
    const place = PLACES_BY_ID["black-mountain-nc"];

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} onHomeBaseToggle={() => undefined} />
      </UnitProvider>,
    );

    expect(screen.getByRole("heading", { name: "Versus your home base" })).toBeInTheDocument();
    // The duplicate "first-session journey" bridge is gone; the section owns the call to action.
    expect(screen.queryByRole("complementary", { name: "First-session climate journey" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Climate twins" })).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: `Set ${place.name} as your home base, to compare other places against it` }).length,
    ).toBeGreaterThanOrEqual(1);
    const sectionAction = screen
      .getAllByRole("button", { name: `Set ${place.name} as your home base, to compare other places against it` })
      .find(button => button.closest("#pd-vs-home"));
    expect(sectionAction).toHaveClass("min-w-0", "max-w-full", "whitespace-normal");
    expect(sectionAction).not.toHaveClass("shrink-0");
  });

  it("orders mechanism, versus home, and twins before the residency brief", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} onHomeBaseToggle={() => undefined} />
      </UnitProvider>,
    );

    const why = screen.getByRole("heading", { name: "What shapes the climate here" });
    const dossier = screen.getByRole("heading", { name: "In depth" });
    const vsHome = screen.getByRole("heading", { name: "Versus your home base" });
    const twins = screen.getByRole("heading", { name: "Climate twins" });
    const residency = document.getElementById("pd-residency-brief");
    expect(residency).not.toBeNull();
    expect(why.compareDocumentPosition(dossier) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dossier.compareDocumentPosition(vsHome) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(vsHome.compareDocumentPosition(twins) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(twins.compareDocumentPosition(residency!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("PlaceDetail archetype field guide", () => {
  it("surfaces the primary archetype guide for discovery readers", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );

    const guide = document.getElementById("place-archetype-guide");
    expect(guide).toBeTruthy();
    expect(guide).toHaveAttribute("id", "place-archetype-guide");
    expect(guide).toHaveAttribute("hidden");
    expect(guide).toHaveTextContent(/Rain-Shadow Sanctuary/i);
    expect(guide).toHaveTextContent(/field guide/i);
    expect(guide.textContent?.length ?? 0).toBeGreaterThan(40);

    const primaryChip = screen.getByRole("button", { name: /Rain-Shadow Sanctuary:/i });
    expect(primaryChip).toHaveAttribute("aria-expanded", "false");
    expect(primaryChip).toHaveAttribute("aria-controls", "place-archetype-guide");
    fireEvent.click(primaryChip);
    expect(guide).not.toHaveAttribute("hidden");
    expect(primaryChip).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(primaryChip);
    expect(guide).toHaveAttribute("hidden");
    expect(primaryChip).toHaveAttribute("aria-expanded", "false");
  });

  it("localizes eternal-spring field-guide metres and Celsius in Fahrenheit mode", () => {
    const place = PLACES_BY_ID["valle-de-bravo-mx"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} animateEntry={false} />
      </UnitProvider>,
    );

    const primaryChip = screen.getByRole("button", { name: /Eternal-Spring Highland:/i });
    fireEvent.click(primaryChip);

    const guide = screen.getByRole("region", { name: /Eternal-Spring Highland climates/i });
    // Source reads "between about 1200 and 2700 m" and "roughly 19–30°C".
    expect(guide).toHaveTextContent(/3,900 and 8,900 ft/);
    expect(guide).toHaveTextContent(/66–86°F/);
    expect(guide).toHaveTextContent(/90–91°F/);
    expect(guide).not.toHaveTextContent(/°C/);
    expect(guide).not.toHaveTextContent(/\b1200 and 2700 m\b/);
  });
});

describe("PlaceDetail evidence hierarchy", () => {
  it("exposes a compact Evidence disclosure and screening labels on score sections", () => {
    const place = PLACES_BY_ID["sequim-wa"];
    expect(place).toBeTruthy();

    render(
      <UnitProvider>
        <PlaceDetail place={place} onClose={() => undefined} />
      </UnitProvider>,
    );

    const evidence = screen.getByRole("region", { name: "Evidence and how to read this profile" });
    expect(evidence).toBeInTheDocument();
    expect(evidence).toHaveTextContent(/How to read this profile/);
    expect(evidence).toHaveTextContent(/editorial/i);

    // The chapter intro promises the data export, so it shows before the panel is opened.
    expect(within(evidence).getByRole("button", { name: /Download this profile's data/ })).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: /How to read this profile/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(evidence).toHaveTextContent(/Confidence vs completeness/);
    expect(evidence).toHaveTextContent(/Sources by type/);
    // A citation dated on the reader's calendar, not the UTC one (a day ahead on a US evening).
    const year = vi.spyOn(Date.prototype, "getFullYear").mockReturnValue(2031);
    const month = vi.spyOn(Date.prototype, "getMonth").mockReturnValue(0);
    const day = vi.spyOn(Date.prototype, "getDate").mockReturnValue(5);
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    [year, month, day].forEach(spy => spy.mockRestore());
    const cite = within(evidence).getByText(/^Terraclima, “Sequim/);
    expect(cite).toHaveTextContent(/doi\.org\/10\.3334\/ORNLDAAC\/2129 \((?:station-checked|checked, with caveats)\)/);
    expect(cite).toHaveTextContent(/\?p=sequim-wa, accessed 2031-01-05\.$/);

    expect(screen.getAllByText("Editorial score").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Derived").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Regional projection").length).toBeGreaterThanOrEqual(1);
  });
});
