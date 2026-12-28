/**
 * People the agency picked to lead a trip and has not confirmed yet (TripAgency.toLead): which row and which account
 * on the trip they are. In a file of its own because the counting (agency.ts) and the leaders (crew.ts) must agree.
 *
 * Pure: no storage and no browser APIs. Nothing here gives anyone rights: that is TripAgency.leaders.
 */
import { nameOverlap, nameWords, sameName } from "./names";
import type { Member, Trip, TripAgency, UserId } from "./types";

export type ToLead = NonNullable<TripAgency["toLead"]>[number];
type On = Pick<Trip, "members" | "agency">;

/** "Arjun N" for "Arjun Nadkarni": the same first name, and every other word the same or its first letter */
function byInitials(a: string, b: string): boolean {
  const [x, y] = [nameWords(a), nameWords(b)];
  return x.length > 1 && x.length === y.length && x[0] === y[0] && x.every((w, i) => w === y[i] || ((w.length === 1 || y[i].length === 1) && w[0] === y[i][0]));
}

/** How well two names fit, for asking whether they are one person: 0 when they do not */
export const fits = (a: string, b: string): number => (sameName(a, b) ? 99 : nameOverlap(a, b) || (byInitials(a, b) ? 1 : 0));

/** Accounts that are on the trip for themselves: not the agency, not a leader, not linked to a name on the client list. */
export function looseAccounts(trip: On): Member[] {
  const runs = new Set([trip.agency?.ownerId, ...(trip.agency?.leaders ?? [])]);
  return trip.members.filter((m) => m.userId && !runs.has(m.userId) && !m.was?.length);
}

/**
 * The account on the trip that may be this person: the one the agency confirmed before, else one that joined beside
 * the list under a name that fits. Only ever used to ask the owner. Nobody when two fit equally well (the owner
 * points at one), when the owner has said it is someone else, or when the name fits a client on the list better.
 */
export function accountFor(trip: On, entry: ToLead, known?: UserId): Member | null {
  const row = trip.members.find((m) => m.id === entry.member);
  if (!row) return null;
  const no = new Set(entry.not ?? []);
  if (row.userId) return no.has(row.userId) ? null : row;
  const uid = entry.uid ?? known;
  const theirs = uid && !no.has(uid) ? trip.members.find((m) => m.userId === uid) : undefined;
  if (theirs) return theirs;
  const picked = new Set((trip.agency?.toLead ?? []).map((x) => x.member));
  const clients = trip.members.filter((m) => !m.userId && !picked.has(m.id));
  const found = looseAccounts(trip)
    .filter((m) => !no.has(m.userId!))
    .map((m) => ({ m, n: fits(m.name, row.name) }))
    .filter((x) => x.n > 0 && !clients.some((c) => fits(c.name, x.m.name) > x.n))
    .sort((x, y) => y.n - x.n);
  return found.length && found[0].n !== found[1]?.n ? found[0].m : null;
}

/** The rows that are not clients while the agency has not said who they are: the one kept for a picked leader, and the account that may be them. */
export function notYetClients(trip: On): Set<string> {
  return new Set((trip.agency?.toLead ?? []).flatMap((x) => [x.member, accountFor(trip, x)?.id ?? x.member]));
}
