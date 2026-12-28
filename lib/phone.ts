/**
 * Which country a phone number belongs to, so a WhatsApp link goes to the right person.
 *
 * A number written with its country code ("+44…", "0044…") is used as it is. A number written the way people
 * write it at home ("07700 900456") gets a country code only from a country the trip or the phone points to,
 * and only when the number has the shape of a mobile number there. Otherwise there is no link: a message to
 * a stranger in another country is worse than no shortcut.
 *
 * Pure, with no imports. Mobile shapes are the national number without the leading 0.
 */

interface Country {
  iso: string;
  /** Country calling code */
  cc: string;
  mobile: RegExp;
  /** Time zones that mean this country */
  zones: string[];
  /** Currencies used only here. USD, EUR and GBP are quoted everywhere, so they are in QUOTED instead. */
  money?: string;
}

const c = (iso: string, cc: string, mobile: RegExp, zones: string, money?: string): Country => ({ iso, cc, mobile, zones: zones.split(" "), money });

const COUNTRIES: Country[] = [
  c("IN", "91", /^[6-9]\d{9}$/, "Asia/Kolkata Asia/Calcutta", "INR"),
  c("NP", "977", /^9[678]\d{8}$/, "Asia/Kathmandu Asia/Katmandu", "NPR"),
  c("MY", "60", /^1\d{8,9}$/, "Asia/Kuala_Lumpur Asia/Kuching", "MYR"),
  c("GB", "44", /^7\d{9}$/, "Europe/London"),
  c("US", "1", /^[2-9]\d{2}[2-9]\d{6}$/, "America/New_York America/Chicago America/Denver America/Los_Angeles America/Phoenix America/Anchorage Pacific/Honolulu America/Toronto America/Vancouver America/Edmonton America/Winnipeg America/Halifax", "CAD"),
  c("AU", "61", /^4\d{8}$/, "Australia/Sydney Australia/Melbourne Australia/Brisbane Australia/Perth Australia/Adelaide Australia/Hobart Australia/Darwin", "AUD"),
  c("NZ", "64", /^2\d{7,9}$/, "Pacific/Auckland", "NZD"),
  c("SG", "65", /^[89]\d{7}$/, "Asia/Singapore", "SGD"),
  c("AE", "971", /^5\d{8}$/, "Asia/Dubai", "AED"),
  c("SA", "966", /^5\d{8}$/, "Asia/Riyadh", "SAR"),
  c("QA", "974", /^[3567]\d{7}$/, "Asia/Qatar", "QAR"),
  c("KW", "965", /^[569]\d{7}$/, "Asia/Kuwait", "KWD"),
  c("OM", "968", /^[79]\d{7}$/, "Asia/Muscat", "OMR"),
  c("BH", "973", /^[36]\d{7}$/, "Asia/Bahrain", "BHD"),
  c("TH", "66", /^[689]\d{8}$/, "Asia/Bangkok", "THB"),
  c("LK", "94", /^7\d{8}$/, "Asia/Colombo", "LKR"),
  c("ID", "62", /^8\d{8,11}$/, "Asia/Jakarta Asia/Makassar Asia/Jayapura Asia/Pontianak", "IDR"),
  c("PH", "63", /^9\d{9}$/, "Asia/Manila", "PHP"),
  c("VN", "84", /^[35789]\d{8}$/, "Asia/Ho_Chi_Minh Asia/Saigon", "VND"),
  c("JP", "81", /^[789]0\d{8}$/, "Asia/Tokyo", "JPY"),
  c("CN", "86", /^1[3-9]\d{9}$/, "Asia/Shanghai", "CNY"),
  c("HK", "852", /^[4-9]\d{7}$/, "Asia/Hong_Kong", "HKD"),
  c("PK", "92", /^3\d{9}$/, "Asia/Karachi", "PKR"),
  c("BD", "880", /^1\d{9}$/, "Asia/Dhaka", "BDT"),
  c("BT", "975", /^[17]7\d{6}$/, "Asia/Thimphu", "BTN"),
  c("MV", "960", /^[79]\d{6}$/, "Indian/Maldives", "MVR"),
  c("KE", "254", /^[17]\d{8}$/, "Africa/Nairobi", "KES"),
  c("TZ", "255", /^[67]\d{8}$/, "Africa/Dar_es_Salaam", "TZS"),
  c("UG", "256", /^7\d{8}$/, "Africa/Kampala", "UGX"),
  c("ZA", "27", /^[6-8]\d{8}$/, "Africa/Johannesburg", "ZAR"),
  c("NG", "234", /^[789]\d{9}$/, "Africa/Lagos", "NGN"),
  c("EG", "20", /^1\d{9}$/, "Africa/Cairo", "EGP"),
  c("TR", "90", /^5\d{9}$/, "Europe/Istanbul", "TRY"),
  c("DE", "49", /^1[5-7]\d{8,9}$/, "Europe/Berlin"),
  c("FR", "33", /^[67]\d{8}$/, "Europe/Paris"),
  c("IT", "39", /^3\d{8,9}$/, "Europe/Rome"),
  c("ES", "34", /^[67]\d{8}$/, "Europe/Madrid"),
  c("NL", "31", /^6\d{8}$/, "Europe/Amsterdam"),
  c("IE", "353", /^8\d{8}$/, "Europe/Dublin"),
  c("CH", "41", /^7\d{8}$/, "Europe/Zurich", "CHF"),
];

/** Regions that share another country's numbering */
const SAME_AS: Record<string, string> = { CA: "US", PR: "US" };
/** Money quoted far from home: a hint about where the clients are, weaker than where the phone is. The euro names no one country. */
const QUOTED: Record<string, string> = { USD: "US", GBP: "GB" };
/** India is where Orbit started: with India in play, ten digits on their own are an Indian number, as they always were. */
const HOME = "IN";
const HOME_ANY = /^[1-9]\d{9}$/;

const byIso = (iso: string) => COUNTRIES.find((x) => x.iso === (SAME_AS[iso] ?? iso));

/** The country a number with its code belongs to: the longest code that fits. */
function byCode(digits: string): Country | undefined {
  return COUNTRIES.filter((x) => digits.startsWith(x.cc)).sort((a, b) => b.cc.length - a.cc.length)[0];
}

/** Whether the number was written with a country code: a + in front, or 00. */
export function hasCountryCode(phone: string): boolean {
  return /^\s*\(?\s*(\+|00)/.test(phone);
}

/** The country ("GB") of a number written with its code, or null. */
export function countryOfNumber(phone: string): string | null {
  if (!hasCountryCode(phone)) return null;
  return byCode(phone.replace(/\D/g, "").replace(/^00/, ""))?.iso ?? null;
}

/** The country this phone or computer is set to: its time zone first, then the region of its language ("en-GB"). */
export function deviceRegion(timeZone?: string, locale?: string): string | null {
  let zone = timeZone;
  let lang = locale;
  try {
    zone ??= Intl.DateTimeFormat().resolvedOptions().timeZone;
    lang ??= typeof navigator === "undefined" ? undefined : navigator.language;
  } catch {
    /* an old browser: no region */
  }
  const z = zone ? COUNTRIES.find((x) => x.zones.includes(zone)) : undefined;
  if (z) return z.iso;
  try {
    const region = lang ? new Intl.Locale(lang).region : undefined;
    return region ? (byIso(region)?.iso ?? null) : null;
  } catch {
    return null;
  }
}

export interface DialHints {
  /** The agency's own number, as typed */
  agencyPhone?: string | null;
  /** What the trip is priced in */
  currency?: string | null;
  /** deviceRegion() */
  region?: string | null;
}

/**
 * The countries a number without a code may belong to, most likely first: the agency's own country (from its
 * number), the country of the trip's currency, where this phone is, then the country of a currency that is
 * quoted abroad (a safari priced in dollars).
 */
export function dialCountries(hints: DialHints): string[] {
  const money = hints.currency ?? "";
  const out = [hints.agencyPhone ? countryOfNumber(hints.agencyPhone) : null, COUNTRIES.find((x) => x.money === money)?.iso ?? null, hints.region ? (byIso(hints.region)?.iso ?? null) : null, QUOTED[money] ?? null].filter((x): x is string => !!x);
  const unique = [...new Set(out)];
  return unique.includes(HOME) ? [HOME, ...unique.filter((x) => x !== HOME)] : unique;
}

/**
 * The number with its country code and nothing else ("447700900456"), or null when the country can't be told.
 * `countries` is dialCountries(): where a number without a code may be from.
 */
export function intlNumber(phone: string, countries: string[] = []): string | null {
  const coded = hasCountryCode(phone);
  const digits = (coded ? phone.replace(/\(\s*0\s*\)/g, "") : phone).replace(/\D/g, "");
  if (coded) {
    let d = digits.replace(/^00/, "");
    // "+44 07700 900456": the home 0 was left in after the code
    const home = byCode(d);
    if (home && d[home.cc.length] === "0" && home.mobile.test(d.slice(home.cc.length + 1))) d = home.cc + d.slice(home.cc.length + 1);
    return d.length >= 8 && d.length <= 15 ? d : null;
  }
  const national = digits.replace(/^0/, "");
  const fits = (x: Country, n: string, first: boolean) => x.mobile.test(n) || (first && x.iso === HOME && HOME_ANY.test(n));
  for (const [i, iso] of countries.entries()) {
    const x = byIso(iso);
    if (!x) continue;
    if (fits(x, national, i === 0)) return x.cc + national;
    // The code is there without its +: "91 98220 11111", "1-415-555-0135"
    if (!digits.startsWith("0") && digits.startsWith(x.cc) && fits(x, digits.slice(x.cc.length), i === 0)) return digits;
  }
  // A full number that lost its + (sheets drop it): "447700900456"
  if (!digits.startsWith("0") && digits.length >= 11 && digits.length <= 15) {
    const x = COUNTRIES.filter((k) => digits.startsWith(k.cc) && k.mobile.test(digits.slice(k.cc.length)));
    if (x.length === 1) return digits;
  }
  return null;
}

/**
 * What is wrong with a number that travellers are to call, or null. It has to be dialled from abroad, so it
 * needs its country code: "98220 11111" rings nothing from a phone on a foreign network.
 */
export function callableProblem(phone: string): string | null {
  const p = phone.trim();
  if (!p) return null;
  const digits = p.replace(/\D/g, "");
  if (!hasCountryCode(p)) return "Start with the country code, like +91 98220 11111, so travellers abroad can call it";
  if (digits.length < 8 || digits.length > 17) return "Check the number: it looks too short or too long";
  return null;
}

