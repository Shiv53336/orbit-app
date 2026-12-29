/**
 * What goes out to a traveller about money: the reminder for what is due now, how to pay it, and the receipt
 * after a payment. Text only: the organiser sends it from their own chat, and the money goes straight from
 * the traveller to the organiser. Orbit never holds it.
 *
 * The reminder has three parts. The organiser's words (which they can change, and Orbit keeps their wording),
 * how to pay (set once for the agency, changed per trip), and the agency's name and number.
 */
import { signOff } from "../agency";
import { andList } from "../crew";
import { fmtMonthDay, parseISODate } from "../dates";
import { greetName } from "../names";
import { clipText, isValidUpi, normalizeUpi, upiPayUrl } from "../upi";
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
  /** When several steps are overdue, `date` names all their dates ("Jan 10 and Feb 1"); here they are one by one */
  dates?: string[];
  /** The steps after that one, when the plan has more: each amount with its own date */
  more?: { later: string; laterDate: string }[];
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

/** The details as they read for each step still to come, the next one first. */
const stepsOf = (v: RemindValues): RemindValues[] => [v, ...(v.more ?? []).map((m) => ({ ...v, ...m }))];

/** A line only about what comes later: it is said once for each step still to come, so no amount gets another one's date. */
const ofSteps = (line: string): boolean => /\{later\}/.test(line) && /\{laterDate\}/.test(line) && !/\{(name|amount|date|paid)\}/.test(line);

/** Whether a line can be said about this traveller: every detail it names is there. */
function lineFits(line: string, v: RemindValues): boolean {
  return [...line.matchAll(TOKEN_RE)].every((m) => v[m[1] as Token] !== "");
}

/** The wording with this traveller's details in it. */
export function fillWording(template: string, v: RemindValues): string {
  return template
    .split("\n")
    .flatMap((line) => (ofSteps(line) ? stepsOf(v) : [v]).filter((x) => lineFits(line, x)).map((x) => line.replace(TOKEN_RE, (_, t: Token) => x[t])))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One detail of a message. `step`: which of the steps still to come it is about, 0 for the next one and for everything else. */
interface Detail {
  token: Token;
  step: number;
}
const keyOf = (token: string, step: number) => `{${token}${step || ""}}`;
/** A private-use character stands for each detail while the others are looked for */
const MARK = 0xe000;
const MARKS = /[\ue000-\ue0ff]/g;
const sentences = (text: string): string[] => text.split(/[.!?;\n।。]+/);

/**
 * Which detail each amount in an edited message is, when several read the same: ₹9,250 paid and ₹9,250 still to
 * pay. The words near it say so, compared with the words around each of them in the wording before; only where those
 * say nothing does the order decide. `can`: what each mark in the text can stand for.
 */
function tellApart(text: string, can: Detail[][], previous: string): Detail[] {
  const marks = [...text.matchAll(MARKS)].map((m) => can[m[0].charCodeAt(0) - MARK]);
  const found: (Detail | null)[] = marks.map((c) => (c.length === 1 ? c[0] : null));
  const said = sentences(previous).map((x) => [...new Set((x.match(/\{\w+\}|\p{L}+/gu) ?? ([] as string[])).map((w) => (w[0] === "{" ? w : w.toLowerCase())))]);

  /** How much of what the wording says around this detail is also near the amount */
  const score = (d: Detail, near: Set<string>): number => {
    const about = said.filter((x) => x.includes(keyOf(d.token, 0)));
    const same = about.map((x) =>
      x.reduce((n, w) => {
        if (w === keyOf(d.token, 0)) return n;
        if (w[0] !== "{") return n + (near.has(w) ? 1 : 0);
        // A date goes with its own amount, and says more than the words do. A name can stand anywhere: it says nothing
        return n + (/date/i.test(w) && near.has(w === "{laterDate}" ? keyOf("laterDate", d.step) : w) ? 4 : 0);
      }, 0),
    );
    return Math.max(0, ...same);
  };

  let seen = 0;
  for (const sentence of sentences(text)) {
    const parts = (sentence.match(/[\ue000-\ue0ff]|\p{L}+/gu) ?? ([] as string[])).map((x) => (x.charCodeAt(0) >= MARK && x.charCodeAt(0) <= MARK + 0xff ? { mark: seen++, word: "" } : { mark: -1, word: x.toLowerCase() }));
    const open = parts.flatMap((p, j) => (p.mark >= 0 && marks[p.mark].length > 1 ? [j] : []));
    for (const j of open) {
      const near = new Set<string>();
      parts.forEach((p, k) => {
        // Closer to another amount that reads the same: said about that one
        if (open.some((o) => Math.abs(k - o) < Math.abs(k - j))) return;
        const d = p.mark >= 0 && k !== j ? found[p.mark] : null;
        if (d) near.add(keyOf(d.token, d.step));
        else if (p.word) near.add(p.word);
      });
      const options = marks[parts[j].mark];
      const scores = options.map((d) => score(d, near));
      const best = Math.max(...scores);
      if (scores.filter((x) => x === best).length === 1) found[parts[j].mark] = options[scores.indexOf(best)];
    }
  }
  const taken = new Set(found.flatMap((d) => (d ? [keyOf(d.token, d.step)] : [])));
  return found.map((d, n) => {
    const it = d ?? marks[n].find((x) => !taken.has(keyOf(x.token, x.step))) ?? marks[n][0];
    taken.add(keyOf(it.token, it.step));
    return it;
  });
}

/**
 * Turns a message the organiser edited back into wording for everyone: this traveller's name, amounts, dates
 * and the trip's name become the places where the next traveller's go. `previous` is the wording the message
 * was made from: its lines that did not apply to this traveller (nothing paid yet, nothing due later) are
 * kept, in their place, for the travellers they do apply to.
 */
export function learnWording(edited: string, v: RemindValues, previous: string): string {
  const reads = new Map<string, Detail[]>();
  const add = (text: string, d: Detail) => {
    if (text) reads.set(text, [...(reads.get(text) ?? []), d]);
  };
  for (const token of TOKENS) add(v[token], { token, step: 0 });
  for (const d of v.dates ?? []) add(d, { token: "date", step: 0 });
  (v.more ?? []).forEach((m, i) => {
    add(m.later, { token: "later", step: i + 1 });
    add(m.laterDate, { token: "laterDate", step: i + 1 });
  });
  // Longest first, so a trip called "Asha's Kashi yatra" is not cut up by the name Asha
  const order = [...reads].sort((a, b) => b[0].length - a[0].length);
  let text = edited.replace(/\r/g, "").replace(MARKS, "");
  order.forEach(([value], i) => {
    // Whole words and whole numbers only: "Li" is not found inside "Lisbon", "$1,150" not inside "$1,1500" or "$1,150.50"
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(value)}(?![\\p{L}\\p{N}]|[.,]\\d)`, "gu"), String.fromCharCode(MARK + i));
  });
  const found = tellApart(
    text,
    order.map(([, d]) => d),
    previous,
  );
  // The first step that was said: one without a date has no line of its own
  const first = Math.max(
    0,
    stepsOf(v).findIndex((x) => x.later && x.laterDate),
  );
  let n = 0;
  const lines = text.split("\n").flatMap((line) => {
    const marks = [...line.matchAll(MARKS)].map((m) => ({ at: m.index, d: found[n++] }));
    const later = marks.filter((m) => m.d.token === "later" || m.d.token === "laterDate");
    const next = later.filter((m) => m.d.step <= first);
    const after = later.filter((m) => m.d.step > first);
    // What is said of a further step is said again by the line about the first one (fillWording): it is not wording of its own
    if (after.length && !next.length && later.length === marks.filter((m) => m.d.token !== "trip").length) return [];
    const cut = after.length && next.length && after[0].at > next[next.length - 1].at ? ([next[next.length - 1].at + 1, after[after.length - 1].at + 1] as const) : null;
    let out = "";
    let from = 0;
    for (const m of marks) {
      if (cut && m.at >= cut[0] && m.at < cut[1]) continue;
      out += line.slice(from, m.at) + `{${m.d.token}}`;
      from = m.at + 1;
      if (cut && from === cut[0]) from = cut[1];
    }
    return [out + line.slice(from)];
  });
  // Lines the organiser never saw, because they did not apply to this traveller, go back where they were
  let kept = 0;
  const hidden: { after: number; line: string }[] = [];
  for (const line of previous.split("\n")) {
    if ((ofSteps(line) ? stepsOf(v) : [v]).some((x) => lineFits(line, x))) kept++;
    else hidden.push({ after: kept, line });
  }
  for (const h of hidden.reverse()) lines.splice(Math.min(h.after, lines.length), 0, h.line);
  return lines.join("\n").trim().slice(0, WORDING_MAX);
}

/** When what is asked for now was due, or is due by: every date that has passed, for an amount made up of several steps. */
function askDates(s: Standing, today: string): string[] {
  const passed = s.late > 0 ? s.steps.filter((x) => x.state === "late" && x.due && x.due < today).map((x) => x.due!) : [];
  return (passed.length ? passed : s.askBy ? [s.askBy] : []).map((d) => payDate(d, today));
}

/** This traveller's details for the wording. `fmt` formats an amount in the trip's currency. */
export function remindValues(trip: Pick<Trip, "name">, name: string, s: Standing, fmt: (minor: number) => string, today: string): RemindValues {
  const dates = askDates(s, today);
  const later = s.rest.map((r) => ({ later: fmt(r.amount), laterDate: r.due ? payDate(r.due, today) : "" }));
  return {
    name: greetName(name),
    amount: fmt(s.ask),
    date: andList(dates),
    trip: trip.name,
    paid: s.paid > 0 ? fmt(s.paid) : "",
    later: later[0]?.later ?? "",
    laterDate: later[0]?.laterDate ?? "",
    ...(dates.length > 1 ? { dates } : {}),
    ...(later.length > 1 ? { more: later.slice(1) } : {}),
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
      // The vowel signs of Hindi, Tamil or Thai (\p{M}) are part of the word: सुनीता, not "स न त"
      .replace(/[^\p{L}\p{M}\p{N} .'-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const name = clipText(plain(travellerName), 30).trim();
  return clipText(`${name}, ${plain(tripName)}`, 50).trim();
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

/** The receipt for one payment, to send to that traveller: what came in, what that makes, and what is left. `s` is where they stand after it. `price` false: they have no price to pay (someone who leads the trip now). */
export function receiptText(trip: Pick<Trip, "name" | "agency">, name: string, record: Pick<PayRecord, "amount" | "date" | "method" | "ref" | "refund">, s: Standing, fmt: (minor: number) => string, today: string, price = true): string {
  if (record.refund) {
    // Money given back: said as that, with what stands after it
    const back = `Hi ${greetName(name)}, we have refunded ${fmt(record.refund)}${METHOD_PHRASE[record.method] ?? ""}${record.date ? ` on ${payDate(record.date, today)}` : ""} for ${trip.name}.`;
    const ref = record.ref?.trim() ? `Reference: ${record.ref.trim()}` : "";
    const now = !price ? `Paid so far: ${fmt(s.paid)}.` : s.over > 0 ? `Still to come back to you: ${fmt(s.over)}.` : s.owes > 0 ? `Paid so far: ${fmt(s.paid)} of ${fmt(s.price)}.` : s.paid > 0 ? `That leaves ${fmt(s.paid)} with us, as agreed.` : "Nothing is left to settle.";
    return blocks([back, ref, now].filter(Boolean).join("\n"), signOff(trip));
  }
  const got = `Hi ${greetName(name)}, we have received ${fmt(record.amount)}${METHOD_PHRASE[record.method] ?? ""}${record.date ? ` on ${payDate(record.date, today)}` : ""} for ${trip.name}. Thank you!`;
  const ref = record.ref?.trim() ? `Reference: ${record.ref.trim()}` : "";
  if (!price) return blocks([got, ref, `Paid so far: ${fmt(s.paid)}.`].filter(Boolean).join("\n"), signOff(trip));
  const sofar = `Paid so far: ${fmt(s.paid)} of ${fmt(s.price)}.`;
  const by = andList(askDates(s, today));
  const still = `Still to pay: ${fmt(s.owes)}`;
  const left = s.owes === 0 ? "Paid in full." : s.late > 0 && by ? `${still}. ${fmt(s.late)} was due on ${by}.` : by ? (s.ask < s.owes ? `${still}. Next: ${fmt(s.ask)} by ${by}.` : `${still}, by ${by}.`) : `${still}.`;
  return blocks([got, ref, sofar, left].filter(Boolean).join("\n"), signOff(trip));
}
