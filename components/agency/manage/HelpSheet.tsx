"use client";

import { emergencyNumbers } from "@/lib/emergency";
import type { Trip, TripContact } from "@/lib/types";
import { ShareLocationCard } from "../../location/ShareLocation";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Sheet } from "../../ui/Sheet";
import { Call, SheetTitle } from "./bits";

/** Who to ring first: the emergency number where the trip is, then the contacts marked for it, the others, the office. */
export function helpContacts(trip: Pick<Trip, "contacts">): TripContact[] {
  const all = trip.contacts ?? [];
  return [...all.filter((c) => c.urgent), ...all.filter((c) => !c.urgent && c.phone)];
}

/** "112, hospital, hotel, office": what the Emergency help row holds, in a line */
export function helpLine(trip: Pick<Trip, "contacts" | "agency" | "days">, dayIdx: number): string {
  const names = [emergencyNumbers(trip, dayIdx)[0]?.number ?? null, ...helpContacts(trip).map((c) => c.name), trip.agency?.phone ? "your office" : null].filter((x): x is string => !!x);
  return names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ") || "Add the numbers to call";
}

/** Emergency help: one tap to call, and a way to say where I am. */
export function HelpSheet({ dayIdx, onEdit, onClose }: { dayIdx: number; onEdit: () => void; onClose: () => void }) {
  const { trip, user } = useTripData();
  const numbers = emergencyNumbers(trip, dayIdx);
  const contacts = helpContacts(trip);
  const office = trip.agency?.phone ?? "";
  const row = (key: string, title: string, note: string, phone: string) => (
    <div key={key} className="mg-p">
      <span className="mg-row-t">
        <b>{title}</b>
        {note && <small>{note}</small>}
      </span>
      <Call phone={phone} who={title} label="Call" />
    </div>
  );
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Emergency help</SheetTitle>}>
      <div className="space-y-3.5">
        <div className="pp-card mg-list">
          {numbers.map((n) => (
            <div key={n.number} className="mg-p">
              <span className="mg-row-t">
                <b className="mg-t">{n.number}</b>
                <small>{n.what}</small>
              </span>
              <Call phone={n.number} who={`${n.number}, ${n.what.toLowerCase()}`} label="Call" className="mg-do-red" />
            </div>
          ))}
          {contacts.map((c) => row(c.id, c.name, c.note, c.phone))}
          {office && row("office", "Your office", trip.agency?.name ?? "", office)}
          {!numbers.length && !contacts.length && !office && <p className="mg-p mg-say">No numbers yet. Add the local emergency number, the nearest hospital and the hotel desk.</p>}
        </div>
        {!numbers.length && (contacts.length > 0 || office) && <p className="mg-hint">Orbit does not know the emergency number for this place. Add it, so it is here when you need it.</p>}
        <ShareLocationCard trip={trip} uid={user.id} audience="group" kind="leader" />
        <PaperButton className="w-full" icon="pencil" onClick={onEdit}>
          Add or change numbers
        </PaperButton>
      </div>
    </Sheet>
  );
}
