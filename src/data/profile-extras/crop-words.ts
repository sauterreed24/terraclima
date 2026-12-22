// Crops a gardener or taster searches for, singular. Search reads them from each
// place's grows-well list (never from the "tricky" list).
const CROPS = new Set((
  "agave alfalfa almond apple apricot artichoke asparagus avocado banana barley bean beet blackberry blueberry " +
  "breadfruit broccoli cabbage cacao carrot cauliflower cherry chestnut chile citrus coconut coffee corn cotton cranberry " +
  "cucumber currant eggplant fig garlic gooseberry grape grapefruit guava haskap hay hazelnut honeyberry hop huckleberry jujube " +
  "kale kumquat lavender lemon lettuce lime longan lychee maize mandarin mango melon nopal okra olive onion orange papaya " +
  "pawpaw pea peach peanut pear pecan pepper persimmon pineapple plum pomegranate potato pumpkin quince radish raspberry rhubarb " +
  "rice sapote satsuma sorghum soybean spinach squash strawberry sugarcane taro tomato turnip vanilla walnut watermelon wheat wine"
).split(" "));

function singular(word: string): string {
  if (CROPS.has(word)) return word;
  for (const [end, to] of [[/ies$/, "y"], [/es$/, ""], [/s$/, ""]] as const) {
    const base = word.replace(end, to);
    if (base !== word && CROPS.has(base)) return base;
  }
  return "";
}

/** The crop words in a place's grows-well list, each with its plural: "Wine grapes" gives wine, grape, grapes. */
export function cropWordsOf(growsWell: readonly string[] | undefined): string[] {
  const out = new Set<string>();
  for (const line of growsWell ?? []) {
    // "Citrus grafted onto trifoliate orange", "Pears, which bloom before apples": only the crop itself counts.
    // Nor a variety's nickname (‘Satsuma’ plums, ‘summer pear’ avocados) or a crop named after another.
    const crop = line.split(/ (?:which|whose|that|where|than|grafted) /)[0]!
      .replace(/(^|[\s(])[‘'“"][^’'”"]*[’'”"]/g, "$1")
      .replace(/cherry (?=tomato)|pineapple (?=guava)/gi, "");
    for (const word of crop.toLowerCase().split(/[^a-z]+/)) {
      const base = singular(word);
      if (!base) continue;
      out.add(base);
      if (!base.endsWith("s")) out.add(base.endsWith("y") && base !== "hay" ? base.replace(/y$/, "ies") : `${base}s`);
      if (/(?:o|ch|sh)$/.test(base)) out.add(`${base}es`);
    }
  }
  return [...out];
}
