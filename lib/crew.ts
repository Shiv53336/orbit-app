/**
 * The agency's own tour leaders: one list for all its trips, and who leads which.
 *
 * Two things are kept apart on purpose:
 *  - The list (Agency.crew) is the agency's address book: a name and a number. It is saved with the agency's
 *    details, which only the agency's own account can read. Being on it gives nobody any rights.
 *  - Who may run a trip is on the trip itself (TripAgency.leaders), as account ids. The security rules read that.
 *
 * Between the two stands TripAgency.toLead: people picked to lead a trip whose account has not been confirmed.
 * Someone becomes a leader only when the agency's owner says that this account is them. A matching name is a
 * reason to ask, never a reason to give anyone the group's payments, phone numbers and health answers.
 *
 * Pure: no storage and no browser APIs.
 */
import { agencyTrips, guests } from "./agency";
import { addDays, diffDays, hasDates, parseISODate, tripPhase } from "./dates";
import { newId } from "./ids";
import { linkMember, nextColor, withoutMember } from "./members";
import { sameName, NAME_MAX } from "./names";
import { same } from "./merge";
import { paidOf } from "./pay/plan";
import { EMPTY_RECORD, recordOf } from "./people";
import { accountFor, fits, looseAccounts, type ToLead } from "./toLead";
import type { JoinRequest, Member, Trip, UserId } from "./types";

/** One of the agency's tour leaders */
export interface CrewLeader {
  id: string;
  name: string;
  phone: string;
  /** Their account, once the agency has confirmed it on a trip */
  uid?: UserId;
  /** When they were added */
  at: number;
  /**
   * Trip id → the row made for them on a trip they were picked for, while they are not confirmed there. An older
   * app that saves the agency's details drops the trip's own note of it (TripAgency.toLead), and a leader who has
   * not joined would turn into a traveller who owes the price: from here it is put back (mendLeads).
   */
  picks?: Record<string, { member: string; not?: UserId[] }>;
}

type LeadTrip = Pick<Trip, "id" | "name" | "startDate" | "days" | "members" | "agency" | "ownerId" | "people">;
export type LeadPatch = Partial<Pick<Trip, "members" | "people" | "pay" | "stays" | "rollCall" | "groups" | "agency">>;

/* ---------- Who leads one trip ---------- */

/** leads: runs the trip. joined: an account is on the trip that may be them, the owner has to say so. asked: they asked to be let in. waiting: not in the app yet. */
export type LeadState = "leads" | "joined" | "asked" | "waiting";

export interface TripLead {
  key: string;
  name: string;
  state: LeadState;
  /** Their row on the trip */
  member: Member | null;
  /** joined: the account that is on the trip and may be them */
  account: Member | null;
  /** asked: their request to join */
  request: JoinRequest | null;
  /** Their entry on the agency's list (Agency.crew), when the trip says which */
  crew: string | null;
  uid: UserId | null;
}

/** A request to join that is likely from this person: their known account, else a name that fits theirs. Not one the owner has said is someone else's. */
function requestFrom(requests: JoinRequest[] | undefined, name: string, entry: ToLead, known?: UserId): JoinRequest | null {
  const all = (requests ?? []).filter((r) => !entry.not?.includes(r.userId));
  const uid = entry.uid ?? known;
  return (uid ? all.find((r) => r.userId === uid) : undefined) ?? all.find((r) => fits(r.name, name) > 0) ?? null;
}

/**
 * Everyone who leads this trip or was picked to, in that order. `crew` (the agency's own list, only on the owner's
 * phone) lets a known account be recognised by its id instead of by its name.
 */
export function leadsOf(trip: Pick<Trip, "members" | "agency" | "ownerId" | "joinRequests">, crew: CrewLeader[] = []): TripLead[] {
  const a = trip.agency;
  if (!a) return [];
  const out: TripLead[] = [];
  for (const uid of new Set(a.leaders ?? [])) {
    const member = trip.members.find((m) => m.userId === uid) ?? null;
    if (!member) continue; // left the trip
    out.push({ key: uid, name: member.name, state: "leads", member, account: member, request: null, crew: crew.find((l) => l.uid === uid)?.id ?? null, uid });
  }
  for (const x of a.toLead ?? []) {
    const row = trip.members.find((m) => m.id === x.member);
    if (!row) continue; // taken off the list since
    const known = crew.find((l) => l.id === x.id)?.uid;
    const account = accountFor(trip, x, known);
    // Their account may have been made a leader another way: then they lead already
    if (account?.userId && a.leaders?.includes(account.userId)) continue;
    const request = account ? null : requestFrom(trip.joinRequests, row.name, x, known);
    out.push({ key: x.id, name: row.name, state: account ? "joined" : request ? "asked" : "waiting", member: row, account, request, crew: x.id, uid: account?.userId ?? null });
  }
  return out;
}

/** Where one leader of the agency stands on one trip, or null when they have nothing to do with it. */
export function leadOn(trip: Parameters<typeof leadsOf>[0], leader: CrewLeader, crew: CrewLeader[] = [leader]): TripLead | null {
  return leadsOf(trip, crew).find((l) => l.crew === leader.id || (!!leader.uid && l.uid === leader.uid && l.state === "leads")) ?? null;
}

/** Clients who are in the app, out of all of them: the leaders and the agency are not travellers here. */
export function guestsJoined(trip: Pick<Trip, "members" | "agency" | "ownerId">): { joined: number; total: number; out: Member[] } {
  const all = guests(trip);
  const out = all.filter((m) => !m.userId);
  return { joined: all.length - out.length, total: all.length, out };
}

/** "Mahesh", "Mahesh and Rohini", "Mahesh, Rohini and Arjun" */
export function andList(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "Kashi yatra", "Kashi yatra and Goa", "Kashi yatra and 2 more trips": all of a leader's trips, in a line */
export function tripList(names: string[]): string {
  return names.length < 3 ? andList(names) : `${names[0]} and ${names.length - 1} more trips`;
}

/* ---------- The agency's list ---------- */

/** The agency's trips that still have to be led: live or coming up, soonest first. */
export function tripsToLead<T extends Pick<Trip, "agency" | "startDate" | "days">>(trips: T[], ownerId: UserId, now: Date): T[] {
  return agencyTrips(trips, ownerId)
    .filter((t) => tripPhase(t, now).phase !== "done")
    .sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0));
}

/**
 * The agency's leaders: the saved list, and whoever leads one of its trips without being on it (made a leader
 * before there was a list, or on an older version of the app), so nobody has to be typed in again.
 */
export function crewOf(saved: CrewLeader[] | undefined, trips: LeadTrip[], ownerId: UserId): CrewLeader[] {
  const out = [...(saved ?? [])];
  for (const trip of trips) {
    const a = trip.agency;
    if (!a) continue;
    for (const uid of a.leaders ?? []) {
      if (uid === ownerId || out.some((l) => l.uid === uid)) continue;
      const m = trip.members.find((x) => x.userId === uid);
      if (m) out.push({ id: `u-${uid}`, name: m.name, phone: recordOf(trip, m.id).phone, uid, at: 0 });
    }
    for (const x of a.toLead ?? []) {
      if (out.some((l) => l.id === x.id)) continue;
      const m = trip.members.find((r) => r.id === x.member);
      if (m) out.push({ id: x.id, name: m.name, phone: recordOf(trip, m.id).phone, at: 0 });
    }
  }
  return out;
}

const DIGITS_MIN = 7;

/** What is wrong with a leader's details, and in which field. null: they can be saved. */
export function leaderProblem(crew: CrewLeader[], draft: { name: string; phone: string }, id?: string): { field: "name" | "phone"; text: string } | null {
  const name = draft.name.trim();
  if (!name) return { field: "name", text: "Enter the name." };
  if (crew.some((l) => l.id !== id && sameName(l.name, name))) return { field: "name", text: `${name} is already on your list.` };
  const digits = draft.phone.replace(/\D/g, "").length;
  if (!digits) return id ? null : { field: "phone", text: "Enter the mobile number for the invite." };
  if (digits < DIGITS_MIN) return { field: "phone", text: "Check the mobile number." };
  return null;
}

/** The list with a new leader on it, or with one changed. */
export function withLeader(crew: CrewLeader[], draft: { name: string; phone: string }, at: number, id?: string): { crew: CrewLeader[]; leader: CrewLeader } {
  const clean = { name: draft.name.trim().replace(/\s+/g, " ").slice(0, NAME_MAX), phone: draft.phone.trim().slice(0, 24) };
  const was = id ? crew.find((l) => l.id === id) : undefined;
  const leader: CrewLeader = was ? { ...was, ...clean } : { id: newId(), ...clean, at };
  return { crew: was ? crew.map((l) => (l.id === id ? leader : l)) : [...crew, leader], leader };
}

/* ---------- Two trips at once, and trips with nobody ---------- */

/** Whether two trips share a day */
export function overlap(a: Pick<Trip, "startDate" | "days">, b: Pick<Trip, "startDate" | "days">): boolean {
  // Trips whose dates nobody has picked yet clash with nothing
  if (!hasDates(a) || !hasDates(b)) return false;
  const from = (t: Pick<Trip, "startDate" | "days">) => parseISODate(t.startDate);
  const to = (t: Pick<Trip, "startDate" | "days">) => addDays(from(t), Math.max(1, t.days.length) - 1);
  return diffDays(to(a), from(b)) >= 0 && diffDays(to(b), from(a)) >= 0;
}

type Dated = Pick<Trip, "id" | "name" | "startDate" | "days" | "members" | "agency" | "ownerId" | "joinRequests">;

/** Another trip this leader is on (or was picked for) on the same days as `trip`, or null. */
export function clashWith<T extends Dated>(leader: CrewLeader, trip: Pick<Trip, "id" | "startDate" | "days">, trips: T[]): T | null {
  return trips.find((t) => t.id !== trip.id && overlap(t, trip) && !!leadOn(t, leader)) ?? null;
}

export interface CrewState<T> {
  /** Trips nobody leads and nobody was picked for */
  without: T[];
  /** Picked leaders whose account is on a trip, waiting for the owner's yes */
  confirm: { trip: T; lead: TripLead }[];
  /** A leader on two trips on the same days */
  clash: { leader: CrewLeader; a: T; b: T } | null;
  /** Picked, not in the app yet */
  waiting: number;
}

/** What the Tour leaders page has to say, over the trips still to be led. */
export function crewState<T extends Dated>(trips: T[], crew: CrewLeader[]): CrewState<T> {
  const without: T[] = [];
  const confirm: { trip: T; lead: TripLead }[] = [];
  let waiting = 0;
  let clash: CrewState<T>["clash"] = null;
  for (const trip of trips) {
    const leads = leadsOf(trip, crew);
    if (!leads.length) without.push(trip);
    for (const lead of leads) {
      if (lead.state === "joined" || lead.state === "asked") confirm.push({ trip, lead });
      if (lead.state === "waiting") waiting++;
    }
  }
  for (const leader of crew) {
    const a = trips.find((t) => leadOn(t, leader) && clashWith(leader, t, trips));
    if (a) {
      clash = { leader, a, b: clashWith(leader, a, trips)! };
      break;
    }
  }
  return { without, confirm, clash, waiting };
}

/* ---------- Changes to a trip ---------- */

const keep = <T>(list: T[]) => (list.length ? list : undefined);

/** The agency part of a trip with other leaders on it. Empty lists are left out, as on a trip that never had any. */
function withLeads(agency: NonNullable<Trip["agency"]>, leaders: UserId[], toLead: NonNullable<NonNullable<Trip["agency"]>["toLead"]>): NonNullable<Trip["agency"]> {
  const { toLead: _was, ...rest } = agency;
  const next = keep(toLead);
  return { ...rest, leaders, ...(next ? { toLead: next } : {}) };
}

const tail = (phone: string) => phone.replace(/\D/g, "").slice(-DIGITS_MIN);

/** A traveller who only shares the leader's name: they have another number, or have paid for the trip. */
function isClient(trip: LeadTrip & Partial<Pick<Trip, "pay">>, m: Member, leader: CrewLeader): boolean {
  const phone = tail(recordOf(trip, m.id).phone);
  return (!!phone && !!leader.phone && phone !== tail(leader.phone)) || (!!trip.pay && paidOf(trip.pay, m.id) > 0);
}

/**
 * Who on this trip may be the leader being picked: the same name on the client list, or an account under a name that
 * fits. The owner is asked about each one before anything is saved, because a client who becomes "the leader" by
 * their name alone would drop out of the count and of the payments without a word.
 */
export function samePeople(trip: LeadTrip & Partial<Pick<Trip, "pay">>, leader: CrewLeader): Member[] {
  const a = trip.agency;
  if (!a || (leader.uid && trip.members.some((m) => m.userId === leader.uid))) return [];
  if ((a.toLead ?? []).some((x) => x.id === leader.id && trip.members.some((m) => m.id === x.member))) return [];
  const taken = new Set((a.toLead ?? []).map((x) => x.member));
  const loose = new Set(looseAccounts(trip).map((m) => m.id));
  return trip.members.filter((m) => !taken.has(m.id) && (m.userId ? loose.has(m.id) && fits(m.name, leader.name) > 0 : sameName(m.name, leader.name)) && !isClient(trip, m, leader));
}

/**
 * Picks a leader for a trip. An account the agency has already confirmed, and which is on this trip, leads it at
 * once: the owner is choosing that very account. Anyone else gets a row of their own and waits: for them to join,
 * and then for the owner to confirm who joined.
 *
 * `person`: the owner's answer to "Is this the same person?" (samePeople), a row or an account already on the trip.
 * Without it nobody who is on the trip becomes the leader, and accounts whose name fits are noted as someone else.
 */
export function pickLeader(trip: LeadTrip & Partial<Pick<Trip, "pay">>, leader: CrewLeader, person?: string | null): LeadPatch {
  const a = trip.agency;
  if (!a) return {};
  const leaders = a.leaders ?? [];
  const toLead = (a.toLead ?? []).filter((x) => x.id !== leader.id && trip.members.some((m) => m.id === x.member));
  if (leader.uid && leaders.includes(leader.uid)) return {};
  if (leader.uid && trip.members.some((m) => m.userId === leader.uid)) return { agency: withLeads(a, [...leaders, leader.uid], toLead) };
  if ((a.toLead ?? []).some((x) => x.id === leader.id && trip.members.some((m) => m.id === x.member))) return {};
  const on = person ? trip.members.find((m) => m.id === person) : undefined;
  if (on?.userId) return leaders.includes(on.userId) ? {} : { agency: withLeads(a, [...leaders, on.userId], toLead) };
  const not = looseAccounts(trip)
    .filter((m) => fits(m.name, leader.name) > 0)
    .map((m) => m.userId!);
  const entry = { ...(leader.uid ? { uid: leader.uid } : {}), ...(not.length ? { not } : {}) };
  if (on) return { agency: withLeads(a, leaders, [...toLead, { id: leader.id, member: on.id, ...entry }]) };
  const row: Member = { id: newId(), name: leader.name, color: nextColor(trip.members), userId: null, role: "member" };
  return {
    members: [...trip.members, row],
    ...(leader.phone ? { people: { ...trip.people, [row.id]: { ...EMPTY_RECORD, phone: leader.phone } } } : {}),
    agency: withLeads(a, leaders, [...toLead, { id: leader.id, member: row.id, added: true, ...entry }]),
  };
}

/** "Someone else": this account is not the leader who was picked. Kept on the trip, so nobody is asked again; they are a traveller, or go on asking to join. */
export function notLeader(trip: Pick<Trip, "agency">, crewId: string, uid: UserId): LeadPatch {
  const a = trip.agency;
  if (!a?.toLead?.some((x) => x.id === crewId && !x.not?.includes(uid))) return {};
  return { agency: { ...a, toLead: a.toLead.map((x) => (x.id === crewId ? { ...x, not: [...(x.not ?? []), uid] } : x)) } };
}

/** The agency's list, remembering who was picked for this trip and has not been confirmed. The same list when nothing changed. */
export function withPicks(crew: CrewLeader[], trip: Pick<Trip, "id" | "agency">): CrewLeader[] {
  let changed = false;
  const next = crew.map((l) => {
    const x = trip.agency?.toLead?.find((e) => e.id === l.id && e.added);
    const pick = x ? { member: x.member, ...(x.not?.length ? { not: x.not } : {}) } : undefined;
    if (same(l.picks?.[trip.id], pick)) return l;
    changed = true;
    const { picks, ...rest } = l;
    const { [trip.id]: _was, ...others } = picks ?? {};
    const now = pick ? { ...others, [trip.id]: pick } : others;
    return Object.keys(now).length ? { ...rest, picks: now } : rest;
  });
  return changed ? next : crew;
}

/**
 * What the owner's phone has to put right on a trip: a picked leader an older app dropped, and the account of one
 * who was confirmed elsewhere since. null: nothing. It gives no rights, and only rows that were made for a leader
 * come back: a leader who was taken off the trip took that row with them, so they do not return this way.
 */
export function mendLeads(trip: Pick<Trip, "id" | "members" | "agency">, crew: CrewLeader[]): LeadPatch | null {
  const a = trip.agency;
  if (!a) return null;
  const now = a.toLead ?? [];
  const kept = now.map((x) => {
    const uid = crew.find((l) => l.id === x.id)?.uid;
    return uid && x.uid !== uid ? { ...x, uid } : x;
  });
  const back = crew.flatMap((l): ToLead[] => {
    const pick = l.picks?.[trip.id];
    const row = pick && trip.members.find((m) => m.id === pick.member && !m.userId);
    if (!row || now.some((x) => x.id === l.id || x.member === row.id)) return [];
    return [{ id: l.id, member: row.id, added: true, ...(l.uid ? { uid: l.uid } : {}), ...(pick.not ? { not: pick.not } : {}) }];
  });
  return back.length || kept.some((x, i) => x !== now[i]) ? { agency: { ...a, toLead: [...kept, ...back] } } : null;
}

/**
 * "Yes, that is Rohini": the account that joined becomes the person picked, and a leader of this trip. The row
 * kept for them and the row they joined with become one, as on the travellers' list (linkMember).
 */
export function confirmLeader(trip: LeadTrip & Pick<Trip, "pay" | "stays" | "rollCall" | "groups">, crewId: string, account: Pick<Member, "id" | "userId">): LeadPatch {
  const a = trip.agency;
  const entry = a?.toLead?.find((x) => x.id === crewId);
  const joined = trip.members.find((m) => m.id === account.id && !!m.userId && m.userId === account.userId);
  if (!a || !entry || !joined?.userId || joined.userId === a.ownerId) return {};
  const linked = joined.id === entry.member ? {} : linkMember(trip, entry.member, joined.id);
  const leaders = a.leaders ?? [];
  return {
    ...linked,
    agency: withLeads(
      a,
      leaders.includes(joined.userId) ? leaders : [...leaders, joined.userId],
      a.toLead!.filter((x) => x.id !== crewId),
    ),
  };
}

/** Somebody who is on the trip already becomes a leader of it (the owner picks them from the list). */
export function makeLeader(trip: Pick<Trip, "agency" | "members">, uid: UserId): LeadPatch {
  const a = trip.agency;
  if (!a || !trip.members.some((m) => m.userId === uid)) return {};
  const leaders = a.leaders ?? [];
  const mine = trip.members.find((m) => m.userId === uid)!;
  return leaders.includes(uid)
    ? {}
    : {
        agency: withLeads(
          a,
          [...leaders, uid],
          (a.toLead ?? []).filter((x) => x.member !== mine.id),
        ),
      };
}

/**
 * They no longer lead this trip. Their rights go; a row that was only made to keep their place goes with them.
 * Someone who has joined stays on the list as a traveller: taking them off the trip is a step of its own.
 */
export function dropLeader(trip: LeadTrip & Pick<Trip, "stays" | "groups">, lead: Pick<TripLead, "crew" | "uid" | "state">): LeadPatch {
  const a = trip.agency;
  if (!a) return {};
  const entry = lead.crew ? a.toLead?.find((x) => x.id === lead.crew) : undefined;
  const row = entry && trip.members.find((m) => m.id === entry.member);
  const off = entry?.added && row && !row.userId ? withoutMember(trip, row.id) : {};
  return {
    ...off,
    agency: withLeads(
      a,
      lead.state === "leads" ? (a.leaders ?? []).filter((uid) => uid !== lead.uid) : (a.leaders ?? []),
      (a.toLead ?? []).filter((x) => x !== entry),
    ),
  };
}
