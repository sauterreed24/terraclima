import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Each test starts as the app does: atlas data only, no profile file downloaded (never import places.full here).
beforeEach(() => vi.resetModules());
afterEach(() => vi.doUnmock("../../data/profile-extras/generated/usa-1.json"));

const top = (r: { rankByPlace: Map<{ id: string }, number> }) => [...r.rankByPlace].sort((a, b) => a[1] - b[1]).map(([p]) => p.id);

describe("first load, before any profile file", () => {
  it("finds places by name, locality and short summary, and adds the long texts when a group arrives", async () => {
    const { PLACES, PLACES_BY_ID, deferredSearchProseVersion, getPlaceSearchFields, normalizeSearchText } = await import("../../data/places");
    const { searchPlaces } = await import("../place-search");
    const registry = await import("../../data/profile-extras/registry");
    for (const p of PLACES) {
      expect(top(searchPlaces(PLACES, p.name)), p.id).toContain(p.id);
      expect(getPlaceSearchFields(p).headline, p.id).toBe(normalizeSearchText(p.summaryShort));
      expect(JSON.stringify(getPlaceSearchFields(p)), p.id).not.toMatch(/\bundefined\b/);
    }
    expect(top(searchPlaces(PLACES, "sequim"))[0]).toBe("sequim-wa");
    expect(top(searchPlaces(PLACES, "washington"))).toContain("sequim-wa");

    const sequim = PLACES_BY_ID["sequim-wa"]!;
    const before = deferredSearchProseVersion();
    await expect(registry.loadProfileExtras(sequim)).resolves.toBe(true);
    expect(deferredSearchProseVersion()).toBeGreaterThan(before);
    const why = registry.withProfileExtras(sequim).whyDistinct!;
    const phrase = why.split(/\s+/).slice(0, 5).join(" ");
    expect(getPlaceSearchFields(sequim).headline).toContain(normalizeSearchText(why));
    expect(top(searchPlaces(PLACES, `"${phrase}"`))).toContain("sequim-wa");
  });

  it("a profile whose file failed to download reads whole, without the missing texts", async () => {
    vi.doMock("../../data/profile-extras/generated/usa-1.json", () => { throw new Error("offline"); });
    const { PLACES, PLACES_BY_ID } = await import("../../data/places");
    const registry = await import("../../data/profile-extras/registry");
    await expect(registry.loadProfileExtras(PLACES_BY_ID["sequim-wa"]!)).resolves.toBe(false);
    const { composePlaceExperience } = await import("../place-overview");
    const { buildPracticalReadCards } = await import("../practical-read");
    const { buildClimateTourismProfile } = await import("../climate-tourism");
    for (const p of PLACES) {
      // PlaceDetail passes an empty experience block in this case.
      const read = JSON.stringify([composePlaceExperience({ ...p, experience: {} }), buildPracticalReadCards(p), buildClimateTourismProfile(p)]);
      expect(read, p.id).not.toMatch(/\bundefined\b/);
      expect(read, p.id).not.toContain("on this ground: .");
      expect(composePlaceExperience({ ...p, experience: {} }).historyParagraphs[0], p.id).toMatch(/\w\.$/);
    }
  });
});
