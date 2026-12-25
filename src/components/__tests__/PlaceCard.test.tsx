// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ARCHETYPE_BY_ID } from "../../data/archetypes";
import { readFileSync } from "node:fs";
import { PLACES, PLACES_BY_ID } from "../../data/places";
import { assessLiveFit } from "../../lib/live-fit";
import { rankPlaces } from "../../lib/scoring";
import { UnitProvider, localizeProse } from "../../lib/units";
import { PlaceCard, getReferenceMonth } from "../PlaceCard";

afterEach(() => cleanup());

function renderPlaceCard({
  onPreloadPlaceDetail,
  onPreloadCompare,
}: {
  onPreloadPlaceDetail?: () => void;
  onPreloadCompare?: () => void;
} = {}) {
  const place = PLACES[0]!;
  const result = render(
    <UnitProvider>
      <PlaceCard
        place={place}
        onOpenPlace={() => undefined}
        onCompareToggle={() => undefined}
        onPreloadPlaceDetail={onPreloadPlaceDetail}
        onPreloadCompare={onPreloadCompare}
      />
    </UnitProvider>,
  );
  return { ...result, place };
}

describe("PlaceCard overlay warmup", () => {
  it("surfaces the computed bioclimatic card signature", () => {
    const { container } = renderPlaceCard();
    const bioclim = container.querySelector(".place-card__bioclim-chip")!;

    expect(bioclim.textContent).toMatch(/seasonal swing$/);
    expect(bioclim.textContent).not.toMatch(/oceanic|continental|mediterranean/i);
  });

  it("surfaces ranking evidence near the top of the card and describes the open target", () => {
    const note = "Ranking note: summer afternoons stay unusually restrained for this lens.";
    const place = PLACES[0]!;
    const { container } = render(
      <UnitProvider>
        <PlaceCard
          place={place}
          note={note}
          rank={1}
          rankingLabel="Coolest summers"
          rankingScore={92}
          rankingProfile="coolest-summers"
          onOpenPlace={() => undefined}
        />
      </UnitProvider>,
    );

    const evidence = screen.getByLabelText("Why this place ranks here");
    expect(evidence).toHaveTextContent("Why this rank");
    expect(evidence).toHaveTextContent(note);
    expect(evidence).not.toHaveTextContent("Check first");
    expect(screen.queryByText("Livability")).not.toBeInTheDocument();
    expect(screen.queryByText("Live-here fit")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(`${place.name} place feel`)).not.toBeInTheDocument();

    const openTarget = container.querySelector<HTMLButtonElement>(".place-card__open-target");
    expect(openTarget).not.toBeNull();
    expect(openTarget).toHaveAccessibleName(`Open ${place.name} place profile`);
    expect(openTarget).toHaveAttribute("title", openTarget!.getAttribute("aria-label"));
    expect(openTarget!.getAttribute("aria-describedby")).toContain(evidence.id);
    expect(container.querySelectorAll(".place-card__ranking-evidence")).toHaveLength(1);
  });

  it("surfaces screening scores for fit-oriented rankings", () => {
    const place = PLACES[0]!;
    render(
      <UnitProvider>
        <PlaceCard
          place={place}
          note="Fit note"
          rankingProfile="live-fit"
          onOpenPlace={() => undefined}
        />
      </UnitProvider>,
    );

    // One living score per card: Livability moved to the profile breakdown.
    expect(screen.queryByText("Livability")).not.toBeInTheDocument();
    expect(screen.getByText("Live-here fit")).toBeInTheDocument();
    expect(screen.getByLabelText(`${place.name} place feel`)).toBeInTheDocument();
    expect(screen.getByLabelText("Why this place ranks here")).toHaveTextContent("Check first");
  });

  it("says each fact once: no repeat of the climate type, and no month chip beside the month's own ranking note", () => {
    const place = PLACES.find(p => p.archetypes.length > 1)!;
    const show = (rankingProfile: "most-unique" | "best-this-month") => render(
      <UnitProvider>
        <PlaceCard place={place} note="Dec: 60°F day" rankingProfile={rankingProfile} referenceMonth={11} onOpenPlace={() => undefined} />
      </UnitProvider>,
    );
    const first = show("most-unique");
    const label = ARCHETYPE_BY_ID[place.archetypes[0]!]!.label;
    expect(screen.getAllByText(label)).toHaveLength(1);
    expect(screen.getByText(ARCHETYPE_BY_ID[place.archetypes[1]!]!.label)).toBeInTheDocument();
    expect(first.container.querySelector(".place-card__this-month")).not.toBeNull();
    first.unmount();
    expect(show("best-this-month").container.querySelector(".place-card__this-month")).toBeNull();
  });

  it("gives the fit reason once when the list is ranked by fit", () => {
    const { place, note } = rankPlaces("live-fit").map(r => ({ place: r.place, note: r.note }))[0]!;
    const { container } = render(
      <UnitProvider>
        <PlaceCard place={place} note={note} rankingProfile="live-fit" onOpenPlace={() => undefined} />
      </UnitProvider>,
    );
    const reason = note.split(" · ")[1]!.slice(0, 30);
    expect(container.textContent!.split(reason)).toHaveLength(2);
  });

  it("shows a long fit caution in full, once", () => {
    const place = PLACES_BY_ID["san-cristobal-mx"]!;
    const { container } = render(
      <UnitProvider>
        <PlaceCard place={place} note="Fit note" rankingProfile="live-fit" onOpenPlace={() => undefined} />
      </UnitProvider>,
    );
    const caution = localizeProse(assessLiveFit(place).cautions[0]!, "F", "imperial");
    expect(caution.length).toBeGreaterThan(80);
    expect(container.textContent!.split(caution)).toHaveLength(2);
    expect(readFileSync("src/styles.css", "utf8")).not.toMatch(/ranking-evidence p \+ p\s*\{[^}]*line-clamp/);
  });

  it("gives the uniqueness score once: frost-free days take its seat when the list is ranked by it", () => {
    const place = PLACES_BY_ID["sequim-wa"]!;
    const show = (rankingProfile: "most-unique" | "coolest-summers", rankingLabel: string) => render(
      <UnitProvider>
        <PlaceCard place={place} rank={1} rankingLabel={rankingLabel} rankingScore={96} rankingProfile={rankingProfile} onOpenPlace={() => undefined} />
      </UnitProvider>,
    );
    show("most-unique", "Most unique");
    expect(screen.getByLabelText("Rank 1 by Most unique; score 96 out of 100.")).toHaveTextContent("96/100");
    expect(screen.queryByText("Uniqueness")).not.toBeInTheDocument();
    expect(screen.getByText("Frost-free days").parentElement).toHaveTextContent(String(place.climate.frostFreeDays));
    expect(screen.queryByText("frost-free days")).not.toBeInTheDocument();
    cleanup();
    show("coolest-summers", "Coolest summers");
    expect(screen.getByText("Uniqueness")).toBeInTheDocument();
    expect(screen.getByText("frost-free days")).toBeInTheDocument();
  });

  it("never clips the place name", () => {
    const { place } = renderPlaceCard();
    expect(screen.getByRole("heading", { level: 3, name: place.name }).className).not.toMatch(/line-clamp|truncate/);
  });

  it("preloads the place detail chunk on hover, focus, and tap intent", () => {
    const onPreloadPlaceDetail = vi.fn();
    const onPreloadCompare = vi.fn();
    const { container } = renderPlaceCard({ onPreloadPlaceDetail, onPreloadCompare });
    const openTarget = container.querySelector<HTMLButtonElement>(".place-card__open-target");

    expect(openTarget).not.toBeNull();
    fireEvent.pointerEnter(openTarget!);
    fireEvent.focus(openTarget!);
    fireEvent.pointerDown(openTarget!);

    expect(onPreloadPlaceDetail).toHaveBeenCalledTimes(3);
    expect(onPreloadCompare).not.toHaveBeenCalled();
  });

  it("passes the open target as the close-focus return trigger", () => {
    const onOpenPlace = vi.fn();
    const place = PLACES[0]!;
    const { container } = render(
      <UnitProvider>
        <PlaceCard place={place} onOpenPlace={onOpenPlace} />
      </UnitProvider>,
    );
    const openTarget = container.querySelector<HTMLButtonElement>(".place-card__open-target");

    expect(openTarget).not.toBeNull();
    fireEvent.click(openTarget!);

    expect(onOpenPlace).toHaveBeenCalledWith(place.id, { trigger: openTarget });
  });

  it("highlights the reference month on the climate bar", () => {
    const place = PLACES[0]!;
    const month = 4;
    const { container } = render(
      <UnitProvider>
        <PlaceCard place={place} referenceMonth={month} onOpenPlace={() => undefined} />
      </UnitProvider>,
    );
    const segments = container.querySelectorAll(".place-card__climate-bar__segment");
    expect(segments[month]?.classList.contains("place-card__climate-bar__segment--now")).toBe(true);
    expect(screen.getByText(/^May$/)).toBeInTheDocument();
  });

  it("getReferenceMonth returns 0–11", () => {
    expect(getReferenceMonth(new Date(2026, 4, 15))).toBe(4);
  });

  it("keeps the bookmark control outside the card open button (no nested buttons)", () => {
    const onBookmarkToggle = vi.fn();
    const { container } = render(
      <UnitProvider>
        <PlaceCard
          place={PLACES[0]!}
          onOpenPlace={() => undefined}
          onBookmarkToggle={onBookmarkToggle}
        />
      </UnitProvider>,
    );
    const openTarget = container.querySelector(".place-card__open-target");
    const bookmark = container.querySelector(".place-card__bookmark-btn");
    expect(openTarget).not.toBeNull();
    expect(bookmark).not.toBeNull();
    expect(openTarget!.contains(bookmark)).toBe(false);
  });

  it("preloads the compare chunk from compare-button intent without opening the profile", () => {
    const onPreloadPlaceDetail = vi.fn();
    const onPreloadCompare = vi.fn();
    const { place } = renderPlaceCard({ onPreloadPlaceDetail, onPreloadCompare });
    const compareButton = screen.getByRole("button", { name: `Add ${place.name} to comparison` });
    expect(compareButton).toHaveAttribute("title", `Add ${place.name} to comparison`);

    fireEvent.pointerEnter(compareButton);
    fireEvent.focus(compareButton);
    fireEvent.pointerDown(compareButton);

    expect(onPreloadCompare).toHaveBeenCalledTimes(3);
    expect(onPreloadPlaceDetail).not.toHaveBeenCalled();
  });

  it("uses the readable active compare class when already selected", () => {
    const place = PLACES[0]!;
    render(
      <UnitProvider>
        <PlaceCard
          place={place}
          inCompare
          onOpenPlace={() => undefined}
          onCompareToggle={() => undefined}
        />
      </UnitProvider>,
    );

    const compareButton = screen.getByRole("button", { name: `Remove ${place.name} from comparison` });
    expect(compareButton).toHaveAttribute("aria-pressed", "true");
    expect(compareButton).toHaveAttribute("title", `Remove ${place.name} from comparison`);
    expect(compareButton).toHaveClass("compare-toggle--active");
  });
});

describe("PlaceCard home-base delta strip", () => {
  it("shows compact climate-delta chips against the home base", () => {
    const home = PLACES.find(p => p.id === "sequim-wa")!;
    const place = PLACES.find(p => p.id === "tucson-az") ?? PLACES.find(p => p.id !== home.id)!;
    render(
      <UnitProvider>
        <PlaceCard place={place} homePlace={home} onOpenPlace={() => undefined} />
      </UnitProvider>,
    );

    const strip = screen.getByLabelText(`Climate versus your home base, ${home.name}`);
    expect(strip).toHaveTextContent(`vs ${home.name}`);
    expect(strip.querySelectorAll(".chip").length).toBeGreaterThan(0);
  });

  it("marks the home base's own card as the baseline", () => {
    const home = PLACES.find(p => p.id === "sequim-wa")!;
    render(
      <UnitProvider>
        <PlaceCard place={home} homePlace={home} onOpenPlace={() => undefined} />
      </UnitProvider>,
    );

    const strip = screen.getByLabelText(`${home.name} is your home base`);
    expect(strip).toHaveTextContent("your home base");
  });

  it("renders no delta strip without a home base", () => {
    renderPlaceCard();
    expect(screen.queryByText(/vs /)).not.toBeInTheDocument();
    expect(document.querySelector(".place-card__home-delta")).toBeNull();
  });
});
