/**
 * Roll call by group: each bus is counted on its own (by its own leader, on their own phone) and the organiser
 * sees all of them together. The ticks still live in one list on the trip (RollCall.here), so a trip with no buses
 * counts as it always did, and two phones merge tick by tick (lib/groups/sync.ts).
 *
 * Pure: no storage and no browser APIs.
 */
import { guests } from "../agency";
import type { Member, RollCall, SubGroup, Trip, UserId } from "../types";
import { groupsOf, leaderOf, type Leader } from "./groups";

type RollTrip = Pick<Trip, "members" | "agency" | "ownerId" | "rollCall" | "groups">;

export interface GroupRoll {
  /** null: travellers on no bus */
  group: SubGroup | null;
  name: string;
  leader: Leader | null;
  here: Member[];
  missing: Member[];
  total: number;
  /** Not coming this time: in no count */
  away: Member[];
  /** Who last ticked someone in this group, and when; null before anyone has */
  counted: { by: UserId; at: number } | null;
}

export interface RollByGroup {
  groups: GroupRoll[];
  here: number;
  total: number;
  missing: Member[];
  away: Member[];
}

/** The id the travellers on no bus are counted under (RollCall.counted) */
export const NO_GROUP = "none";

/**
 * The head count bus by bus, in the organiser's order, then the travellers on no bus (when there are any).
 * Counts the paying travellers, like the roll call always has: tour leaders are not counted, and neither is
 * someone who is not coming this time.
 */
export function rollByGroup(trip: RollTrip): RollByGroup {
  const all = guests(trip);
  const byId = new Map(all.map((m) => [m.id, m]));
  const ticked = new Set(trip.rollCall?.here ?? []);
  const off = new Set(trip.rollCall?.away ?? []);
  const taken = new Set<string>();
  const part = (group: SubGroup | null, name: string, everyone: Member[]): GroupRoll => {
    const people = everyone.filter((m) => !off.has(m.id));
    return {
      group,
      name,
      leader: group ? leaderOf(trip, group) : null,
      here: people.filter((m) => ticked.has(m.id)),
      missing: people.filter((m) => !ticked.has(m.id)),
      total: people.length,
      away: everyone.filter((m) => off.has(m.id)),
      counted: trip.rollCall?.counted?.[group?.id ?? NO_GROUP] ?? null,
    };
  };
  const groups: GroupRoll[] = [];
  for (const g of groupsOf(trip, "bus")) {
    const people = g.members.flatMap((id) => (taken.has(id) ? [] : (byId.get(id) ?? [])));
    people.forEach((m) => taken.add(m.id));
    groups.push(part(g, g.name, people));
  }
  const rest = all.filter((m) => !taken.has(m.id));
  if (rest.length || !groups.length) groups.push(part(null, groups.length ? "Not on a bus" : "Everyone", rest));
  const here = groups.reduce((n, g) => n + g.here.length, 0);
  return { groups, here, total: groups.reduce((n, g) => n + g.total, 0), missing: groups.flatMap((g) => g.missing), away: groups.flatMap((g) => g.away) };
}

/** Whether this trip counts by bus at all */
export function countsByGroup(trip: Pick<Trip, "members" | "agency" | "ownerId" | "groups">): boolean {
  return groupsOf(trip, "bus").length > 0;
}

/** "83 of 84 here, Bus A 41/42": the whole trip, then each bus that is not complete. */
export function rollSummary(roll: RollByGroup): string {
  const head = `${roll.here} of ${roll.total} here`;
  if (roll.groups.length < 2) return head;
  const open = roll.groups.filter((g) => g.missing.length);
  return open.length ? `${head}, ${open.map((g) => `${g.name} ${g.here.length}/${g.total}`).join(", ")}` : `${head}, every bus complete`;
}

/** "1 not here", "All here", "Not counted yet" */
export function groupStatus(g: GroupRoll): { text: string; tone: "ok" | "warn" | "idle" } {
  if (!g.total) return { text: "Nobody yet", tone: "idle" };
  if (!g.missing.length) return { text: "All here", tone: "ok" };
  if (!g.here.length && !g.counted) return { text: "Not counted yet", tone: "idle" };
  return { text: `${g.missing.length} not here`, tone: "warn" };
}

/** The buses this person leads: theirs to count. */
export function myGroups(trip: Pick<Trip, "members" | "agency" | "ownerId" | "groups">, uid: UserId): SubGroup[] {
  return groupsOf(trip, "bus").filter((g) => leaderOf(trip, g)?.uid === uid);
}

export interface Tick {
  label: string;
  by: UserId;
  at: number;
  /** The group being counted, so the organiser sees who counted it (NO_GROUP for travellers on no bus) */
  groupId?: string | null;
}

/**
 * The roll call after a tap. `current` is the count in progress, or null to begin a new one (it then gets a start
 * time, which is what tells this count from the next). Everything already on the record is kept.
 */
export function withTicks(current: RollCall | null | undefined, here: string[], tick: Tick): RollCall {
  const label = tick.label.trim() || "Roll call";
  const counted = tick.groupId ? { ...(current?.counted ?? {}), [tick.groupId]: { by: tick.by, at: tick.at } } : current?.counted;
  return { ...(current ?? { started: tick.at }), label, here, at: tick.at, by: tick.by, ...(counted ? { counted } : {}) };
}

/** Everyone in `people` marked here, on top of who already is. */
export function tickAll(here: string[], people: Member[]): string[] {
  const set = new Set(here);
  return [...here, ...people.filter((m) => !set.has(m.id)).map((m) => m.id)];
}

/** "Count Bus A again": that bus starts from nobody; the other buses keep their ticks. */
export function untickAll(here: string[], people: Member[]): string[] {
  const out = new Set(people.map((m) => m.id));
  return here.filter((id) => !out.has(id));
}

/** "Not coming": they leave the count, and a tick they had goes with them. */
export function setAway(current: RollCall, ids: string[], on: boolean): RollCall {
  const picked = new Set(ids);
  const rest = (current.away ?? []).filter((id) => !picked.has(id));
  return { ...current, here: on ? current.here.filter((id) => !picked.has(id)) : current.here, away: on ? [...rest, ...ids] : rest };
}

/**
 * Whether a roll call opened now carries on the last count. Not once the group has moved on from it, and not
 * after a while (`keepMs`): then it begins from nobody.
 */
export function carriesOn(roll: RollCall | null | undefined, now: number, keepMs: number): boolean {
  return !!roll && !roll.left && now - roll.at <= keepMs;
}

export function toggleTick(here: string[], memberId: string): string[] {
  return here.includes(memberId) ? here.filter((id) => id !== memberId) : [...here, memberId];
}
