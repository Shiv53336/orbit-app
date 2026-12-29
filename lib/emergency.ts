import { SURE_PLACES } from "./emergencyPlaces";
import { pinsOfDay, zonesAround } from "./tripClock";
import type { LatLng, Trip } from "./types";

/** A number to ring in an emergency, and what it is sure to reach. */
export interface Emergency {
  number: string;
  what: string;
}

const ALL = "Police, ambulance, fire";
/** Where one of the services answers on another number too, the sheet does not promise that this one reaches all three */
const PLAIN = "Emergency number";

interface Country {
  /** The first is the one to ring when there is time for only one */
  numbers: Emergency[];
  /** Another number that reaches help for any emergency there: right to show beside a neighbour with the same one */
  also?: string;
}

/** `list` is "192 Ambulance; 190 Police". A number on its own reaches all three services. */
const say = (list: string, also?: string): Country => ({
  numbers: list.split("; ").map((n) => {
    const at = n.indexOf(" ");
    return at < 0 ? { number: n, what: ALL } : { number: n.slice(0, at), what: n.slice(at + 1) };
  }),
  ...(also ? { also } : {}),
});

const EU = say("112");
/**
 * Only countries we are sure of: a wrong emergency number is worse than none, so anywhere else the sheet shows the
 * numbers the agency saved and asks for the local one. Every number was read at an official source on 29 December 2026:
 * the "Getting help" page of the country in the United Kingdom's travel advice (gov.uk/foreign-travel-advice), the
 * European Commission's page on 112 for the EU, and where named here the country's own service.
 * Left out because the source did not settle one number for the whole country: Namibia, Zimbabwe, Dominican Republic.
 */
const NUMBERS: Record<string, Country> = {
  IN: say(`112 ${PLAIN}; 108 Ambulance`),
  // Europe. 112 works in every country of the EU
  AT: say("144 Ambulance; 133 Police; 122 Fire", "112"),
  BE: EU, BG: EU, HR: EU, CY: EU, CZ: EU, DK: EU, EE: EU, FI: EU, FR: EU, GR: EU, HU: EU, IE: EU, LV: EU, LT: EU, LU: EU, MT: EU, NL: EU, PL: EU, PT: EU, RO: EU, SK: EU, ES: EU, SE: EU,
  DE: say("112 Ambulance, fire; 110 Police", "112"),
  IT: say(`112 ${PLAIN}`),
  SI: say("112 Ambulance, fire; 113 Police", "112"),
  GB: EU, IS: EU, MC: EU, TR: EU, GE: EU, RU: EU, RS: EU, MD: EU,
  GI: say("999"),
  JE: say("999"),
  // 112 as well: alderney.gov.gg, part of the Bailiwick of Guernsey
  GG: say("999", "112"),
  UA: say("103 Ambulance; 102 Police; 101 Fire"),
  BY: say("103 Ambulance; 102 Police; 101 Fire"),
  // The source has no number for fire
  MK: say("194 Ambulance; 192 Police"),
  CH: say("144 Ambulance; 117 Police; 118 Fire", "112"),
  // 112 there too: landespolizei.li, its own police
  LI: say("144 Ambulance; 117 Police; 118 Fire", "112"),
  NO: say("113 Ambulance; 112 Police; 110 Fire"),
  // 112 for any emergency: visitandorra.com, the country's own site for visitors
  AD: say("116 Ambulance; 110 Police; 118 Fire", "112"),
  AL: say("127 Ambulance; 112 Police; 128 Fire"),
  BA: say("124 Ambulance; 122 Police; 123 Fire"),
  ME: say(`112 ${PLAIN}`),
  // The Americas
  US: say("911"),
  CA: say("911"),
  MX: say("911"),
  CR: say("911"),
  PA: say("911"),
  EC: say("911"),
  BR: say("192 Ambulance; 190 Police; 193 Fire"),
  AR: say("107 Ambulance; 911 Police; 100 Fire"),
  CL: say("131 Ambulance; 133 Police; 132 Fire"),
  CO: say("123 Ambulance, police; 119 Fire"),
  PE: say("106 Ambulance; 105 Police; 116 Fire"),
  // Asia
  JP: say("119 Ambulance, fire; 110 Police"),
  KR: say("119 Ambulance, fire; 112 Police"),
  TW: say("119 Ambulance, fire; 110 Police"),
  CN: say("120 Ambulance; 110 Police; 119 Fire"),
  HK: say("999"),
  TH: say(`191 ${PLAIN}; 1669 Ambulance; 1155 Tourist police; 199 Fire`),
  VN: say("115 Ambulance; 113 Police; 114 Fire"),
  KH: say("119 Ambulance; 117 Police; 118 Fire"),
  LA: say("1195 Ambulance; 1191 Police; 1190 Fire"),
  MM: say("192 Ambulance; 199 Police; 191 Fire"),
  MY: say("999 Ambulance, police; 994 Fire"),
  SG: say("995 Ambulance, fire; 999 Police"),
  BN: say("991 Ambulance; 993 Police; 995 Fire"),
  // 119: Indonesia's Ministry of Health
  ID: say("118 Ambulance; 119 Ambulance; 110 Police; 112 Fire"),
  PH: say("911"),
  // 1990: Sri Lanka's own ambulance service, 1990.lk
  LK: say("1990 Ambulance; 119 Police; 111 Fire"),
  NP: say("102 Ambulance; 100 Police; 1144 Tourist police; 101 Fire"),
  BT: say("112 Ambulance; 113 Police; 110 Fire"),
  BD: say("999"),
  PK: say("1122 Ambulance, fire; 15 Police"),
  MV: say("102 Ambulance; 119 Police; 118 Fire"),
  AM: say(`911 ${PLAIN}`),
  AZ: say("103 Ambulance; 102 Police; 101 Fire"),
  KZ: say("103 Ambulance; 102 Police; 101 Fire", "112"),
  UZ: say("103 Ambulance; 102 Police; 101 Fire", "112"),
  // The Middle East and Africa
  AE: say("998 Ambulance; 999 Police; 997 Fire"),
  SA: say("911"),
  QA: say("999"),
  OM: say("9999"),
  BH: say("999"),
  KW: say("112"),
  JO: say("911"),
  // With the Palestinian territories, as the source lists them
  IL: say("101 Ambulance; 100 Police; 102 Fire"),
  EG: say("123 Ambulance; 122 Police; 126 Tourist police; 180 Fire"),
  MA: say("150 Ambulance, fire; 190 Police; 177 Police outside towns"),
  TN: say("190 Ambulance; 197 Police; 193 Police outside towns; 198 Fire"),
  KE: say("999"),
  TZ: say("112"),
  UG: say("999"),
  RW: say("112 Ambulance, police; 111 Fire"),
  ZA: say("112 Any emergency, from a mobile; 10177 Ambulance, fire; 10111 Police"),
  BW: say("997 Ambulance; 999 Police; 998 Fire"),
  ZM: say("992 Ambulance; 991 Police; 993 Fire"),
  MU: say("999"),
  SC: say("999"),
  // Oceania
  AU: say("000"),
  NZ: say("111"),
  FJ: say("911"),
};

/** The time zones of each country, as the table of places names them. A zone that is not here is a country we don't know. */
const ZONES: Record<string, string> = {
  IN: "Asia/Kolkata",
  AT: "Europe/Vienna", BE: "Europe/Brussels", BG: "Europe/Sofia", HR: "Europe/Zagreb", CY: "Asia/Nicosia", CZ: "Europe/Prague", DK: "Europe/Copenhagen", EE: "Europe/Tallinn", FI: "Europe/Helsinki",
  FR: "Europe/Paris", GR: "Europe/Athens", HU: "Europe/Budapest", IE: "Europe/Dublin", LV: "Europe/Riga", LT: "Europe/Vilnius", LU: "Europe/Luxembourg", MT: "Europe/Malta", NL: "Europe/Amsterdam",
  PL: "Europe/Warsaw", PT: "Europe/Lisbon Atlantic/Madeira Atlantic/Azores", RO: "Europe/Bucharest", SK: "Europe/Bratislava", ES: "Europe/Madrid Atlantic/Canary Africa/Ceuta", SE: "Europe/Stockholm",
  DE: "Europe/Berlin Europe/Busingen", IT: "Europe/Rome Europe/Vatican Europe/San_Marino", SI: "Europe/Ljubljana", GB: "Europe/London", IS: "Atlantic/Reykjavik", MC: "Europe/Monaco", TR: "Europe/Istanbul",
  MD: "Europe/Chisinau", GI: "Europe/Gibraltar", JE: "Europe/Jersey", GG: "Europe/Guernsey", UA: "Europe/Kiev Europe/Kyiv Europe/Uzhgorod Europe/Zaporozhye", BY: "Europe/Minsk", MK: "Europe/Skopje",
  GE: "Asia/Tbilisi", RS: "Europe/Belgrade", CH: "Europe/Zurich", LI: "Europe/Vaduz", NO: "Europe/Oslo", AD: "Europe/Andorra", AL: "Europe/Tirane", BA: "Europe/Sarajevo", ME: "Europe/Podgorica",
  RU: "Europe/Moscow Europe/Kaliningrad Europe/Samara Europe/Volgograd Europe/Saratov Europe/Kirov Europe/Astrakhan Europe/Ulyanovsk Asia/Yekaterinburg Asia/Omsk Asia/Novosibirsk Asia/Barnaul Asia/Tomsk Asia/Novokuznetsk Asia/Krasnoyarsk Asia/Irkutsk Asia/Chita Asia/Yakutsk Asia/Khandyga Asia/Ust-Nera Asia/Vladivostok Asia/Sakhalin Asia/Magadan Asia/Srednekolymsk Asia/Kamchatka Asia/Anadyr",
  US: "America/New_York America/Detroit America/Kentucky/* America/Indiana/* America/Chicago America/Menominee America/North_Dakota/* America/Denver America/Boise America/Phoenix America/Los_Angeles America/Anchorage America/Juneau America/Sitka America/Yakutat America/Nome America/Adak Pacific/Honolulu",
  CA: "America/Toronto America/Thunder_Bay America/Atikokan America/Iqaluit America/Pangnirtung America/Winnipeg America/Rankin_Inlet America/Regina America/Edmonton America/Cambridge_Bay America/Yellowknife America/Creston America/Dawson_Creek America/Fort_Nelson America/Vancouver America/Whitehorse America/Dawson America/Halifax America/Glace_Bay America/Moncton America/Goose_Bay America/Blanc-Sablon America/St_Johns",
  MX: "America/Mexico_City America/Merida America/Cancun America/Mazatlan America/Bahia_Banderas America/Monterrey America/Matamoros America/Tijuana America/Hermosillo America/Chihuahua America/Ojinaga",
  CR: "America/Costa_Rica", PA: "America/Panama", EC: "America/Guayaquil Pacific/Galapagos",
  BR: "America/Sao_Paulo America/Campo_Grande America/Cuiaba America/Bahia America/Maceio America/Recife America/Noronha America/Fortaleza America/Araguaina America/Belem America/Santarem America/Manaus America/Boa_Vista America/Porto_Velho America/Eirunepe America/Rio_Branco",
  AR: "America/Argentina/*", CL: "America/Santiago America/Punta_Arenas Pacific/Easter", CO: "America/Bogota", PE: "America/Lima",
  JP: "Asia/Tokyo", KR: "Asia/Seoul", TW: "Asia/Taipei", CN: "Asia/Shanghai Asia/Urumqi", HK: "Asia/Hong_Kong", TH: "Asia/Bangkok", VN: "Asia/Ho_Chi_Minh Asia/Saigon", KH: "Asia/Phnom_Penh", LA: "Asia/Vientiane", MM: "Asia/Yangon",
  MY: "Asia/Kuala_Lumpur Asia/Kuching", SG: "Asia/Singapore", BN: "Asia/Brunei", ID: "Asia/Jakarta Asia/Pontianak Asia/Makassar Asia/Jayapura", PH: "Asia/Manila", LK: "Asia/Colombo", NP: "Asia/Kathmandu", BT: "Asia/Thimphu",
  BD: "Asia/Dhaka", PK: "Asia/Karachi", MV: "Indian/Maldives", AM: "Asia/Yerevan", AZ: "Asia/Baku", KZ: "Asia/Almaty Asia/Qostanay Asia/Qyzylorda Asia/Aqtobe Asia/Aqtau Asia/Atyrau Asia/Oral", UZ: "Asia/Tashkent Asia/Samarkand",
  AE: "Asia/Dubai", SA: "Asia/Riyadh", QA: "Asia/Qatar", OM: "Asia/Muscat", BH: "Asia/Bahrain", KW: "Asia/Kuwait", JO: "Asia/Amman", IL: "Asia/Jerusalem Asia/Hebron Asia/Gaza", EG: "Africa/Cairo", MA: "Africa/Casablanca", TN: "Africa/Tunis",
  KE: "Africa/Nairobi", TZ: "Africa/Dar_es_Salaam", UG: "Africa/Kampala", RW: "Africa/Kigali", ZA: "Africa/Johannesburg", BW: "Africa/Gaborone", ZM: "Africa/Lusaka", MU: "Indian/Mauritius", SC: "Indian/Mahe",
  AU: "Australia/*", NZ: "Pacific/Auckland Pacific/Chatham", FJ: "Pacific/Fiji",
};
const OF_ZONE = new Map(Object.entries(ZONES).flatMap(([iso, zones]) => zones.split(" ").map((z) => [z, iso] as const)));

/** The table writes the north of Vietnam, Hanoi with it, under Bangkok's clock. East of Thailand and north of it is Vietnam. */
const northVietnam = (c: LatLng) => c.lat >= 20.5 || (c.lat >= 18.6 && c.lng >= 102) || (c.lat >= 16.9 && c.lng >= 105);

/** The country of a time zone, "?" when it is one we have no numbers for */
function countryOf(zone: string, c: LatLng): string {
  if (zone === "Asia/Bangkok" && northVietnam(c)) return "VN";
  return OF_ZONE.get(zone) ?? OF_ZONE.get(zone.replace(/\/[^/]+$/, "/*")) ?? "?";
}

/**
 * The table of zones is coarse: it has Tulcan, in Ecuador, 90 km inside Colombia. Closer to another country than this,
 * only a number that is right in both is shown, but for the places in lib/emergencyPlaces.ts.
 */
const UNSURE_KM = 100;
/** India's border was checked by hand, with the exceptions under NOT_INDIA: Benapole, in Bangladesh, is 17 km inside */
const NEAR_KM = 18;

/** Places abroad that the table has in India further in than that: south, west, north, east */
const NOT_INDIA = [
  [21.9, 91.85, 23.7, 92.35], // Bangladesh: Khagrachhari, Sajek
  [26.75, 91.35, 27, 91.65], // Bhutan: Samdrup Jongkhar
  [23.28, 93.34, 23.42, 93.5], // Myanmar: Rikhawdar
];

const inside = (c: LatLng, [south, west, north, east]: number[]) => c.lat >= south && c.lat <= north && c.lng >= west && c.lng <= east;

/** Whether `number` reaches help for any emergency in this country */
const anyHelp = (iso: string, number: string) => {
  const x = NUMBERS[iso];
  return x?.also === number || !!x?.numbers.some((n) => n.number === number && (n.what === ALL || n.what === PLAIN));
};

/** The countries a place may be in: one when that is sure. "?" is among them when one of them is not known. */
function countriesOf(c: LatLng): string[] {
  const sure = SURE_PLACES.find((p) => inside(c, [p.south, p.west, p.north, p.east]));
  if (sure) return [sure.iso];
  const near = [...new Set(zonesAround(c, NEAR_KM).map((z) => countryOf(z, c)))];
  if (near.length === 1 && near[0] === "IN") return near;
  const far = [...new Set(zonesAround(c, UNSURE_KM).map((z) => countryOf(z, c)))];
  // In that part of Europe a slip over the border does no harm: 112 is answered on every side
  return near.length === 1 && far.every((iso) => anyHelp(iso, "112")) ? near : far;
}

/** The one country a place is surely in, as "IN"; null near a border or where Orbit has no numbers. */
export function landOf(c: LatLng): string | null {
  const lands = countriesOf(c);
  return lands.length === 1 && lands[0] !== "?" ? lands[0] : null;
}

/**
 * The numbers to ring where the trip is on this day, from the places on its plan, never from the phone (the desk may
 * be in another country). None when the country is not known or not sure: a day that crosses a border, or a place so
 * close to one that the numbers of the wrong side might show. A number that is right on every side is still shown.
 */
export function emergencyNumbers(trip: Pick<Trip, "days">, dayIdx: number): Emergency[] {
  const pins = pinsOfDay(trip.days, dayIdx);
  if (!pins.length || pins.some((c) => NOT_INDIA.some((box) => inside(c, box)))) return [];
  const lands = [...new Set(pins.flatMap(countriesOf))];
  if (!lands.length || lands.some((iso) => !NUMBERS[iso])) return [];
  const [own, ...others] = lands;
  const mine = NUMBERS[own].numbers;
  const both = mine.flatMap((n) => {
    if (others.every((iso) => NUMBERS[iso].numbers.some((x) => x.number === n.number && x.what === n.what))) return [n];
    return anyHelp(own, n.number) && others.every((iso) => anyHelp(iso, n.number)) ? [{ number: n.number, what: PLAIN }] : [];
  });
  // Two neighbours may share only the number of the police: half a list says too little, so say nothing
  if (both.length && !both.some((n) => /ambulance|emergency/i.test(n.what))) return [];
  const also = NUMBERS[own].also;
  // Not listed first in its own country, but right in all of them: Switzerland's 112 beside France
  return both.length || !also || !others.every((iso) => anyHelp(iso, also)) ? both : [{ number: also, what: PLAIN }];
}
