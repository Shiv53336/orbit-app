import { diffDays, minutesOf, parseISODate, toISODate, dayDate, hasDates } from "./dates";
import { parseClock } from "./import/draft";
import { dateOrder, findDate, findDates } from "./import/parse";
import { knownTime } from "./soon";
import type { Stop, TicketFacts, Trip, VaultCategory } from "./types";

/**
 * Reads a ticket's own words (a PDF's text, or a message someone pasted) into the boxes of the Vault's form. It runs on
 * the phone, with no signal and no AI, so nothing on the ticket leaves it. Only what is plainly said is filled in: a
 * wrong seat is worse than an empty box. The person checks it all before it is saved.
 */
export interface TicketRead {
  title: string;
  category: VaultCategory | null;
  code: string;
  /** ISO day, or "" */
  date: string;
  /** The trip day it is on, or null when the date is not on this trip */
  day: number | null;
  /** The stop of the plan it is for, when one plainly fits */
  stopId: string | null;
  facts: TicketFacts;
}

type Kind = "train" | "flight" | "bus" | "boat" | "hotel" | "entry";

const KIND: [Kind, RegExp][] = [
  ["flight", /\b(?:flight|airlines?|airways|boarding pass|e-?ticket itinerary|cabin bag|vuelo|vol n)/gi],
  ["train", /\b(?:trains?|railways?|irctc|coach|berth|platform|vande bharat|express|eurostar|tgv|shinkansen|amtrak|zug|gleis|treno|tren)\b/gi],
  ["bus", /\b(?:bus|buses|redbus|boarding point|dropping point|flixbus|volvo)\b/gi],
  ["boat", /\b(?:ferry|ferries|boat|cruise|jetty|pier|catamaran|sailing)\b/gi],
  ["hotel", /\b(?:hotel|check[- ]?in|check[- ]?out|nights?|rooms?|guest ?house|resort|hostel|homestay|property)\b/gi],
  ["entry", /\b(?:museum|entry|admission|darshan|temple|visit|visitors?|tour|show|concert|theatre|theater|gate|fort|palace|slot|attraction)\b/gi],
];

/** The kind whose words the ticket uses most */
function kindOf(text: string): Kind | null {
  const hits = KIND.map(([kind, re]) => ({ kind, n: new Set((text.match(re) ?? []).map((w) => w.toLowerCase())).size }));
  const best = hits.reduce((a, b) => (b.n > a.n ? b : a));
  return best.n ? best.kind : null;
}

/** One said thing: "Seat" and "21". The value can stand after a colon, on the next line, or under it in a table. */
interface Said {
  label: string;
  value: string;
}

/** A piece of the page with what stands over it or before it */
interface Cell {
  text: string;
  over: string;
}

function saidIn(text: string): { lines: string[]; cells: Cell[]; said: Said[] } {
  const rows = text
    .split(/\r?\n/)
    .map((l) => l.split(/\t| {3,}|\s\|\s|,(?=[A-Z]{2,4}:)/).map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean))
    .filter((r) => r.length);
  const said: Said[] = [];
  const all: Cell[] = [];
  const heads = (r: string[] | undefined, n: number) => !!r && r.length === n && n > 1 && r.every((c) => !/\d/.test(c) && c.length < 36);
  rows.forEach((cells, i) => {
    cells.forEach((c, n) => all.push({ text: c, over: heads(rows[i - 1], cells.length) ? rows[i - 1][n] : (cells[n - 1] ?? rows[i - 1]?.at(-1) ?? "") }));
    for (const cell of cells) {
      const m = cell.match(/^([\p{L}][\p{L} ./'()-]{0,34}?)\s*(?:[:#]|\bno\.\s)\s*(\S.*)$/u);
      if (m) said.push({ label: m[1], value: m[2] });
    }
    const next = rows[i + 1];
    // A row of headings over a row of values: "Coach  Seat  Gate" over "C4  21  5"
    if (next && next.length === cells.length && cells.every((c) => !/\d/.test(c) && c.length < 36)) cells.forEach((c, n) => said.push({ label: c.replace(/:$/, ""), value: next[n] }));
    // "Seat  21": a heading and its value in two cells
    for (let n = 0; n + 1 < cells.length; n += 2) if (!/\d/.test(cells[n]) && cells[n].length < 36) said.push({ label: cells[n].replace(/:$/, ""), value: cells[n + 1] });
  });
  return { lines: rows.map((r) => r.join("  ")), cells: all, said };
}

const CODE_LABEL = /\b(?:pnr|(?:booking|confirmation|reservation|order|voucher|e-?ticket|ticket|airline|record|reference|ref)(?: ?(?:id|no|nos|number|num|code|ref|reference|locator|pnr))\b|booking|reference|locator|voucher|c[oó]digo de reserva|num[eé]ro de r[eé]servation|buchungsnummer|prenotazione)/i;
/** A number people are asked for: letters and digits in one or a few pieces, with at least one digit, or six capitals */
const CODE = /^[#\s]*((?:[A-Z0-9]{2,}(?:[ -][A-Z0-9]{2,}){0,4}))\b/;
const asCode = (v: string): string => {
  const c = v.match(CODE)?.[1] ?? "";
  // "8412 556 203" is one number; "AB12CD PASSENGER" is a code and a word
  const pieces = c.split(" ");
  const kept = pieces.every((p) => /\d/.test(p)) ? c : pieces[0];
  const bare = kept.replace(/[ -]/g, "");
  return bare.length >= 5 && bare.length <= 20 && (/\d/.test(bare) || /^[A-Z]{6}$/.test(bare)) && !/^(?:19|20)\d{6}$/.test(bare) ? kept : "";
};

function codeOf(text: string, said: Said[]): string {
  const found = (re: RegExp) => said.filter((s) => re.test(s.label)).map((s) => asCode(s.value)).find(Boolean);
  const labelled = found(/\bpnr\b/i) || found(CODE_LABEL);
  if (labelled) return labelled;
  // "PNR 8412556203" in a message, or the number on the line under the heading
  for (const re of [/\bPNR\b/gi, new RegExp(CODE_LABEL, "gi")])
    for (const m of text.matchAll(re)) {
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 90);
      const near = asCode(after.replace(/^[\s:#.–-]*(?:(?:is|no|number|id|code)\b[\s:#.–-]*)*/i, ""));
      if (near) return near;
      const far = /^pnr$/i.test(m[0]) && after.match(/\b(\d{10}|(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6})\b/)?.[1];
      if (far) return far;
    }
  return "";
}

const CLOCK = /(?<![\d:.])((?:[01]?\d|2[0-3])[:.h][0-5]\d(?::[0-5]\d)?\s*(?:[ap]\.?m\b\.?)?|(?:1[0-2]|0?[1-9])\s*[ap]\.?m\b\.?|[0-2]\d[0-5]\d\s*hrs?\b)(?![\d%])/i;
/** The first clock time in some words, as "HH:mm". "12.50" with a currency by it is a price. */
function clockIn(s: string): string {
  const m = s.match(CLOCK);
  if (!m || /(?:₹|\brs\.?|\binr|[$€£])\s*$/i.test(s.slice(0, m.index)) || (/\./.test(m[1]) && !/[ap]\.?m/i.test(m[1]) && /^\s*(?:km|kg|eur|usd|inr|€|\/)/i.test(s.slice(m.index! + m[0].length)))) return "";
  return parseClock(m[1].replace(/\./g, (d, i) => (/\d/.test(m[1][i + 1] ?? "") ? ":" : d))) ?? "";
}

/** Not the ticket's own day or hour: when it was bought, when it was printed, when the group arrives */
const OTHER_TIME = /\b(?:book(?:ed|ing) (?:on|date|time)|date of booking|issued?|invoice|printed|transaction|payment|paid|purchase[ds]?|generated|created|order date|birth|dob|expir|arriv\w*|arr\.?|reach\w*|check[- ]?out|return|refund|cancel\w*|before)\b/i;
const START_TIME = /\b(?:depart\w*|dep\.?|dp|doj|leaves?|leaving|sta?rts?|start time|entry|slot|show ?time|visit|reporting|time|from|check[- ]?in|valid (?:on|for)|journey|travel)\b/i;

function whenOf(cells: Cell[], trip: Pick<Trip, "startDate" | "days">): { date: string; time: string } {
  const start = hasDates(trip) ? trip.startDate : toISODate(new Date());
  const end = hasDates(trip) ? toISODate(dayDate(trip, trip.days.length)) : start;
  const numeric = cells.flatMap((c) => [...c.text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g)].map((m) => ({ a: +m[1], b: +m[2], year: +m[3] < 100 ? +m[3] + 2000 : +m[3] })));
  const order = dateOrder(numeric, start, end);
  const seen = cells.flatMap(({ text: line, over }, i) => {
    const d = findDates(line, start) ?? findDate(line, start, true, order);
    if (!d) return [];
    const before = line.toLowerCase().split(d.match.toLowerCase())[0];
    const head = before.trim().length > 2 ? before : over;
    const other = OTHER_TIME.test(head) && !/\b(?:journey|visit|check[- ]?in)\b/i.test(head);
    const onTrip = d.date >= start && d.date <= end;
    return [{ date: d.date, i, score: (other ? -4 : 0) + (onTrip ? 3 : 0) + (START_TIME.test(head) ? 1 : 0) }];
  });
  const best = seen.sort((a, b) => b.score - a.score || a.i - b.i)[0];
  const date = best && best.score >= 0 && Math.abs(diffDays(parseISODate(best.date), parseISODate(start))) < 400 ? best.date : "";
  const times = cells.flatMap(({ text: line, over }, i) => {
    // The date's own figures ("28.12.2026") are no clock time
    const d = findDate(line, start, true, order);
    const rest = d ? line.toLowerCase().replace(d.match.toLowerCase(), " ") : line;
    const time = clockIn(rest);
    if (!time) return [];
    const before = rest.slice(0, rest.search(CLOCK));
    const head = before.trim().length > 2 ? before : over;
    const other = OTHER_TIME.test(head);
    return [{ time, i, score: (other ? -6 : 0) + (/\b(?:depart\w*|dep\.?|dp|leaves?|start\w*|slot|show ?time|entry time|time of (?:visit|entry))\b/i.test(head) ? 4 : /\b(?:gate closes|boarding|reporting|check[- ]?in)\b/i.test(head) ? 1 : START_TIME.test(head) ? 2 : 0) + (best && Math.abs(i - best.i) <= 1 ? 2 : 0) }];
  });
  const at = times.sort((a, b) => b.score - a.score || a.i - b.i)[0];
  return { date, time: at && at.score > 0 ? at.time : "" };
}

/** "21, 22, 23, 24" is "21 to 24"; anything else stays as it is printed */
function seatList(list: string[]): string {
  const all = [...new Set(list.map((s) => s.trim().toUpperCase()).filter(Boolean))];
  const n = all.map(Number);
  if (all.length > 2 && n.every((x, i) => Number.isInteger(x) && (!i || x === n[i - 1] + 1))) return `${all[0]} to ${all[all.length - 1]}`;
  return all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}` : (all[0] ?? "");
}

const SEAT = "(?:\\d{1,3}[A-L]?|[A-L]\\d{1,3})";
function factsOf(text: string, said: Said[], kind: Kind | null): TicketFacts {
  const f: TicketFacts = {};
  const pick = (label: RegExp, value: RegExp) => {
    for (const s of said) {
      const m = label.test(s.label) && s.value.match(value);
      if (m) return m[1];
    }
    return "";
  };
  // "CNF/C4/21/WINDOW", as an Indian train ticket has it, one for each person
  const rail = [...text.matchAll(/\b(?:CNF|RAC)\s*\/\s*([A-Z]{1,2}\d{1,2})\s*\/\s*(\d{1,3})\b/g)];
  const coach = rail[0]?.[1] || pick(/^(?:coach|carriage|car|wagen|voiture|carrozza)\b/i, /^([A-Z]{0,2}\d{1,2}|[A-Z])\b/) || (text.match(/\b(?:[Cc]oach|[Cc]arriage|COACH|CARRIAGE)(?: (?:[Nn]o\.?|NO\.?|[Nn]umber))?\s*[:#-]?\s*([A-Z]{1,2}\d{1,2}|\d{1,2}|[A-Z])\b/)?.[1] ?? "");
  if (coach && kind !== "flight" && kind !== "hotel") f.coach = coach;
  const run = new RegExp(`^(${SEAT}(?:\\s*(?:,|/|&|and|to|-|–)\\s*${SEAT})*)(?!\\w|:|\\.\\d)`, "i");
  const inText = text.match(new RegExp(`\\b(?:seats?|berths?)(?: ?(?:nos?\\.?|numbers?))?\\s*[:#-]?\\s*(${SEAT}(?:\\s*(?:,|&|and|to|-|–)\\s*${SEAT})*)(?!\\w|:|\\.\\d)`, "i"))?.[1];
  const seats = rail.length ? seatList(rail.map((m) => m[2])) : (pick(/^(?:seats?|berths?|sitzplatz|place|asiento|posto)\b/i, run) || inText || "");
  if (seats && kind !== "hotel") f.seats = /to|-|–/i.test(seats) ? seats.replace(/\s*(?:-|–|to)\s*/i, " to ") : seatList(seats.split(/\s*(?:,|&|\/|\band\b)\s*/i));
  const gate = pick(/^(?:gate|platform|terminal\/gate|gleis|entry gate)\b/i, /^([A-Z]?\d{1,3}[A-Z]?|[A-Z])\b/) || (text.match(/\b(?:gate|platform)(?: (?:no\.?|number))?\s*[:#-]?\s*([A-Z]?\d{1,3}[A-Z]?)\b(?!\s*(?:min|h|:|\.\d))/i)?.[1] ?? "");
  if (gate && kind !== "hotel") f.gate = gate.toUpperCase();
  const count = (re: RegExp) => {
    const m = text.match(re);
    return m ? Number(m[1] ?? m[2]) : 0;
  };
  const adults = count(/(?<![\d:.])(\d{1,2})[ \t]*(?:x[ \t]*)?adults?\b|\badults?[ \t]*[:x(]?[ \t]*(\d{1,2})\b/i);
  const kids = count(/(?<![\d:.])(\d{1,2})[ \t]*(?:x[ \t]*)?(?:child(?:ren)?|kids?)\b|\b(?:child(?:ren)?|kids?)[ \t]*[:x(]?[ \t]*(\d{1,2})\b/i);
  const people = rail.length || adults + kids || count(/\b(?:guests?|passengers?|persons?|people|visitors?|travell?ers?|pax|tickets?|quantity|qty)[ \t]*[:x][ \t]*(\d{1,2})\b(?![/:.])|(?<![\d:.])(\d{1,2})[ \t]*(?:guests?|passengers?|persons?|people|visitors?|travell?ers?|pax)\b/i);
  if (people > 0 && people < 100) f.people = String(people);
  if (kind === "hotel") {
    const room = pick(/^room(?: type| no\.?| number)?$/i, /^(.{2,40})$/);
    if (room && !/^\d+ ?nights?/i.test(room)) f.room = room;
  }
  return f;
}

const tidy = (s: string) => {
  const t = s.replace(/\s*\([A-Z]{2,5}\)|\s*[-/,]\s*(?:[A-Z]{3,5}|T\d)\b.*$|\s{2,}.*$/g, "").replace(/\s+/g, " ").trim();
  // Railways and airlines print names in capitals
  return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()) : t;
};
const PLACE = /^[\p{L}][\p{L}\p{M} .'()-]{2,30}$/u;

function titleOf(lines: string[], said: Said[], kind: Kind | null, text: string): string {
  const of = (re: RegExp) => said.filter((s) => re.test(s.label)).map((s) => tidy(s.value)).find((v) => PLACE.test(v)) ?? "";
  const from = of(/^(?:from|origin|departure(?: city| station| airport)?|boarding(?: at| station| point)?|departing from)$/i);
  const to = of(/^(?:to|destination|arrival(?: city| station| airport)?|dropping point|reservation upto|arriving at)$/i);
  const word = { train: "Train", flight: "Flight", bus: "Bus", boat: "Ferry" }[kind as string];
  if (word) {
    if (from && to && from !== to) return `${word}, ${from} to ${to}`;
    for (const l of lines) {
      const m = l.match(/(?:^|[:,]\s*|\b(?:from|train|flight|bus|ferry)\s+)(\p{Lu}[\p{L}\p{M}.' ]{2,24}?)\s*(?:\([A-Z]{3,4}\)\s*)?(?:\bto\b|→|➝|->|–>)\s*(\p{Lu}[\p{L}\p{M}.']{2,24}(?: \p{Lu}[\p{L}\p{M}.']{2,20})?)/u);
      if (m) return `${word}, ${tidy(m[1])} to ${tidy(m[2])}`;
    }
    const no = kind === "flight" ? text.match(/\b([A-Z][A-Z0-9]|\d[A-Z])[ -]?(\d{2,4})\b/) : kind === "train" ? text.match(/\btrain\b\D{0,20}(\d{4,5})\b/i) : null;
    if (no) return kind === "flight" ? `Flight ${no[1]} ${no[2]}` : `Train ${no[1]}`;
    return `${word} ticket`;
  }
  if (kind === "hotel") {
    const named = of(/^(?:hotel|property|hotel name|property name|accommodation|stay(?:ing)? at)$/i);
    if (named) return named;
  }
  const line = lines.slice(0, 8).find((l) => (kind === "hotel" ? /\b(?:hotel|resort|inn|palace|hostel|homestay|guest ?house|lodge|villa|suites?)\b/i : /\b(?:museum|temple|mandir|fort|palace|gardens?|zoo|park|theatre|theater|tower|gallery|cathedral|basilica|mosque|tour|show|concert|ruins|caves?)\b/i).test(l) && l.length <= 60 && !/[:@]|\d{4,}|\b(?:your|you|thank|dear|please|booking|confirmation|welcome)\b/i.test(l));
  return line ? tidy(line.split(/\s{2,}/)[0]) : "";
}

const CATEGORY: Record<Kind, VaultCategory> = { train: "Tickets & Darshan", flight: "Tickets & Darshan", bus: "Tickets & Darshan", boat: "Tickets & Darshan", entry: "Tickets & Darshan", hotel: "Hotels & Stays" };
const STOP_WORDS: Record<Kind, RegExp> = {
  train: /\b(?:train|rail|railway|station|express|metro)\b/i,
  flight: /\b(?:flight|fly|airport|air)\b/i,
  bus: /\b(?:bus|coach)\b/i,
  boat: /\b(?:boat|ferry|cruise|ghat|jetty|pier|harbou?r)\b/i,
  hotel: /\b(?:hotel|check[- ]?in|stay|resort|inn|hostel|homestay|lodge|palace)\b/i,
  entry: /$^/,
};
const LITTLE = /^(?:the|and|for|from|visit|to|of|at|in|on|ticket|entry|hotel|museum|temple|station|airport|train|flight|bus|boat|ferry|park|fort|leave|darshan|check|new|sri|shri|jn|city|international)$/i;
const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{M}]+/u).filter((w) => w.length > 3 && !LITTLE.test(w)));

/** The stop of that day the ticket is for: it names the place, it is the same kind of trip, or it is at that hour. Two that fit as well as each other: none, the person picks. */
export function stopFor(stops: Stop[], read: { text: string; kind: Kind | null; time?: string }): string | null {
  const said = words(read.text);
  const scored = stops.map((s) => {
    const name = `${s.place} ${s.placeEn ?? ""}`;
    const shared = [...words(name)].filter((w) => said.has(w)).length;
    const kind = !!read.kind && ((s.leg && s.leg.mode === read.kind) || STOP_WORDS[read.kind].test(name));
    const time = knownTime(s);
    const apart = time && read.time ? Math.abs(minutesOf(time) - minutesOf(read.time)) : null;
    return { id: s.id, n: Math.min(shared, 2) * 2 + (kind ? 2 : 0) + (apart === null ? 0 : apart <= 20 ? 2 : apart <= 90 ? 1 : 0) };
  });
  scored.sort((a, b) => b.n - a.n);
  return scored[0]?.n >= 2 && scored[0].n > (scored[1]?.n ?? 0) ? scored[0].id : null;
}

/** Null when the words hold nothing to fill in: no number, no date, no time and no seat. */
export function readTicket(raw: string, trip: Pick<Trip, "startDate" | "days">): TicketRead | null {
  const text = raw.replace(/[\u200b-\u200f\ufeff]/g, "").replace(/([A-Za-z]):(?=\d)/g, "$1: ").replace(/\b(\d{1,2})-(\d{1,2})-(\d{2})\b(?![-\d])/g, "$1/$2/$3").slice(0, 20_000);
  const { lines, cells, said } = saidIn(text);
  if (!lines.length) return null;
  const kind = kindOf(text);
  const code = codeOf(text, said);
  const { date, time } = whenOf(cells, trip);
  const facts = factsOf(text, said, kind);
  if (time && kind !== "hotel") facts.time = time;
  if (!code && !date && !facts.time && !facts.seats) return null;
  const n = date && hasDates(trip) ? diffDays(parseISODate(date), parseISODate(trip.startDate)) + 1 : 0;
  const day = n >= 1 && n <= trip.days.length ? n : null;
  return { title: titleOf(lines, said, kind, text).slice(0, 80), category: kind && CATEGORY[kind], code: code.slice(0, 40), date, day, stopId: day ? stopFor(trip.days[day - 1].stops, { text, kind, time }) : null, facts };
}
