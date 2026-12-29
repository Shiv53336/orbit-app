/**
 * The examples an agency sees while it sets itself up, from the country its phone is in: a name, a city, a
 * number and a trip. Only examples: nothing here is saved, and none of it is a real agency or a number in use.
 */

export interface AgencyExample {
  name: string;
  city: string;
  phone: string;
  /** The trip shown under "How travellers see you" while the agency has none coming up */
  trip: string;
  art: string;
}

const ANYWHERE: AgencyExample = { name: "Blue Kite Travel", city: "Your city", phone: "With country code", trip: "Week by the sea", art: "/art/coast.jpg" };

/** Each country's calling code and a city people there know. A few keep numbers for examples like these, and only those are written out. */
const PLACES: Record<string, [code: string, city: string, number?: string]> = {
  IN: ["91", "Pune", "90000 20001"],
  US: ["1", "Austin", "202 555 0143"],
  CA: ["1", "Calgary", "604 555 0143"],
  GB: ["44", "Leeds", "7700 900123"],
  AU: ["61", "Brisbane", "491 570 006"],
  AE: ["971", "Dubai"],
  AR: ["54", "Córdoba"],
  AT: ["43", "Graz"],
  BD: ["880", "Dhaka"],
  BE: ["32", "Ghent"],
  BH: ["973", "Manama"],
  BR: ["55", "Recife"],
  BT: ["975", "Thimphu"],
  CH: ["41", "Basel"],
  CL: ["56", "Valparaíso"],
  CN: ["86", "Chengdu"],
  CO: ["57", "Medellín"],
  CZ: ["420", "Brno"],
  DE: ["49", "Leipzig"],
  DK: ["45", "Aarhus"],
  EG: ["20", "Cairo"],
  ES: ["34", "Valencia"],
  FI: ["358", "Tampere"],
  FR: ["33", "Lyon"],
  GH: ["233", "Accra"],
  GR: ["30", "Thessaloniki"],
  HK: ["852", "Hong Kong"],
  HU: ["36", "Pécs"],
  ID: ["62", "Bandung"],
  IE: ["353", "Cork"],
  IL: ["972", "Haifa"],
  IT: ["39", "Bologna"],
  JO: ["962", "Amman"],
  JP: ["81", "Osaka"],
  KE: ["254", "Nairobi"],
  KR: ["82", "Busan"],
  KW: ["965", "Kuwait City"],
  LK: ["94", "Kandy"],
  MA: ["212", "Fez"],
  MV: ["960", "Malé"],
  MX: ["52", "Puebla"],
  MY: ["60", "Ipoh"],
  NG: ["234", "Lagos"],
  NL: ["31", "Utrecht"],
  NO: ["47", "Bergen"],
  NP: ["977", "Pokhara"],
  NZ: ["64", "Wellington"],
  OM: ["968", "Muscat"],
  PE: ["51", "Arequipa"],
  PH: ["63", "Cebu"],
  PK: ["92", "Lahore"],
  PL: ["48", "Gdańsk"],
  PT: ["351", "Porto"],
  QA: ["974", "Doha"],
  RO: ["40", "Cluj"],
  SA: ["966", "Jeddah"],
  SE: ["46", "Malmö"],
  SG: ["65", "Singapore"],
  TH: ["66", "Chiang Mai"],
  TR: ["90", "Izmir"],
  TW: ["886", "Taichung"],
  TZ: ["255", "Arusha"],
  UG: ["256", "Kampala"],
  VN: ["84", "Da Nang"],
  ZA: ["27", "Durban"],
};

/** The examples for a country, from its two letters. Where the country is not known, they fit anywhere. */
export function agencyExample(region: string | null | undefined): AgencyExample {
  const place = PLACES[region ?? ""];
  if (!place) return ANYWHERE;
  const [code, city, number] = place;
  const at = { ...ANYWHERE, city, phone: `+${code} ${number ?? "and your number"}` };
  return region === "IN" ? { ...at, name: "Shree Yatra Travels", trip: "Kashi yatra", art: "/art/river.jpg" } : at;
}
