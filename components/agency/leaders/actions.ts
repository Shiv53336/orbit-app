"use client";

/**
 * What the Tour leaders screens do: keep the agency's list, put leaders on trips, send them the invite, and make
 * one a leader once the owner has said who joined. The rules themselves are in lib/crew.ts.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import { agencyNow, patchAgency, useAgencyState } from "@/lib/agency";
import { andList, confirmLeader, crewOf, dropLeader, makeLeader, mendLeads, notLeader, pickLeader, tripsToLead, withPicks, type CrewLeader, type LeadPatch, type TripLead } from "@/lib/crew";
import { fmtSpan, hasDates, tripEndISO } from "@/lib/dates";
import { useMyTrips, useNow } from "@/lib/hooks";
import { withoutMember } from "@/lib/members";
import { greetName } from "@/lib/names";
import { currentTrip } from "@/lib/ops";
import { tripDialCountries, type Device } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { AppUser, CollectionMap, CollectionName, Member, Trip, TripDoc } from "@/lib/types";
import { inviteSent, inviteShare } from "../../trip/actions";
import { toast, toastError } from "../../ui/Toast";
import { inExpenses } from "../removal";
import { outgoing, send } from "../share";

export const firstName = greetName;

/** What "Make leader" gives, in the words that stand next to every tap that gives it */
export const LEADER_CAN = "A leader can do roll call, send updates, share tickets and change the plan, and sees payments and phone numbers.";

export interface Crew {
  /** The agency's leaders, the saved ones and whoever leads a trip already */
  crew: CrewLeader[];
  /** Trips still to be led, soonest first */
  trips: Trip[];
  loading: boolean;
  /** Saves the list with the agency's details, on this phone and on the account. False when this phone has no agency details to save it with; it says so unless `quiet`. A function gets the saved list as it is at that moment. */
  saveCrew: (next: CrewLeader[] | ((now: CrewLeader[]) => CrewLeader[]), quiet?: boolean) => boolean;
}

/** The agency's list, with whoever leads `trips` already. Only for the agency's own account: a tour leader has no list to read. */
export function useCrewOf(user: Pick<AppUser, "id">, trips: Trip[], loading = false): Crew {
  const { agency } = useAgencyState(user.id);
  const crew = useMemo(() => crewOf(agency?.crew, trips, user.id), [agency?.crew, trips, user.id]);
  const known = !!agency;
  const saveCrew = useCallback(
    (next: CrewLeader[] | ((now: CrewLeader[]) => CrewLeader[]), quiet = false) => {
      if (known) void patchAgency(user.id, { crew: typeof next === "function" ? next(agencyNow(user.id)?.crew ?? []) : next }, repo().kind === "firebase");
      else if (!quiet) toastError("Not saved. Your agency details are not on this phone yet: open Home with a signal, or set them up there, then try again.");
      return known;
    },
    [user.id, known],
  );
  return useMemo(() => ({ crew, trips, loading, saveCrew }), [crew, trips, loading, saveCrew]);
}

/** The same with all the agency's trips. It follows every one of them, so it is mounted only while a screen that needs them is open. */
export function useCrew(user: Pick<AppUser, "id">): Crew {
  const all = useMyTrips(user.id);
  const now = useNow(60_000);
  // By the day, not by the minute: the list is rebuilt when a trip ends, not at every tick
  const dayKey = now.toDateString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const trips = useMemo(() => tripsToLead(all ?? [], user.id, now), [all, user.id, dayKey]);
  return useCrewOf(user, trips, all === null);
}

/** Puts back a picked leader that an older app dropped from this trip (lib/crew.ts mendLeads), once per state of the trip. */
export function useMendLeads(trip: Trip, crew: CrewLeader[]): void {
  const tried = useRef("");
  useEffect(() => {
    const patch = mendLeads(trip, crew);
    const key = JSON.stringify(patch?.agency?.toLead ?? "");
    if (!patch || tried.current === key) return;
    tried.current = key;
    // With no signal it waits like any other change; refused, the trip simply stays as it is
    void repo()
      .updateTrip(trip.id, patch, trip)
      .catch(() => undefined);
  }, [trip, crew]);
}

/** Whether a tap sends the invite (their chat, or the share sheet), or can only copy it to paste */
export const canSend = (trip: Trip, phone: string, device: Device): boolean => outgoing(phone, "", tripDialCountries(trip), device).way !== "copy";

/** What was just saved, said at the bottom with its Undo */
export interface Told {
  say: string;
  undo?: { label: string; run: () => void };
}

/**
 * The invite with one line in front that says why it comes, in their own chat when their number says where it is from.
 * `saved`: it goes out with the same tap that saved the leader. Where it can only be copied, one note says both, so
 * the Undo of the first is not covered by the second.
 */
export async function inviteLeader(trip: Trip, leader: Pick<CrewLeader, "name" | "phone">, device: Device, saved?: Told): Promise<void> {
  const { title, text, code } = await inviteShare(trip);
  const words = `${firstName(leader.name)}, you are the tour leader for ${trip.name}${hasDates(trip) ? `, ${fmtSpan(trip.startDate, tripEndISO(trip))}` : ""}. Please join the trip in Orbit first.\n\n${text}`;
  const r = await send(outgoing(leader.phone, words, tripDialCountries(trip), device), { title, text: words });
  // Closed without choosing anyone: there is nothing to say or to count
  if (r !== "closed") inviteSent(r === "opened" ? "shared" : r, code, saved);
}

const fail = (e: unknown) => toastError((e as Error)?.message || "Couldn't save the tour leaders");

/** The parts of a trip a change touched, as they were: for Undo. */
function before(trip: Trip, patch: LeadPatch): LeadPatch {
  return Object.fromEntries((Object.keys(patch) as (keyof LeadPatch)[]).map((k) => [k, trip[k]]));
}

/** One change after another on the same trip, as one save. */
function together(trip: Trip, steps: ((t: Trip) => LeadPatch)[]): { patch: LeadPatch; after: Trip } {
  let after = trip;
  let patch: LeadPatch = {};
  for (const step of steps) {
    const p = step(after);
    patch = { ...patch, ...p };
    after = { ...after, ...p };
  }
  return { patch, after };
}

interface SaveLeads {
  /** What becomes of someone who joined and no longer leads the trip: they leave it, or stay on it as a traveller */
  off?: "leave" | "stay";
  /** Leader id → who on this trip the agency said they are ("Is this the same person?") */
  same?: Record<string, string>;
  /** The agency's list, which remembers who was picked. `added`: it has a new leader on it, so it is saved either way. */
  crewing: Pick<Crew, "crew" | "saveCrew"> & { added?: boolean };
}

/** Saves who leads a trip. Returns the leaders who still need the invite, and the agency's list as it is now. */
export async function saveLeads(trip: Trip, picked: CrewLeader[], dropped: TripLead[], { off = "stay", same = {}, crewing }: SaveLeads): Promise<{ invite: CrewLeader[]; trip: Trip; crew: CrewLeader[]; told?: Told } | null> {
  const { patch, after } = together(trip, [...dropped.map((d) => (t: Trip) => dropLeader(t, d)), ...picked.map((l) => (t: Trip) => pickLeader(t, l, same[l.id]))]);
  const gone = off === "leave" ? dropped.filter((d) => d.state === "leads" && d.uid && d.uid !== trip.ownerId) : [];
  try {
    if (Object.keys(patch).length) await repo().updateTrip(trip.id, patch, trip);
    for (const d of gone) await takeOff(after, d);
  } catch (e) {
    fail(e);
    return null;
  }
  // An account the agency has just named is known from now on: the next trip needs no guess
  const named = (l: CrewLeader) => trip.members.find((m) => m.id === same[l.id])?.userId;
  const crew = withPicks(crewing.crew.some((l) => named(l)) ? crewing.crew.map((l) => ({ ...l, ...(named(l) ? { uid: named(l)! } : {}) })) : crewing.crew, after);
  if (crewing.added || crew !== crewing.crew) crewing.saveCrew(crew, true);
  const waiting = picked.filter(
    (l) => after.agency?.toLead?.some((x) => x.id === l.id) && !trip.agency?.toLead?.some((x) => x.id === l.id) && !after.members.some((m) => m.userId && m.id === after.agency?.toLead?.find((x) => x.id === l.id)?.member),
  );
  let told: Told | undefined;
  if (Object.keys(patch).length) {
    const leading = (after.agency?.leaders ?? []).flatMap((uid) => after.members.find((m) => m.userId === uid)?.name ?? []).map(firstName);
    const asked = (after.agency?.toLead ?? []).flatMap((x) => after.members.find((m) => m.id === x.member)?.name ?? []).map(firstName);
    const say =
      [leading.length ? `${andList(leading)} ${leading.length > 1 ? "lead" : "leads"} ${trip.name}` : "", asked.length ? (leading.length ? `${andList(asked)} still to join` : `${andList(asked)} will lead ${trip.name} once they join`) : ""]
        .filter(Boolean)
        .join(". ") || `${trip.name} has no leader`;
    // Someone taken off the trip lost their access: that can't be put back with a tap, they need the invite again
    told = { say };
    if (!gone.length)
      told.undo = {
        label: "Undo",
        run: () => {
          void repo().updateTrip(trip.id, before(trip, patch), after).catch(fail);
          crewing.saveCrew(withPicks(crewing.crew, trip), true);
        },
      };
    toast(say, told.undo);
  }
  return { invite: waiting, trip: after, crew, told };
}

/** A leader who joined, off the trip altogether: their access first, then their name on the list. */
async function takeOff(trip: Trip, lead: Pick<TripLead, "uid" | "member">): Promise<void> {
  if (!lead.uid) return;
  await repo().removeMember(trip.id, lead.uid);
  const now = (await currentTrip(trip.id)) ?? trip;
  const row = lead.member && now.members.find((m) => m.id === lead.member!.id && m.userId === null);
  // The name stays when the group's shared expenses use it: taking it away would change what everyone else owes
  if (!row || (await inShared(trip.id, row.id))) return;
  await repo().updateTrip(trip.id, withoutMember(now, row.id), now);
}

/** One read of a trip's list, or null after a short wait (no signal) */
function readOnce<K extends CollectionName>(tripId: string, name: K): Promise<CollectionMap[K][] | null> {
  return new Promise((resolve) => {
    let stop: (() => void) | undefined;
    const end = (v: CollectionMap[K][] | null) => {
      clearTimeout(timer);
      resolve(v);
      queueMicrotask(() => stop?.());
    };
    const timer = setTimeout(() => end(null), 4000);
    stop = repo().listen(tripId, name, end);
  });
}

async function inShared(tripId: string, memberId: string): Promise<boolean> {
  const [expenses, payments] = await Promise.all([readOnce(tripId, "expenses"), readOnce(tripId, "payments")]);
  // Not known is a reason to keep the name
  return !expenses || !payments || inExpenses(memberId, expenses, payments);
}

/** The owner says who it is: this account leads the trip from now on. Lets them in first when they only asked to join. */
export async function sayYes(trip: Trip, lead: TripLead, crew: CrewLeader[], saveCrew: Crew["saveCrew"], docs?: TripDoc[]): Promise<boolean> {
  if (!lead.crew) return false;
  try {
    let now = trip;
    let account: Member | null = lead.account;
    if (!account && lead.request) {
      const uid = lead.request.userId;
      await repo().approveJoinRequest(trip.id, uid);
      now = (await currentTrip(trip.id)) ?? trip;
      account = now.members.find((m) => m.userId === uid) ?? null;
      if (!account) {
        toast(`${firstName(lead.name)} is in. Confirm them here once the trip shows it`);
        return false;
      }
    }
    if (!account?.userId) return false;
    const patch = confirmLeader(now, lead.crew, account);
    if (!patch.agency) return false;
    await repo().updateTrip(trip.id, patch, now);
    // Tickets that were waiting for the name follow the person
    const from = lead.member?.id;
    if (from && from !== account.id) {
      const mine = (docs ?? (await readOnce(trip.id, "docs")) ?? []).filter((d) => d.forMemberId === from);
      await Promise.all(mine.map((d) => repo().update(trip.id, "docs", d.id, { forMemberId: account!.id, forUid: account!.userId })));
    }
    // From now on their account is known: the next trip needs no guess
    const uid = account.userId;
    saveCrew(
      withPicks(
        crew.map((l) => (l.id === lead.crew ? { ...l, uid } : l)),
        { ...now, ...patch },
      ),
      true,
    );
    toast(`${firstName(lead.name)} leads ${trip.name}`);
    return true;
  } catch (e) {
    fail(e);
    return false;
  }
}

/** "Someone else": they stay a traveller, or go on asking to join, and are not asked about again on this trip. */
export async function sayNo(trip: Trip, lead: TripLead, crew: CrewLeader[], saveCrew: Crew["saveCrew"]): Promise<void> {
  const uid = lead.account?.userId ?? lead.request?.userId;
  const patch = lead.crew && uid ? notLeader(trip, lead.crew, uid) : {};
  if (!patch.agency) return;
  const after = { ...trip, ...patch };
  try {
    await repo().updateTrip(trip.id, patch, trip);
    saveCrew(withPicks(crew, after), true);
    toast(lead.account ? `${lead.account.name} stays a traveller. Your leader ${lead.name} has still to join` : `${lead.request?.name ?? "Someone"} still asks to join. Let them in from the requests, or not`, {
      label: "Undo",
      run: () => {
        void repo().updateTrip(trip.id, { agency: trip.agency }, after).catch(fail);
        saveCrew(withPicks(crew, trip), true);
      },
    });
  } catch (e) {
    fail(e);
  }
}

/** Someone already on the trip becomes a leader of it, and goes on the agency's list. */
export async function promote(trip: Trip, member: Member, crew: CrewLeader[], saveCrew: Crew["saveCrew"], phone: string): Promise<void> {
  if (!member.userId) return;
  const patch = makeLeader(trip, member.userId);
  if (!patch.agency) return;
  try {
    await repo().updateTrip(trip.id, patch, trip);
    const uid = member.userId;
    const added = !crew.some((l) => l.uid === uid);
    if (added) saveCrew([...crew, { id: `u-${uid}`, name: member.name, phone, uid, at: Date.now() }], true);
    toast(`${firstName(member.name)} leads ${trip.name}`, {
      label: "Undo",
      run: () => {
        void repo()
          .updateTrip(trip.id, { agency: trip.agency }, { ...trip, ...patch })
          .catch(fail);
        // Off the agency's own list again too, when this put them there
        if (added) saveCrew((now) => now.filter((l) => l.uid !== uid), true);
      },
    });
  } catch (e) {
    fail(e);
  }
}
