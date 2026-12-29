/**
 * What an agency keeps about each traveller: how to reach them, food, an emergency contact, and whether
 * their photo ID has come in. The ID itself is never stored, only that it was received.
 * Private to the agency and its tour leaders (lib/agencyPrivate.ts).
 */
import { guests, payState, rollCallState } from "./agency";
import { addDays, tripPhase, toISODate } from "./dates";
import { asciiDigits } from "./digits";
import { NAME_MAX } from "./names";
import { deviceRegion, dialCountries, hasCountryCode, intlNumber } from "./phone";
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
/** "2) ", "12. ", "3 - " in front of a name. "415.555.0136" and "415-555-0132" are numbers, not list numbers. */
const LIST_NO = /^\s*\d{1,3}\s*(?:[.)]\s+|[.)-]\s*(?=[^\d\s]))/;
const DATE = /^(?:\d{4}[-.]\d{1,2}[-.]\d{1,2}|\d{1,2}[-.]\d{1,2}[-.]\d{4})$/;

/** 8 to 17 digits (7 with a +): Singapore's eight up to a full number behind 00. A date is not a phone number. */
function isPhone(found: string): boolean {
  const n = found.replace(/\D/g, "").length;
  return n >= (found.startsWith("+") ? 7 : 8) && n <= 17 && !DATE.test(found.trim());
}

/**
 * People pasted from a sheet or a message, one per line: "2) Vikram Nair, +91 98220 11111". The phone number is
 * kept with its name; list numbers are dropped. A line with several names ("Asha, Ravi") gives several people.
 * An email address goes with the person it is written beside, or the person on the line above; it is never a person.
 * Names already on the trip are skipped, whatever their capitals.
 */
export function parsePeople(text: string, existing: string[] = []): PastedPerson[] {
  return readPeople(text, existing).people;
}

export interface SkippedPerson {
  name: string;
  /** Already a traveller on the trip, or written twice in the pasted list */
  why: "on_trip" | "twice";
}

/**
 * parsePeople, with the names it left out and why, so the screen can list them: nobody is dropped unseen.
 *  - Two people with the same name and different numbers are two people: the second is added as "Name 2".
 *    With the same number, or none to tell them apart, the second is skipped as written twice.
 *  - "Smith, John, +44 7700 900123" is one person, surname first: two single words and one number on a line.
 */
export function readPeople(text: string, existing: string[] = []): { people: PastedPerson[]; skipped: SkippedPerson[] } {
  const onTrip = new Set(existing.map((n) => n.trim().toLowerCase()));
  const seen = new Set(onTrip);
  const byName = new Map<string, PastedPerson[]>();
  const skipped: SkippedPerson[] = [];
  const out: PastedPerson[] = [];
  /** The last person read, for an email on a line of its own */
  let above: PastedPerson | null = null;
  // "أحمد السيد، ٠٥٠١٢٣٤٥٦٧": figures of any script are read as 0 to 9, and the Arabic and Chinese commas as commas
  for (const line of asciiDigits(text).replace(/[،，、]/g, ",").split(/\n+/)) {
    let waiting = "";
    let waitingEmail = "";
    let last: PastedPerson | null = null;
    const onLine: PastedPerson[] = [];
    for (const raw of surnameFirst(line.replace(LIST_NO, "").split(/[,;\t|]+/))) {
      const email = raw.match(EMAIL)?.[0] ?? "";
      let phone = "";
      const rest = raw.replace(EMAIL, " ").replace(PHONE, (found) => {
        if (!isPhone(found)) return found;
        phone ||= tidyPhone(found);
        return " ";
      });
      const name = rest
        .replace(/[+\d][\d\s-]{6,}/g, "")
        .replace(/\(\s*\)|<\s*>|\[\s*\]/g, "")
        .replace(/^[\s:–-]+|[\s:–-]+$/g, "")
        .replace(/\s+/g, " ")
        .slice(0, NAME_MAX)
        .trim();
      if (name.length < 2 || !/\p{L}/u.test(name)) {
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
    // Decided once the whole line is read: a number often comes after its name
    for (const p of onLine) {
      const name = p.name;
      const key = name.toLowerCase();
      if (onTrip.has(key)) {
        skipped.push({ name, why: "on_trip" });
        continue;
      }
      const same = byName.get(key) ?? [];
      if (same.length) {
        // The same name again: another person only when a different number says so
        const other = !!p.phone && same.every((q) => !!q.phone && q.phone !== p.phone);
        let n = same.length + 1;
        while (other && seen.has(`${key} ${n}`)) n++;
        if (!other || `${name} ${n}`.length > NAME_MAX) {
          skipped.push({ name, why: "twice" });
          continue;
        }
        p.name = `${name} ${n}`;
      }
      byName.set(key, [...same, p]);
      seen.add(p.name.toLowerCase());
      out.push(p);
    }
    if (last) above = last;
  }
  return { people: out, skipped };
}

/**
 * "Smith, John, +44 7700 900123": a sheet with the surname in its own column. Two single-word names and one
 * number on the line are one person, given name first. Two names with no number ("Asha, Ravi") stay two people.
 */
function surnameFirst(parts: string[]): string[] {
  const kind = parts.map((raw) => {
    const noMail = raw.replace(EMAIL, " ");
    let phone = false;
    const rest = noMail.replace(PHONE, (found) => (isPhone(found) ? ((phone = true), " ") : found)).trim();
    return { raw, phone, word: /^\p{L}[\p{L}'’.-]*$/u.test(rest) ? rest : "", empty: !/\p{L}/u.test(rest) };
  });
  const names = kind.filter((k) => !k.empty);
  const numbers = kind.filter((k) => k.phone);
  if (names.length !== 2 || numbers.length !== 1 || !numbers[0].empty || !names.every((k) => k.word && !k.phone)) return parts;
  const joined = `${names[1].word} ${names[0].word}`;
  return [joined, ...kind.filter((k) => k.empty).map((k) => k.raw)];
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
    if (p.phase === "upcoming" && p.inDays <= ID_DAYS) {
      const soon = p.inDays === 1 ? "leaves tomorrow" : `leaves in ${p.inDays} days`;
      const ids = idsMissing(trip);
      if (ids.length) out.push({ key: `${trip.id}:ids`, kind: "ids", trip, title: `${ids.length} photo ID${ids.length === 1 ? "" : "s"} missing`, text: `${trip.name} ${soon}`, action: "Ask", urgent: false });
      const out2 = guests(trip).filter((m) => !m.userId).length;
      if (out2 && p.inDays <= 7) out.push({ key: `${trip.id}:join`, kind: "join", trip, title: `${out2} haven't joined`, text: `${trip.name} ${soon}`, action: "Invite", urgent: false });
    }
  }
  const order: Record<DoToday["kind"], number> = { roll: 0, book: 1, pay: 2, due: 3, ids: 4, join: 5 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}
