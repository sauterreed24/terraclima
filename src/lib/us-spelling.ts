/**
 * British → American spelling, one word at a time. The atlas is written in American spelling; this is
 * what keeps it so (`corpus:voice:check`) and what lets search understand a reader who types the other one.
 * Metric words (metre, litre) are not here: the texts hold them for `localizeProse` to convert.
 */
const words = (list: string) => list.split(" ").join("|");

const OUR = words("col vap neighb harb lab fav flav behavi hum od rum sav parl arm vig clam hon endeav splend tum demean cand ferv rig val arb");
const TRE = words("cent theat fib lust sab meag somb calib spect saltpet mit");
const DOUBLE_L = words(
  "trave mode labe leve channe tunne funne fue signa marve cance chise shove tota equa pane parce grove unrave counse snorke yode tria martia dia due swive refue quarre jewe",
);
const ISE = words(
  "recogn organ summar stabil character util minim maxim optim emphas real special standard normal general central modern popular national local natural urban industrial crystall fossil fertil steril mobil categor apolog critic commercial colon author priorit digit harmon neutral visual winter civil capital immun hospital pressur formal final subsid mechan galvan privat revital symbol dramat homogen equal patron material rational scrutin synthes systemat theor jeopard legal oxid acclimat ideal social tour anglic bapt marginal secular sympath fictional public motor polar vandal monopol jet",
);

const RULES: readonly (readonly [RegExp, string])[] = [
  [new RegExp(`^((?:mis|dis|un|re|multi|water|en)?(?:${OUR}))our(s|ed|ing|ings|er|ers|ful|fully|able|ably|al|less|ite|ites|hood|hoods|ly|side|fast|rail)?$`), "$1or$2"],
  [new RegExp(`^((?:epi|amphi|de)?(?:${TRE}))re(s)?$`), "$1er$2"],
  [/^((?:de)?cent)re(d)$/, "$1ere$2"],
  [/^centring$/, "centering"],
  [/^centre(piece|line|fold|pieces)$/, "center$1"],
  [new RegExp(`^((?:un|re|mis|out|be)?(?:${DOUBLE_L}))ll(ed|ing|ings|er|ers|ous|ously)$`), "$1l$2"],
  [new RegExp(`^((?:un|re|dis|de|over|mis)?(?:${ISE}))is(e|ed|es|er|ers|ing|ation|ations|ational|able|ably)$`), "$1iz$2"],
  [/^((?:re|over|psycho)?(?:anal|paral|catal))ys(e|ed|ing|er|ers)$/, "$1yz$2"],
  [/^grey(s|er|est|ish|ed|ing)?$/, "gray$1"],
  [/^(un|de)?sulph(.*)$/, "$1sulf$2"],
  [/^(un|snow)?plough(.*)$/, "$1plow$2"],
  [/^mould(s|ed|er|ers|ering|ing|ings|y)?$/, "mold$1"],
  [/^smoulder(.*)$/, "smolder$1"],
  [/^moult(s|ed|ing)?$/, "molt$1"],
  [/^(under|multi|over)?storey$/, "$1story"],
  [/^(under|over)?storeys$/, "$1stories"],
  [/^(multi)?storeyed$/, "$1storied"],
  [/^draught(s|y|ed|sman|smen|ier)?$/, "draft$1"],
  [/^tyre(s|d)?$/, "tire$1"],
  [/^kerb(s|side|stone|stones)?$/, "curb$1"],
  [/^cos(y|ier|iest|ily|iness)$/, "coz$1"],
  [/^artefact(s)?$/, "artifact$1"],
  [/^aluminium$/, "aluminum"],
  [/^catalogue(s)?$/, "catalog$1"],
  [/^catalogu(ed|er|ers|ing)$/, "catalog$1"],
  [/^programme(s)?$/, "program$1"],
  [/^(un)?licenc(e|es|ed)$/, "$1licens$2"],
  [/^(def|off|pret)ence(s|less)?$/, "$1ense$2"],
  [/^mollusc(s|an)?$/, "mollusk$1"],
  [/^sceptic(.*)$/, "skeptic$1"],
  [/^manoeuvr(?:e(s|d)?|(ing|able|ability))$/, "maneuver$1$2"],
  [/^aeroplane(s)?$/, "airplane$1"],
  [/^ageing$/, "aging"],
  [/^(re)?enrol(s|ment|ments)?$/, "$1enroll$2"],
  [/^fulfil(s|ment)?$/, "fulfill$1"],
  [/^instalment(s)?$/, "installment$1"],
  [/^(sk|w)ilful(.*)$/, "$1illful$2"],
  [/^woollen(s)?$/, "woolen$1"],
  [/^practis(e|es|ed|ing)$/, "practic$1"],
  [/^specialit(y|ies)$/, "specialt$1"],
  [/^jeweller(y|s)?$/, "jeweler$1"],
  [/^fibreglass$/, "fiberglass"],
  [/^leukaemia$/, "leukemia"],
  [/^palaeo(.*)$/, "paleo$1"],
  [/^paediatric(.*)$/, "pediatric$1"],
  [/^orthopaedic(s)?$/, "orthopedic$1"],
  [/^haemorrh(.*)$/, "hemorrh$1"],
  [/^pyjamas$/, "pajamas"],
];
const IRREGULAR: Record<string, string> = {
  judgement: "judgment", judgements: "judgments", acknowledgement: "acknowledgment", acknowledgements: "acknowledgments",
  jewellery: "jewelry", gynaecology: "gynecology", gynaecological: "gynecological", anaesthesia: "anesthesia",
  anaesthetic: "anesthetic", learnt: "learned",
};

/** The American spelling of a lowercase word, or null when it has no other one. */
export function americanSpelling(word: string): string | null {
  if (Object.prototype.hasOwnProperty.call(IRREGULAR, word)) return IRREGULAR[word]!;
  for (const [pattern, to] of RULES) {
    if (!pattern.test(word)) continue;
    const us = word.replace(pattern, to);
    return us === word ? null : us;
  }
  return null;
}

/** Every word of a normalized phrase in its American spelling. */
export function americanPhrase(phrase: string): string {
  return phrase.split(" ").map(word => americanSpelling(word) ?? word).join(" ");
}

let COMMON: string[] | null = null;
/** British words a reader is likely to be part way through. */
function commonBritish(): string[] {
  return COMMON ??= [
    ...OUR.split("|").flatMap(s => ["", "ed", "ing", "able", "ite", "hood"].map(end => `${s}our${end}`)),
    ...TRE.split("|").map(s => `${s}re`),
    ...DOUBLE_L.split("|").flatMap(s => ["", "un", "re"].flatMap(start => [`${start}${s}lled`, `${start}${s}lling`, `${start}${s}ller`])),
    ...ISE.split("|").flatMap(s => ["ised", "ising", "isation", "isable"].map(end => `${s}${end}`)),
    ...("amphitheatre epicentre grey sulphur plough snowplough mould smoulder storey understorey multistorey draught tyre kerb artefact "
      + "aluminium catalogue programme licence defence mollusc sceptic manoeuvre aeroplane woollen practise jewellery fibreglass "
      + "leukaemia palaeontology paediatric analyse paralyse catalyse ageing judgement acknowledgement speciality "
      + "unorganised disorganised unrecognised unauthorised destabilised").split(" "),
  ];
}

/**
 * The American start of a British word typed so far ("theatr" → "theate", "sulph" → "sulf"), or null.
 * Only for text past the letter where the two spellings part, so "thea" is left alone.
 */
export function americanStart(typed: string): string | null {
  if (typed.length < 4) return null;
  for (const british of commonBritish()) {
    if (!british.startsWith(typed)) continue;
    const us = americanSpelling(british);
    if (!us || us.startsWith(typed)) continue;
    return us.slice(0, Math.max(3, typed.length - Math.max(0, british.length - us.length)));
  }
  return null;
}
