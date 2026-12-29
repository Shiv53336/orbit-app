/**
 * What an agency keeps about each traveller: how to reach them, food, an emergency contact, and whether
 * their photo ID has come in. The ID itself is never stored, only that it was received.
 * Private to the agency and its tour leaders (lib/agencyPrivate.ts).
 */
import { guests, payState, rollCallState } from "./agency";
import { addDays, tripPhase, toISODate } from "./dates";
import { asciiDigits } from "./digits";
import { headingRow, isDetail, isIberianFirstName, startsAsSurname, type Column } from "./listWords";
import { NAME_MAX, fold } from "./names";
import { deviceRegion, dialCountries, hasCountryCode, intlNumber } from "./phone";
import { paperOf } from "./paperAsked";
import type { Member, TravellerRecord, Trip } from "./types";

export interface PastedPerson {
  name: string;
  phone: string;
  /** An email address found with the name. Read so it is not mistaken for a person; the traveller record has no place for it yet. */
  email?: string;
}

/** "(0413)", "(650)", "(+44)" and the "(0)" in "+44 (0)7700…" */
const GROUP = String.raw`\((?:\+?\d{2,5}|0)\)`;
/** A phone number inside pasted text, the ways the world writes them: +, spaces, dashes, dots and brackets allowed. */
const PHONE = new RegExp(String.raw`\+?(?:${GROUP}|\d)(?:[\s.\-–]{0,3}(?:${GROUP}|\d))+`, "g");
const EMAIL = /[^\s<>(),;:]+@[^\s<>(),;:]+\.[^\s<>(),;:]+/g;
/** "2) ", "12. ", "3 - ", "1 " in front of a name. "415.555.0136" and "415-555-0132" are numbers, not list numbers. */
const LIST_NO = /^\s*\d{1,3}\s*(?:[.)]\s+|[.)-]\s*(?=[^\d\s])|(?<=\s)(?=\p{L}))/u;
const DATE = /^(?:\d{4}[-.]\d{1,2}[-.]\d{1,2}|\d{1,2}[-.]\d{1,2}[-.]\d{4})$/;
const DAY = String.raw`\d{1,4}[./-]\d{1,2}[./-]\d{1,4}`;
const CLOCK = String.raw`\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s?[ap]\.?\s?m\.?)?`;
/** What a chat puts in front of a message that is copied: "[12/01/2027, 10:22] ", "12/01/2027, 10:22 am - " */
const CHAT = new RegExp(String.raw`^[\u200e\u200f\s]*(?:\[\s*(?:${DAY},?\s+${CLOCK}|${CLOCK},?\s+${DAY})\s*\]|(?:${DAY},?\s+${CLOCK})\s+[-–]\s)\s*`, "i");
/** Signs left at the ends of a name when its number is taken out: "Meera Joshi - /" */
const EDGES = /^[\s:–—\-/\\&*•·~]+|[\s:–—\-/\\&*•·~]+$/g;
/** One letter is a whole name in these; in Latin letters it is a slip or a mark */
const ONE_LETTER = /^[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Devanagari}]$/u;

/** 8 to 17 digits (7 with a +): Singapore's eight up to a full number behind 00. A date is not a phone number. */
function isPhone(found: string): boolean {
  const n = found.replace(/\D/g, "").length;
  return n >= (found.startsWith("+") ? 7 : 8) && n <= 17 && !DATE.test(found.trim());
}

/** The same number, also when only one of them has its country code or its 0 in front. */
function samePhone(a: string, b: string): boolean {
  const [short, long] = [a, b].map((p) => p.replace(/\D/g, "").replace(/^0+/, "")).sort((x, y) => x.length - y.length);
  return short.length >= 7 && long.endsWith(short);
}

/** Someone who is on the trip already: the name, with the number when it is known */
export type OnTrip = string | { name: string; phone?: string };

/**
 * People pasted from a sheet or a message, one per line: "2) Vikram Nair, +91 98220 11111". The phone number is
 * kept with its name; list numbers are dropped. A line with several names ("Asha, Ravi") gives several people.
 * An email address goes with the person it is written beside, or the person on the line above; it is never a person.
 * Names already on the trip are skipped, whatever their capitals.
 */
export function parsePeople(text: string, existing: OnTrip[] = []): PastedPerson[] {
  return readPeople(text, existing).people;
}

export interface SkippedPerson {
  name: string;
  /**
   * on_trip: already a traveller on the trip. no_number: the same, but only the pasted one has a number, so it can't be
   * told whether it is someone else. twice: written twice in the pasted list. short: one letter. detail: a word beside
   * a person that does not look like another person.
   */
  why: "on_trip" | "no_number" | "twice" | "short" | "detail";
}

/** The reason as it stands in brackets behind the name. `onTrip`: what to say of someone who is there already. */
export function skippedWhy(why: SkippedPerson["why"], onTrip = "already on the trip"): string {
  return why === "on_trip" ? onTrip : why === "no_number" ? `${onTrip}, without a number` : why === "twice" ? "twice in this list" : why === "short" ? "one letter only" : "read as a detail, not a name";
}

/**
 * parsePeople, with the names it left out and why, so the screen can list them: nobody is dropped unseen.
 *  - Two people with the same name and different numbers are two people: the second is added as "Name 2", also when the
 *    first one is on the trip already. With the same number, or none to tell them apart, the second is skipped.
 *  - "Smith, John, +44 7700 900123" is one person, surname first (surnameFirst).
 *  - The heading row of a sheet is no person; it says which column is the name and which is only a detail.
 *  - Ages, "Female", "Veg" and cities beside a name are details of that person (lib/listWords.ts).
 */
export function readPeople(text: string, existing: OnTrip[] = []): { people: PastedPerson[]; skipped: SkippedPerson[] } {
  const keyOf = (name: string) => fold(name).trim().replace(/\s+/g, " ");
  /** null: whether they have a number was not said */
  const onTrip = new Map<string, (string | null)[]>();
  for (const e of existing) {
    const [name, phone] = typeof e === "string" ? [e, null] : [e.name, e.phone ?? ""];
    onTrip.set(keyOf(name), [...(onTrip.get(keyOf(name)) ?? []), phone]);
  }
  const seen = new Set(onTrip.keys());
  const byName = new Map<string, PastedPerson[]>();
  const skipped: SkippedPerson[] = [];
  const out: PastedPerson[] = [];
  const skip = (name: string, why: SkippedPerson["why"]) => {
    if (!skipped.some((s) => s.name === name && s.why === why) || why === "twice") skipped.push({ name, why });
  };
  /** The last person read, for an email on a line of its own */
  let above: PastedPerson | null = null;
  let columns: Column[] | null = null;
  // "أحمد السيد، ٠٥٠١٢٣٤٥٦٧": figures of any script are read as 0 to 9, and the Arabic and Chinese commas as commas
  for (const raw of asciiDigits(text).replace(/[،，、]/g, ",").split(/\n+/)) {
    if (!raw.trim()) continue;
    const head = headingRow(raw.split(/[,;\t|]/));
    if (head) {
      columns = head;
      continue;
    }
    const chat = CHAT.test(raw);
    let waiting = "";
    let waitingEmail = "";
    let last: PastedPerson | null = null;
    const onLine: PastedPerson[] = [];
    for (const part of partsOf(raw, columns, chat)) {
      const email = part.match(EMAIL)?.[0] ?? "";
      let phone = "";
      const rest = part.replace(EMAIL, " ").replace(PHONE, (found) => {
        if (!isPhone(found)) return found;
        phone ||= tidyPhone(found);
        return " ";
      });
      const name = rest
        .replace(/[+\d][\d\s-]{6,}/g, "")
        .replace(/\(\s*\)|<\s*>|\[\s*\]/g, "")
        .replace(EDGES, "")
        .replace(/\s+/g, " ")
        .slice(0, NAME_MAX)
        .trim();
      const none = !/\p{L}/u.test(name);
      if (none || ([...name].length < 2 && !ONE_LETTER.test(name))) {
        if (!none) skip(name, "short");
        if (phone && last && !last.phone) last.phone = phone;
        else if (phone && !last) waiting = phone;
        const owner = last ?? above;
        if (email && owner && !owner.email) owner.email = email;
        else if (email && !owner) waitingEmail = email;
        continue;
      }
      last = { name, phone: phone || waiting, ...(email || waitingEmail ? { email: email || waitingEmail } : {}) };
      waiting = "";
      waitingEmail = "";
      onLine.push(last);
    }
    // "Asha, 98220 11111, Baramati": one word after a person and their number is more likely a town than a second person
    const first = onLine.findIndex((p) => p.phone);
    const people = onLine.filter((p, i) => {
      if (columns || first < 0 || i <= first || p.phone || p.email || /\s/.test(p.name)) return true;
      skip(p.name, "detail");
      return false;
    });
    // Decided once the whole line is read: a number often comes after its name
    for (const p of people) {
      const name = p.name;
      const key = keyOf(name);
      const there = onTrip.get(key);
      if (there && !(p.phone && there.every((q) => q && !samePhone(q, p.phone)))) {
        skip(name, p.phone && there.every((q) => q !== null && !(q && samePhone(q, p.phone))) ? "no_number" : "on_trip");
        continue;
      }
      const same = byName.get(key) ?? [];
      if (same.length || there) {
        // The same name again: another person only when a different number says so
        const other = !!p.phone && same.every((q) => !!q.phone && !samePhone(q.phone, p.phone));
        let n = same.length + (there?.length ?? 0) + 1;
        while (other && seen.has(`${key} ${n}`)) n++;
        if (!other || `${name} ${n}`.length > NAME_MAX) {
          // Someone who wrote several messages in a copied chat is one person, and nothing to say about it
          if (!chat) skip(name, "twice");
          continue;
        }
        p.name = `${name} ${n}`;
      }
      byName.set(key, [...same, p]);
      seen.add(keyOf(p.name));
      out.push(p);
    }
    if (last) above = last;
  }
  return { people: out, skipped };
}

/** The parts of one line that are about people: names, numbers and addresses, without list numbers and details. */
function partsOf(line: string, columns: Column[] | null, chat: boolean): string[] {
  if (chat) {
    // Who wrote it, not what was written. A line without a colon is the chat's own ("Asha was added")
    const said = line.replace(CHAT, "");
    const colon = said.indexOf(":");
    return colon > 0 ? [said.slice(0, colon)] : [];
  }
  const cells = line.split(/[,;\t|]/);
  if (columns && cells.length === columns.length) {
    const of = (...kinds: Column[]) => cells.filter((c, i) => c.trim() && kinds.includes(columns[i]));
    return [[...of("first"), ...of("name"), ...of("last")].map((c) => c.replace(/^\s*"|"\s*$/g, "").trim()).join(" ").replace(LIST_NO, ""), ...of("phone", "email")];
  }
  const parts = line.replace(LIST_NO, "").split(/[,;\t|]+/);
  const first = parts.findIndex((p) => /\p{L}/u.test(p));
  // "Jain" is food after a name, and a family name in front of one
  const kept = parts.filter((p, i) => !isDetail(p) || (i === first && /^\s*jain\s*$/i.test(p)));
  return surnameFirst(kept.some((p) => /\p{L}/u.test(p)) ? kept : parts);
}

/** "Asha, 98220 11111, Baramati": the number says where the name ended */
const between = <T>(all: T[], [a, b]: T[], x: T) => all.indexOf(a) < all.indexOf(x) && all.indexOf(x) < all.indexOf(b);

/** Codes of countries where a person has two surnames, and often two given names */
const TWO_SURNAMES = /^\s*(?:\+|00)(?:34|351|5[1-8]|59[1358]|50[2-7])/;

/**
 * "Smith, John, +44 7700 900123": a sheet with the surname in its own column. Two names and one number on the line are
 * one person, given name first, when the first is a single word, or a double surname: "Martinez Garcia, Ana Maria",
 * "van Dijk, Jan Willem". Two names with no number ("Asha, Ravi") stay two people, and so do two whole names.
 */
function surnameFirst(parts: string[]): string[] {
  const kind = parts.map((raw) => {
    const noMail = raw.replace(EMAIL, " ");
    let phone = false;
    const rest = noMail.replace(PHONE, (found) => (isPhone(found) ? ((phone = true), " ") : found)).trim();
    return { raw, phone, words: /^\p{L}[\p{L}\p{M}'’. -]*$/u.test(rest) ? rest.split(/\s+/) : [], empty: !/\p{L}/u.test(rest) };
  });
  const names = kind.filter((k) => !k.empty);
  const numbers = kind.filter((k) => k.phone);
  if (names.length !== 2 || numbers.length !== 1 || !numbers[0].empty || between(kind, names, numbers[0]) || !names.every((k) => k.words.length && !k.phone)) return parts;
  const [family, given] = names.map((k) => k.words);
  const double = family.length <= 3 && given.length <= 3 && (TWO_SURNAMES.test(numbers[0].raw) || startsAsSurname(family) || isIberianFirstName(given[0]));
  if (family.length > 1 ? !double : given.length > 2) return parts;
  return [[...given, ...family].join(" "), ...kind.filter((k) => k.empty).map((k) => k.raw)];
}

/** "+91 98220-11111" → "+919822011111", "+44 (0)7700 900789" → "+447700900789" */
export function tidyPhone(typed: string): string {
  const phone = asciiDigits(typed);
  const digits = (hasCountryCode(phone) ? phone.replace(/\(\s*0\s*\)/g, "") : phone).replace(/\D/g, "");
  return digits ? (/^\s*\(?\s*\+/.test(phone) ? "+" : "") + digits : "";
}

/** Where a number on this trip may be from when it is written without a country code (lib/phone.ts). */
export function tripDialCountries(trip: Pick<Trip, "agency" | "pay">, region: string | null = deviceRegion()): string[] {
  return dialCountries({ agencyPhone: trip.agency?.phone, currency: trip.pay?.currency, region });
}

/**
 * A WhatsApp chat with this number, or null when the number's country can't be told (never a guess).
 * `countries` is tripDialCountries(). `web` opens WhatsApp in the browser, for a computer.
 */
export function whatsappUrl(phone: string, text = "", countries: string[] = [], web = false): string | null {
  const n = intlNumber(phone, countries);
  if (!n) return null;
  const q = text ? encodeURIComponent(text) : "";
  return web ? `https://web.whatsapp.com/send?phone=${n}${q ? `&text=${q}` : ""}` : `https://wa.me/${n}${q ? `?text=${q}` : ""}`;
}

/** A phone has a share sheet. On a computer, "sharing" a message means copying it, so buttons there say "Copy". */
export type Device = "phone" | "computer";

export function deviceFrom(env: { native: boolean; userAgent: string; finePointer: boolean }): Device {
  if (env.native || /Android|iPhone|iPad|iPod|Mobile/i.test(env.userAgent)) return "phone";
  return env.finePointer ? "computer" : "phone";
}

/**
 * How a message to one person goes out: straight into their WhatsApp chat when their number's country is known,
 * else through the share sheet on a phone, else as a copy to paste.
 */
export type SendWay = "whatsapp" | "share" | "copy";

export function sendWay(device: Device, direct: boolean): SendWay {
  return direct ? "whatsapp" : device === "phone" ? "share" : "copy";
}

/** From this many people on, a list gets a search box and a picker stops showing one chip per person. */
export const LONG_LIST = 12;

export const EMPTY_RECORD: TravellerRecord = { phone: "", food: "", emergency: "", idReceived: false };

export function recordOf(trip: Pick<Trip, "people">, memberId: string): TravellerRecord {
  return { ...EMPTY_RECORD, ...(trip.people?.[memberId] ?? {}) };
}

/** Clients whose photo ID hasn't come in. */
export function idsMissing(trip: Pick<Trip, "members" | "agency" | "ownerId" | "people">): Member[] {
  return guests(trip).filter((m) => !recordOf(trip, m.id).idReceived);
}

/** How long a roll call counts as "now" */
export const ROLL_FRESH_MS = 2 * 60 * 60_000;
/** IDs are asked for once a trip is this close */
const ID_DAYS = 30;

/** Money is spoken of before it is late when its date is this close */
export const DUE_DAYS = 14;

export interface DoToday {
  key: string;
  /** "pay": overdue. "due": its date is near. "book": an urgent booking, which lib/clientTrip.ts homeNeeds adds */
  kind: "roll" | "book" | "pay" | "due" | "ids" | "join";
  trip: Trip;
  title: string;
  text: string;
  action: string;
  urgent: boolean;
}

/** What needs doing today across all of the agency's trips, most pressing first. */
export function doToday(trips: Trip[], now: Date, fmt: (minor: number, trip: Trip) => string): DoToday[] {
  const out: DoToday[] = [];
  const people = (n: number) => `${n} traveller${n === 1 ? "" : "s"}`;
  for (const trip of trips) {
    const p = tripPhase(trip, now);
    if (p.phase === "live" && trip.rollCall && now.getTime() - trip.rollCall.at < ROLL_FRESH_MS) {
      const { missing } = rollCallState(trip);
      if (missing.length) out.push({ key: `${trip.id}:roll`, kind: "roll", trip, title: `${missing.length} not here yet`, text: `${trip.name}, ${trip.rollCall.label}`, action: "Open", urgent: true });
    }
    const pay = payState(trip, toISODate(now));
    const late = pay.overdue.reduce((n, r) => n + r.late, 0);
    // Not late yet: every step whose date is within two weeks, also of someone who is late with an earlier one
    const until = toISODate(addDays(now, DUE_DAYS));
    const near = [...pay.overdue, ...pay.pending].map((r) => [...(r.late > 0 ? [] : [{ amount: r.ask, due: r.askBy }]), ...r.rest].reduce((n, s) => (s.due && s.due <= until ? n + s.amount : n), 0)).filter((n) => n > 0);
    const soon = near.reduce((n, x) => n + x, 0);
    // Together the lines are what Payments calls "Still due". When more is asked for later, they say they are a part of it
    const part = late + soon < pay.due ? `, of ${fmt(pay.due, trip)} still to come in` : "";
    if (late) out.push({ key: `${trip.id}:pay`, kind: "pay", trip, title: `${fmt(late, trip)} overdue`, text: `${trip.name}, ${people(pay.overdue.length)}${soon ? "" : part}`, action: "Remind", urgent: false });
    if (soon) out.push({ key: `${trip.id}:due`, kind: "due", trip, title: `${fmt(soon, trip)} ${part ? "due soon" : "still to come in"}`, text: `${trip.name}, from ${near.length} ${near.length === 1 ? "person" : "people"}${part}`, action: "Remind", urgent: false });
    // The first morning is when a missing paper matters most: it stays here until the trip is over, as on Manage
    if ((p.phase === "upcoming" && p.inDays <= ID_DAYS) || p.phase === "live") {
      const left = p.phase === "upcoming" ? p.inDays : 0;
      const soon = p.phase === "live" ? (p.day === 1 ? "starts today" : `is on day ${p.day}`) : left === 1 ? "leaves tomorrow" : `leaves in ${left} days`;
      const ids = idsMissing(trip);
      const paper = paperOf(trip);
      if (ids.length) out.push({ key: `${trip.id}:ids`, kind: "ids", trip, title: `${ids.length} ${ids.length === 1 ? paper.one : paper.more} missing`, text: `${trip.name} ${soon}`, action: "Ask", urgent: false });
      const out2 = guests(trip).filter((m) => !m.userId).length;
      if (out2 && p.phase === "upcoming" && left <= 7) out.push({ key: `${trip.id}:join`, kind: "join", trip, title: `${out2} ${out2 === 1 ? "hasn't" : "haven't"} joined`, text: `${trip.name} ${soon}`, action: "Invite", urgent: false });
    }
  }
  const order: Record<DoToday["kind"], number> = { roll: 0, book: 1, pay: 2, due: 3, ids: 4, join: 5 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}
