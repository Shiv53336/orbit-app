/**
 * What goes out to a traveller about money: the reminder for what is due now, how to pay it, and the receipt
 * after a payment. Text only: the organiser sends it from their own chat, and the money goes straight from
 * the traveller to the organiser. Orbit never holds it.
 *
 * The reminder has three parts. The organiser's words (which they can change, and Orbit keeps their wording),
 * how to pay (set once for the agency, changed per trip), and the agency's name and number.
 */
import { signOff } from "../agency";
import { fmtMonthDay, parseISODate } from "../dates";
import { greetName } from "../names";
import { isValidUpi, normalizeUpi, upiPayUrl } from "../upi";
import type { CurrencyCode, PayHow, PayMethod, PayRecord, Trip } from "../types";
import { situationOf, type Situation, type Standing } from "./plan";

export const LINK_MAX = 200;
export const BANK_MAX = 400;
export const WORDING_MAX = 800;

/** "Mar 1", with the year when it is not this year's: "Mar 1, 2028". `today` is YYYY-MM-DD. */
export function payDate(iso: string, today: string): string {
  const d = parseISODate(iso);
  return iso.slice(0, 4) === today.slice(0, 4) ? fmtMonthDay(d) : `${fmtMonthDay(d)}, ${d.getFullYear()}`;
}

// ---------------------------------------------------------------------------
// The organiser's wording
// ---------------------------------------------------------------------------

/** What changes from one traveller to the next. "" when there is none (nothing paid yet, nothing later). */
export interface RemindValues {
  name: string;
  amount: string;
  date: string;
  trip: string;
  paid: string;
  later: string;
  laterDate: string;
}

const TOKENS = ["name", "amount", "date", "trip", "paid", "later", "laterDate"] as const;
type Token = (typeof TOKENS)[number];

/** The organiser's own wording for each kind of reminder, with {name}, {amount} and the rest where the details go. */
export type Wording = Partial<Record<Situation, string>>;

const EXTRA = "\n{paid} received so far, thank you.\nAfter that, {later} is due by {laterDate}.";
/** Orbit's wording. A line whose detail is missing (nothing paid yet, nothing due later) is left out. */
export const DEFAULT_WORDING: Record<Situation, string> = {
  due: `Hi {name}, {amount} is due by {date} for {trip}.${EXTRA}`,
  late: `Hi {name}, {amount} was due on {date} for {trip}. Please pay it as soon as you can.${EXTRA}`,
  open: `Hi {name}, {amount} is still to be paid for {trip}.${EXTRA}`,
};

export function wordingFor(wording: Wording | null | undefined, situation: Situation): string {
  return wording?.[situation]?.trim() || DEFAULT_WORDING[situation];
}

const TOKEN_RE = /\{(name|amount|date|trip|paid|later|laterDate)\}/g;

/** Whether a line can be said about this traveller: every detail it names is there. */
function lineFits(line: string, v: RemindValues): boolean {
  return [...line.matchAll(TOKEN_RE)].every((m) => v[m[1] as Token] !== "");
}

/** The wording with this traveller's details in it. */
export function fillWording(template: string, v: RemindValues): string {
  return template
    .split("\n")
    .filter((line) => lineFits(line, v))
    .map((line) => line.replace(TOKEN_RE, (_, t: Token) => v[t]))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Turns a message the organiser edited back into wording for everyone: this traveller's name, amounts, dates
 * and the trip's name become the places where the next traveller's go. `previous` is the wording the message
 * was made from: its lines that did not apply to this traveller (nothing paid yet, nothing due later) are
 * kept, in their place, for the travellers they do apply to.
 */
export function learnWording(edited: string, v: RemindValues, previous: string): string {
  // Longest first, so a trip called "Asha's Kashi yatra" is not cut up by the name Asha
  const order = [...TOKENS].filter((t) => v[t] !== "").sort((a, b) => v[b].length - v[a].length || TOKENS.indexOf(a) - TOKENS.indexOf(b));
  // A private-use character stands for each detail while the others are looked for
  const mark = (t: Token) => String.fromCharCode(0xe000 + TOKENS.indexOf(t));
  let text = edited.replace(/\r/g, "");
  const done = new Set<Token>();
  for (const t of order) {
    if (done.has(t)) continue;
    // Two details that read the same (the amount due now and the amount due later): the first one in the text is the first one of them
    const alike = TOKENS.filter((x) => v[x] === v[t]);
    alike.forEach((x) => done.add(x));
    // Whole words and whole numbers only: "Li" is not found inside "Lisbon", "$1,150" not inside "$1,1500"
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc(v[t])}(?![\\p{L}\\p{N}])`, "gu");
    let n = 0;
    text = text.replace(re, () => mark(alike[Math.min(n++, alike.length - 1)]));
  }
  const lines = text.split("\n").map((line) => line.replace(/[\ue000-\ue006]/g, (c) => `{${TOKENS[c.charCodeAt(0) - 0xe000]}}`));
  // Lines the organiser never saw, because they did not apply to this traveller, go back where they were
  let kept = 0;
  const hidden: { after: number; line: string }[] = [];
  for (const line of previous.split("\n")) {
    if (lineFits(line, v)) kept++;
    else hidden.push({ after: kept, line });
  }
  for (const h of hidden.reverse()) lines.splice(Math.min(h.after, lines.length), 0, h.line);
  return lines.join("\n").trim().slice(0, WORDING_MAX);
}

/** This traveller's details for the wording. `fmt` formats an amount in the trip's currency. */
export function remindValues(trip: Pick<Trip, "name">, name: string, s: Standing, fmt: (minor: number) => string, today: string): RemindValues {
  return {
    name: greetName(name),
    amount: fmt(s.ask),
    date: s.askBy ? payDate(s.askBy, today) : "",
    trip: trip.name,
    paid: s.paid > 0 ? fmt(s.paid) : "",
    later: s.later > 0 ? fmt(s.later) : "",
    laterDate: s.later > 0 && s.laterBy ? payDate(s.laterBy, today) : "",
  };
}

// ---------------------------------------------------------------------------
// How to pay
// ---------------------------------------------------------------------------

/** A web address as typed, made whole ("pay.example.com/x" → "https://pay.example.com/x"). null when it is not one. */
export function tidyLink(typed: string): string | null {
  const v = typed.trim();
  if (!v || /\s/.test(v)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    // Only a web page: never a script, a file or an app link, and no sign-in details inside the address
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".") || u.username || u.password) return null;
    return withScheme.slice(0, LINK_MAX);
  } catch {
    return null;
  }
}

/** The settings as they are saved: every field written (the database merges field by field), nothing unusable kept. */
export function tidyHow(how: PayHow | null | undefined): Required<PayHow> {
  const upi = how?.upi?.trim() ?? "";
  return { upi: isValidUpi(upi) ? normalizeUpi(upi) : "", link: tidyLink(how?.link ?? "") ?? "", bank: (how?.bank ?? "").trim().slice(0, BANK_MAX) };
}

/** Whether there is anything to tell a traveller about how to pay. */
export function hasHow(how: PayHow | null | undefined): boolean {
  const h = tidyHow(how);
  return !!(h.upi || h.link || h.bank);
}

/** This trip's way to pay, or the agency's usual one until the trip has its own. */
export function howFor(pay: { how?: PayHow | null } | null | undefined, usual: PayHow | null | undefined): PayHow | null {
  return pay?.how ?? usual ?? null;
}

/**
 * The payments as they are saved: a trip with no way to pay of its own takes the agency's usual one with it.
 * Travellers read only their trip, so a way kept on the agency alone reached them in a reminder and not on their own
 * card. A way the agency emptied for this trip stays empty.
 */
export function withHow<P extends { how?: PayHow | null }>(pay: P, usual: PayHow | null | undefined): P {
  return pay.how || !hasHow(usual) ? pay : { ...pay, how: tidyHow(usual) };
}

/** The note a UPI app shows with the payment, so the organiser can tell whose it is: "James Whitfield, Everest trek" (50 characters at most). */
export function upiNote(travellerName: string, tripName: string): string {
  const plain = (s: string) =>
    s
      .replace(/[^\p{L}\p{N} .'-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const name = plain(travellerName).slice(0, 30).trim();
  return `${name}, ${plain(tripName)}`.slice(0, 50).trim();
}

export interface HowToPay {
  /** The lines that go into the message. "" when the organiser has set nothing. */
  text: string;
  /** A UPI link with the exact amount, for the QR and the pay button. Rupees only. */
  upiUrl: string | null;
  upiId: string | null;
}

/**
 * How this traveller pays this amount. In rupees with the organiser's UPI ID: a pay link with the exact amount
 * and a note naming the traveller and the trip. In any currency: the organiser's own pay page and bank details.
 * With no traveller (the message for the whole group) the UPI ID alone is given, without an amount.
 */
export function howToPay(how: PayHow | null | undefined, opts: { currency: CurrencyCode; amount?: number; payee: string; traveller?: string; trip: string }): HowToPay {
  const h = tidyHow(how);
  const lines: string[] = [];
  const upiId = opts.currency === "INR" && h.upi ? h.upi : null;
  const upiUrl = upiId && opts.amount && opts.amount > 0 && opts.traveller ? upiPayUrl({ upiId, name: opts.payee, amountPaise: opts.amount, note: upiNote(opts.traveller, opts.trip) }) : null;
  if (upiId) lines.push(`Pay by UPI to ${upiId}${opts.payee ? ` (${opts.payee})` : ""}`);
  if (upiUrl) lines.push(`Or open this in your UPI app: ${upiUrl}`);
  if (h.link) lines.push(`Pay online: ${h.link}`);
  if (h.bank) lines.push(h.bank);
  return { text: lines.join("\n"), upiUrl, upiId };
}

// ---------------------------------------------------------------------------
// The messages
// ---------------------------------------------------------------------------

const blocks = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join("\n\n");

export interface Reminder {
  situation: Situation;
  values: RemindValues;
  /** The wording this message was made from */
  wording: string;
  /** The organiser's words with this traveller's details: the part they can edit */
  body: string;
  how: HowToPay;
  /** Agency name and number */
  from: string;
}

/** The private reminder for one traveller: what is due now and by when, never more than that. */
export function reminderFor(trip: Pick<Trip, "name" | "agency" | "pay">, name: string, s: Standing, opts: { fmt: (minor: number) => string; today: string; how: PayHow | null; wording?: Wording | null }): Reminder {
  const situation = situationOf(s);
  const values = remindValues(trip, name, s, opts.fmt, opts.today);
  const wording = wordingFor(opts.wording, situation);
  const how = howToPay(opts.how, { currency: trip.pay?.currency ?? "INR", amount: s.ask, payee: trip.agency?.name ?? "", traveller: name, trip: trip.name });
  return { situation, values, wording, body: fillWording(wording, values), how, from: signOff(trip).trim() };
}

/** The whole message as it is sent. `body` replaces the organiser's words when they edited them for this one. */
export function reminderText(r: Pick<Reminder, "body" | "how" | "from">, body: string = r.body): string {
  return blocks(body, r.how.text, r.from);
}

/**
 * The message for the whole group's chat. It names nobody and no amount: what each person owes is between
 * them and the organiser, and goes out one private message at a time.
 */
export function groupReminder(trip: Pick<Trip, "name" | "agency" | "pay">, nextDate: string | null, how: PayHow | null): string {
  const first = `Hi all, a reminder for ${trip.name}: ${nextDate ? `the next payment is due by ${nextDate}` : "the trip payment is still open for some of you"}. If you have already paid, thank you, and please ignore this. If you are not sure what is left to pay, message us and we will tell you.`;
  return blocks(first, howToPay(how, { currency: trip.pay?.currency ?? "INR", payee: trip.agency?.name ?? "", trip: trip.name }).text, signOff(trip));
}

export const METHOD_LABEL: Record<PayMethod, string> = { cash: "Cash", bank: "Bank transfer", upi: "UPI", card: "Card", other: "Other" };
const METHOD_PHRASE: Record<PayMethod, string> = { cash: " in cash", bank: " by bank transfer", upi: " by UPI", card: " by card", other: "" };

/** The receipt for one payment, to send to that traveller: what came in, what that makes, and what is left. `s` is where they stand after it. */
export function receiptText(trip: Pick<Trip, "name" | "agency">, name: string, record: Pick<PayRecord, "amount" | "date" | "method" | "ref" | "refund">, s: Standing, fmt: (minor: number) => string, today: string): string {
  if (record.refund) {
    // Money given back: said as that, with what stands after it
    const back = `Hi ${greetName(name)}, we have refunded ${fmt(record.refund)}${METHOD_PHRASE[record.method] ?? ""}${record.date ? ` on ${payDate(record.date, today)}` : ""} for ${trip.name}.`;
    const ref = record.ref?.trim() ? `Reference: ${record.ref.trim()}` : "";
    const now = s.over > 0 ? `Still to come back to you: ${fmt(s.over)}.` : s.owes > 0 ? `Paid so far: ${fmt(s.paid)} of ${fmt(s.price)}.` : s.paid > 0 ? `That leaves ${fmt(s.paid)} with us, as agreed.` : "Nothing is left to settle.";
    return blocks([back, ref, now].filter(Boolean).join("\n"), signOff(trip));
  }
  const got = `Hi ${greetName(name)}, we have received ${fmt(record.amount)}${METHOD_PHRASE[record.method] ?? ""}${record.date ? ` on ${payDate(record.date, today)}` : ""} for ${trip.name}. Thank you!`;
  const ref = record.ref?.trim() ? `Reference: ${record.ref.trim()}` : "";
  const sofar = `Paid so far: ${fmt(s.paid)} of ${fmt(s.price)}.`;
  const by = s.askBy ? payDate(s.askBy, today) : "";
  const still = `Still to pay: ${fmt(s.owes)}`;
  const left = s.owes === 0 ? "Paid in full." : s.late > 0 && by ? `${still}. ${fmt(s.late)} was due on ${by}.` : by ? (s.ask < s.owes ? `${still}. Next: ${fmt(s.ask)} by ${by}.` : `${still}, by ${by}.`) : `${still}.`;
  return blocks([got, ref, sofar, left].filter(Boolean).join("\n"), signOff(trip));
}
