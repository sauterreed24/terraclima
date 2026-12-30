import { describe, expect, it } from "vitest";
import {
  blendedCompareScore,
  buildCompareDecisionProfiles,
  buildCompareDecisionRead,
  type CompareDecisionProfile,
} from "../compare-finalist-verdict";
import { PLACES } from "../../data/places";
import { makePlace } from "./test-fixtures";

function profile(
  name: string,
  overrides: Partial<Omit<CompareDecisionProfile, "place">> & {
    growability?: number;
    id?: string;
  },
): CompareDecisionProfile {
  const id = overrides.id ?? name.toLowerCase().replace(/\s+/g, "-");
  return {
    place: makePlace({
      id,
      name,
      scores: {
        hiddenGem: 60,
        microclimateUniqueness: 60,
        comfort: 70,
        resilience: 70,
        growability: overrides.growability ?? 70,
        tradeoff: 30,
      },
    }),
    liveFitScore: overrides.liveFitScore ?? 75,
    livabilityScore: overrides.livabilityScore ?? 75,
    feltComfort: overrides.feltComfort ?? 75,
    livedEase: overrides.livedEase ?? 75,
    easyMonths: overrides.easyMonths ?? 7,
    riskLoad: overrides.riskLoad ?? 25,
  };
}

describe("compare finalist verdict", () => {
  it("names the broadest finalist, counterweight, caution, and next dossier action", () => {
    const broad = profile("Broad Town", {
      liveFitScore: 92,
      livabilityScore: 88,
      feltComfort: 84,
      livedEase: 86,
      riskLoad: 28,
      growability: 76,
      easyMonths: 8,
    });
    const lowerRisk = profile("Quiet Basin", {
      liveFitScore: 80,
      livabilityScore: 80,
      feltComfort: 78,
      livedEase: 78,
      riskLoad: 10,
      growability: 72,
      easyMonths: 7,
    });
    const highRisk = profile("Heat Bluff", {
      liveFitScore: 70,
      livabilityScore: 72,
      feltComfort: 68,
      livedEase: 70,
      riskLoad: 42,
      growability: 68,
      easyMonths: 6,
    });

    const read = buildCompareDecisionRead([lowerRisk, highRisk, broad]);

    expect(read?.primary.place.name).toBe("Broad Town");
    expect(read?.counterweight).toMatchObject({ label: "Lower risk", place: lowerRisk.place });
    expect(read?.summary).toContain("Broad Town is the place to read first");
    expect(read?.summary).toMatch(/Quiet Basin has the lowest overall risk\b.* It is the alternative/);
    // Leading, safest and best for gardens is one place, named once.
    const best = buildCompareDecisionRead([
      profile("Good Town", { liveFitScore: 92, livabilityScore: 90, feltComfort: 90, livedEase: 90, riskLoad: 10, growability: 95, easyMonths: 9 }),
      highRisk,
    ])!.summary;
    expect(best).toMatch(/^Good Town is the place to read first \(\d+\/100 priority score\)\. It also has the lowest overall risk and is best for gardening\./);
    expect(best.match(/Good Town/g)).toHaveLength(1);
    expect(read?.caution).toContain("Heat Bluff has the highest overall risk");
    expect(read?.nextAction).toContain("Open Broad Town's profile first");
    expect(read?.scoutSequence.map(step => step.label)).toEqual(["Start here", "Counterweight", "Risk check"]);
    expect(read?.scoutSequence.map(step => step.place.name)).toEqual(["Broad Town", "Quiet Basin", "Heat Bluff"]);
    expect(read?.scoutSequence[0].visitWindow).toContain("Outdoor comfort");
    expect(read?.scoutSequence[0].why).toContain("Highest priority score");
    expect(read?.scoutSequence[2].caveat).toContain("Overall risk: 42/100");
    expect(read?.verificationChecklist.map(item => item.label)).toEqual([
      "When to visit",
      "Tradeoff check",
      "Hazard check",
      "Daily life",
      "Sources to check",
    ]);
    expect(read?.verificationChecklist[0]).toMatchObject({
      place: broad.place,
      tone: "book",
    });
    expect(read?.verificationChecklist[1]).toMatchObject({
      place: lowerRisk.place,
      tone: "book",
    });
    expect(read?.verificationChecklist[2]).toMatchObject({
      place: highRisk.place,
      tone: "verify",
    });
    expect(read?.verificationChecklist[3].proof).toContain("70/100 cost-and-access score");
    expect(read?.verificationChecklist[4].proof).toContain("second web source");
    expect(read?.tableRows.map(row => row.role)).toEqual(["Start here", "Counterweight", "Risk check"]);
    expect(read?.tableRows.map(row => row.place.name)).toEqual(["Broad Town", "Quiet Basin", "Heat Bluff"]);
    expect(read?.tableRows[0]).toMatchObject({
      decisionScore: blendedCompareScore(broad),
      fitSummary: "92/100 fit · 8/12 easy months",
      riskSummary: "28/100 risk",
    });
    expect(read?.tableRows[2].watch).toContain("Overall risk: 42/100");
  });

  it("reads cleanly: no doubled 'score' and one 'and' list in the caution", () => {
    const pair = ["death-valley-ca", "mount-washington-nh"].map(id => PLACES.find(p => p.id === id)!);
    const read = buildCompareDecisionRead(buildCompareDecisionProfiles(pair))!;
    expect(read.summary).toMatch(/\(\d+\/100 priority score\)/);
    expect(JSON.stringify(read)).not.toMatch(/score score|access, and cost and access/);
  });

  it("uses stable name/id tie-breakers for equal blended scores", () => {
    const beta = profile("Beta Place", { id: "b", liveFitScore: 80, livabilityScore: 80, feltComfort: 80, livedEase: 80, riskLoad: 20 });
    const alpha = profile("Alpha Place", { id: "a", liveFitScore: 80, livabilityScore: 80, feltComfort: 80, livedEase: 80, riskLoad: 20 });

    expect(blendedCompareScore(alpha)).toBe(blendedCompareScore(beta));
    expect(buildCompareDecisionRead([beta, alpha])?.primary.place.id).toBe("a");
  });

  it("says a tie is a tie, and offers no alternative that is only equal", () => {
    const same = { liveFitScore: 80, livabilityScore: 80, feltComfort: 80, livedEase: 80, riskLoad: 20 };
    const read = buildCompareDecisionRead([profile("Alpha Place", { id: "a", ...same }), profile("Beta Place", { id: "b", ...same })])!;
    expect(read.summary).toMatch(/^Alpha Place and Beta Place tie on priority score \(\d+\/100\), for the lowest overall risk and for gardening\. /);
    expect(read.counterweight?.label).toBe("Runner-up");
  });

  it("names each leader once, whatever mix of ties there is", () => {
    const names = ["Alpha", "Beta", "Gamma"];
    const levels = [20, 40];
    for (const risks of names.flatMap((_, i) => levels.map(r => names.map((__, j) => (i === j ? r : 30))))) {
      for (const gardens of names.map((_, i) => names.map((__, j) => (j <= i ? 90 : 60)))) {
        const places = names.map((name, i) => {
          const made = profile(name, { id: name, liveFitScore: 80, livabilityScore: 80, feltComfort: 80, livedEase: 80, riskLoad: risks[i]! });
          return { ...made, place: { ...made.place, scores: { ...made.place.scores, growability: gardens[i]! } } };
        });
        const { summary } = buildCompareDecisionRead(places)!;
        const findings = summary.replace(/ \w+ is the alternative if .*$/, "");
        const subjects = findings.split(". ").map(sentence => sentence.replace(/ (tie|is|has|also) .*$/, ""));
        expect(new Set(subjects).size, summary).toBe(subjects.length);
        expect(findings.match(/ for gardening/g), summary).toHaveLength(1);
        expect(findings.match(/lowest overall risk/g), summary).toHaveLength(1);
      }
    }
  });

  it("tells two places of one name apart", () => {
    const durangos = PLACES.filter(p => p.name === "Durango");
    expect(durangos).toHaveLength(2);
    const { summary } = buildCompareDecisionRead(buildCompareDecisionProfiles(durangos))!;
    expect(summary).toContain("Durango, Colorado");
    expect(summary).toContain("Durango, Mexico");
    expect(summary).not.toMatch(/Durango(?!, (Colorado|Mexico|Durango))/);
  });

  it("returns no verdict until at least two places are saved", () => {
    expect(buildCompareDecisionRead([profile("Solo Place", {})])).toBeNull();
  });

  it("keeps the scouting sequence unique and bounded for real finalists", () => {
    const read = buildCompareDecisionRead(buildCompareDecisionProfiles(PLACES.slice(0, 4)));

    expect(read?.scoutSequence.length).toBeGreaterThanOrEqual(2);
    expect(read?.scoutSequence.length).toBeLessThanOrEqual(3);
    expect(new Set(read?.scoutSequence.map(step => step.place.id)).size).toBe(read?.scoutSequence.length);
    expect(read?.scoutSequence.every(step => step.visitWindow.length > 0)).toBe(true);
    expect(read?.scoutSequence.every(step => step.caveat.length > 0)).toBe(true);
    expect(read?.verificationChecklist.length).toBeGreaterThanOrEqual(4);
    expect(read?.verificationChecklist.every(item => item.action.length > 0)).toBe(true);
    expect(read?.verificationChecklist.every(item => item.proof.length > 0)).toBe(true);
    expect(read?.tableRows).toHaveLength(4);
    expect(read?.tableRows.every(row => row.fitSummary.includes("/100 fit"))).toBe(true);
    expect(read?.tableRows.every(row => row.riskSummary.includes("/100 risk"))).toBe(true);
    expect(read?.tableRows.every(row => row.visitWindow.length > 0)).toBe(true);
    expect(read?.tableRows.every(row => row.watch.length > 0)).toBe(true);
  });

  it("builds decision profiles from the real corpus and active Live Finder filters", () => {
    const profiles = buildCompareDecisionProfiles(PLACES.slice(0, 2), { maxSummerHighC: 22 });

    expect(profiles).toHaveLength(2);
    expect(profiles[0].place.id).toBe(PLACES[0].id);
    expect(profiles.every(row => row.liveFitScore >= 0 && row.liveFitScore <= 100)).toBe(true);
    expect(profiles.every(row => row.riskLoad >= 0 && row.riskLoad <= 100)).toBe(true);
  });

  it("does not treat Daymet solar as a missing sunshine-normal gap", () => {
    const sequim = PLACES.find(place => place.id === "sequim-wa")!;
    const yuma = PLACES.find(place => place.id === "yuma-az")!;
    const forks = PLACES.find(place => place.id === "forks-wa")!;
    const read = buildCompareDecisionRead(buildCompareDecisionProfiles([sequim, yuma, forks]));
    const sourceGap = read?.verificationChecklist.find(item => item.id === "source-gap");

    expect(sourceGap?.proof).not.toMatch(/sunshine normals/i);
  });
});
