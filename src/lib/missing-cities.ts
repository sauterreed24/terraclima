// Large cities people type that have no atlas entry. Loaded with the search
// suggestions, never on first load.
//
// name | state, province | lat | lon | stand-in | other names
//
// The stand-in is the atlas place offered as a home base: one within reach with a
// similar climate, chosen by comparing January nights, July afternoons and rain
// (Las Vegas: St. George, not Mount Charleston 27 miles away in the mountains).
// Without one, the nearest place already fits.
const TABLE = `
Phoenix|Arizona|33.45|-112.07|tucson-az
Mesa|Arizona|33.42|-111.83|tucson-az
Scottsdale|Arizona|33.49|-111.92|tucson-az
Las Vegas|Nevada|36.17|-115.14|st-george-ut|Vegas
Reno|Nevada|39.53|-119.81|bishop-ca
Los Angeles|California|34.05|-118.24|santa-barbara-ca
San Diego|California|32.72|-117.16|avalon-ca
San Francisco|California|37.77|-122.42|monterey-ca|Bay Area
San Jose|California|37.34|-121.89|napa-ca
Sacramento|California|38.58|-121.49|paso-robles-ca
Fresno|California|36.74|-119.79|paso-robles-ca
Bakersfield|California|35.37|-119.02|paso-robles-ca
Seattle|Washington|47.61|-122.33|victoria-bc
Tacoma|Washington|47.25|-122.44|victoria-bc
Portland|Oregon|45.52|-122.68
Eugene|Oregon|44.05|-123.09|hood-river-or
Boise|Idaho|43.62|-116.20|lewiston-id
Salt Lake City|Utah|40.76|-111.89|logan-ut|Salt Lake
Denver|Colorado|39.74|-104.99
Colorado Springs|Colorado|38.83|-104.82|boulder-co
Fort Collins|Colorado|40.59|-105.08
Albuquerque|New Mexico|35.08|-106.65|roswell-nm
El Paso|Texas|31.76|-106.49|fort-davis-tx
Dallas|Texas|32.78|-96.80|austin-tx
Fort Worth|Texas|32.76|-97.33|austin-tx|Ft Worth,DFW
Houston|Texas|29.76|-95.37|new-orleans-la
San Antonio|Texas|29.42|-98.49
Amarillo|Texas|35.20|-101.83
Oklahoma City|Oklahoma|35.47|-97.52
Tulsa|Oklahoma|36.15|-95.99
Wichita|Kansas|37.69|-97.34
Kansas City|Missouri|39.10|-94.58
St. Louis|Missouri|38.63|-90.20||Saint Louis
Omaha|Nebraska|41.26|-95.93
Lincoln|Nebraska|40.81|-96.70
Minneapolis|Minnesota|44.98|-93.27|viroqua-wi|Twin Cities
St. Paul|Minnesota|44.95|-93.09|viroqua-wi|Saint Paul
Milwaukee|Wisconsin|43.04|-87.91
Madison|Wisconsin|43.07|-89.40
Green Bay|Wisconsin|44.51|-88.02
Chicago|Illinois|41.88|-87.63
Indianapolis|Indiana|39.77|-86.16
Detroit|Michigan|42.33|-83.05
Grand Rapids|Michigan|42.96|-85.67
Cleveland|Ohio|41.50|-81.69
Columbus|Ohio|39.96|-83.00
Cincinnati|Ohio|39.10|-84.51
Louisville|Kentucky|38.25|-85.76
Lexington|Kentucky|38.04|-84.50
Nashville|Tennessee|36.16|-86.78
Memphis|Tennessee|35.15|-90.05
Knoxville|Tennessee|35.96|-83.92|chattanooga-tn
Little Rock|Arkansas|34.75|-92.29|broken-bow-ok
Baton Rouge|Louisiana|30.45|-91.19
Birmingham|Alabama|33.52|-86.80|chattanooga-tn
Atlanta|Georgia|33.75|-84.39|chattanooga-tn
Miami|Florida|25.76|-80.19
Tampa|Florida|27.95|-82.46
Orlando|Florida|28.54|-81.38|naples-fl
Jacksonville|Florida|30.33|-81.66
Charlotte|North Carolina|35.23|-80.84|columbia-sc
Raleigh|North Carolina|35.78|-78.64|columbia-sc
Richmond|Virginia|37.54|-77.44|washington-dc
Virginia Beach|Virginia|36.85|-75.98
Baltimore|Maryland|39.29|-76.61
Philadelphia|Pennsylvania|39.95|-75.17||Philly
Pittsburgh|Pennsylvania|40.44|-80.00
New York City|New York|40.71|-74.01||NYC,New York NY,Brooklyn,Manhattan
Newark|New Jersey|40.74|-74.17
Albany|New York|42.65|-73.76
Rochester|New York|43.16|-77.61|buffalo-ny
Boston|Massachusetts|42.36|-71.06
Providence|Rhode Island|41.82|-71.41
Hartford|Connecticut|41.76|-72.68|mystic-ct
Portland|Maine|43.66|-70.26|bar-harbor-me
Sioux Falls|South Dakota|43.55|-96.73
Fargo|North Dakota|46.88|-96.79|bismarck-nd
Billings|Montana|45.78|-108.50
Vancouver|British Columbia|49.28|-123.12|salt-spring-bc
Calgary|Alberta|51.05|-114.07
Edmonton|Alberta|53.55|-113.49
Saskatoon|Saskatchewan|52.13|-106.67
Regina|Saskatchewan|50.45|-104.62
Winnipeg|Manitoba|49.90|-97.14
Toronto|Ontario|43.65|-79.38
Ottawa|Ontario|45.42|-75.70|burlington-vt
Hamilton|Ontario|43.26|-79.87
Montréal|Quebec|45.50|-73.57
Quebec City|Quebec|46.81|-71.21||Ville de Québec
Moncton|New Brunswick|46.09|-64.77|charlottetown-pei
Mexico City|Mexico|19.43|-99.13|puebla-mx|Ciudad de México,CDMX
Guadalajara|Jalisco|20.67|-103.35
Tijuana|Baja California|32.51|-117.04|ensenada-mx
Mexicali|Baja California|32.62|-115.45
Ciudad Juárez|Chihuahua|31.69|-106.42|fort-davis-tx|Juárez
León|Guanajuato|21.12|-101.69
Torreón|Coahuila|25.54|-103.41
Culiacán|Sinaloa|24.81|-107.39
Acapulco|Guerrero|16.85|-99.82|puerto-escondido-mx
Cancún|Quintana Roo|21.16|-86.85|bacalar-mx
`;

export interface MissingCity {
  name: string;
  region: string;
  lat: number;
  lon: number;
  standInId?: string;
  names: readonly string[];
}

export const MISSING_CITIES: readonly MissingCity[] = TABLE.trim().split("\n").map(line => {
  const [name = "", region = "", lat, lon, standInId, others] = line.split("|");
  return { name, region, lat: Number(lat), lon: Number(lon), standInId: standInId || undefined, names: [name, ...(others ? others.split(",") : [])] };
});
