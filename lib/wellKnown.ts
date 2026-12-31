import type { PlaceHit } from "./geo";
import { nearList } from "./nearPlaces";
import { placeCase } from "./placeCase";
import { knownPin, plain } from "./silhouette";

/**
 * A place Orbit knows (lib/silhouette.ts), as a row for a search that has only others of its name. The search can leave
 * out the one everybody means: Aurangabad near Ajanta, Kashmir. The row names the country, like every other one.
 */

/** The countries of the places that lib/nearPlaces.ts does not offer. One name for each pin is enough. */
const ALSO_IN: Record<string, string> = {
  India:
    "ahmedabad, gurgaon, noida, navi mumbai, nagpur, surat, thar, solang, rohtang, keylong, amarnath, hemkund, char dham, zanskar, ponmudi, yelagiri, kufri, tso moriri, pawna, kota, patna, yadadri, nanded, aurangabad, gopalpur, digha, kashid, andaman, lakshadweep",
  "Vatican City": "vatican",
  Serbia: "belgrade",
  Ukraine: "kyiv, lviv",
  Russia: "moscow, saint petersburg, baikal",
  Malta: "valletta",
  Cuba: "havana",
  Ecuador: "quito",
  "United States": "houston, dallas, atlanta, alaska, denali, crater lake, santa monica, hawaii, maui, kauai, puerto rico, sequoia, olympic national park, great smoky mountains",
  China: "hong kong, macau, tibet, sanya",
  Singapore: "singapore",
  Qatar: "doha",
  Bahrain: "bahrain",
  Kuwait: "kuwait",
  Israel: "tel aviv, jerusalem",
  Bangladesh: "dhaka",
  Pakistan: "karachi, islamabad, lahore",
  Australia: "perth, adelaide, bondi",
  Chile: "santiago, atacama, patagonia",
  Panama: "panama city",
  Finland: "helsinki, lapland",
  Japan: "arashiyama, mount fuji, okinawa",
  Myanmar: "yangon, mandalay, bagan, inle",
  Cambodia: "phnom penh, siem reap",
  Algeria: "algiers",
  Syria: "damascus",
  Lebanon: "beirut, baalbek",
  Iraq: "baghdad",
  Iran: "isfahan, shiraz, tehran, yazd, persepolis",
  "United Arab Emirates": "dubai desert",
  Namibia: "namib",
  Mongolia: "gobi",
  Nepal: "everest, annapurna",
  Tanzania: "kilimanjaro",
  Switzerland: "jungfrau",
  Iceland: "iceland",
  Norway: "svalbard",
  Greenland: "greenland",
  Portugal: "madeira, azores",
  Italy: "como, roman forum, tuscany",
  "North Macedonia": "ohrid",
  Ethiopia: "lalibela",
  Maldives: "maldives",
  "South Korea": "jeju",
  Greece: "crete, rhodes, corfu, zakynthos",
  France: "corsica, provence, disneyland paris",
  Spain: "mallorca, menorca, tenerife, gran canaria, lanzarote",
  Albania: "saranda",
  Cyprus: "paphos, ayia napa",
  Mauritius: "mauritius",
  Seychelles: "seychelles",
  "Cape Verde": "cape verde",
  Mexico: "cabo san lucas, puerto vallarta",
  Belize: "belize",
  Bahamas: "bahamas",
  Jamaica: "jamaica",
  Barbados: "barbados",
  Aruba: "aruba",
  "Dominican Republic": "punta cana",
  "Saint Lucia": "saint lucia",
  Fiji: "fiji",
  "French Polynesia": "bora bora, tahiti",
  Indonesia: "raja ampat",
  Uganda: "bwindi",
  Botswana: "okavango",
  Zimbabwe: "victoria falls",
  Brazil: "amazon",
};
/** Names that share their pin with a place in another country */
const OWN_COUNTRY: Record<string, string> = { monaco: "Monaco" };

/**
 * One place with two names, where the map search may have only one of them. Never two places that only share a pin
 * (Capri and Sorrento). lib/silhouette.ts has all of them too.
 */
const RENAMED =
  "mumbai|bombay, bangalore|bengaluru, chennai|madras, kolkata|calcutta, gurgaon|gurugram, varanasi|banaras|benares|kashi, prayagraj|allahabad, aurangabad|chhatrapati sambhajinagar|chhatrapati sambhaji nagar, pondicherry|puducherry|pondy, mysore|mysuru, kochi|cochin, trivandrum|thiruvananthapuram, kozhikode|calicut, mangalore|mangaluru, alleppey|alappuzha, ooty|udhagamandalam, coorg|kodagu, chikmagalur|chikkamagaluru|chikkamagalur, bijapur|vijayapura, mahabalipuram|mamallapuram, trichy|tiruchirappalli, thanjavur|tanjore, vadodara|baroda, vizag|visakhapatnam, nashik|nasik, alibaug|alibag, panaji|panjim, cherrapunji|sohra, chittorgarh|chittaurgarh, rameswaram|rameshwaram, dharamshala|dharamsala, sonamarg|sonmarg, yadadri|yadagirigutta, athirappilly|athirapally, ranthambore|ranthambhore, kutch|kachchh, " +
  "ho chi minh city|saigon, yangon|rangoon, xian|xi an, da nang|danang, da lat|dalat, ha long|halong, koh samui|ko samui|samui, phi phi|koh phi phi, mount fuji|mt fuji|fuji, kyiv|kiev, saint petersburg|st petersburg, florence|firenze, venice|venezia, milan|milano, turin|torino, naples|napoli, rome|roma, tuscany|toscana, vienna|wien, lisbon|lisboa, seville|sevilla, cologne|koln, munich|munchen, lucerne|luzern, bruges|brugge, prague|praha, mallorca|majorca, st tropez|saint tropez, vatican|vatican city, marrakech|marrakesh, fez|fes, isfahan|esfahan, mecca|makkah, medina|madinah, cusco|cuzco, quebec|quebec city, new york|new york city|nyc, washington|washington dc, las vegas|vegas, rio|rio de janeiro, saint lucia|st lucia, uluru|ayers rock, masai mara|maasai mara, andaman|andamans|andaman islands, sundarbans|sundarban";

/** Names whose capitals and signs can't be worked out */
const WRITTEN: Record<string, string> = { nyc: "NYC", ebc: "EBC", "washington dc": "Washington DC", "cote d azur": "Côte d'Azur", "xi an": "Xi'an" };

let names: Map<string, string[]> | null = null;
/** What else a place is called ("bombay" for Mumbai), in small letters */
export function otherNames(name: string): string[] {
  names ??= new Map(RENAMED.split(", ").flatMap((g) => g.split("|").map((n, _, all) => [n, all.filter((x) => x !== n)] as const)));
  return names.get(plain(name)) ?? [];
}

const at = (p: { lat: number; lng: number }) => `${p.lat},${p.lng}`;
let countries: Map<string, string> | null = null;

/** The place Orbit knows by this name, or null */
export function wellKnown(name: string): PlaceHit | null {
  const q = plain(name);
  const near = nearList().find((p) => plain(p.name) === q);
  const coords = near?.coords ?? knownPin(name);
  if (!coords) return null;
  countries ??= new Map([...nearList().map((p) => [at(p.coords), p.country] as const), ...Object.entries(ALSO_IN).flatMap(([country, list]) => list.split(", ").map((n) => [at(knownPin(n)!), country] as const))]);
  return { label: near?.name ?? WRITTEN[q] ?? placeCase(q), detail: OWN_COUNTRY[q] ?? countries.get(at(coords)) ?? "", coords, kind: "place:town" };
}
