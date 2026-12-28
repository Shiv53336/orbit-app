"use client";

import { useState } from "react";
import { recordOf } from "@/lib/people";
import type { Member } from "@/lib/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Sheet } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { useListSearch } from "../People";
import { findsPerson } from "@/lib/names";
import { outgoing, sendInvite, useDevice, useDialCountries, useShares } from "../share";
import { Face, SheetEnd, SheetTitle, many } from "./bits";

/** The travellers who are not in the app yet, each with their own Send, and one button for the whole group chat. */
export function InviteSheet({ people, first, onClose }: { people: Member[]; /** Nobody has been asked before: "Invite", not "Remind" */ first?: boolean; onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  const [sent, setSent] = useState<string[]>([]);
  const search = useListSearch(people.length, `Search ${people.length} travellers`);
  const shown = people.filter((m) => findsPerson(search.query, m.name, recordOf(trip, m.id).phone));
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <SheetTitle>
          {first ? "Invite" : "Remind"} {many(people.length, "traveller")}
        </SheetTitle>
      }
    >
      {search.box}
      <div className="pp-card mg-list">
        {shown.map((m) => {
          const phone = recordOf(trip, m.id).phone;
          const copy = outgoing(phone, "", countries, device).way === "copy";
          const done = sent.includes(m.id);
          return (
            <div key={m.id} className="mg-p">
              <Face name={m.name} />
              <span className="mg-row-t">
                <b>{m.name}</b>
                <small>{phone ? "Not joined yet" : "Not joined, no number yet"}</small>
              </span>
              <button
                type="button"
                className={cn("mg-do press", done ? "mg-do-ok" : "mg-do-navy")}
                aria-label={copy ? `Copy the invite for ${m.name}` : `Send ${m.name} the invite${done ? " again" : ""}`}
                onClick={() => {
                  setSent((l) => (l.includes(m.id) ? l : [...l, m.id]));
                  void sendInvite(trip, device, phone, countries);
                }}
              >
                {copy ? (done ? "Copied" : "Copy") : done ? "Sent" : "Send"}
              </button>
            </div>
          );
        })}
        {shown.length === 0 && <p className="mg-p mg-say">No one by that name.</p>}
      </div>
      <SheetEnd>
        <PaperButton tone="navy" className="w-full" onClick={() => void sendInvite(trip, device)}>
          {shares ? "Share in your group chat" : "Copy the invite for your group"}
        </PaperButton>
      </SheetEnd>
    </Sheet>
  );
}
