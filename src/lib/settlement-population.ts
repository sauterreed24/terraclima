interface NamedSettlement {
  name: string;
  population?: string;
}

/** The first figure in a population note: "120,500 (2020)" → 120500, "about 1.14 million" → 1140000. */
export function parsePopulation(text: string | undefined): number | null {
  const match = text?.match(/(\d[\d,]*(?:\.\d+)?)\s*(million\b)?/i);
  if (!match) return null;
  const value = Number(match[1]!.replace(/,/g, "")) * (match[2] ? 1_000_000 : 1);
  return Number.isFinite(value) ? Math.round(value) : null;
}

function plain(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}

/** True when one name holds the other as whole words: "Toluca" and "Toluca de Lerdo", "Querétaro" and "Santiago de Querétaro". */
function sharesName(a: string, b: string): boolean {
  return a.length > 0 && b.length > 0 && (` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `));
}

/**
 * People in the settlement a place is named after. A zone can also list a city
 * next door (Loess Hills and Council Bluffs), and that one is not the place itself.
 */
export function mainTownPopulationOf(placeName: string, settlements: readonly NamedSettlement[]): number | null {
  const names = placeName.split(/\s*(?:&|\/|–|—|,|\band\b)\s*/).map(plain).filter(Boolean);
  const figures = settlements
    .filter(settlement => names.some(name => sharesName(plain(settlement.name), name)))
    .map(settlement => parsePopulation(settlement.population))
    .filter((value): value is number => value != null);
  return figures.length > 0 ? Math.max(...figures) : null;
}
