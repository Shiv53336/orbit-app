"use client";

import { initialOf } from "@/lib/names";
import { memberNow } from "@/lib/money";
import type { Member, Trip } from "@/lib/types";
import { Avatar } from "../../ui/Avatar";

/** Who can be put on a task: everyone on a trip with friends, the agency's own people on an agency trip. Empty for one person alone. */
export function helpersOf(trip: Trip): Member[] {
  const own = trip.agency ? new Set([trip.ownerId, trip.agency.ownerId, ...(trip.agency.leaders ?? [])]) : null;
  const all = own ? trip.members.filter((m) => m.userId && own.has(m.userId)) : trip.members;
  return all.length > 1 ? all : [];
}

export const whoOf = (trip: Trip, id: string | null | undefined): Member | undefined => (id ? memberNow(trip.members, id) : undefined);

const first = (m: Member) => m.name.trim().split(/\s+/)[0] || initialOf(m.name);

/** "Who's on it": a face for each, a second tap takes them off again. Nothing shows on a trip of one. */
export function WhoPicker({ trip, value, onChange }: { trip: Trip; value: string | null; onChange: (id: string | null) => void }) {
  const people = helpersOf(trip);
  if (!people.length) return null;
  const now = whoOf(trip, value);
  return (
    <div>
      <p className="td-lab">
        Who&apos;s on it <span>{now ? first(now) : "Anyone"}</span>
      </p>
      <div role="group" aria-label="Who's on it" className="td-who">
        {people.map((m) => (
          <button key={m.id} type="button" aria-pressed={now?.id === m.id} onClick={() => onChange(now?.id === m.id ? null : m.id)}>
            <Avatar member={m} className="td-av" />
            {first(m)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The face of whoever is on a task, at the end of its row. */
export function Face({ trip, id }: { trip: Trip; id: string | null | undefined }) {
  const m = whoOf(trip, id);
  return m ? (
    <span className="td-face">
      <Avatar member={m} className="td-av" />
      <span className="sr-only">, {m.name}</span>
    </span>
  ) : null;
}
