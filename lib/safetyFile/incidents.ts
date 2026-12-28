import { canManage } from "../agency";
import type { Trip, UserId } from "../types";
import type { Incident, IncidentItem, IncidentNote } from "./types";

/**
 * The incident log: what happened, when and where, who was involved and what was done. A leader adds an
 * entry; after saving it is never edited. Anything learnt later is added as a follow-up note under it.
 * The place is typed by the leader; nothing is read from the phone. Pure: no storage and no browser APIs.
 */

export const PLACE_MAX = 120;
export const WHAT_MAX = 2000;
export const DONE_MAX = 2000;
export const OTHERS_MAX = 300;
export const NOTE_MAX = 2000;

const line = (v: string, max: number) => v.replace(/\s+/g, " ").trim().slice(0, max);
const block = (v: string, max: number) =>
  v
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);

type TripStaff = Pick<Trip, "members" | "agency" | "ownerId">;

export interface IncidentInput {
  id: string;
  trip: TripStaff;
  by: UserId;
  /** When it happened */
  at: number;
  place: string;
  what: string;
  /** Member ids */
  people: string[];
  others: string;
  done: string;
  now: number;
}

export type Made<T> = { ok: true; item: T } | { ok: false; why: string };

const nameOf = (trip: TripStaff, uid: UserId) => trip.members.find((m) => m.userId === uid)?.name ?? "";

export function newIncident(input: IncidentInput): Made<Incident> {
  const { trip, by, now } = input;
  if (!canManage(trip, by)) return { ok: false, why: "Only the agency and its tour leaders can add to the incident log." };
  const what = block(input.what, WHAT_MAX);
  if (what.length < 3) return { ok: false, why: "Say what happened." };
  if (!Number.isFinite(input.at) || input.at > now + 60_000) return { ok: false, why: "The time it happened can't be in the future." };
  const people = [...new Set(input.people)].flatMap((id) => {
    const m = trip.members.find((x) => x.id === id);
    return m ? [{ id, name: m.name }] : [];
  });
  return { ok: true, item: { id: input.id, kind: "incident", at: input.at, place: line(input.place, PLACE_MAX), what, people, others: line(input.others, OTHERS_MAX), done: block(input.done, DONE_MAX), by, byName: nameOf(trip, by), savedAt: now } };
}

export function newNote(input: { id: string; trip: TripStaff; by: UserId; incidentId: string; text: string; now: number }): Made<IncidentNote> {
  if (!canManage(input.trip, input.by)) return { ok: false, why: "Only the agency and its tour leaders can add to the incident log." };
  const text = block(input.text, NOTE_MAX);
  if (text.length < 2) return { ok: false, why: "Write the note first." };
  return { ok: true, item: { id: input.id, kind: "note", incidentId: input.incidentId, text, by: input.by, byName: nameOf(input.trip, input.by), savedAt: input.now } };
}

/** Reads a log record out of storage. null: not one this app can show. */
export function parseIncidentItem(raw: unknown): IncidentItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  if (!str(r.id) || typeof r.savedAt !== "number") return null;
  if (r.kind === "note") return str(r.incidentId) && str(r.text) ? { id: str(r.id), kind: "note", incidentId: str(r.incidentId), text: str(r.text), by: str(r.by), byName: str(r.byName), savedAt: r.savedAt } : null;
  if (r.kind !== "incident" || !str(r.what)) return null;
  const people = Array.isArray(r.people) ? (r.people as { id?: unknown; name?: unknown }[]).filter((p) => p && typeof p.id === "string").map((p) => ({ id: p.id as string, name: str(p.name) })) : [];
  return { id: str(r.id), kind: "incident", at: typeof r.at === "number" ? r.at : r.savedAt, place: str(r.place), what: str(r.what), people, others: str(r.others), done: str(r.done), by: str(r.by), byName: str(r.byName), savedAt: r.savedAt };
}

export interface LoggedIncident {
  incident: Incident;
  /** Oldest first, as they were added */
  notes: IncidentNote[];
}

/** The log, newest incident first, each with its follow-up notes in the order they were added. */
export function incidentLog(items: IncidentItem[]): LoggedIncident[] {
  const notes = items.filter((i): i is IncidentNote => i.kind === "note").sort((a, b) => a.savedAt - b.savedAt);
  return items
    .filter((i): i is Incident => i.kind === "incident")
    .sort((a, b) => b.at - a.at || b.savedAt - a.savedAt)
    .map((incident) => ({ incident, notes: notes.filter((n) => n.incidentId === incident.id) }));
}

/** "Asha Kulkarni, Ravi Deshmukh and a porter" */
export function involved(i: Pick<Incident, "people" | "others">): string {
  return [...i.people.map((p) => p.name || "A traveller"), ...(i.others ? [i.others] : [])].join(", ");
}
