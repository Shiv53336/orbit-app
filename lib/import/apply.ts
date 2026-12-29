import { photoPlace } from "../../components/trip/placeName";
import { MAX_TRIP_DAYS, addDays, dayDate, dayWithoutDate, diffDays, fmtMonthDay, hasDates, parseISODate, sortStops, toISODate } from "../dates";
import { haversineKm } from "../geo";
import { newId } from "../ids";
import type { Booking, ChecklistItem, Day, LatLng, Stop, StopChip, Trip, UserId } from "../types";
import { guessCategory } from "../todo";
import { MODE_META, minutesOfClock, type DraftStop, type ImportDraft } from "./draft";
import { draftStartDate } from "./parse";

/**
 * Where an imported plan lands in a trip. With dates that fall inside the trip,
 * the PDF's Dec 18 goes on whichever day is Dec 18; otherwise the PDF's Day 3 goes
 * on Day 3. An empty trip can instead move to the PDF's dates.
 */
export interface ImportPlan {
  /** Trip day number (1-based) for each draft day */
  targets: number[];
  by: "dates" | "numbers";
  /** The PDF has dates that don't fit the trip */
  mismatch: boolean;
  /** Trip has no stops yet, so it can move to the PDF's dates */
  canMoveStart: boolean;
  /** Start date the trip will have after import */
  startDate: string;
  /** Days added at the end */
  extraDays: number;
  /** The PDF's own first date, if it has dates */
  draftStart: string | null;
  /** The plan's own dates are over: an old plan used again. The trip takes them only when told to */
  past: boolean;
}

export function planImport(trip: Pick<Trip, "startDate" | "days">, draft: ImportDraft, moveStart = false, today = toISODate(new Date())): ImportPlan {
  const draftStart = draftStartDate(draft);
  const empty = trip.days.every((d) => !d.stops.length);
  const first = draft.days[0]?.day ?? 1;

  const byDates = (start: string): number[] | null => {
    if (!draftStart) return null;
    const offset = diffDays(parseISODate(draftStart), parseISODate(start));
    if (offset < 0 || offset >= trip.days.length) return null;
    return draft.days.map((d) => (d.date ? diffDays(parseISODate(d.date), parseISODate(start)) + 1 : offset + d.day - first + 1));
  };

  // An empty trip whose dates don't fit the PDF can take the PDF's dates instead.
  // A trip without dates takes them from the PDF, whatever is on it already.
  const open = !hasDates(trip);
  const span = draft.days.reduce((n, d) => Math.max(n, d.day - first), 0);
  const past = !!draftStart && toISODate(addDays(parseISODate(draftStart), span)) < today;
  const canMoveStart = open && past ? empty : !open && !!draftStart && empty && draftStart !== trip.startDate && byDates(trip.startDate) === null;
  const startDate = draftStart && ((open && !past) || (moveStart && canMoveStart)) ? draftStart : trip.startDate;
  const dated = byDates(startDate);
  const targets = (dated ?? draft.days.map((d) => d.day)).map((n) => Math.max(1, Math.min(MAX_TRIP_DAYS, n)));
  const last = Math.max(trip.days.length, ...targets);
  return { targets, by: dated ? "dates" : "numbers", mismatch: !!draftStart && !dated, canMoveStart, startDate, extraDays: last - trip.days.length, draftStart, past };
}

/** Last date the trip will run to after the import. */
export function planEndDate(trip: Pick<Trip, "days">, plan: ImportPlan): string {
  return toISODate(addDays(parseISODate(plan.startDate), trip.days.length + plan.extraDays - 1));
}

export interface PickedStop {
  day: number;
  time: string;
  place: string;
  note: string;
  /** English copies when the plan is in another language */
  placeEn?: string;
  noteEn?: string;
  mode: keyof typeof MODE_META;
  estimated: boolean;
  /** The plan gave no time: `time` only keeps the stop's place in the day (see DraftStop.noTime) */
  noTime?: boolean;
  coords: LatLng | null;
  /** Only this town was found: the pin stands on it */
  town?: string;
  /** What to search on the map for it; kept on a stop saved without a pin, so it can be found later */
  mapQuery?: string;
  /** What else the plan says of it (see DraftStop); `planDrive` names the stop it ends at by its place in the list */
  said?: string;
  until?: string;
  closesAt?: string;
  planDrive?: { km: number; minutes: number; to: string; end: number };
}

/** Where each drive ends, once stops were left out or moved: only a drive whose two ends still go in, in that order, is kept. */
export function withDriveEnds<T extends Pick<DraftStop, "drive"> & { key: string }>(all: T[], picked: T[]): (PickedStop["planDrive"] | undefined)[] {
  return picked.map((s) => {
    if (!s.drive) return undefined;
    const target = all[all.indexOf(s) + s.drive.over];
    const end = target ? picked.indexOf(target) : -1;
    return end < 0 ? undefined : { km: s.drive.km, minutes: s.drive.minutes, to: s.drive.to, end };
  });
}

const LEG_MODES = { flight: "flight", train: "train", boat: "boat" } as const;
/** Shorter than this and the two pins are the same place for a flight or a train (an airport and its city) */
const LEG_MIN_KM = { flight: 20, train: 20, boat: 1 } as const;

/**
 * For each flight, train or boat leg with a pin: which end of the leg the pin stands on, from the pins around it.
 * The leg is the long hop next to the stop. The AI is asked to pin where the leg leaves from, and usually does
 * ("Flight to Varanasi" at Pune airport: the hop after it is the flight); some plans come back pinned at the far
 * end ("Fly to Lukla" at Lukla: the hop before it is). With no pin, or no pinned stop on either side far enough
 * away, nothing is said and the stop is read by its name as before. Keyed by the stop's place in `stops`.
 */
export function legEnds(stops: PickedStop[]): Map<number, NonNullable<Stop["leg"]>> {
  const order = stops.map((s, i) => ({ s, i })).sort((x, y) => x.s.day - y.s.day || x.s.time.localeCompare(y.s.time) || x.i - y.i);
  const out = new Map<number, NonNullable<Stop["leg"]>>();
  order.forEach(({ s, i }, at) => {
    const mode = LEG_MODES[s.mode as keyof typeof LEG_MODES];
    if (!mode || !s.coords) return;
    const before = order.slice(0, at).reverse().find((o) => o.s.coords)?.s.coords ?? null;
    const after = order.slice(at + 1).find((o) => o.s.coords)?.s.coords ?? null;
    const back = before ? haversineKm(before, s.coords) : -1;
    const on = after ? haversineKm(s.coords, after) : -1;
    if (Math.max(back, on) < LEG_MIN_KM[mode]) return;
    out.set(i, { mode, at: on > back ? "from" : "to" });
  });
  return out;
}

export const modeChip = (mode: keyof typeof MODE_META): StopChip => ({ text: `${MODE_META[mode].icon} ${MODE_META[mode].label}`, tone: MODE_META[mode].tone });

function chipsFor(s: PickedStop): StopChip[] {
  const chips: StopChip[] = [];
  if (s.mode !== "stop") chips.push(modeChip(s.mode));
  // A trip's stop always carries a clock, so the stop says when that clock is not from the plan
  if (s.noTime) chips.push({ text: "⏱️ No time in the plan", tone: "amber" });
  // The plan's own words for when say more than "estimated"
  else if (s.estimated && s.said) chips.push({ text: `⏱️ ${s.said}`, tone: "amber" });
  else if (s.estimated) chips.push({ text: "⏱️ Time estimated", tone: "amber" });
  return chips;
}

/** Titles a new orbit starts with (see defaultDays) — the PDF's day titles replace them. */
const PLACEHOLDER_TITLES = /^(?:|day \d+|day \d+ highlights|arrival & kickoff|wrap-up & departure)$/i;

function isPlaceholderTitle(d: Day): boolean {
  return PLACEHOLDER_TITLES.test(d.title.trim()) && !d.stops.length;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const minutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
/** The words of a place that carry meaning: "Visit the Amber Fort (morning)" and "Amber Fort" share them */
const FILLER = new Set(["the", "a", "an", "at", "to", "of", "in", "and", "visit", "tour", "trip", "morning", "evening", "afternoon", "night", "check", "arrive", "arrival", "depart", "departure", "transfer"]);
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 1 && !FILLER.has(w)));

/**
 * Is a stop already on the day the one being imported? Importing a plan again (a corrected PDF, the same
 * message twice) used to add a stop a second time as soon as its time had been edited or the reader worded
 * it a little differently, since only "same time and same name" counted. The same place is now any of:
 *  - the same name, at whatever time (the organiser moved it);
 *  - pins within 150 m of each other, within two hours;
 *  - the same time, with names that are mostly the same words ("Amber Fort" and "Visit Amber Fort").
 */
export function sameStop(old: Pick<Stop, "time" | "place" | "placeEn" | "coords" | "pin">, incoming: Pick<PickedStop, "time" | "place" | "placeEn" | "coords" | "town">): boolean {
  const names = (x: { place: string; placeEn?: string }) => [x.place, x.placeEn ?? ""].map(norm).filter(Boolean);
  if (names(old).some((a) => names(incoming).includes(a))) return true;
  const apart = Math.abs(minutes(old.time) - minutes(incoming.time));
  // "Lunch" and "Check-out" stand on their town, as every other stop there may: that makes them no twins
  const itself = (x: { place: string; placeEn?: string }) => !!photoPlace(x.placeEn || x.place);
  if (old.coords && incoming.coords && !old.pin?.in && !incoming.town && itself(old) && itself(incoming) && haversineKm(old.coords, incoming.coords) <= 0.15 && apart <= 120) return true;
  if (apart !== 0) return false;
  return [old.place, old.placeEn ?? ""].some((a) =>
    [incoming.place, incoming.placeEn ?? ""].some((b) => {
      const A = words(a);
      const B = words(b);
      if (!A.size || !B.size) return false;
      const shared = [...A].filter((w) => B.has(w)).length;
      return shared / Math.min(A.size, B.size) >= 0.75 && shared >= 1 && Math.min(A.size, B.size) >= 1 && shared / Math.max(A.size, B.size) >= 0.5;
    }),
  );
}

/**
 * Writes the picked stops into the trip's days (sorted by time), fills empty day
 * titles and stays from the PDF, adds days at the end when the PDF runs longer,
 * and skips a stop already on that day at the same time (importing twice is safe).
 */
export function applyImport(
  trip: Pick<Trip, "startDate" | "days">,
  draft: ImportDraft,
  plan: ImportPlan,
  stops: PickedStop[],
): { days: Day[]; startDate: string; added: number; skipped: number; firstDay: number | null } {
  const days: Day[] = trip.days.map((d) => ({ ...d, stops: [...d.stops] }));
  // Also for a stop that stands on a later day than the plan needs (moved there by hand): it gets its day, it isn't dropped
  const last = Math.max(trip.days.length + plan.extraDays, ...stops.filter((s) => s.place.trim()).map((s) => Math.min(s.day, MAX_TRIP_DAYS)));
  while (days.length < last) days.push({ title: "", stops: [] });

  draft.days.forEach((dd, i) => {
    const target = days[plan.targets[i] - 1];
    if (!target) return;
    if (dd.title && isPlaceholderTitle(target)) {
      target.title = dd.title;
      if (dd.titleEn) target.titleEn = dd.titleEn;
      else delete target.titleEn;
    }
    if (dd.stay && !target.stay?.trim()) {
      target.stay = dd.stay;
      if (dd.stayEn) target.stayEn = dd.stayEn;
      else delete target.stayEn;
    }
    if (dd.stayNote && !target.stayNote) target.stayNote = dd.stayNote;
    if (dd.late && !target.late) target.late = dd.late;
    const notes = (dd.notes ?? []).map((n) => n.trim()).filter(Boolean);
    if (notes.length) target.notes = [...new Set([...(target.notes ?? []), ...notes])];
  });

  let added = 0;
  let skipped = 0;
  let firstDay: number | null = null;
  const legs = legEnds(stops);
  // What was on each day before this import. Each of those stops answers for one imported stop only, so a
  // plan that goes to the hotel twice a day still gets both; two lines of this import are the same stop only
  // when they have the same time and name, as before.
  const before = new Map(days.map((d, i) => [i, new Set(d.stops.map((x) => x.id))]));
  const matched = new Set<string>();
  const made = new Map<number, Stop>();
  for (const [at, s] of stops.entries()) {
    const target = days[s.day - 1];
    if (!target || !s.place.trim()) continue;
    const was = before.get(s.day - 1);
    const old = target.stops.find((x) => was?.has(x.id) && !matched.has(x.id) && sameStop(x, s));
    if (old) matched.add(old.id);
    if (old || target.stops.some((x) => !was?.has(x.id) && x.time === s.time && norm(x.place) === norm(s.place))) {
      skipped++;
      continue;
    }
    const chips = chipsFor(s);
    const stay = s.until && !s.estimated ? minutesOfClock(s.until) - minutesOfClock(s.time) : 0;
    const stop: Stop = {
      id: newId(),
      time: s.time,
      place: s.place.trim(),
      note: s.note.trim(),
      ...(s.placeEn?.trim() ? { placeEn: s.placeEn.trim() } : {}),
      ...(s.placeEn?.trim() && s.noteEn?.trim() ? { noteEn: s.noteEn.trim() } : {}),
      ...(chips.length ? { chips } : {}),
      ...(s.coords ? { coords: s.coords, ...(s.town ? { pin: { for: s.place.trim(), in: s.town } } : {}) } : s.mapQuery?.trim() ? { pinQuery: s.mapQuery.trim().slice(0, 120) } : {}),
      ...(legs.has(at) ? { leg: legs.get(at) } : {}),
      ...(s.closesAt && s.closesAt > s.time ? { closesAt: s.closesAt } : {}),
      ...(stay > 0 ? { stayMin: stay } : {}),
      ...(s.estimated && s.said ? { said: s.said } : {}),
    };
    target.stops.push(stop);
    made.set(at, stop);
    added++;
    firstDay = firstDay === null ? s.day : Math.min(firstDay, s.day);
  }
  for (const d of days) d.stops = sortStops(d.stops);
  // The plan's own km and time for each drive: on the way to the next stop, or over the stops in between
  for (const [at, s] of stops.entries()) {
    const from = made.get(at);
    const end = s.planDrive && made.get(s.planDrive.end);
    if (!from || !end || !s.planDrive) continue;
    const list = days[s.day - 1].stops;
    const over = list.indexOf(end) - list.indexOf(from);
    const { km, minutes: min, to } = s.planDrive;
    if (over === 1) {
      from.legOverride = { km, minutes: min, toStopId: end.id };
      if (min) from.legTime = { minutes: min, toStopId: end.id };
    } else if (over > 1) from.drive = { km, minutes: min, to, toStopId: end.id };
  }
  return { days, startDate: plan.startDate, added, skipped, firstDay };
}

/**
 * The trip without what an import put in it: the stops it added go, and a day, the dates or the name go back to what
 * they were, unless somebody has changed them since.
 */
export function withoutImport(now: Pick<Trip, "days" | "startDate" | "name">, before: Pick<Trip, "days" | "startDate" | "name">, after: Pick<Trip, "days" | "startDate" | "name">): Pick<Trip, "days" | "startDate" | "name"> {
  const had = new Set(before.days.flatMap((d) => d.stops.map((s) => s.id)));
  const added = new Set(after.days.flatMap((d) => d.stops.map((s) => s.id)).filter((id) => !had.has(id)));
  const days = now.days.map((d, i): Day => {
    const [was, made] = [before.days[i], after.days[i]];
    const out: Day = { ...d, stops: d.stops.filter((s) => !added.has(s.id)) };
    for (const k of ["title", "titleEn", "stay", "stayEn", "stayNote", "notes", "late"] as const) {
      if (!made || JSON.stringify(d[k]) !== JSON.stringify(made[k])) continue;
      if (was?.[k] === undefined) {
        if (k === "title") out.title = "";
        else delete out[k];
      } else Object.assign(out, { [k]: was[k] });
    }
    return out;
  });
  while (days.length > before.days.length && !days[days.length - 1].stops.length) days.pop();
  return { days, startDate: now.startDate === after.startDate ? before.startDate : now.startDate, name: now.name === after.name ? before.name : now.name };
}

/** The plan's "Book in advance" lines, for To-do. The plan's own words, whole; how pressing they are only where it says so. */
export function bookingsOf(lines: string[], trip: { tripId: string; by: UserId; at: number }): Booking[] {
  return lines.map((title, i) => ({
    id: newId(),
    tripId: trip.tripId,
    title: title.replace(/\.$/, ""),
    tag: /\b(?:first of all|right away|immediately|as soon as|asap|urgent(?:ly)?|at once)\b/i.test(title) ? "Urgent" : /\b(?:optional|if (?:you|time)|not needed)\b/i.test(title) ? "Optional" : "Book Early",
    category: guessCategory(title),
    stopId: null,
    booked: false,
    status: "open",
    docId: null,
    createdAt: trip.at + i,
    createdBy: trip.by,
  }));
}

/** The list the plan's "Carry with you" lines go on */
export const CARRY_LIST = "Carry with you";

export function carryOf(lines: string[], trip: { tripId: string; by: UserId; at: number }): ChecklistItem[] {
  return lines.map((text, i) => ({ id: newId(), tripId: trip.tripId, group: CARRY_LIST, text: text.replace(/\.$/, ""), done: false, createdAt: trip.at + i, createdBy: trip.by }));
}

/** "Day 3 • Dec 4" for the trip day a draft day lands on. */
export function targetLabel(trip: Pick<Trip, "startDate" | "days">, plan: ImportPlan, n: number): string {
  const d = dayDate({ ...trip, startDate: plan.startDate }, n);
  return dayWithoutDate(d) ? `Day ${n}` : `Day ${n} • ${fmtMonthDay(d)}`;
}
