/**
 * Named landscapes and the atlas places that lie in them, so a search for the region leads to them
 * and not to a neighbour whose text happens to mention it ("okanagan" is not Winthrop). Searched as
 * locality. A region is listed only where the place is inside it; common names, not official limits.
 */
export const LANDSCAPE_REGIONS: Readonly<Record<string, string>> = {
  // Canada
  "Okanagan Valley": "osoyoos-bc summerland-bc penticton-bc kelowna-bc",
  "Vancouver Island": "victoria-bc tofino-bc tofino-ucluelet-corridor qualicum-bc",
  "Gulf Islands": "salt-spring-bc",
  "Queen Charlotte Islands": "haida-gwaii-bc",
  Kootenays: "nelson-bc creston-bc fernie-elk-valley-bc revelstoke-bc",
  Klondike: "dawson-city-yt",
  "Bay of Fundy": "grand-manan-nb wolfville-ns eastport-me",
  "Annapolis Valley": "wolfville-ns",
  Charlevoix: "baie-saint-paul-qc",
  "Eastern Townships Cantons-de-l'Est": "sutton-qc",
  "Niagara Peninsula": "niagara-on-the-lake",
  // United States: mountains and high country
  "Blue Ridge Mountains": "asheville-nc boone-nc highlands-nc black-mountain-nc tryon-nc clayton-ga big-meadows-va",
  "Great Smoky Mountains": "gatlinburg-tn",
  Shenandoah: "big-meadows-va",
  Ozarks: "eureka-springs-ar eminence-mo",
  Adirondacks: "lake-placid-ny",
  "White Mountains": "mount-washington-nh",
  "Green Mountains": "stowe-vt",
  Berkshires: "pittsfield-ma",
  "Mount Desert Island Acadia": "bar-harbor-me",
  "Finger Lakes": "ithaca-ny",
  "Eastern Sierra": "bishop-ca lone-pine-ca mammoth-lakes-ca",
  "Lake Tahoe": "truckee-ca",
  "Black Hills": "spearfish-sd rapid-city-sd",
  "San Luis Valley": "alamosa-co",
  "Teton Valley": "driggs-id",
  "Jackson Hole": "jackson-wy",
  "Methow Valley": "winthrop-wa",
  "Wallowa Mountains": "joseph-or",
  "Rogue Valley": "ashland-or medford-or",
  Driftless: "viroqua-wi galena-il",
  "Upper Peninsula": "marquette-mi houghton-mi grand-marais-mi",
  "Keweenaw Peninsula": "houghton-mi",
  // United States: coasts, islands and deserts
  "Olympic Peninsula": "forks-wa sequim-wa port-townsend-wa",
  "San Juan Islands": "friday-harbor-wa",
  "Columbia River Gorge": "hood-river-gorge hood-river-or",
  "Oregon Coast": "astoria-or cannon-beach-or brookings-or port-orford-cape-blanco-or",
  "Napa Valley": "napa-ca",
  "Channel Islands Catalina": "avalon-ca",
  "Coachella Valley": "palm-springs-ca",
  "Mojave Desert": "death-valley-ca st-george-ut",
  "Big Bend": "chisos-basin-tx",
  "Florida Keys": "key-west-fl",
  "Outer Banks": "nags-head-nc",
  "Eastern Shore Chesapeake Bay": "st-michaels-md",
  "Gulf Coast": "mobile-al ocean-springs-ms dauphin-island-al apalachicola-fl south-padre-tx corpus-christi-tx naples-fl campeche-mx",
  "Kenai Peninsula": "homer-ak",
  Maui: "kula-hi",
  Oahu: "honolulu-hi",
  Kauai: "hanalei-hi",
  // Mexico
  Bajio: "guanajuato-mx queretaro-mx san-miguel-de-allende-mx",
  "Copper Canyon Sierra Tarahumara": "creel-mx",
};

/** Place id → the landscapes it lies in, as one string. */
export const LANDSCAPES_BY_PLACE: Readonly<Record<string, string>> = (() => {
  const out: Record<string, string> = {};
  for (const [region, ids] of Object.entries(LANDSCAPE_REGIONS)) for (const id of ids.split(" ")) out[id] = out[id] ? `${out[id]} ${region}` : region;
  return out;
})();
