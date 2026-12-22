import { describe, expect, it, vi } from "vitest";
import { PLACES } from "../../data/places";
import * as placeSearch from "../place-search";
import { applyFilters, createEmptyFilterState, type FilterState } from "../scoring";
import { buildExplorerRecoveryActions, findBestSingleRemoval } from "../explorer-recovery";

describe("buildExplorerRecoveryActions", () => {
  it("prioritizes clearing search when search is the only screen", () => {
    const onClearSearch = vi.fn();
    const onClearAll = vi.fn();
    const filters = { ...createEmptyFilterState(), search: "fog" };
    const actions = buildExplorerRecoveryActions({
      filters,
      searchTerm: "fog",
      onClearSearch,
      onRelaxLiveFinder: vi.fn(),
      onClearGeography: vi.fn(),
      onClearAll,
    });
    expect(actions[0]?.key).toBe("search");
    expect(actions[0]?.primary).toBe(true);
    actions[0]?.onClick();
    expect(onClearSearch).toHaveBeenCalledOnce();
  });

  it("always offers a full Explorer reset", () => {
    const actions = buildExplorerRecoveryActions({
      filters: createEmptyFilterState(),
      searchTerm: "",
      onClearSearch: vi.fn(),
      onRelaxLiveFinder: vi.fn(),
      onClearGeography: vi.fn(),
      onClearAll: vi.fn(),
    });
    expect(actions.some(a => a.key === "all" && a.primary)).toBe(true);
  });
});

describe("findBestSingleRemoval", () => {
  const nope = { onClearSearch: vi.fn(), onRelaxLiveFinder: vi.fn(), onClearGeography: vi.fn(), onClearAll: vi.fn() };

  it("names the one filter whose removal brings back the most places", () => {
    const filters: FilterState = {
      ...createEmptyFilterState(),
      countries: new Set(["USA"]),
      maxFireRisk: "moderate",
      minHardinessZone: 8,
      maxRemoteness: -1,
    };
    expect(applyFilters(PLACES, filters)).toHaveLength(0);
    const best = findBestSingleRemoval(PLACES, filters)!;
    const restored = applyFilters(PLACES, best.remove(filters));
    expect(best.name).toBe("Max remoteness");
    expect(restored).toHaveLength(best.count);
    expect(best.remove(filters).countries).toEqual(new Set(["USA"]));

    const onRemoveOne = vi.fn();
    const actions = buildExplorerRecoveryActions({ ...nope, filters, searchTerm: "", bestRemoval: best, onRemoveOne });
    expect(actions[0]!.label).toBe(`Remove Max remoteness (brings back ${best.count})`);
    expect(actions.filter(a => a.primary)).toHaveLength(1);
    expect(actions[0]!.primary).toBe(true);
    actions[0]!.onClick();
    expect(onRemoveOne).toHaveBeenCalledWith(best.remove);
  });

  it("can drop a single must-have chip or the country", () => {
    const base = createEmptyFilterState();
    const chips: FilterState = { ...base, fitPresets: new Set(["snow-country"]), search: "key west" };
    expect(findBestSingleRemoval(PLACES, chips)?.name).toBe("Snow country");
    const country: FilterState = { ...base, countries: new Set(["Canada"]), search: "key west" };
    expect(findBestSingleRemoval(PLACES, country)?.name).toBe("the country filter");
  });

  it("offers nothing when no single removal helps, and does not repeat the group action", () => {
    const base = createEmptyFilterState();
    expect(findBestSingleRemoval(PLACES, { ...base, maxRemoteness: -1, maxHousingPressure: -1 })).toBeNull();
    const only: FilterState = { ...base, maxRemoteness: -1 };
    const actions = buildExplorerRecoveryActions({
      ...nope, filters: only, searchTerm: "", bestRemoval: findBestSingleRemoval(PLACES, only), onRemoveOne: vi.fn(),
    });
    expect(actions.map(a => a.key)).toEqual(["one", "all"]);
  });

  it("does not offer the same removal twice when two countries are picked", () => {
    const filters: FilterState = { ...createEmptyFilterState(), countries: new Set(["USA", "Canada"]), search: "oaxaca" };
    const best = findBestSingleRemoval(PLACES, filters);
    expect(best?.name).toBe("the country filter");
    const actions = buildExplorerRecoveryActions({
      ...nope, filters, searchTerm: "oaxaca", bestRemoval: best, onRemoveOne: vi.fn(),
    });
    expect(actions.map(a => a.key)).toEqual(["one", "search", "all"]);
  });

  it("searches the atlas once, however many filters are set", () => {
    const spy = vi.spyOn(placeSearch, "searchPlaces");
    findBestSingleRemoval(PLACES, {
      ...createEmptyFilterState(), search: "key west", countries: new Set(["Canada"]), maxFireRisk: "low", minHardinessZone: 9,
    });
    expect(spy.mock.calls.filter(([, query]) => query)).toHaveLength(1);
    spy.mockRestore();
  });
});
