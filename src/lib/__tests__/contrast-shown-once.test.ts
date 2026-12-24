import { describe, expect, it } from "vitest";
import { buildLocalContrastRows } from "../../components/place-detail/place-detail-nav";
import { PLACES_BY_ID } from "../../data/places";
// The full profiles: the first-load records carry the contrasts without their text.
import { PLACES_FULL } from "../../data/places.full";
import { composePlaceExperience } from "../place-overview";
import { composeFieldStory } from "../place-story";

const bare = (note: string) => note.trim().replace(/\.$/, "").toLowerCase();

describe("nearby contrasts in a profile", () => {
  it("are printed once: Local contrast never repeats a note from the overview", () => {
    let more = 0;
    for (const place of PLACES_FULL) {
      const overview = composePlaceExperience(place).contrastItems.map(c => bare(c.note));
      const rows = buildLocalContrastRows(place);
      more += rows.length;
      for (const row of rows) expect(overview, `${place.id}: ${row.label}`).not.toContain(bare(row.note));
    }
    // Places with more than four contrasts still list the rest there.
    expect(more).toBeGreaterThan(0);
  });

  it("keep the way to the other profile: every overview contrast with an atlas place names a real one", () => {
    let linked = 0;
    for (const listed of PLACES_FULL) for (const c of composePlaceExperience(listed).contrastItems) {
      if (!c.placeId) continue;
      linked++;
      expect(PLACES_BY_ID[c.placeId], `${listed.id} → ${c.placeId}`).toBeDefined();
      expect(c.placeId, listed.id).not.toBe(listed.id);
    }
    expect(linked).toBeGreaterThan(200);
  });
});

describe("season headlines", () => {
  it("say snow-blanketed only of cold seasons", () => {
    for (const listed of PLACES_FULL) for (const s of composePlaceExperience(listed).seasons) {
      if (/snow-blanketed/i.test(s.headline)) expect(s.headline, `${listed.id} ${s.label}`).toMatch(/^(Cold|Frigid)/);
    }
  });
});

describe("settlement populations in the field notes", () => {
  it("never nest one pair of brackets in another", () => {
    let seen = 0;
    for (const place of PLACES_FULL) {
      const text = composeFieldStory(place, "F", "imperial").paragraphs.find(p => p.startsWith("The same climate zone")) ?? "";
      if (text.includes("(")) seen++;
      expect(text, place.id).not.toMatch(/\([^()]*\(/);
    }
    expect(seen).toBeGreaterThan(200);
  });
});
