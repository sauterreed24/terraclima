import type { Place } from "../types";
import { formatVisitWindow, getVisitWindow } from "./best-months";
import { annualComfortMonthCount, avgRisk, RISK_VALUE } from "./climate-metrics";
import { hasSourcedSkySeries } from "./hero-glance";
import { assessLiveFit, type LiveFitFilters } from "./live-fit";
import { feltComfortScore, livedFrictionScore, scoreLivability } from "./livability-score";
import {
  comparisonLensLabel,
  DEFAULT_COMPARISON_LENS,
  type ComparisonLensId,
} from "./compare-workbench";
import { possessive } from "./place-name";
import { hasThinChapterDepth } from "./research-chapters";
import { httpsCitationCount } from "./profile-stats";
import { missingLivedFigures } from "./research/lived-indicators";
import { excerpt } from "./text-excerpt";

export interface CompareDecisionProfile {
  place: Place;
  liveFitScore: number;
  livabilityScore: number;
  feltComfort: number;
  livedEase: number;
  easyMonths: number;
  riskLoad: number;
}

export interface CompareScoutStep {
  label: string;
  place: Place;
  visitWindow: string;
  visitDetail: string;
  why: string;
  caveat: string;
}

export interface CompareDecisionTableRow {
  place: Place;
  role: string;
  decisionScore: number;
  fitSummary: string;
  riskSummary: string;
  visitWindow: string;
  watch: string;
}

export type CompareVerificationTone = "book" | "verify" | "source";

export interface CompareVerificationItem {
  id: string;
  label: string;
  place: Place;
  action: string;
  proof: string;
  tone: CompareVerificationTone;
}

interface CounterweightRead {
  place: Place;
  label: string;
  preference: string;
}

export interface CompareDecisionRead {
  primary: CompareDecisionProfile;
  counterweight: CounterweightRead | null;
  summary: string;
  caution: string;
  nextAction: string;
  scoutSequence: CompareScoutStep[];
  verificationChecklist: CompareVerificationItem[];
  tableRows: CompareDecisionTableRow[];
}

const RISK_LABELS: Record<keyof Place["risks"], string> = {
  wildfire: "Wildfire",
  flood: "Flood",
  drought: "Drought",
  extremeHeat: "Extreme heat",
  extremeCold: "Extreme cold",
  smoke: "Smoke",
  storm: "Storm",
  landslide: "Landslide",
  coastal: "Coastal",
};

function profileNameTie(a: CompareDecisionProfile, b: CompareDecisionProfile): number {
  return a.place.name.localeCompare(b.place.name) || a.place.id.localeCompare(b.place.id);
}

function pickProfile(
  profiles: readonly CompareDecisionProfile[],
  score: (profile: CompareDecisionProfile) => number,
  direction: "asc" | "desc" = "desc",
): CompareDecisionProfile {
  return [...profiles].sort((a, b) => {
    const diff = score(a) - score(b);
    if (diff !== 0) return direction === "asc" ? diff : -diff;
    return profileNameTie(a, b);
  })[0]!;
}

export function blendedCompareScore(profile: CompareDecisionProfile): number {
  return Math.round(
    profile.liveFitScore * 0.32 +
    profile.livabilityScore * 0.28 +
    profile.feltComfort * 0.16 +
    profile.livedEase * 0.1 +
    profile.place.scores.growability * 0.08 +
    (100 - profile.riskLoad) * 0.06,
  );
}

function easyMonthScore(profile: CompareDecisionProfile): number {
  return Math.round((profile.easyMonths / 12) * 100);
}

function weightedScore(parts: readonly [value: number, weight: number][]): number {
  return Math.round(parts.reduce((sum, [value, weight]) => sum + value * weight, 0));
}

export function compareLensScore(
  profile: CompareDecisionProfile,
  lens: ComparisonLensId = DEFAULT_COMPARISON_LENS,
): number {
  const easyMonths = easyMonthScore(profile);
  const lowRisk = 100 - profile.riskLoad;
  switch (lens) {
    case "travel":
      return weightedScore([
        [profile.feltComfort, 0.3],
        [easyMonths, 0.25],
        [lowRisk, 0.2],
        [profile.place.scores.microclimateUniqueness, 0.15],
        [profile.place.scores.hiddenGem, 0.1],
      ]);
    case "move":
      return weightedScore([
        [profile.liveFitScore, 0.28],
        [profile.livabilityScore, 0.28],
        [profile.livedEase, 0.18],
        [lowRisk, 0.16],
        [profile.place.scores.growability, 0.1],
      ]);
    case "remote":
      return weightedScore([
        [profile.liveFitScore, 0.34],
        [profile.livedEase, 0.22],
        [profile.feltComfort, 0.16],
        [lowRisk, 0.14],
        [profile.place.scores.resilience, 0.09],
        [easyMonths, 0.05],
      ]);
    case "garden":
      return weightedScore([
        [profile.place.scores.growability, 0.38],
        [easyMonths, 0.18],
        [lowRisk, 0.14],
        [profile.place.scores.resilience, 0.14],
        [profile.feltComfort, 0.1],
        [profile.liveFitScore, 0.06],
      ]);
    case "risk":
      return weightedScore([
        [lowRisk, 0.42],
        [profile.place.scores.resilience, 0.22],
        [profile.livedEase, 0.16],
        [profile.livabilityScore, 0.12],
        [profile.feltComfort, 0.08],
      ]);
    case "balanced":
    default:
      return blendedCompareScore(profile);
  }
}

export function buildCompareDecisionProfiles(
  places: readonly Place[],
  liveFitFilters: LiveFitFilters = {},
): CompareDecisionProfile[] {
  return places.map(place => {
    const liveFit = assessLiveFit(place, liveFitFilters);
    const livability = scoreLivability(place);
    return {
      place,
      liveFitScore: liveFit.score,
      livabilityScore: livability.score,
      feltComfort: Math.round(feltComfortScore(place)),
      livedEase: Math.round(livedFrictionScore(place)),
      easyMonths: annualComfortMonthCount(place),
      riskLoad: Math.round(avgRisk(place) * 20),
    };
  });
}

function topRiskRead(place: Place): string | null {
  const entries = Object.entries(place.risks) as Array<
    [keyof Place["risks"], Place["risks"][keyof Place["risks"]]]
  >;
  const [key, risk] = entries
    .sort((a, b) => RISK_VALUE[b[1].level] - RISK_VALUE[a[1].level] || RISK_LABELS[a[0]].localeCompare(RISK_LABELS[b[0]]))[0]!;
  if (RISK_VALUE[risk.level] < 3) return null;
  const trend = risk.trend && risk.trend !== "stable" ? `, ${risk.trend}` : "";
  return `${RISK_LABELS[key]}: ${risk.level.replace(/-/g, " ")}${trend}; verify this hazard in the profile.`;
}

function visitWindowRead(place: Place): Pick<CompareScoutStep, "visitWindow" | "visitDetail"> {
  const window = getVisitWindow(place, "C");
  if (!window) {
    return {
      visitWindow: "See seasons in profile",
      visitDetail: "Use the profile's season-by-season section before picking dates.",
    };
  }
  return {
    visitWindow: formatVisitWindow(window),
    visitDetail: window.note ?? "A good first window for a visit, from monthly averages.",
  };
}

function caveatRead(profile: CompareDecisionProfile): string {
  const risk = topRiskRead(profile.place);
  if (risk) return risk;
  if (profile.riskLoad >= 34) return `Overall risk: ${profile.riskLoad}/100; read hazards before treating it as easy.`;
  if (profile.livedEase < 58) return `Cost and access: ${profile.livedEase}/100; verify housing pressure and hospital/airport access.`;
  return excerpt(profile.place.whoMightNot, 96);
}

function sourceGapLabels(place: Place): string[] {
  const httpsCitations = httpsCitationCount(place);
  const missingLived = missingLivedFigures(place.liveSignals);
  const hasHumidity = Boolean(place.climate.humidity?.length);
  const hasSunshine = hasSourcedSkySeries(place);
  return [
    ...(place.confidence === "low" ? ["low-rated written sources"] : place.confidence === "moderate" ? ["moderately rated written sources"] : []),
    ...(httpsCitations < 2 ? ["second web source"] : []),
    ...(hasThinChapterDepth(place) ? ["in-depth text"] : []),
    ...(missingLived ? [`${missingLived.replace(" or ", " and ")} data`] : []),
    ...(!hasHumidity ? ["humidity figures"] : []),
    ...(!hasSunshine ? ["a sunshine figure"] : []),
  ];
}

function sourceGapWeight(place: Place): number {
  const confidenceWeight = place.confidence === "low" ? 2 : place.confidence === "moderate" ? 1 : 0;
  return sourceGapLabels(place).length + confidenceWeight;
}

function scoutStep(label: string, profile: CompareDecisionProfile, why: string): CompareScoutStep {
  return {
    label,
    place: profile.place,
    why,
    caveat: caveatRead(profile),
    ...visitWindowRead(profile.place),
  };
}

function joinNames(names: readonly string[]): string {
  return names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function pickCounterweight(
  primary: CompareDecisionProfile,
  runnerUp: CompareDecisionProfile | undefined,
  lowestRisk: CompareDecisionProfile,
  comfort: CompareDecisionProfile,
  garden: CompareDecisionProfile,
  longestSeason: CompareDecisionProfile,
  livedEase: CompareDecisionProfile,
): CounterweightRead | null {
  const rankedSignals: CounterweightRead[] = [
    { place: lowestRisk.place, label: "Lower risk", preference: "low risk matters most to you" },
    { place: comfort.place, label: "Comfort", preference: "comfort matters more than the priority score" },
    { place: garden.place, label: "Garden", preference: "gardening matters more than the priority score" },
    { place: longestSeason.place, label: "Most easy months", preference: "more easy months matter most to you" },
    { place: livedEase.place, label: "Cost & access", preference: "cost and access matter most to you" },
  ];
  // A place that only equals the first one on a figure is no alternative on it.
  const beatsPrimary: Record<string, boolean> = {
    "Lower risk": lowestRisk.riskLoad < primary.riskLoad,
    "Comfort": comfort.feltComfort > primary.feltComfort,
    "Garden": garden.place.scores.growability > primary.place.scores.growability,
    "Most easy months": longestSeason.easyMonths > primary.easyMonths,
    "Cost & access": livedEase.livedEase > primary.livedEase,
  };
  const signal = rankedSignals.find(item => item.place.id !== primary.place.id && beatsPrimary[item.label]);
  if (signal) return signal;
  if (!runnerUp) return null;
  return {
    place: runnerUp.place,
    label: "Runner-up",
    preference: "you want a second all-around option",
  };
}

function buildScoutSequence(
  profiles: readonly CompareDecisionProfile[],
  primary: CompareDecisionProfile,
  counterweight: CounterweightRead | null,
  runnerUp: CompareDecisionProfile | undefined,
  highestRisk: CompareDecisionProfile,
  lensRead: string,
  lens: ComparisonLensId,
): CompareScoutStep[] {
  const byId = new Map(profiles.map(profile => [profile.place.id, profile]));
  const sequence: CompareScoutStep[] = [];
  const limit = Math.min(3, profiles.length);

  function append(step: CompareScoutStep) {
    if (sequence.length >= limit) return;
    if (sequence.some(existing => existing.place.id === step.place.id)) return;
    sequence.push(step);
  }

  append(scoutStep(
    "Start here",
    primary,
    `${profiles.filter(p => compareLensScore(p, lens) === compareLensScore(primary, lens)).length > 1 ? "Shares the highest" : "Highest"} ${lensRead}. Read this profile first.`,
  ));

  const counterweightProfile = counterweight ? byId.get(counterweight.place.id) : undefined;
  const counterweightPreference = counterweight?.preference;
  if (counterweightProfile && counterweightPreference) {
    append(scoutStep(
      "Counterweight",
      counterweightProfile,
      `Use this as the tradeoff check if ${counterweightPreference}.`,
    ));
  }

  const risksDiffer = profiles.some(profile => profile.riskLoad < highestRisk.riskLoad);
  if (risksDiffer && (highestRisk.riskLoad - primary.riskLoad >= 10 || highestRisk.riskLoad >= 34)) {
    append(scoutStep(
      "Risk check",
      highestRisk,
      `${profiles.filter(profile => profile.riskLoad === highestRisk.riskLoad).length > 1 ? "Shares the highest" : "Highest"} overall risk in this comparison; check the hazards first.`,
    ));
  }

  if (runnerUp) {
    append(scoutStep(
      "Runner-up",
      runnerUp,
      "Next overall. Keep it as a backup in case the first has a dealbreaker.",
    ));
  }

  return sequence;
}

function buildDecisionTableRows(
  profiles: readonly CompareDecisionProfile[],
  primary: CompareDecisionProfile,
  counterweight: CounterweightRead | null,
  scoutSequence: readonly CompareScoutStep[],
  lens: ComparisonLensId,
): CompareDecisionTableRow[] {
  const sequenceRank = new Map(scoutSequence.map((step, index) => [step.place.id, index]));
  const sequenceRole = new Map(scoutSequence.map(step => [step.place.id, step.label]));

  return [...profiles]
    .sort((a, b) => {
      const aSeq = sequenceRank.get(a.place.id);
      const bSeq = sequenceRank.get(b.place.id);
      if (aSeq != null || bSeq != null) return (aSeq ?? Number.POSITIVE_INFINITY) - (bSeq ?? Number.POSITIVE_INFINITY);
      return compareLensScore(b, lens) - compareLensScore(a, lens) || profileNameTie(a, b);
    })
    .map(profile => {
      const visit = visitWindowRead(profile.place);
      const role = profile.place.id === primary.place.id
        ? "Start here"
        : sequenceRole.get(profile.place.id)
          ?? (counterweight?.place.id === profile.place.id ? counterweight.label : "Keep as backup");
      return {
        place: profile.place,
        role,
        decisionScore: compareLensScore(profile, lens),
        fitSummary: `${profile.liveFitScore}/100 fit · ${profile.easyMonths}/12 easy months`,
        riskSummary: `${profile.riskLoad}/100 risk`,
        visitWindow: visit.visitWindow,
        watch: caveatRead(profile),
      };
    });
}

function buildVerificationChecklist(
  profiles: readonly CompareDecisionProfile[],
  primary: CompareDecisionProfile,
  counterweight: CounterweightRead | null,
  highestRisk: CompareDecisionProfile,
  lensRead: string,
): CompareVerificationItem[] {
  const lowestLivedEase = pickProfile(profiles, profile => profile.livedEase, "asc");
  const weakestEvidence = [...profiles].sort((a, b) => {
    const gapDiff = sourceGapWeight(b.place) - sourceGapWeight(a.place);
    if (gapDiff !== 0) return gapDiff;
    return profileNameTie(a, b);
  })[0]!;
  const visit = visitWindowRead(primary.place);
  const items: CompareVerificationItem[] = [
    {
      id: "scout-window",
      label: "When to visit",
      place: primary.place,
      action: `Start with ${visit.visitWindow}; use that season to see whether it lives up to its ${lensRead}.`,
      proof: "Confirm heat, rain, smoke, daylight, and lodging logistics against the profile before fixing dates.",
      tone: "book",
    },
  ];

  if (counterweight) {
    items.push({
      id: "counterweight",
      label: "Tradeoff check",
      place: counterweight.place,
      action: `Compare ${counterweight.place.name} before locking travel if ${counterweight.preference}.`,
      proof: "Use the same dates, errands, neighborhood walk, and housing notes so you compare like with like.",
      tone: "book",
    });
  }

  items.push({
    id: "hazard",
    label: "Hazard check",
    place: highestRisk.place,
    action: `Read ${possessive(highestRisk.place.name)} risk notes before choosing it.`,
    proof: caveatRead(highestRisk),
    tone: highestRisk.riskLoad >= 34 ? "verify" : "book",
  });

  items.push({
    id: "daily-life",
    label: "Daily life",
    place: lowestLivedEase.place,
    action: `Check ${lowestLivedEase.place.name} for errands, housing, health care, internet, and access remoteness before treating it as a place to move.`,
    proof: `${lowestLivedEase.livedEase}/100 cost-and-access score; a visit should show whether daily logistics are workable.`,
    tone: lowestLivedEase.livedEase < 60 ? "verify" : "book",
  });

  const sourceGaps = sourceGapLabels(weakestEvidence.place);
  items.push({
    id: "source-gap",
    label: "Sources to check",
    place: weakestEvidence.place,
    action: sourceGaps.length
      ? `Check the sources for ${weakestEvidence.place.name} before planning travel or a move around it.`
      : `Keep ${possessive(weakestEvidence.place.name)} sources in mind.`,
    proof: sourceGaps.length
      ? `Verify ${sourceGaps.slice(0, 3).join(", ")} before booking.`
      : "The entry is well sourced. Still check hazards for the exact location, and logistics.",
    tone: sourceGaps.length >= 3 ? "source" : sourceGaps.length > 0 ? "verify" : "book",
  });

  return items;
}

interface Finding {
  /** Every place that shares the top figure. */
  tied: readonly CompareDecisionProfile[];
  /** After one place's name: "is best for gardening". */
  alone: string;
  /** After "… tie": "for gardening". */
  together: string;
}

/** The findings as sentences that name each place, or each tied group, once however many it leads on. */
function summaryFindings(profiles: readonly CompareDecisionProfile[], findings: readonly Finding[]): { text: string; lastId: string } {
  const groups: { key: string; names: string[]; said: Finding[] }[] = [];
  for (const finding of findings) {
    const names = finding.tied.map(profile => profile.place.name).sort((a, b) => a.localeCompare(b));
    const key = finding.tied.map(profile => profile.place.id).sort().join(" ");
    const group = groups.find(entry => entry.key === key);
    if (group) group.said.push(finding);
    else groups.push({ key, names, said: [finding] });
  }
  const leads = new Set(findings[0]!.tied.map(profile => profile.place.id));
  const text = groups.map(({ key, names, said }, i) => {
    if (names.length > 1) {
      const who = i > 0 && names.length === profiles.length ? (names.length === 2 ? "Both places" : "All the places") : joinNames(names);
      return `${who} tie ${joinNames(said.map(finding => finding.together))}.`;
    }
    const [first, ...more] = said.map(finding => finding.alone);
    if (i === 0) return `${names[0]} ${first}.${more.length ? ` It also ${joinNames(more)}.` : ""}`;
    const claims = joinNames(said.map(finding => finding.alone));
    return `${names[0]} ${leads.has(key) ? claims.replace(/^(has|is)\b/, verb => (verb === "is" ? "is also" : "also has")) : claims}.`;
  }).join(" ").replace("It also is ", "It is also ");
  // The place the text ends on, so what follows can say "it" (a tied group's key is no single id).
  return { text, lastId: groups.at(-1)!.key };
}

/** Places of one name are told apart by region: "Durango, Colorado". */
function withDistinctNames(profiles: readonly CompareDecisionProfile[]): readonly CompareDecisionProfile[] {
  return profiles.map(profile => {
    const { place } = profile;
    const shared = profiles.some(other => other.place.id !== place.id && other.place.name === place.name);
    if (!shared) return profile;
    const region = place.region === place.name ? `${place.region}, ${place.country}` : place.region;
    return { ...profile, place: { ...place, name: `${place.name}, ${region}` } };
  });
}

export function buildCompareDecisionRead(
  compared: readonly CompareDecisionProfile[],
  lens: ComparisonLensId = DEFAULT_COMPARISON_LENS,
): CompareDecisionRead | null {
  if (compared.length < 2) return null;
  const profiles = withDistinctNames(compared);

  const byLens = [...profiles].sort((a, b) => compareLensScore(b, lens) - compareLensScore(a, lens) || a.riskLoad - b.riskLoad || profileNameTie(a, b));
  const primary = byLens[0]!;
  const runnerUp = byLens.find(profile => profile.place.id !== primary.place.id);
  const lowestRisk = pickProfile(profiles, profile => profile.riskLoad, "asc");
  const comfort = pickProfile(profiles, profile => profile.feltComfort);
  const garden = pickProfile(profiles, profile => profile.place.scores.growability);
  const longestSeason = pickProfile(profiles, profile => profile.easyMonths);
  const livedEase = pickProfile(profiles, profile => profile.livedEase);
  const highestRisk = pickProfile(profiles, profile => profile.riskLoad);
  const counterweight = pickCounterweight(primary, runnerUp, lowestRisk, comfort, garden, longestSeason, livedEase);
  const lensRead = lens === DEFAULT_COMPARISON_LENS ? "priority score" : `priority score for ${comparisonLensLabel(lens).toLowerCase()}`;
  const scoutSequence = buildScoutSequence(profiles, primary, counterweight, runnerUp, highestRisk, lensRead, lens);
  const tableRows = buildDecisionTableRows(profiles, primary, counterweight, scoutSequence, lens);
  const verificationChecklist = buildVerificationChecklist(profiles, primary, counterweight, highestRisk, lensRead);

  // A shared top figure is said as a tie, not handed to whichever name sorts first.
  const tiedLens = byLens.filter(profile => compareLensScore(profile, lens) === compareLensScore(primary, lens));
  const tiedRisk = profiles.filter(profile => profile.riskLoad === lowestRisk.riskLoad);
  const tiedHighRisk = profiles.filter(profile => profile.riskLoad === highestRisk.riskLoad);
  const tiedGarden = profiles.filter(profile => profile.place.scores.growability === garden.place.scores.growability);
  const caution = highestRisk.riskLoad - lowestRisk.riskLoad >= 14
    ? tiedHighRisk.length > 1
      ? `${joinNames(tiedHighRisk.map(profile => profile.place.name))} share the highest overall risk (${highestRisk.riskLoad}/100); read their risk notes first.`
      : `${highestRisk.place.name} has the highest overall risk (${highestRisk.riskLoad}/100); read its risk notes first.`
    : "Overall risk is close, so go by seasonal comfort, cost and access.";
  const lensScore = `${compareLensScore(primary, lens)}/100`;
  const findings = summaryFindings(profiles, [
    { tied: tiedLens, alone: `is the place to read first (${lensScore} ${lensRead})`, together: `on ${lensRead} (${lensScore})` },
    { tied: tiedRisk, alone: "has the lowest overall risk", together: "for the lowest overall risk" },
    { tied: tiedGarden, alone: "is best for gardening", together: "for gardening" },
  ]);
  const counterweightClause = counterweight
    ? ` ${counterweight.place.id === findings.lastId ? "It" : counterweight.place.name} is the alternative if ${counterweight.preference}.`
    : "";

  return {
    primary,
    counterweight,
    summary: `${findings.text}${counterweightClause}`,
    caution,
    nextAction: counterweight
      ? `Open ${possessive(primary.place.name)} profile first; read ${counterweight.place.name} second if ${counterweight.preference}.`
      : `Open ${possessive(primary.place.name)} profile first, then add another place to test the tradeoff.`,
    scoutSequence,
    verificationChecklist,
    tableRows,
  };
}
