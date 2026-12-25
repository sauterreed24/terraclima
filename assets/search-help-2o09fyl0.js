import{a as e,d as t,l as n,t as r}from"./places-DCS8UVJM.js";import{a as i,c as a,i as o,n as s,t as c}from"./place-search-FFEpy6Ss.js";import{P as l}from"./index-D44vgcn0.js";var u=`Phoenix|Arizona|33.45|-112.07|tucson-az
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
Cancún|Quintana Roo|21.16|-86.85|bacalar-mx`.split(`
`).map(e=>{let[t=``,n=``,r,i,a,o]=e.split(`|`);return{name:t,region:n,lat:Number(r),lon:Number(i),standInId:a||void 0,names:[t,...o?o.split(`,`):[]]}}),d=e=>t(e).trim();function f(t){let o=d(t);if(o.length<3)return[];let c=r.map(e=>n(e).nameCore.trim()),l=u.filter(t=>t.names.some(n=>{let r=d(n);if(o===r)return!c.includes(r);if(!o.startsWith(`${r} `))return!1;let i=o.slice(r.length+1);return i===d(t.region)||d(e[t.region]??``).split(` `).includes(i)}));if(l.length>0||o.length<5)return l;let f=i(r,t);if(f.mode===`exact`&&f.rankByPlace.size>0)return[];let p=[],m=a(o)+1;for(let e of u)for(let t of e.names){let n=d(t);if(n[0]!==o[0])continue;let r=s(o,n,m);r<m&&(p=[e],m=r)}return p.length>0&&[...f.rankByPlace.keys()].some(e=>{let t=n(e).name.trim();return[t,...t.split(` `)].some(e=>s(o,e,m)<=m)})?[]:p}function p(e,t=3){return r.map(t=>({place:t,miles:Math.round(l(e.lon,e.lat,t.lon,t.lat)/1.609344)})).sort((e,t)=>e.miles-t.miles).slice(0,t)}function m(e){return r.find(t=>t.id===e.standInId)??p(e,1)[0].place}var h={minWinterLowC:0},g=[[/\b(?:no|not|without|less) (?:too |so |very )?snowy(?: winters?)?\b/g,h],[/\b(?:no|not|without|less|avoid(?:ing)?|hates?|dislike|(?:tired|sick) of|anywhere but|(?:dont|do not) (?:want|like)) (?:too |so |very |a |the |to live |in |somewhere |someplace |anywhere |hot or |hot and )*(?:dry(?: or (?:hot|humid|cold|sunny|snowy|wet|rainy|windy))?|sunny|quiet|small towns?|(?:near|by|close to|on) (?:the )?(?:ocean|sea|beach|coast)|(?:mild|warm|cool) (?:winters?|summers?)|(?:four|4) seasons|gardening)\b/g,null],[/\b(?:no|not much|little|less|without|hate) snow\b|\bsnow ?free\b/g,h],[/\b(?:mild|milder|warm|warmer) (?:in )?(?:the )?winters?\b|\bwarm (?:in january|(?:all )?year round|all year)\b|\bno winters?\b|\bnot (?:too |so )?cold\b/g,h],[/\b(?:cool|cooler|mild) (?:in )?(?:the )?summers?\b|\bnot (?:too |so )?hot\b|\bno (?:extreme )?heat\b/g,{maxSummerHighC:26}],[/\b(?:not|less) (?:too |so )?humid\b|\b(?:no|low|less|without) humidity\b|\bdry (?:air|heat|climate|weather)\b|\bdry(?= (?:and|but|with|without|no|not|places?|somewhere|towns?)\b| ?$)|\b(?:somewhere|someplace|anywhere) dry\b/g,`dry-air`],[/\bsunny(?: winters?)?\b|\blots of sun(?:shine)?\b/g,`sunny-winters`],[/\b(?:near|by|close to|on) (?:the )?(?:ocean|sea|beach|coast)\b/g,`coastal-buffer`],[/\bquiet\b|\bsmall towns?\b/g,`quiet-small-town`],[/\b(?:four|4) seasons\b/g,`four-seasons`],[/\b(?:lots of|heavy) snow\b|\bsnowy(?: winters?)?\b/g,`snow-country`],[/\b(?:no|low|less|without) (?:(?:wild)?fires?(?: smoke)?|smoke)\b/g,`low-fire-smoke`],[/\bgardening\b/g,`gardenable`],[/\b(?:cheap|cheaper|affordable|inexpensive|low cost|low rent)\b/g,{maxHousingPressure:35}],[/\bdry(?= ?$)/g,`dry-air`],[/\bhot (?:in )?(?:the )?summers?\b|\b(?:no|not|without)\b(?= \S)/g,null]],_=/\b(?:no|not|without|like|i|we|want|need|live|to|a|an|the|and|but|or|with|in|for|of|near|very|too|really|place|places|somewhere|someplace|anywhere|town|towns|city)\b/g;function v(e){let t=d(e);if(t.includes(` `)&&r.some(e=>n(e).locality.includes(` ${t} `)))return null;let i=new Set,a={},o=!1;for(let[e,n]of g){let r=t.replace(e,` `).replace(/ +/g,` `);r!==t&&(t=r,o=!0,typeof n==`string`?i.add(n):n&&Object.assign(a,n))}return o?{presets:[...i],limits:a,rest:t.replace(_,` `).replace(/ +/g,` `).trim()}:null}var y={"cool-summers":`Cool summers`,"mild-winters":`Mild winters`,"sunny-winters":`Sunny winters`,"dry-air":`Dry air`,gardenable:`Gardenable`,"low-fire-smoke":`Low fire / smoke`,"four-seasons":`Four seasons`,"snow-country":`Snow country`,"coastal-buffer":`Coastal buffering`,"quiet-small-town":`Quiet / small-town`};function b(e){let t=d(e),n=(/\b(?:like|similar to) (.+)$/.exec(t)?.[1]??/^(.+) but /.exec(t)?.[1])?.split(/ (?:but|and|with|only|except)(?: |$)/)[0];if(!n)return null;let a=[...i(r,n).rankByPlace].sort((e,t)=>e[1]-t[1])[0];return a&&o(n,a[0])?a[0]:null}var x={costa:`coast`,cote:`coast`,playa:`beach`,playas:`beach`,plage:`beach`,montagne:`mountain`,montanas:`mountain`,montagnes:`mountain`,nieve:`snow`,neige:`snow`,niebla:`fog`,brouillard:`fog`,desierto:`desert`,selva:`rainforest`,bosque:`forest`,foret:`forest`,lago:`lake`,lac:`lake`,viento:`wind`,vent:`wind`,lluvia:`rain`,pluie:`rain`,volcan:`volcano`};function S(e){let t=d(e.normalize(`NFC`).replace(/montaña/gi,`montagne`));if(t===`bosque de niebla`||t===`bosque nublado`)return`cloud forest`;let n=t.split(` `).filter(e=>!/^(?:de|la|el|las|los|le|les|du)$/.test(e)),a=n.map(e=>Object.prototype.hasOwnProperty.call(x,e)?x[e]:``);if(n.length===0||a.includes(``))return``;let o=Math.min(1/0,...i(r,e).rankByPlace.values());return/montaña/i.test(e.normalize(`NFC`))||o>=c.namePart*100?a.join(` `):``}export{p as a,f as i,S as n,v as o,b as r,m as s,y as t};