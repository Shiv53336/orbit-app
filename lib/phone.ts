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
  c("TR", "90", /^5\d{9}$/, "Europe/Istanbul Asia/Istanbul", "TRY"),
  c("DE", "49", /^1[5-7]\d{8,9}$/, "Europe/Berlin"),
  c("FR", "33", /^[67]\d{8}$/, "Europe/Paris"),
  c("IT", "39", /^3\d{8,9}$/, "Europe/Rome"),
  c("ES", "34", /^[67]\d{8}$/, "Europe/Madrid Atlantic/Canary Africa/Ceuta"),
  c("NL", "31", /^6\d{8}$/, "Europe/Amsterdam"),
  c("IE", "353", /^8\d{8}$/, "Europe/Dublin"),
  c("CH", "41", /^7\d{8}$/, "Europe/Zurich", "CHF"),
  // ITU national numbering plans (T0202): Mexico and Colombia have ten digits, Colombia's mobiles start with 3; Brazil has
  // two of an area and nine that start with 9. Mexico's mobiles and landlines cannot be told apart, and have no 1 any more.
  c("MX", "52", /^[1-9]\d{9}$/, "America/Mexico_City America/Cancun America/Merida America/Monterrey America/Matamoros America/Chihuahua America/Ciudad_Juarez America/Ojinaga America/Mazatlan America/Bahia_Banderas America/Hermosillo America/Tijuana", "MXN"),
  c("CO", "57", /^3\d{9}$/, "America/Bogota", "COP"),
  c("BR", "55", /^[1-9][1-9]9\d{8}$/, "America/Sao_Paulo America/Bahia America/Fortaleza America/Recife America/Belem America/Maceio America/Araguaina America/Santarem America/Manaus America/Boa_Vista America/Porto_Velho America/Cuiaba America/Campo_Grande America/Rio_Branco America/Eirunepe America/Noronha", "BRL"),
  c("KR", "82", /^10\d{8}$/, "Asia/Seoul", "KRW"),
  c("PE", "51", /^9\d{8}$/, "America/Lima", "PEN"),
  c("CL", "56", /^9\d{8}$/, "America/Santiago America/Punta_Arenas America/Coyhaique Pacific/Easter", "CLP"),
  c("EC", "593", /^9\d{8}$/, "America/Guayaquil Pacific/Galapagos"),
  // Known, so nobody there is taken for an American, and never guessed: from abroad a mobile needs a 9 that is not typed at home
  c("AR", "54", /(?!)/, "America/Argentina/Buenos_Aires America/Buenos_Aires America/Argentina/Cordoba America/Cordoba America/Argentina/Salta America/Argentina/Tucuman America/Argentina/Mendoza America/Mendoza America/Argentina/Jujuy America/Jujuy America/Argentina/Catamarca America/Catamarca America/Argentina/La_Rioja America/Argentina/San_Juan America/Argentina/San_Luis America/Argentina/Rio_Gallegos America/Argentina/Ushuaia", "ARS"),
  c("VE", "58", /(?!)/, "America/Caracas", "VES"),
  // With Kazakhstan, which shares its numbering: mobiles there start with 7
  c("RU", "7", /^(9\d|7[0-9])\d{8}$/, "Europe/Moscow Europe/Kaliningrad Europe/Samara Europe/Volgograd Europe/Saratov Europe/Kirov Europe/Astrakhan Europe/Ulyanovsk Asia/Yekaterinburg Asia/Omsk Asia/Novosibirsk Asia/Barnaul Asia/Tomsk Asia/Novokuznetsk Asia/Krasnoyarsk Asia/Irkutsk Asia/Chita Asia/Yakutsk Asia/Vladivostok Asia/Sakhalin Asia/Magadan Asia/Kamchatka"),
];

/**
 * Regions whose ten-digit numbers look just like American ones ("310 234 5678" is a mobile in Bogota and one in Los
 * Angeles): beside a trip priced in dollars, or an American agency, only the country code says whose it is.
 */
const TEN_DIGITS = new Set(["MX", "CO", "BR", "AR", "VE"]);
/** Known only by a hint or a + in front: a long number without either is not read as one of these */
const NOT_BY_SHAPE = new Set(["MX", "CO", "BR", "KR", "PE", "CL", "EC"]);

/** Regions that share another country's numbering */
const SAME_AS: Record<string, string> = { CA: "US", PR: "US", DO: "US", JM: "US", BS: "US", BB: "US", TT: "US", KZ: "RU" };
/** What is dialled in front at home and left out from abroad. It is 0 where nothing is said here; Italy keeps its 0. */
const TRUNK: Record<string, string> = { RU: "8", US: "1", IT: "", MX: "", CO: "", CL: "" };
/** How long a number is there without its country code, landlines too: so half a number is not taken for a whole one. */
const LENGTH: Record<string, [least: number, most: number]> = {
  IN: [10, 10], NP: [8, 10], MY: [8, 10], GB: [9, 10], US: [10, 10], AU: [9, 9], NZ: [8, 10], SG: [8, 8], AE: [8, 9], SA: [9, 9],
  QA: [8, 8], KW: [8, 8], OM: [8, 8], BH: [8, 8], TH: [8, 9], LK: [9, 9], ID: [9, 12], PH: [8, 10], VN: [9, 10], JP: [9, 10],
  CN: [9, 11], HK: [8, 8], PK: [9, 10], BD: [8, 10], BT: [7, 8], MV: [7, 7], KE: [9, 9], TZ: [9, 9], UG: [9, 9], ZA: [9, 9],
  NG: [8, 10], EG: [9, 10], TR: [10, 10], DE: [8, 11], FR: [9, 9], IT: [8, 11], ES: [9, 9], NL: [9, 9], IE: [8, 9], CH: [9, 9], RU: [10, 10],
  MX: [10, 10], CO: [10, 10], BR: [10, 11], KR: [8, 10], PE: [8, 9], CL: [9, 9], EC: [8, 9], AR: [10, 11], VE: [10, 10],
};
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

const PARTS = new Set(["Africa", "America", "Asia", "Australia", "Europe"]);
const partOf = (zone: string) => zone.split("/")[0];

/**
 * The country this phone or computer is set to: its time zone first, then the region of its language ("en-GB"). A phone
 * in American English in Accra is not in America: the language counts only in its own part of the world.
 */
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
    const found = region ? byIso(region) : undefined;
    if (!found || (zone && PARTS.has(partOf(zone)) && !found.zones.some((x) => partOf(x) === partOf(zone)))) return null;
    return found.iso;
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
 * quoted abroad (a safari priced in dollars). That last one only when the agency's own number does not say it is in a
 * country Orbit has no numbers of: its clients' numbers would be read as American ones.
 */
export function dialCountries(hints: DialHints): string[] {
  const money = hints.currency ?? "";
  const own = hints.agencyPhone ? countryOfNumber(hints.agencyPhone) : null;
  const unknown = !!hints.agencyPhone && hasCountryCode(hints.agencyPhone) && !own;
  const out = [own, COUNTRIES.find((x) => x.money === money)?.iso ?? null, hints.region ? (byIso(hints.region)?.iso ?? null) : null, unknown ? null : (QUOTED[money] ?? null)].filter((x): x is string => !!x);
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
  const fits = (x: Country, n: string, first: boolean) => x.mobile.test(n) || (first && x.iso === HOME && HOME_ANY.test(n));
  for (const [i, iso] of countries.entries()) {
    const x = byIso(iso);
    if (!x) continue;
    // Ten digits that are as good there as in America: whose they are is not guessed
    const twoWays = countries.slice(0, i).some((k) => TEN_DIGITS.has(k)) && x.iso === "US";
    const alsoUs = TEN_DIGITS.has(x.iso) && countries.includes("US") && byIso("US")!.mobile.test(digits);
    const eight = x.iso === "RU" && /^8\d{10}$/.test(digits);
    const national = digits.replace(eight ? /^8/ : /^0/, "");
    if (alsoUs) return null;
    if (!twoWays && fits(x, national, i === 0)) return x.cc + national;
    // A landline as it is dialled inside Russia: its 8 is no part of a country code ("8 495..." is not Vietnam's 84)
    if (eight) return null;
    // The code is there without its +: "91 98220 11111", "1-415-555-0135"
    if (!digits.startsWith("0") && digits.startsWith(x.cc) && fits(x, digits.slice(x.cc.length), i === 0)) return digits;
  }
  // A full number that lost its + (sheets drop it): "447700900456"
  if (!digits.startsWith("0") && digits.length >= 11 && digits.length <= 15) {
    const x = COUNTRIES.filter((k) => !NOT_BY_SHAPE.has(k.iso) && digits.startsWith(k.cc) && k.mobile.test(digits.slice(k.cc.length)));
    if (x.length === 1 && !readsAsBrazil(phone, digits, x[0].cc)) return digits;
  }
  return null;
}

/**
 * "(84) 98765-4321" is a mobile in the north-east of Brazil, and Vietnam's code is 84. A code that stands by itself in
 * front ("84 98 765 4321") says it is one; brackets, five digits after it, or all in one piece do not.
 */
function readsAsBrazil(typed: string, digits: string, cc: string): boolean {
  if (!byIso("BR")!.mobile.test(digits)) return false;
  const groups = typed.match(/\d+/g) ?? [];
  return /^\s*\(/.test(typed) || groups[0] !== cc || groups[1]?.length === 5;
}

/**
 * A number typed the way it is dialled at home, written so it can be called from abroad: "020 7946 0958" in Britain is
 * "+44 20 7946 0958", "06 6982 1234" in Italy keeps its 0, "8 495 123-45-67" in Russia loses its 8. Landlines count
 * too: it is for calling, not for a WhatsApp link (intlNumber). `region` is where the phone is. null when the code is
 * there already, or the number is not one of that country's.
 */
export function abroadNumber(phone: string, region: string | null): string | null {
  const x = region ? byIso(region) : undefined;
  if (!x || hasCountryCode(phone)) return null;
  // Spaced as it was typed, without brackets
  const typed = phone.replace(/[().]/g, " ").replace(/\s+/g, " ").replace(/^\D+/, "").trim();
  const digits = typed.replace(/\D/g, "");
  const trunk = TRUNK[x.iso] ?? "0";
  const [least, most] = LENGTH[x.iso];
  const whole = (n: string) => n.length >= least && n.length <= most && (x.iso === "IT" || !n.startsWith("0"));
  const dialled = trunk !== "" && digits.startsWith(trunk) && whole(digits.slice(trunk.length));
  const national = dialled ? digits.slice(trunk.length) : digits;
  const coded = digits.startsWith(x.cc) && whole(digits.slice(x.cc.length));
  // The code is there without its +, unless the whole of it is a mobile number of its own ("391 234 5678" in Italy)
  if (coded && !dialled && !x.mobile.test(digits)) return `+${typed}`;
  if (!whole(national)) return null;
  return `+${x.cc} ${dialled ? typed.replace(new RegExp(`^${trunk}\\D*`), "") : typed}`;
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

