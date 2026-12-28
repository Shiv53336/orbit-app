import { MAX_TRIP_DAYS, addDays, dayDate, diffDays, fmtMonthDay, parseISODate, sortStops, toISODate } from "../dates";
import { haversineKm } from "../geo";
import { newId } from "../ids";
import type { Day, LatLng, Stop, StopChip, Trip } from "../types";
import { MODE_META, type ImportDraft } from "./draft";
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
}

export function planImport(trip: Pick<Trip, "startDate" | "days">, draft: ImportDraft, moveStart = false): ImportPlan {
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
  const canMoveStart = !!draftStart && empty && draftStart !== trip.startDate && byDates(trip.startDate) === null;
  const startDate = moveStart && canMoveStart ? draftStart! : trip.startDate;
  const dated = byDates(startDate);
  const targets = (dated ?? draft.days.map((d) => d.day)).map((n) => Math.max(1, Math.min(MAX_TRIP_DAYS, n)));
  const last = Math.max(trip.days.length, ...targets);
  return { targets, by: dated ? "dates" : "numbers", mismatch: !!draftStart && !dated, canMoveStart, startDate, extraDays: last - trip.days.length, draftStart };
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
  /** What to search on the map for it; kept on a stop saved without a pin, so it can be found later */
  mapQuery?: string;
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

function chipsFor(s: PickedStop): StopChip[] {
  const chips: StopChip[] = [];
  if (s.mode !== "stop") chips.push({ text: `${MODE_META[s.mode].icon} ${MODE_META[s.mode].label}`, tone: MODE_META[s.mode].tone });
  // A trip's stop always carries a clock, so the stop says when that clock is not from the plan
  if (s.noTime) chips.push({ text: "⏱️ No time in the plan", tone: "amber" });
  else if (s.estimated) chips.push({ text: "⏱️ Time estimated", tone: "amber" });
  return chips;
}

/** Titles a new orbit starts with (see defaultDays) — the PDF's day titles replace them. */
const PLACEHOLDER_TITLES = /^(?:|day \d+|day \d+ highlights|arrival & kickoff|wrap-up & departure)$/i;

function isPlaceholderTitle(d: Day): boolean {
  return PLACEHOLDER_TITLES.test(d.title.trim()) && !d.stops.length;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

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
  for (let i = 0; i < plan.extraDays; i++) days.push({ title: "", stops: [] });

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
  });

  let added = 0;
  let skipped = 0;
  let firstDay: number | null = null;
  const legs = legEnds(stops);
  for (const [at, s] of stops.entries()) {
    const target = days[s.day - 1];
    if (!target || !s.place.trim()) continue;
    if (target.stops.some((x) => x.time === s.time && norm(x.place) === norm(s.place))) {
      skipped++;
      continue;
    }
    const chips = chipsFor(s);
    const stop: Stop = {
      id: newId(),
      time: s.time,
      place: s.place.trim(),
      note: s.note.trim(),
      ...(s.placeEn?.trim() ? { placeEn: s.placeEn.trim() } : {}),
      ...(s.placeEn?.trim() && s.noteEn?.trim() ? { noteEn: s.noteEn.trim() } : {}),
      ...(chips.length ? { chips } : {}),
      ...(s.coords ? { coords: s.coords } : s.mapQuery?.trim() ? { pinQuery: s.mapQuery.trim().slice(0, 120) } : {}),
      ...(legs.has(at) ? { leg: legs.get(at) } : {}),
    };
    target.stops.push(stop);
    added++;
    firstDay = firstDay === null ? s.day : Math.min(firstDay, s.day);
  }
  for (const d of days) d.stops = sortStops(d.stops);
  return { days, startDate: plan.startDate, added, skipped, firstDay };
}

/** "Day 3 • Dec 4" for the trip day a draft day lands on. */
export function targetLabel(trip: Pick<Trip, "startDate" | "days">, plan: ImportPlan, n: number): string {
  const d = dayDate({ ...trip, startDate: plan.startDate }, n);
  return `Day ${n} • ${fmtMonthDay(d)}`;
}
