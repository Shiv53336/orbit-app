import { guests } from "../agency";
import { same } from "../merge";
import type { RollCall, Trip, UserId } from "../types";
import type { RollEntry } from "./types";

/**
 * Every roll call, kept. The trip record holds only the count being taken now (Trip.rollCall, replaced by
 * the next one); each one is also written beside the trip as a RollEntry, with its times, the checkpoint,
 * who counted, who was there and who was missing.
 *
 * Pure: no storage and no browser APIs. How a roll call is taken is not decided here: this only turns
 * whatever the trip's current count says into the entry to keep.
 */

/**
 * Taps less than this long apart, at the same place, are one roll call. A tap after a longer pause starts a
 * new entry and leaves the earlier one as it was: "Hotel lobby 10:00, 35 of 36" stays in the file when the
 * late arrival is ticked at 10:40, which is kept as its own entry.
 */
export const SAME_ROLL_MS = 20 * 60_000;
/** A count renamed within this long (named after the first taps, or a spelling put right) is one roll call, not two */
const NAMED_LATER_MS = 10 * 60_000;
/** What the roll call sheet calls a count the leader gave no name */
export const UNNAMED = "Roll call";

type TripRoll = Pick<Trip, "members" | "agency" | "ownerId" | "groups">;

const newest = (history: RollEntry[]) => [...history].filter((e) => !e.legacy).sort((a, b) => b.at - a.at)[0] as RollEntry | undefined;

/** The entry this count carries on, if there is one: the newest, at the same place, tapped a short while before. */
function carriesOn(last: RollEntry | undefined, roll: RollCall): RollEntry | null {
  if (!last) return null;
  // The trip record says when its count began: another start is another roll call, however soon after
  if (typeof roll.started === "number" && typeof last.count === "number" && roll.started !== last.count) return null;
  const gap = roll.at - last.at;
  if (last.label === roll.label) return gap < SAME_ROLL_MS ? last : null;
  if (gap >= NAMED_LATER_MS) return null;
  // "Tap first, name it after", or the same people under a corrected name. A new name with other people is another checkpoint.
  return last.label === UNNAMED || same([...last.here].sort(), [...roll.here].sort()) ? last : null;
}

/**
 * The entry to save for the trip's current count, or null when what is kept already says the same.
 * A count that carries on an entry updates it; anything else is a new entry with the id from `id`.
 */
export function keepRoll(history: RollEntry[], roll: RollCall, trip: TripRoll, id: () => string): RollEntry | null {
  const all = guests(trip);
  const present = new Set(roll.here);
  const here = all.filter((m) => present.has(m.id)).map((m) => m.id);
  const off = new Set(roll.away ?? []);
  const missing = all.filter((m) => !present.has(m.id) && !off.has(m.id)).map((m) => m.id);
  const away = all.filter((m) => !present.has(m.id) && off.has(m.id)).map((m) => m.id);
  const names = Object.fromEntries(all.map((m) => [m.id, m.name]));
  const nameOf = (uid: UserId) => trip.members.find((m) => m.userId === uid)?.name ?? "";
  // On a trip counted bus by bus, each bus leader counts their own: all of them counted this roll call
  const buses = Object.entries(roll.counted ?? {}).sort((a, b) => a[1].at - b[1].at);
  const uids = [...buses.map(([, c]) => c.by), roll.by].filter((uid, i, all) => all.indexOf(uid) === i);
  const byGroup = buses.map(([gid, c]) => ({ name: trip.groups?.find((g) => g.id === gid)?.name ?? "Not on a bus", by: nameOf(c.by), at: c.at }));
  const extra = { ...(typeof roll.started === "number" ? { count: roll.started } : {}), ...(byGroup.length ? { byGroup } : {}), };
  const last = newest(history);
  // A count older than what is already kept adds nothing
  if (last && roll.at < last.at) return null;
  const prev = carriesOn(last, roll);
  const notComing = away.length || prev?.away ? { away } : {};
  const counted = [...(prev?.counted ?? []), ...uids.filter((uid) => !prev?.counted.some((c) => c.uid === uid)).map((uid) => ({ uid, name: nameOf(uid) }))];
  // Two leaders' phones that both begin keeping the same count write the same entry, not two
  const fresh = () => (typeof roll.started === "number" && !history.some((e) => e.id === `c${roll.started}`) ? `c${roll.started}` : id());
  const next: RollEntry = prev
    ? { ...prev, label: roll.label, at: Math.max(prev.at, roll.at), counted, here, missing, names: { ...prev.names, ...names }, ...extra, ...notComing }
    : { id: fresh(), label: roll.label, startedAt: roll.at, at: roll.at, counted, here, missing, names, ...extra, ...notComing };
  return prev && same(prev, next) ? null : next;
}

/** Reads an entry out of storage. null: not one this app can show. */
export function parseRoll(raw: unknown): RollEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<RollEntry>;
  if (typeof r.id !== "string" || !r.id || typeof r.at !== "number") return null;
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const names: Record<string, string> = {};
  if (r.names && typeof r.names === "object") for (const [k, v] of Object.entries(r.names)) if (typeof v === "string") names[k] = v;
  return {
    id: r.id,
    label: typeof r.label === "string" && r.label ? r.label : UNNAMED,
    startedAt: typeof r.startedAt === "number" ? r.startedAt : r.at,
    at: r.at,
    counted: Array.isArray(r.counted) ? r.counted.filter((c) => c && typeof c.uid === "string").map((c) => ({ uid: c.uid, name: typeof c.name === "string" ? c.name : "" })) : [],
    here: ids(r.here),
    missing: ids(r.missing),
    ...(Array.isArray(r.away) && r.away.length ? { away: ids(r.away) } : {}),
    names,
    ...(typeof r.count === "number" ? { count: r.count } : {}),
    ...(Array.isArray(r.byGroup) ? { byGroup: r.byGroup.filter((g) => g && typeof g.name === "string" && typeof g.at === "number").map((g) => ({ name: g.name, by: typeof g.by === "string" ? g.by : "", at: g.at })) } : {}),
  };
}

/** "Bus A: Ravi, Bus B: Meena": who counted which bus, for a roll call taken bus by bus. Empty for any other. */
export function countedByGroup(e: Pick<RollEntry, "byGroup">): string {
  return (e.byGroup ?? []).map((g) => (g.by ? `${g.name}: ${g.by}` : g.name)).join(", ");
}

/**
 * Every roll call of the trip, newest first. A trip from before roll calls were kept has only its latest
 * count on the trip record: it is shown as one entry, marked `legacy`, so nothing an old trip had is lost.
 */
export function rollHistory(trip: TripRoll & Pick<Trip, "rollCall">, stored: RollEntry[]): RollEntry[] {
  const out = [...stored].sort((a, b) => b.startedAt - a.startedAt);
  const roll = trip.rollCall;
  const kept = (e: RollEntry) => (typeof roll?.started === "number" && e.count === roll.started && e.at >= roll.at) || (e.label === roll!.label && roll!.at >= e.startedAt && roll!.at - e.at < SAME_ROLL_MS);
  if (roll && !stored.some(kept)) {
    const entry = keepRoll([], roll, trip, () => "latest");
    if (entry) out.push({ ...entry, legacy: true });
    out.sort((a, b) => b.startedAt - a.startedAt);
  }
  return out;
}

export function nameIn(entry: Pick<RollEntry, "names">, memberId: string): string {
  return entry.names[memberId] || "Someone no longer on the list";
}

/** "36 of 36 here", "34 of 36 here, 2 missing" or "35 of 35 here, 1 not coming" */
export function rollLine(e: Pick<RollEntry, "here" | "missing" | "away">): string {
  const total = e.here.length + e.missing.length;
  return `${e.here.length} of ${total} here${e.missing.length ? `, ${e.missing.length} missing` : ""}${e.away?.length ? `, ${e.away.length} not coming` : ""}`;
}

/** Said of a roll call where nobody was missing. Someone marked as not coming was not there, so it doesn't say "everyone on the list". */
export function allHere(e: Pick<RollEntry, "here" | "away">): string {
  if (!e.here.length) return e.away?.length ? "Nobody on the list was coming." : "Nobody was on the list.";
  return e.away?.length ? "Everyone who was coming was here." : "Everyone on the list was here.";
}

/** Who counted, by name: "Ravi Deshmukh and Asha Kulkarni" */
export function countedBy(e: Pick<RollEntry, "counted">, fallback: (uid: UserId) => string = () => ""): string {
  const names = e.counted.map((c) => c.name || fallback(c.uid)).filter(Boolean);
  if (!names.length) return "";
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
