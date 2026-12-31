import { asciiDigits } from "./digits";
import type { CurrencyCode, Expense, Member, Payment } from "./types";

export interface CurrencyMeta {
  symbol: string;
  decimals: 0 | 2;
  /** The number style where there is no phone to ask (the server) */
  locale: string;
  name: string;
  /** It has cents on paper, but nobody pays them: shares are cut to whole ones */
  whole?: boolean;
  /** Written with three decimals: 1.250 is one and a quarter */
  thirds?: boolean;
}

/** Symbol, decimals and number style per currency (amounts are stored ×100 everywhere). */
export const CURRENCY_META: Record<CurrencyCode, CurrencyMeta> = {
  INR: { symbol: "₹", decimals: 2, locale: "en-IN", name: "Indian Rupee" },
  USD: { symbol: "$", decimals: 2, locale: "en-US", name: "US Dollar" },
  EUR: { symbol: "€", decimals: 2, locale: "en-IE", name: "Euro" },
  GBP: { symbol: "£", decimals: 2, locale: "en-GB", name: "British Pound" },
  AED: { symbol: "AED ", decimals: 2, locale: "en-US", name: "UAE Dirham" },
  THB: { symbol: "฿", decimals: 2, locale: "en-US", name: "Thai Baht" },
  SGD: { symbol: "S$", decimals: 2, locale: "en-US", name: "Singapore Dollar" },
  MYR: { symbol: "RM ", decimals: 2, locale: "en-US", name: "Malaysian Ringgit" },
  LKR: { symbol: "Rs ", decimals: 2, locale: "en-US", name: "Sri Lankan Rupee" },
  NPR: { symbol: "Rs ", decimals: 2, locale: "en-US", name: "Nepalese Rupee" },
  AUD: { symbol: "A$", decimals: 2, locale: "en-US", name: "Australian Dollar" },
  JPY: { symbol: "¥", decimals: 0, locale: "en-US", name: "Japanese Yen" },
  CAD: { symbol: "CA$", decimals: 2, locale: "en-US", name: "Canadian Dollar" },
  NZD: { symbol: "NZ$", decimals: 2, locale: "en-US", name: "New Zealand Dollar" },
  CHF: { symbol: "CHF ", decimals: 2, locale: "en-US", name: "Swiss Franc" },
  CNY: { symbol: "CN¥", decimals: 2, locale: "en-US", name: "Chinese Yuan" },
  HKD: { symbol: "HK$", decimals: 2, locale: "en-US", name: "Hong Kong Dollar" },
  TWD: { symbol: "NT$", decimals: 2, locale: "en-US", name: "New Taiwan Dollar" },
  KRW: { symbol: "₩", decimals: 0, locale: "en-US", name: "South Korean Won" },
  IDR: { symbol: "Rp ", decimals: 2, locale: "en-US", name: "Indonesian Rupiah", whole: true },
  VND: { symbol: "₫", decimals: 0, locale: "en-US", name: "Vietnamese Dong" },
  PHP: { symbol: "₱", decimals: 2, locale: "en-US", name: "Philippine Peso" },
  KHR: { symbol: "KHR ", decimals: 2, locale: "en-US", name: "Cambodian Riel", whole: true },
  LAK: { symbol: "LAK ", decimals: 2, locale: "en-US", name: "Lao Kip", whole: true },
  MMK: { symbol: "MMK ", decimals: 2, locale: "en-US", name: "Myanmar Kyat", whole: true },
  BDT: { symbol: "৳", decimals: 2, locale: "en-US", name: "Bangladeshi Taka" },
  PKR: { symbol: "PKR ", decimals: 2, locale: "en-US", name: "Pakistani Rupee" },
  BTN: { symbol: "Nu ", decimals: 2, locale: "en-US", name: "Bhutanese Ngultrum" },
  MVR: { symbol: "MVR ", decimals: 2, locale: "en-US", name: "Maldivian Rufiyaa" },
  MUR: { symbol: "MUR ", decimals: 2, locale: "en-US", name: "Mauritian Rupee" },
  SAR: { symbol: "SAR ", decimals: 2, locale: "en-US", name: "Saudi Riyal" },
  QAR: { symbol: "QAR ", decimals: 2, locale: "en-US", name: "Qatari Riyal" },
  ILS: { symbol: "₪", decimals: 2, locale: "en-US", name: "Israeli Shekel" },
  TRY: { symbol: "₺", decimals: 2, locale: "en-US", name: "Turkish Lira" },
  EGP: { symbol: "E£", decimals: 2, locale: "en-US", name: "Egyptian Pound" },
  MAD: { symbol: "MAD ", decimals: 2, locale: "en-US", name: "Moroccan Dirham" },
  ZAR: { symbol: "R ", decimals: 2, locale: "en-US", name: "South African Rand" },
  KES: { symbol: "KSh ", decimals: 2, locale: "en-US", name: "Kenyan Shilling" },
  TZS: { symbol: "TSh ", decimals: 2, locale: "en-US", name: "Tanzanian Shilling", whole: true },
  NGN: { symbol: "₦", decimals: 2, locale: "en-US", name: "Nigerian Naira" },
  GEL: { symbol: "₾", decimals: 2, locale: "en-US", name: "Georgian Lari" },
  SEK: { symbol: "SEK ", decimals: 2, locale: "en-US", name: "Swedish Krona" },
  NOK: { symbol: "NOK ", decimals: 2, locale: "en-US", name: "Norwegian Krone" },
  DKK: { symbol: "DKK ", decimals: 2, locale: "en-US", name: "Danish Krone" },
  ISK: { symbol: "ISK ", decimals: 0, locale: "en-US", name: "Icelandic Króna" },
  PLN: { symbol: "zł ", decimals: 2, locale: "en-US", name: "Polish Złoty" },
  CZK: { symbol: "Kč ", decimals: 2, locale: "en-US", name: "Czech Koruna" },
  HUF: { symbol: "Ft ", decimals: 2, locale: "en-US", name: "Hungarian Forint", whole: true },
  RON: { symbol: "RON ", decimals: 2, locale: "en-US", name: "Romanian Leu" },
  BRL: { symbol: "R$", decimals: 2, locale: "en-US", name: "Brazilian Real" },
  MXN: { symbol: "MX$", decimals: 2, locale: "en-US", name: "Mexican Peso" },
  ARS: { symbol: "AR$", decimals: 2, locale: "en-US", name: "Argentine Peso" },
  CLP: { symbol: "CLP ", decimals: 0, locale: "en-US", name: "Chilean Peso" },
  COP: { symbol: "COP ", decimals: 2, locale: "en-US", name: "Colombian Peso", whole: true },
  PEN: { symbol: "S/ ", decimals: 2, locale: "en-US", name: "Peruvian Sol" },
  AFN: { symbol: "؋", decimals: 2, locale: "en-US", name: "Afghan Afghani" },
  ALL: { symbol: "ALL ", decimals: 2, locale: "en-US", name: "Albanian Lek", whole: true },
  AMD: { symbol: "֏", decimals: 2, locale: "en-US", name: "Armenian Dram", whole: true },
  AOA: { symbol: "Kz ", decimals: 2, locale: "en-US", name: "Angolan Kwanza" },
  AWG: { symbol: "AWG ", decimals: 2, locale: "en-US", name: "Aruban Florin" },
  AZN: { symbol: "₼", decimals: 2, locale: "en-US", name: "Azerbaijani Manat" },
  BAM: { symbol: "KM ", decimals: 2, locale: "en-US", name: "Bosnian Mark" },
  BBD: { symbol: "BBD ", decimals: 2, locale: "en-US", name: "Barbadian Dollar" },
  BHD: { symbol: "BHD ", decimals: 2, locale: "en-US", name: "Bahraini Dinar", thirds: true },
  BIF: { symbol: "BIF ", decimals: 2, locale: "en-US", name: "Burundian Franc", whole: true },
  BMD: { symbol: "BMD ", decimals: 2, locale: "en-US", name: "Bermudian Dollar" },
  BND: { symbol: "B$", decimals: 2, locale: "en-US", name: "Brunei Dollar" },
  BOB: { symbol: "Bs ", decimals: 2, locale: "en-US", name: "Bolivian Boliviano" },
  BSD: { symbol: "BSD ", decimals: 2, locale: "en-US", name: "Bahamian Dollar" },
  BWP: { symbol: "P ", decimals: 2, locale: "en-US", name: "Botswana Pula" },
  BYN: { symbol: "Br ", decimals: 2, locale: "en-US", name: "Belarusian Ruble" },
  BZD: { symbol: "BZ$", decimals: 2, locale: "en-US", name: "Belize Dollar" },
  CDF: { symbol: "CDF ", decimals: 2, locale: "en-US", name: "Congolese Franc", whole: true },
  CRC: { symbol: "₡", decimals: 2, locale: "en-US", name: "Costa Rican Colón", whole: true },
  CUP: { symbol: "CUP ", decimals: 2, locale: "en-US", name: "Cuban Peso" },
  CVE: { symbol: "CVE ", decimals: 2, locale: "en-US", name: "Cape Verdean Escudo" },
  DJF: { symbol: "DJF ", decimals: 2, locale: "en-US", name: "Djiboutian Franc", whole: true },
  DOP: { symbol: "RD$", decimals: 2, locale: "en-US", name: "Dominican Peso" },
  DZD: { symbol: "DA ", decimals: 2, locale: "en-US", name: "Algerian Dinar" },
  ERN: { symbol: "ERN ", decimals: 2, locale: "en-US", name: "Eritrean Nakfa" },
  ETB: { symbol: "ETB ", decimals: 2, locale: "en-US", name: "Ethiopian Birr" },
  FJD: { symbol: "FJ$", decimals: 2, locale: "en-US", name: "Fijian Dollar" },
  GHS: { symbol: "₵", decimals: 2, locale: "en-US", name: "Ghanaian Cedi" },
  GMD: { symbol: "GMD ", decimals: 2, locale: "en-US", name: "Gambian Dalasi" },
  GNF: { symbol: "GNF ", decimals: 2, locale: "en-US", name: "Guinean Franc", whole: true },
  GTQ: { symbol: "Q ", decimals: 2, locale: "en-US", name: "Guatemalan Quetzal" },
  GYD: { symbol: "GYD ", decimals: 2, locale: "en-US", name: "Guyanese Dollar", whole: true },
  HNL: { symbol: "L ", decimals: 2, locale: "en-US", name: "Honduran Lempira" },
  HTG: { symbol: "HTG ", decimals: 2, locale: "en-US", name: "Haitian Gourde" },
  IQD: { symbol: "IQD ", decimals: 2, locale: "en-US", name: "Iraqi Dinar", whole: true },
  IRR: { symbol: "IRR ", decimals: 2, locale: "en-US", name: "Iranian Rial", whole: true },
  JMD: { symbol: "J$", decimals: 2, locale: "en-US", name: "Jamaican Dollar" },
  JOD: { symbol: "JD ", decimals: 2, locale: "en-US", name: "Jordanian Dinar", thirds: true },
  KGS: { symbol: "KGS ", decimals: 2, locale: "en-US", name: "Kyrgyzstani Som" },
  KMF: { symbol: "KMF ", decimals: 2, locale: "en-US", name: "Comorian Franc", whole: true },
  KWD: { symbol: "KD ", decimals: 2, locale: "en-US", name: "Kuwaiti Dinar", thirds: true },
  KYD: { symbol: "CI$", decimals: 2, locale: "en-US", name: "Cayman Islands Dollar" },
  KZT: { symbol: "₸", decimals: 2, locale: "en-US", name: "Kazakhstani Tenge", whole: true },
  LBP: { symbol: "LBP ", decimals: 2, locale: "en-US", name: "Lebanese Pound", whole: true },
  LRD: { symbol: "LRD ", decimals: 2, locale: "en-US", name: "Liberian Dollar" },
  LSL: { symbol: "LSL ", decimals: 2, locale: "en-US", name: "Lesotho Loti" },
  LYD: { symbol: "LYD ", decimals: 2, locale: "en-US", name: "Libyan Dinar", thirds: true },
  MDL: { symbol: "MDL ", decimals: 2, locale: "en-US", name: "Moldovan Leu" },
  MGA: { symbol: "Ar ", decimals: 2, locale: "en-US", name: "Malagasy Ariary", whole: true },
  MKD: { symbol: "MKD ", decimals: 2, locale: "en-US", name: "Macedonian Denar" },
  MNT: { symbol: "₮", decimals: 2, locale: "en-US", name: "Mongolian Tögrög", whole: true },
  MOP: { symbol: "MOP$", decimals: 2, locale: "en-US", name: "Macanese Pataca" },
  MRU: { symbol: "MRU ", decimals: 2, locale: "en-US", name: "Mauritanian Ouguiya" },
  MWK: { symbol: "MWK ", decimals: 2, locale: "en-US", name: "Malawian Kwacha", whole: true },
  MZN: { symbol: "MT ", decimals: 2, locale: "en-US", name: "Mozambican Metical" },
  NAD: { symbol: "N$", decimals: 2, locale: "en-US", name: "Namibian Dollar" },
  NIO: { symbol: "C$", decimals: 2, locale: "en-US", name: "Nicaraguan Córdoba" },
  OMR: { symbol: "OMR ", decimals: 2, locale: "en-US", name: "Omani Rial", thirds: true },
  PAB: { symbol: "B/ ", decimals: 2, locale: "en-US", name: "Panamanian Balboa" },
  PGK: { symbol: "K ", decimals: 2, locale: "en-US", name: "Papua New Guinean Kina" },
  PYG: { symbol: "₲", decimals: 2, locale: "en-US", name: "Paraguayan Guaraní", whole: true },
  RSD: { symbol: "RSD ", decimals: 2, locale: "en-US", name: "Serbian Dinar", whole: true },
  RUB: { symbol: "₽", decimals: 2, locale: "en-US", name: "Russian Ruble" },
  RWF: { symbol: "RF ", decimals: 2, locale: "en-US", name: "Rwandan Franc", whole: true },
  SBD: { symbol: "SI$", decimals: 2, locale: "en-US", name: "Solomon Islands Dollar" },
  SCR: { symbol: "SR ", decimals: 2, locale: "en-US", name: "Seychellois Rupee" },
  SDG: { symbol: "SDG ", decimals: 2, locale: "en-US", name: "Sudanese Pound" },
  SLE: { symbol: "Le ", decimals: 2, locale: "en-US", name: "Sierra Leonean Leone" },
  SOS: { symbol: "SOS ", decimals: 2, locale: "en-US", name: "Somali Shilling", whole: true },
  SRD: { symbol: "SRD ", decimals: 2, locale: "en-US", name: "Surinamese Dollar" },
  STN: { symbol: "Db ", decimals: 2, locale: "en-US", name: "São Tomé Dobra" },
  SYP: { symbol: "SYP ", decimals: 2, locale: "en-US", name: "Syrian Pound", whole: true },
  SZL: { symbol: "SZL ", decimals: 2, locale: "en-US", name: "Swazi Lilangeni" },
  TJS: { symbol: "TJS ", decimals: 2, locale: "en-US", name: "Tajikistani Somoni" },
  TMT: { symbol: "TMT ", decimals: 2, locale: "en-US", name: "Turkmenistani Manat" },
  TND: { symbol: "DT ", decimals: 2, locale: "en-US", name: "Tunisian Dinar", thirds: true },
  TOP: { symbol: "T$", decimals: 2, locale: "en-US", name: "Tongan Paʻanga" },
  TTD: { symbol: "TT$", decimals: 2, locale: "en-US", name: "Trinidad and Tobago Dollar" },
  UAH: { symbol: "₴", decimals: 2, locale: "en-US", name: "Ukrainian Hryvnia" },
  UGX: { symbol: "USh ", decimals: 2, locale: "en-US", name: "Ugandan Shilling", whole: true },
  UYU: { symbol: "$U ", decimals: 2, locale: "en-US", name: "Uruguayan Peso" },
  UZS: { symbol: "UZS ", decimals: 2, locale: "en-US", name: "Uzbekistani Som", whole: true },
  VES: { symbol: "Bs. ", decimals: 2, locale: "en-US", name: "Venezuelan Bolívar" },
  VUV: { symbol: "VT ", decimals: 2, locale: "en-US", name: "Vanuatu Vatu", whole: true },
  WST: { symbol: "WS$", decimals: 2, locale: "en-US", name: "Samoan Tālā" },
  XAF: { symbol: "FCFA ", decimals: 2, locale: "en-US", name: "Central African Franc", whole: true },
  XCD: { symbol: "EC$", decimals: 2, locale: "en-US", name: "East Caribbean Dollar" },
  XCG: { symbol: "XCG ", decimals: 2, locale: "en-US", name: "Caribbean Guilder" },
  XOF: { symbol: "CFA ", decimals: 2, locale: "en-US", name: "West African Franc", whole: true },
  XPF: { symbol: "XPF ", decimals: 2, locale: "en-US", name: "Pacific Franc", whole: true },
  YER: { symbol: "YER ", decimals: 2, locale: "en-US", name: "Yemeni Rial", whole: true },
  ZMW: { symbol: "ZK ", decimals: 2, locale: "en-US", name: "Zambian Kwacha" },
};

const EURO_REGIONS = new Set(["AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK", "BG", "ME", "XK", "MC", "AD", "SM", "VA"]);
const REGION_CURRENCY: Record<string, CurrencyCode> = {
  ...{ IN: "INR", US: "USD", GB: "GBP", AE: "AED", TH: "THB", SG: "SGD", MY: "MYR", LK: "LKR", NP: "NPR", AU: "AUD", JP: "JPY" },
  ...{ CA: "CAD", NZ: "NZD", CH: "CHF", LI: "CHF", CN: "CNY", HK: "HKD", TW: "TWD", KR: "KRW", ID: "IDR", VN: "VND", PH: "PHP", KH: "KHR", LA: "LAK", MM: "MMK", BD: "BDT", PK: "PKR", BT: "BTN", MV: "MVR", MU: "MUR", SA: "SAR", QA: "QAR", IL: "ILS", TR: "TRY", EG: "EGP", MA: "MAD", ZA: "ZAR", KE: "KES", TZ: "TZS", NG: "NGN", GE: "GEL", SE: "SEK", NO: "NOK", DK: "DKK", IS: "ISK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", BR: "BRL", MX: "MXN", AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN" },
  ...{ AF: "AFN", AL: "ALL", AM: "AMD", AO: "AOA", AW: "AWG", AZ: "AZN", BA: "BAM", BB: "BBD", BH: "BHD", BI: "BIF", BM: "BMD", BN: "BND", BO: "BOB", BS: "BSD", BW: "BWP", BY: "BYN", BZ: "BZD", CD: "CDF", CR: "CRC", CU: "CUP", CV: "CVE", DJ: "DJF", DO: "DOP", DZ: "DZD", ER: "ERN", ET: "ETB", FJ: "FJD", GH: "GHS", GM: "GMD", GN: "GNF", GT: "GTQ", GY: "GYD", HN: "HNL", HT: "HTG", IQ: "IQD", IR: "IRR", JM: "JMD", JO: "JOD", KG: "KGS", KM: "KMF", KW: "KWD", KY: "KYD", KZ: "KZT", LB: "LBP", LR: "LRD", LS: "LSL", LY: "LYD", MD: "MDL", MG: "MGA", MK: "MKD", MN: "MNT", MO: "MOP", MR: "MRU", MW: "MWK", MZ: "MZN", NA: "NAD", NI: "NIO", OM: "OMR", PA: "PAB", PG: "PGK", PY: "PYG", RS: "RSD", RU: "RUB", RW: "RWF", SB: "SBD", SC: "SCR", SD: "SDG", SL: "SLE", SO: "SOS", SR: "SRD", ST: "STN", SY: "SYP", SZ: "SZL", TJ: "TJS", TM: "TMT", TN: "TND", TO: "TOP", TT: "TTD", UA: "UAH", UG: "UGX", UY: "UYU", UZ: "UZS", VE: "VES", VU: "VUV", WS: "WST", CM: "XAF", GA: "XAF", CG: "XAF", TD: "XAF", CF: "XAF", GQ: "XAF", AG: "XCD", DM: "XCD", GD: "XCD", KN: "XCD", LC: "XCD", VC: "XCD", AI: "XCD", MS: "XCD", CW: "XCG", SX: "XCG", SN: "XOF", CI: "XOF", BJ: "XOF", BF: "XOF", ML: "XOF", NE: "XOF", TG: "XOF", GW: "XOF", PF: "XPF", NC: "XPF", WF: "XPF", YE: "YER", ZM: "ZMW" },
};

/** The currency of the region in a locale ("en-GB" -> GBP, "fr-FR" -> EUR); null when the region is unknown or Orbit has no currency for it. */
export function regionCurrency(locale: string | undefined): CurrencyCode | null {
  let region: string | undefined;
  try {
    region = locale ? new Intl.Locale(locale).maximize().region : undefined;
  } catch {
    region = undefined;
  }
  if (!region) return null;
  if (EURO_REGIONS.has(region)) return "EUR";
  return REGION_CURRENCY[region] ?? null;
}

/** Where phones are often left on US or UK English: there the clock says which country it is (as lib/units.ts does for km). */
const ZONE_CURRENCY: Record<string, CurrencyCode> = {
  ...{ "Asia/Kolkata": "INR", "Asia/Calcutta": "INR", "Asia/Dubai": "AED", "Asia/Riyadh": "SAR", "Asia/Qatar": "QAR", "Asia/Bahrain": "BHD", "Asia/Kuwait": "KWD", "Asia/Muscat": "OMR" },
  ...{ "Asia/Karachi": "PKR", "Asia/Dhaka": "BDT", "Asia/Colombo": "LKR", "Asia/Kathmandu": "NPR", "Asia/Katmandu": "NPR", "Asia/Thimphu": "BTN", "Indian/Maldives": "MVR", "Indian/Mauritius": "MUR" },
  ...{ "Asia/Singapore": "SGD", "Asia/Kuala_Lumpur": "MYR", "Asia/Manila": "PHP", "Asia/Hong_Kong": "HKD", "Asia/Bangkok": "THB", "Asia/Jakarta": "IDR" },
  ...{ "Africa/Nairobi": "KES", "Africa/Lagos": "NGN", "Africa/Accra": "GHS", "Africa/Kampala": "UGX", "Africa/Dar_es_Salaam": "TZS", "Africa/Johannesburg": "ZAR", "Asia/Amman": "JOD" },
};

/**
 * The currency for the first expense of a trip, from the phone's language and its clock. A phone on US or UK English
 * in India or the Gulf starts in the money of the place. A region Orbit has no currency for starts in US dollars,
 * which travellers there most often also carry, not in rupees; with no locale at all it stays INR as before. Either
 * way the picker is one tap away.
 */
export function currencyForLocale(locale: string | undefined, zone?: string | null): CurrencyCode {
  const known = regionCurrency(locale);
  if (zone && ZONE_CURRENCY[zone] && (!known || known === "USD" || known === "GBP")) return ZONE_CURRENCY[zone];
  if (known) return known;
  let region: string | undefined;
  try {
    region = locale ? new Intl.Locale(locale).maximize().region : undefined;
  } catch {
    region = undefined;
  }
  return region ? "USD" : "INR";
}

/** The money this phone is used to: what an empty trip shows, and what its first expense starts in. */
export function phoneCurrency(): CurrencyCode {
  if (typeof navigator === "undefined") return "INR";
  let zone: string | null = null;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    zone = null;
  }
  return currencyForLocale(navigator.language, zone);
}

/** The currencies to pick from: these first (the trip's own), then all by name. */
export function currencyChoices(first: CurrencyCode[] = []): { first: CurrencyCode[]; rest: CurrencyCode[] } {
  const top = [...new Set(first)].filter((c) => c in CURRENCY_META);
  return { first: top, rest: BY_NAME.filter((c) => !top.includes(c)) };
}
const BY_NAME = (Object.keys(CURRENCY_META) as CurrencyCode[]).sort((a, b) => CURRENCY_META[a].name.localeCompare(CURRENCY_META[b].name, "en"));

/** "Indian Rupee" → "Indian rupee", "New Zealand Dollar" → "New Zealand dollar": only the money's own word goes small */
export function currencyName(currency: CurrencyCode | string): string {
  const words = currencyMeta(currency).name.split(" ");
  return words.length > 1 ? [...words.slice(0, -1), words.at(-1)!.toLowerCase()].join(" ") : words[0];
}

const CODE = /^[A-Z]{3}$/;

/**
 * The currency a record is in. A record without one is from before currencies and is in rupees. A code this
 * build doesn't know (logged by a newer version of the app) stays that code: it gets its own balance and is
 * shown under its code. It used to be read as rupees, which put it into the rupee balance.
 */
export function currencyOf(x: { currency?: CurrencyCode | string | null }): CurrencyCode {
  const c = x.currency;
  if (!c) return "INR";
  return c in CURRENCY_META || CODE.test(c) ? (c as CurrencyCode) : "INR";
}

/** Symbol, decimals and name for any code: the table's, or for a code this build doesn't know, the code itself with two decimals. */
export function currencyMeta(currency: CurrencyCode | string): CurrencyMeta {
  return (CURRENCY_META as Record<string, CurrencyMeta>)[currency] ?? { symbol: `${currency} `, decimals: 2, locale: "en-US", name: currency };
}

/**
 * The largest single amount Orbit takes: 100 crore (a billion) of the currency. No trip expense is near it, a
 * slip of the finger (₹99,99,99,99,999) is far past it, and sums of amounts this size stay exact.
 */
export const MAX_AMOUNT_MINOR = 1_000_000_000_00;

/** A typed amount as Orbit understood it. */
export interface TypedAmount {
  /** The amount ×100 */
  minor: number;
  /** The text could have been meant another way: the form shows "Read as …" under the box */
  check: boolean;
}

/**
 * Reads an amount the way people type money, in any of Orbit's currencies:
 * "1450", "$1,450", "RM 8,900", "8.900,00", "12,50", "1,45,000", "1 450,50", "1'450.50", "500/-".
 *
 * The rule, in order:
 *  1. Spaces and apostrophes between digits are dropped, and so is a currency sign or code in front
 *     or behind ("$", "RM", "Rs.", "USD", "€", "/-"). The box's own currency is what counts.
 *  2. With both a comma and a dot, the one that comes last is the decimal mark and the other only
 *     groups digits: "8.900,00" and "8,900.00" are both 8900. More than two decimals is refused.
 *  3. With one kind of mark used more than once, it groups digits: "1,45,000" (lakh), "1.234.567".
 *  4. With a single mark:
 *     - one or two digits after it: a decimal mark, comma or dot ("12,50" is 12.50, never 1,250);
 *     - exactly three digits after it and 1 to 3 digits (not starting with 0) before it: a thousands
 *       mark ("1,450" and "1.450" are 1450), since no currency here is written with three decimals;
 *     - exactly three digits after it but the front can't be a thousands group ("0.500", "1234.500"):
 *       a decimal mark, taken only when the third digit is 0, so nothing is rounded away;
 *     - in the few currencies with three decimals (thirds), three digits after the phone's own decimal
 *       mark are decimals ("1.250" dinars is one and a quarter), rounded to the two Orbit keeps;
 *     - anything else ("1,4500", "1.2345") is refused rather than guessed.
 *  5. `check` is set whenever a different reading was possible or something looks off: a comma used
 *     as the decimal mark, a dot used as a thousands mark, uneven digit groups ("1,45,00"), three
 *     digits after a decimal mark, or decimals in a currency that has none. A reading can then
 *     never be off by a factor of 100 or 1000 without the form saying what it understood.
 *
 * Returns null for anything else, and for zero or less.
 */
export function readAmount(input: string, currency: CurrencyCode = "INR"): TypedAmount | null {
  const s = asciiDigits(input)
    .replace(/\u066b/g, ".")
    .replace(/\u066c/g, ",")
    .replace(/[\s\u00a0\u2009\u202f'\u2019]/g, "")
    .replace(/^(?:\p{L}+\.?|\p{Sc})+/u, "")
    .replace(/(?:\p{L}+\.?|\p{Sc}|\/[-=])+$/u, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;

  const marks = s.replace(/\d/g, "");
  let whole = s;
  let frac = "";
  let check = false;
  let up = 0;
  if (marks) {
    const last = marks[marks.length - 1];
    const at = s.lastIndexOf(last);
    const head = s.slice(0, at);
    const tail = s.slice(at + 1);
    const timesUsed = marks.split(last).length - 1;
    if (timesUsed < marks.length) {
      // Both marks: the later one is the decimal mark
      if (timesUsed !== 1 || tail.length > 2) return null;
      whole = head;
      frac = tail;
      check = !evenGroups(head.split(last === "." ? "," : "."));
    } else if (timesUsed > 1) {
      check = !evenGroups(s.split(last));
    } else if (tail.length <= 2) {
      whole = head;
      frac = tail;
      check = last === "," && tail.length > 0;
    } else if (tail.length === 3 && currencyMeta(currency).thirds && last === phoneDecimal() && /^\d+$/.test(head)) {
      whole = head;
      frac = tail.slice(0, 2);
      up = Number(tail[2]) >= 5 ? 1 : 0;
      check = true;
    } else if (tail.length === 3 && /^[1-9]\d{0,2}$/.test(head)) {
      check = last === ".";
    } else if (tail.length === 3 && tail[2] === "0") {
      whole = head;
      frac = tail.slice(0, 2);
      check = true;
    } else return null;
  }
  whole = whole.replace(/[.,]/g, "");
  if (whole.length > 12) return null;
  const minor = Number(whole) * 100 + Number((frac + "00").slice(0, 2)) + up;
  if (!(minor > 0) || minor > MAX_AMOUNT_MINOR) return null;
  if (frac && Number(frac) > 0 && currencyMeta(currency).decimals === 0) check = true;
  return { minor, check };
}

/** Digit groups as people write them: "1" "450", "12" "34" "567" (lakh), never "1" "45" "00". */
function evenGroups(groups: string[]): boolean {
  return groups.every((g, i) => (i === 0 ? /^[1-9]\d{0,2}$/.test(g) : i === groups.length - 1 ? g.length === 3 : g.length === 2 || g.length === 3));
}

/** A typed amount -> the amount ×100 (see readAmount for the rule). Null for invalid or non-positive input. */
export function parseRupees(input: string, currency: CurrencyCode = "INR"): number | null {
  return readAmount(input, currency)?.minor ?? null;
}

/**
 * The line under an amount box: what Orbit understood when the text could be read two ways
 * ("Read as RM 8,900"), or how to type it when it can't be read. Null when there's nothing to say.
 */
export function amountNote(input: string, currency: CurrencyCode = "INR"): string | null {
  if (!input.trim()) return null;
  const r = readAmount(input, currency);
  if (!r && isNegative(asciiDigits(input))) return "An amount can't be less than zero";
  if (!r && tooLarge(input)) return `That's more than Orbit can keep: the most is ${formatMoney(MAX_AMOUNT_MINOR, currency)}`;
  if (!r) return /\d/.test(input) ? "Type the amount in figures only, like 1450.50" : null;
  return r.check ? `Read as ${formatMoney(r.minor, currency)}` : null;
}

/** Only digits and marks, with more whole digits than the largest amount has. */
function tooLarge(input: string): boolean {
  const digits = asciiDigits(input).replace(/[.,](\d{1,2})$/, "").replace(/\D/g, "").replace(/^0+/, "");
  return /^[\d.,\s'’]+$/.test(asciiDigits(input).trim()) && digits.length > String(MAX_AMOUNT_MINOR / 100).length - 1 && Number(digits) * 100 > MAX_AMOUNT_MINOR;
}

/**
 * What an amount box keeps as it is typed: digits (any script) and the two marks; letters are dropped.
 * A minus typed in front stays, so the form can refuse it and say why. Dropped silently, -50 was saved as 50.
 */
export function amountChars(typed: string): string {
  const s = asciiDigits(typed);
  // Kept from the first keystroke: the minus is typed before any digit
  return (MINUS_FIRST.test(s) ? "-" : "") + s.replace(/[^\d.,]/g, "").slice(0, 18);
}

/** Typed with a minus in front (a hyphen or the real minus sign), before or after a currency sign. */
function isNegative(input: string): boolean {
  return MINUS_FIRST.test(input) && /\d/.test(input);
}
const MINUS_FIRST = /^[\s\p{L}\p{Sc}.]*[-\u2212\u2013]/u;

export function paiseToInput(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

const styles = new Map<string, Intl.NumberFormat>();

/** This phone's language, or null where there is no phone (the server, tests). */
const phoneLanguage = () => (!("window" in globalThis) || typeof navigator === "undefined" ? null : navigator.language || null);

function style(language: string, min: number, max: number): Intl.NumberFormat {
  const key = `${language}|${min}|${max}`;
  let nf = styles.get(key);
  if (!nf) {
    try {
      nf = new Intl.NumberFormat(language, { numberingSystem: "latn", minimumFractionDigits: min, maximumFractionDigits: max });
    } catch {
      nf = new Intl.NumberFormat("en-US", { minimumFractionDigits: min, maximumFractionDigits: max });
    }
    styles.set(key, nf);
  }
  return nf;
}

/** What this phone puts between units and hundredths */
export function phoneDecimal(language: string | null = phoneLanguage()): "." | "," {
  return language && style(language, 1, 1).format(1.5).includes(",") ? "," : ".";
}

/**
 * How amounts in a currency are written on this phone: the marks are the phone's own, as in the box where they are
 * typed. A German phone writes €1.200,50, where €1,200.50 would read as one euro twenty. Rupees keep their lakhs on
 * a phone that writes a decimal point: many phones in India are left on US English.
 */
export function numberStyle(currency: CurrencyCode | string, language: string | null = phoneLanguage()): string {
  const own = currencyMeta(currency).locale;
  return !language || (own === "en-IN" && phoneDecimal(language) === ".") ? own : language;
}

/** 125050 INR -> "₹1,250.50"; whole amounts drop the decimals ("₹1,250"), unless `cents` keeps a column of figures in line. */
export function formatMoney(minor: number, currency: CurrencyCode = "INR", cents = false): string {
  const meta = currencyMeta(currency);
  const abs = Math.abs(minor);
  const hasFraction = meta.decimals > 0 && (cents || abs % 100 !== 0);
  const str = style(numberStyle(currency), hasFraction ? 2 : 0, meta.decimals).format(meta.decimals === 0 ? Math.round(abs / 100) : abs / 100);
  return `${minor < 0 ? "−" : ""}${meta.symbol}${str}`;
}

export function formatINR(paise: number): string {
  return formatMoney(paise, "INR");
}

/** Currencies used on a trip, most-used first (INR wins ties); when nothing is logged, only `none`. */
export function tripCurrencies(expenses: Pick<Expense, "currency">[], payments: Pick<Payment, "currency">[] = [], none: CurrencyCode = "INR"): CurrencyCode[] {
  const count = new Map<CurrencyCode, number>();
  for (const x of [...expenses, ...payments]) count.set(currencyOf(x), (count.get(currencyOf(x)) ?? 0) + 1);
  if (!count.size) return [none];
  return [...count.entries()].sort((a, b) => b[1] - a[1] || (a[0] === "INR" ? -1 : b[0] === "INR" ? 1 : 0)).map(([c]) => c);
}

/**
 * The smallest amount a currency is paid in, in the hundredths every amount is kept in: 1 for rupees or
 * dollars, 100 for yen or won, which have no smaller coin, and for rupiah or kip, whose cents nobody has seen in
 * years. Shares are cut to it: ¥1,000 between three was
 * 333.33 each, shown as ¥333 three times, a yen short of the bill.
 */
export function coinOf(currency: CurrencyCode | string | undefined): number {
  const meta = currencyMeta(currency ?? "INR");
  return meta.decimals === 0 || meta.whole ? 100 : 1;
}

/** Equal split in whole coins (`coin`, see coinOf); the leftover goes to the first members so totals stay exact. */
export function splitShares(amountPaise: number, memberIds: string[], coin = 1): Record<string, number> {
  const out: Record<string, number> = {};
  const n = memberIds.length;
  if (n === 0) return out;
  const whole = Math.floor(amountPaise / coin);
  const base = Math.floor(whole / n);
  let remainder = whole - base * n;
  for (const id of memberIds) {
    out[id] = (base + (remainder > 0 ? 1 : 0)) * coin;
    if (remainder > 0) remainder--;
  }
  // An amount that is not a whole number of coins (it should not happen) keeps its odd part with the first member
  if (amountPaise % coin) out[memberIds[0]] += amountPaise % coin;
  return out;
}

/**
 * Member ids as they are now. When the organiser links a name on the list to the person who joined
 * (lib/members.ts linkMember), the name's id leaves the list and is kept on the person as Member.was.
 * Expenses and settle-ups logged for the name still carry that old id: read through here, they are the
 * person's. Without it, money paid by "Ravi" before he joined was owed to nobody once he was linked.
 */
export function idNow(members: Pick<Member, "id" | "was">[]): (id: string) => string {
  const moved = new Map<string, string>();
  for (const m of members) for (const old of m.was ?? []) moved.set(old, m.id);
  return moved.size ? (id) => moved.get(id) ?? id : (id) => id;
}

/** The member a record's id means now: the one with that id, or the one who had it before being linked. */
export function memberNow<M extends Pick<Member, "id" | "was">>(members: M[], id: string): M | undefined {
  return members.find((m) => m.id === id) ?? members.find((m) => m.was?.includes(id));
}

function mergeById(rec: Record<string, number> | null | undefined, now: (id: string) => string): Record<string, number> | null | undefined {
  if (!rec) return rec;
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(rec)) out[now(id)] = (out[now(id)] ?? 0) + (Number(n) || 0);
  return out;
}

/** The expense with every member id as it is now (idNow). Unchanged, and the same object, when nobody was linked. */
export function expenseNow(expense: Expense, members: Pick<Member, "id" | "was">[]): Expense {
  if (!members.some((m) => m.was?.length)) return expense;
  const now = idNow(members);
  return {
    ...expense,
    paidBy: now(expense.paidBy),
    splitAmong: [...new Set(expense.splitAmong.map(now))],
    ...(expense.exactShares ? { exactShares: mergeById(expense.exactShares, now) } : {}),
    ...(expense.shareUnits ? { shareUnits: mergeById(expense.shareUnits, now) } : {}),
  };
}

/** Valid member ids with at least one share, and their share counts. */
function shareUnitsOf(expense: Expense, valid: Set<string>): [string, number][] {
  return Object.entries(expense.shareUnits ?? {})
    .map(([id, n]) => [id, Math.floor(Number(n))] as [string, number])
    .filter(([id, n]) => valid.has(id) && n > 0);
}

/**
 * Weighted split in integer paise: everyone gets floor(amount × theirShares / totalShares),
 * then the leftover paise go to the biggest remainders so the parts add up exactly.
 */
export function splitByUnits(amountPaise: number, units: [string, number][], coin = 1): Record<string, number> {
  const total = units.reduce((s, [, n]) => s + n, 0);
  const out: Record<string, number> = {};
  if (!total) return out;
  // Worked out in whole coins of the currency (coinOf), then put back into hundredths
  const whole = Math.floor(amountPaise / coin);
  const rows = units.map(([id, n], i) => {
    const exact = (whole * n) / total;
    out[id] = Math.floor(exact);
    return { id, frac: exact - Math.floor(exact), i };
  });
  let left = whole - Object.values(out).reduce((s, v) => s + v, 0);
  rows.sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % rows.length, left--) out[rows[k].id] += 1;
  for (const id of Object.keys(out)) out[id] *= coin;
  if (amountPaise % coin && rows[0]) out[rows[0].id] += amountPaise % coin;
  return out;
}

export function effectiveSplit(expense: Expense, members: Member[]): string[] {
  expense = expenseNow(expense, members);
  const valid = new Set(members.map((m) => m.id));
  if (expense.splitMode === "shares") {
    const ids = shareUnitsOf(expense, valid).map(([id]) => id);
    if (ids.length) return ids;
  }
  if (expense.splitMode === "exact" && expense.exactShares) {
    const ids = Object.keys(expense.exactShares).filter((id) => valid.has(id) && expense.exactShares![id] > 0);
    if (ids.length) return ids;
  }
  const ids = expense.splitAmong.filter((id) => valid.has(id));
  return ids.length ? ids : members.map((m) => m.id);
}

/**
 * Who owes what for one expense, in paise. Exact splits use the typed amounts
 * (any rounding gap goes to the payer's side so totals always match);
 * equal splits divide among splitAmong.
 */
export function expenseShares(expense: Expense, members: Member[]): Record<string, number> {
  expense = expenseNow(expense, members);
  const valid = new Set(members.map((m) => m.id));
  if (expense.splitMode === "shares") {
    const units = shareUnitsOf(expense, valid);
    if (units.length) return splitByUnits(expense.amountPaise, units, coinOf(expense.currency));
  }
  if (expense.splitMode === "exact" && expense.exactShares) {
    const out: Record<string, number> = {};
    let sum = 0;
    for (const [id, paise] of Object.entries(expense.exactShares)) {
      if (!valid.has(id) || !(paise > 0)) continue;
      out[id] = Math.round(paise);
      sum += out[id];
    }
    if (sum > 0) {
      const gap = expense.amountPaise - sum;
      if (gap !== 0) {
        const absorb = expense.paidBy in out ? expense.paidBy : Object.keys(out)[0];
        out[absorb] += gap;
      }
      return out;
    }
  }
  return splitShares(expense.amountPaise, effectiveSplit(expense, members), coinOf(expense.currency));
}

export type SplitLabel = { kind: "all" | "subset" | "exact" | "shares"; text: string };

export function splitLabel(expense: Expense, members: Member[]): SplitLabel {
  expense = expenseNow(expense, members);
  if (expense.splitMode === "exact") return { kind: "exact", text: "Exact split" };
  if (expense.splitMode === "shares") {
    const units = shareUnitsOf(expense, new Set(members.map((m) => m.id)));
    if (units.length) return { kind: "shares", text: "By shares" };
  }
  const n = effectiveSplit(expense, members).length;
  return n === members.length ? { kind: "all", text: `Split ${n} way${n === 1 ? "" : "s"}` } : { kind: "subset", text: `${n} of ${members.length}` };
}

export interface Transfer {
  from: string;
  to: string;
  amountPaise: number;
}

export interface Ledger {
  totalPaise: number;
  /** positive = is owed money, negative = owes */
  balances: Record<string, number>;
  /** each member's consumption (their share of expenses) */
  shares: Record<string, number>;
  /** what each member paid out for expenses (settle-ups not included) */
  paid: Record<string, number>;
  transfers: Transfer[];
}

/**
 * Balances in one currency: only that currency's expenses and settle-ups count.
 *
 * Someone who paid but is no longer on the list keeps their balance, under their old id. A name can be taken off on
 * one phone while another, without signal, saves a bill that this name paid: it was dropped here, and 900 that three
 * people owed was owed to nobody. formerNames says who the id was.
 *
 * `known`: on an agency's trip, where travellers may be strangers, the payments go between people who shared a cost
 * wherever the balances allow it (settleKnown). The balances and what each person pays or gets are the same either way.
 */
export function computeLedger(members: Member[], allExpenses: Expense[], allPayments: Payment[], currency: CurrencyCode = "INR", known = false): Ledger {
  const now = idNow(members);
  const expenses = allExpenses.filter((e) => currencyOf(e) === currency).map((e) => expenseNow(e, members));
  const payments = allPayments.filter((p) => currencyOf(p) === currency).map((p) => ({ ...p, from: now(p.from), to: now(p.to) }));
  const balances: Record<string, number> = {};
  const shares: Record<string, number> = {};
  const paid: Record<string, number> = {};
  for (const m of members) {
    balances[m.id] = 0;
    shares[m.id] = 0;
    paid[m.id] = 0;
  }
  let totalPaise = 0;
  const costs: Transfer[] = [];

  for (const e of expenses) {
    totalPaise += e.amountPaise;
    if (e.paidBy) {
      balances[e.paidBy] = (balances[e.paidBy] ?? 0) + e.amountPaise;
      paid[e.paidBy] = (paid[e.paidBy] ?? 0) + e.amountPaise;
    }
    const split = expenseShares(e, members);
    for (const [id, share] of Object.entries(split)) {
      balances[id] -= share;
      shares[id] += share;
      if (known && e.paidBy) costs.push({ from: id, to: e.paidBy, amountPaise: share });
    }
  }

  for (const p of payments) {
    if (p.from in balances || p.to in balances) {
      balances[p.from] = (balances[p.from] ?? 0) + p.amountPaise;
      balances[p.to] = (balances[p.to] ?? 0) - p.amountPaise;
    }
  }

  const least = Math.max(50, coinOf(currency));
  return { totalPaise, balances, shares, paid, transfers: known ? settleKnown(balances, costs, payments, least) : simplifyDebts(balances, least) };
}

/** Names of people who paid for something and are no longer on the trip's list, by their old id. */
export function formerNames(members: Pick<Member, "id" | "was">[], expenses: Pick<Expense, "paidBy" | "paidByName">[]): Map<string, string> {
  const now = idNow(members);
  const here = new Set(members.map((m) => m.id));
  const out = new Map<string, string>();
  for (const e of expenses) if (e.paidByName && !here.has(now(e.paidBy))) out.set(e.paidBy, e.paidByName);
  return out;
}

function fnv(text: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36).padStart(7, "0");
}

/**
 * The id a settle-up between two people is saved under: the same on every phone for the same debt.
 * The payer taps "I've paid" and the receiver taps "Mark received", often within the same minute and before
 * either phone has heard of the other's tap. With a random id each, that was two payments, and the debt came
 * back the other way round. Now both write the same record, so it is settled once.
 *
 * It is made from the two people, the currency and the settle-ups already recorded between them, not from the
 * amount: once this one is saved and seen, the next settle-up between them gets a new id.
 */
export function settlementId(t: Pick<Transfer, "from" | "to">, currency: CurrencyCode, payments: Pick<Payment, "id" | "from" | "to" | "currency">[]): string {
  const pair = [t.from, t.to].sort().join("~");
  const earlier = payments
    .filter((p) => currencyOf(p) === currency && [p.from, p.to].sort().join("~") === pair)
    .map((p) => p.id)
    .sort()
    .join(",");
  const text = `${currency}|${pair}|${earlier}`;
  return `s${fnv(text, 2166136261)}${fnv(text, 40389)}`;
}

/**
 * The payments that settle a group, between people who shared a cost first. simplifyDebts told two travellers who had
 * no tea to pay for the tea of two others. The balances alone say who pays and how much, here too: somebody at zero is
 * never asked for anything, whoever they paid and whichever version of Orbit told them to. `costs` and `paid` only say
 * who goes with whom. What finds no such pair is settled as among friends.
 */
export function settleKnown(balances: Record<string, number>, costs: Transfer[], paid: Transfer[], minPaise = 50): Transfer[] {
  const pairs = new Map<string, { from: string; to: string; cost: number; left: number }>();
  const pairOf = ({ from, to }: Transfer) => {
    const key = [from, to].sort().join("~");
    const pair = pairs.get(key) ?? { from, to, cost: 0, left: 0 };
    pairs.set(key, pair);
    return pair;
  };
  for (const t of costs) {
    if (t.from === t.to) continue;
    const pair = pairOf(t);
    const n = t.from === pair.from ? t.amountPaise : -t.amountPaise;
    pair.cost += n;
    pair.left += n;
  }
  for (const t of paid) {
    if (t.from === t.to) continue;
    const pair = pairOf(t);
    pair.left -= t.from === pair.from ? t.amountPaise : -t.amountPaise;
  }
  const wants = [...pairs.values()]
    // Paid already, or more than that: between these two there is nothing left
    .filter((p) => p.cost * p.left > 0)
    .map((p) => (p.left < 0 ? { from: p.to, to: p.from, amt: -p.left } : { from: p.from, to: p.to, amt: p.left }))
    .sort((a, b) => b.amt - a.amt);

  const rest = { ...balances };
  const out = new Map<string, Transfer>();
  const pay = (from: string, to: string, amountPaise: number) => {
    rest[from] = (rest[from] ?? 0) + amountPaise;
    rest[to] = (rest[to] ?? 0) - amountPaise;
    const key = `${from}~${to}`;
    out.set(key, { from, to, amountPaise: (out.get(key)?.amountPaise ?? 0) + amountPaise });
  };
  for (const { from, to, amt } of wants) {
    const owes = -(rest[from] ?? 0);
    const gets = rest[to] ?? 0;
    const both = Math.min(owes, gets);
    if (both < minPaise) continue;
    // Never leave either of them an amount too small to pay on its own
    const part = Math.min(amt, both);
    const tiny = [owes - part, gets - part].some((n) => n > 0 && n < minPaise);
    pay(from, to, tiny ? both : part);
  }
  for (const t of simplifyDebts(rest, minPaise)) pay(t.from, t.to, t.amountPaise);
  return [...out.values()].filter((t) => t.amountPaise >= minPaise).sort((a, b) => b.amountPaise - a.amountPaise);
}

/** Greedy min-cash-flow: biggest debtor pays biggest creditor until everyone is square. */
export function simplifyDebts(balances: Record<string, number>, minPaise = 50): Transfer[] {
  const debtors = Object.entries(balances)
    .filter(([, b]) => b <= -minPaise)
    .map(([id, b]) => ({ id, amt: -b }))
    .sort((a, b) => b.amt - a.amt);
  const creditors = Object.entries(balances)
    .filter(([, b]) => b >= minPaise)
    .map(([id, b]) => ({ id, amt: b }))
    .sort((a, b) => b.amt - a.amt);

  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amt, creditors[j].amt);
    if (pay >= minPaise) out.push({ from: debtors[i].id, to: creditors[j].id, amountPaise: pay });
    debtors[i].amt -= pay;
    creditors[j].amt -= pay;
    if (debtors[i].amt < minPaise) i++;
    if (creditors[j].amt < minPaise) j++;
  }
  return out;
}

/**
 * Who is still out of pocket when no payment is suggested. Debts under the smallest payment worth making
 * are left out of "who pays whom", but many of them add up: 86 people each owing 47 paise leave the payer
 * ₹39.53 short, and the screen said "Everyone is settled up". These are the people still owed a real amount.
 */
export function stillOwed(balances: Record<string, number>, transfers: Transfer[], minPaise = 50): { id: string; amountPaise: number }[] {
  const coming = new Map<string, number>();
  for (const t of transfers) coming.set(t.to, (coming.get(t.to) ?? 0) + t.amountPaise);
  return Object.entries(balances)
    .map(([id, b]) => ({ id, amountPaise: Math.round(b - (coming.get(id) ?? 0)) }))
    .filter((x) => x.amountPaise >= minPaise)
    .sort((a, b) => b.amountPaise - a.amountPaise);
}

/** An everyday bill in each currency, about ten to twenty US dollars. Where a currency isn't here, twenty of it. */
const EVERYDAY: Partial<Record<string, number>> = {
  ...{ INR: 800, LKR: 3000, NPR: 1500, PKR: 3000, BDT: 1200, BTN: 800, MVR: 150, MUR: 500 },
  ...{ JPY: 2000, KRW: 20000, CNY: 100, HKD: 150, TWD: 400 },
  ...{ THB: 400, MYR: 50, IDR: 150000, VND: 250000, PHP: 600, KHR: 40000, LAK: 200000, MMK: 40000 },
  ...{ AED: 40, SAR: 40, QAR: 40, ILS: 40, TRY: 400, EGP: 500, MAD: 100, ZAR: 200, KES: 1500, NGN: 15000, TZS: 25000, GEL: 30 },
  ...{ SEK: 200, NOK: 200, DKK: 150, ISK: 2000, PLN: 40, CZK: 250, HUF: 4000, RON: 50 },
  ...{ BRL: 60, MXN: 200, ARS: 15000, CLP: 10000, COP: 40000, PEN: 40 },
  ...{ AFN: 700, ALL: 1000, AMD: 4000, AOA: 9000, AWG: 20, AZN: 20, BAM: 20, BBD: 20, BHD: 4, BIF: 30000, BMD: 20, BND: 15 },
  ...{ BOB: 70, BSD: 20, BWP: 140, BYN: 30, BZD: 20, CDF: 25000, CRC: 5000, CUP: 250, CVE: 1000, DJF: 1800, DOP: 600, DZD: 1300 },
  ...{ ERN: 150, ETB: 1200, FJD: 20, GHS: 120, GMD: 700, GNF: 85000, GTQ: 80, GYD: 2000, HNL: 250, HTG: 1300, IQD: 13000, IRR: 5000000 },
  ...{ JMD: 1600, JOD: 7, KGS: 900, KMF: 4500, KWD: 3, KYD: 10, KZT: 5000, LBP: 900000, LRD: 1800, LSL: 180, LYD: 50, MDL: 180 },
  ...{ MGA: 45000, MKD: 550, MNT: 35000, MOP: 80, MRU: 400, MWK: 17000, MZN: 640, NAD: 180, NIO: 370, OMR: 4, PAB: 20, PGK: 40 },
  ...{ PYG: 75000, RSD: 1100, RUB: 900, RWF: 14000, SBD: 80, SCR: 140, SDG: 6000, SLE: 230, SOS: 5700, SRD: 380, STN: 220, SYP: 110000 },
  ...{ SZL: 180, TJS: 100, TMT: 35, TND: 30, TOP: 24, TTD: 70, UAH: 400, UGX: 36000, UYU: 400, UZS: 120000, VES: 2000, VUV: 1200 },
  ...{ WST: 27, XAF: 6000, XCD: 27, XCG: 20, XOF: 6000, XPF: 1100, YER: 2500, ZMW: 250 },
};

/**
 * "You owe …" on the first screen, in the money of whoever is looking: a small, round fuel share. The sample
 * said ₹800 to everyone, which told a visitor from anywhere else that the app was not made for them.
 */
export function sampleOwed(locale: string | undefined): string {
  const cur = currencyForLocale(locale);
  return formatMoney((EVERYDAY[cur] ?? 20) * 100, cur);
}

/** From here on an amount is worth a second look before it is saved: about ₹1,00,000, or what that is in this currency. */
export function largeAmount(currency: CurrencyCode): number {
  return (EVERYDAY[currency] ?? 20) * 125 * 100;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
