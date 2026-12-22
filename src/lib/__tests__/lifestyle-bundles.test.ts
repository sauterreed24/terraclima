import { describe, expect, it } from "vitest";
import {
  applyLifestyleBundle,
  countLiveFinderConstraintSignals,
  isBundleActive,
  LIFESTYLE_BUNDLES,
  lifestyleBundleById,
} from "../lifestyle-bundles";
import { PLACES } from "../../data/places";
import { applyFilters, createEmptyFilterState, type FilterState } from "../scoring";

function applyBundle(id: string, previous: FilterState): FilterState {
  const bundle = lifestyleBundleById(id);
  if (!bundle) throw new Error(`Missing bundle ${id}`);
  let next = previous;
  applyLifestyleBundle(bundle, () => {}, updater => {
    next = typeof updater === "function" ? updater(previous) : updater;
  });
  return next;
}

describe("lifestyle-bundles geography scope", () => {
  it("keeps the country and climate type the reader chose when a goal sets none", () => {
    const previous = createEmptyFilterState();
    previous.countries = new Set(["USA"]);
    previous.archetypes = new Set(["sky-island-refuge"]);

    const next = applyBundle("cool-summer-refuge", previous);

    expect(next.countries).toEqual(new Set(["USA"]));
    expect(next.archetypes).toEqual(new Set(["sky-island-refuge"]));
    expect(next.fitPresets).toEqual(new Set(["cool-summers"]));
    expect(next.maxSummerHighC).toBe(26);
    expect(isBundleActive(lifestyleBundleById("cool-summer-refuge")!, "coolest-summers", next)).toBe(true);
  });

  it("drops a scope that an earlier goal set, but not a country the reader changed since", () => {
    const scoped = applyBundle("mexico-southwest", createEmptyFilterState());
    const next = applyBundle("cool-summer-refuge", scoped);
    expect(next.countries).toEqual(new Set());
    expect(next.archetypes).toEqual(new Set());

    const narrowed = applyBundle("cool-summer-refuge", { ...scoped, countries: new Set(["Mexico"]) });
    expect(narrowed.countries).toEqual(new Set(["Mexico"]));
    expect(narrowed.archetypes).toEqual(new Set());
  });

  it("Mexico / Southwest matches a real choice of places, and its older links keep the goal's name", () => {
    const bundle = lifestyleBundleById("mexico-southwest")!;
    const scoped = applyBundle("mexico-southwest", createEmptyFilterState());
    expect(applyFilters(PLACES, scoped).length).toBeGreaterThanOrEqual(5);
    expect(isBundleActive(bundle, bundle.ranking, { ...scoped, maxSummerHighC: 26 })).toBe(true);
    expect(isBundleActive(bundle, bundle.ranking, { ...scoped, maxSummerHighC: 30 })).toBe(false);
  });

  it("still needs the exact scope for a goal that sets one", () => {
    const bundle = lifestyleBundleById("mexico-southwest")!;
    const scoped = applyBundle("mexico-southwest", createEmptyFilterState());
    expect(isBundleActive(bundle, bundle.ranking, scoped)).toBe(true);
    expect(isBundleActive(bundle, bundle.ranking, { ...scoped, countries: new Set(["USA"]) })).toBe(false);
  });
});

describe("lifestyle-bundles limits", () => {
  it("replaces every limit, including smoke, zone, housing and remoteness", () => {
    const previous: FilterState = {
      ...createEmptyFilterState(),
      maxSmokeRisk: "low",
      minHardinessZone: 9,
      maxHousingPressure: 35,
      maxRemoteness: 35,
    };
    const next = applyBundle("dry-air", previous);
    expect(countLiveFinderConstraintSignals(next)).toBe(1);
    expect(isBundleActive(lifestyleBundleById("dry-air")!, "driest-air", { ...next, maxRemoteness: 60 })).toBe(false);
  });

  it("does not promise mild winters without a winter filter", () => {
    for (const bundle of LIFESTYLE_BUNDLES) {
      if (!/mild winters/i.test(bundle.description)) continue;
      expect(bundle.minWinterLowC != null || bundle.presets.includes("mild-winters"), bundle.id).toBe(true);
    }
  });

  it("returns a usable number of places for every goal without a scope", () => {
    for (const bundle of LIFESTYLE_BUNDLES.filter(b => !b.archetypes)) {
      expect(applyFilters(PLACES, applyBundle(bundle.id, createEmptyFilterState())).length, bundle.id).toBeGreaterThanOrEqual(25);
    }
  });
});
