/** Words that need what follows them; an excerpt must not end on one. */
const LEANS_FORWARD = /^(?:a|an|the|of|in|on|at|to|by|for|from|with|and|or|but|than|against|between|about|around|roughly|nearly|almost|near|over|under|above|below|only|some|up|just|as|is|are|was|were|per|minus|growing|degree|square|cubic|frost-free|–|—|-)$/i;

/**
 * Shorten place text before it is converted to US units. A cut inside "336 mm" would leave "336 m",
 * which then converts as 1,102 ft; so the cut falls between words and never after a number whose
 * unit was cut off. Prefers a whole sentence when one fills over half the room, unless `fill` asks
 * for text close to the full length (a page that holds room for it before it arrives).
 */
export function excerpt(text: string, max: number, ellipsis = "...", fill = false): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const room = clean.slice(0, max);
  const sentences = [...room.matchAll(/[.!?][)”"’]?(?= [\p{Lu}“"(])/gu)].filter(m => !/\b(?:St|Mt|Ft|Dr|Mr|Mrs|Ms|U\.S|No|vs|approx|[A-Z])\.$/.test(room.slice(0, m.index! + 1)));
  const last = sentences.at(-1);
  if (!fill && last && last.index! > max / 2) return room.slice(0, last.index! + last[0].length);
  const words = clean.slice(0, max - ellipsis.length + 1).split(" ");
  words.pop();
  // Nor on a measure: "the peak rises about 1,520 m…" reads as the peak's height when "above the village" is gone.
  const endsOnMeasure = () => /\d$/.test(words.at(-2) ?? "") && /^(?:°[CF]|%|mm|cm|m|km|ha|km²|km\/h)$/.test(words.at(-1)!);
  while (words.length > 1 && (endsOnMeasure() || /\d/.test(words.at(-1)!) || LEANS_FORWARD.test(words.at(-1)!.replace(/[(,;:]/g, "")) || /^\W+$/.test(words.at(-1)!))) words.pop();
  const head = words.join(" ").replace(/[\s.,;:(–—-]+$/, "");
  if (head.length >= max * 0.45) return `${head}${ellipsis}`;
  // Little but figures in this stretch: run on to the end of the sentence instead.
  const end = clean.slice(max).search(/[.!?](?= [\p{Lu}“"(]|$)/u);
  return end < 0 ? clean : clean.slice(0, max + end + 1);
}
