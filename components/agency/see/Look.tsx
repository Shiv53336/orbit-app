"use client";

import { useState, type ReactNode } from "react";
import { findsPerson } from "@/lib/names";
import { recordOf } from "@/lib/people";
import type { Member } from "@/lib/types";
import { TripProvider, useTripData } from "../../trip/TripContext";
import { Avatar } from "../../ui/Avatar";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { useListSearch } from "../People";
import "./see.css";

/**
 * "See it as a traveller": the pieces that let whoever runs a trip look at one traveller's own rows. They already may
 * read all of it (payments, forms, rooms); nothing they tap here pays, signs or saves anything for that traveller.
 */

/** The traveller picked on each trip, so going to another tab and back does not forget it */
const picked = new Map<string, string>();
export const pickedOn = (tripId: string) => picked.get(tripId) ?? null;

/** Whose screen this is, and a way to look as someone else */
export function LookingAs({ who, people, onPick }: { who: Member; people: Member[]; onPick: (id: string) => void }) {
  const { trip } = useTripData();
  const [open, setOpen] = useState(false);
  const joined = people.filter((m) => m.userId);
  const search = useListSearch(joined.length, `Search ${joined.length} travellers`);
  const shown = joined.filter((m) => findsPerson(search.query, m.name, recordOf(trip, m.id).phone));
  return (
    <>
      <div className="see-as">
        <p>
          Seen as <b>{who.name}</b>
        </p>
        {joined.length > 1 && (
          <button type="button" className="see-do" onClick={() => setOpen(true)} aria-label={`Seen as ${who.name}. See it as someone else`}>
            Change
          </button>
        )}
      </div>
      {open && (
        <Sheet open onClose={() => setOpen(false)} title="See it as">
          {search.box}
          {search.query && shown.length === 0 && <p className="t-label text-muted">Nobody by that name is in the app.</p>}
          {shown.length > 0 && (
            <ul className="pp-card see-box">
              {shown.map((m) => (
                <li key={m.id} className="see-kn">
                  <button
                    type="button"
                    className="see-row see-who"
                    aria-current={m.id === who.id || undefined}
                    onClick={() => {
                      picked.set(trip.id, m.id);
                      onPick(m.id);
                      setOpen(false);
                    }}
                  >
                    <Avatar member={m} className="t-body" />
                    <span className="see-words">
                      <b>{m.name}</b>
                    </span>
                    {m.id === who.id && <small className="see-now">Shown</small>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      )}
    </>
  );
}

/**
 * The same parts a traveller gets, filled in for `who`. Every tap stops here: the parts inside would pay or sign, and
 * that is the traveller's to do.
 */
export function OnlyALook({ who, children }: { who: Member; children: ReactNode }) {
  const data = useTripData();
  return (
    <div
      className="see-slot"
      onClickCapture={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toast("Only a look. Your traveller taps this on their own phone");
      }}
    >
      {/* Someone with no account yet still needs an id that is not the agency's */}
      <TripProvider value={{ ...data, me: who, user: { ...data.user, id: who.userId ?? `none-${who.id}`, name: who.name } }}>{children}</TripProvider>
    </div>
  );
}
