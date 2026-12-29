"use client";

import { useNow } from "@/lib/hooks";
import { recordOf } from "@/lib/people";
import type { Member } from "@/lib/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Sheet } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { useListSearch } from "../People";
import { useSentLog } from "../people/parts";
import { findsPerson } from "@/lib/names";
import { outgoing, sendInvite, useDevice, useDialCountries, useShares } from "../share";
import { Face, SheetEnd, SheetTitle, many } from "./bits";

/** What the button says once it was tapped. "Opened": their chat came up, and only the person knows if they sent it. */
const HOW = { sent: "Sent", opened: "Opened", copied: "Copied" } as const;

/** The travellers who are not in the app yet, each with their own Send, and one button for the whole group chat. */
export function InviteSheet({ people, first, onClose }: { people: Member[]; /** Nobody has been asked before: "Invite", not "Remind" */ first?: boolean; onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  // The same record as on the Travellers page, kept on this phone: closing the sheet forgets nobody
  const log = useSentLog(trip.id, "invite");
  const now = useNow(60_000);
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
          const how = log.of(m.id)?.how;
          const word = how ? HOW[how] : copy ? "Copy" : "Send";
          return (
            <div key={m.id} className="mg-p">
              <Face name={m.name} />
              <span className="mg-row-t">
                <b>{m.name}</b>
                <small>{log.words(m.id, now) ?? (phone ? "Not joined yet" : "Not joined, no number yet")}</small>
              </span>
              <button
                type="button"
                className={cn("mg-do press", how ? "mg-do-ok" : "mg-do-navy")}
                aria-label={copy ? `Copy the invite for ${m.name}${how ? " again" : ""}` : `Send ${m.name} the invite${how ? " again" : ""}`}
                // Only what the phone reports counts: a share window closed without choosing anyone sent nothing
                onClick={() => void sendInvite(trip, device, phone, countries).then((went) => log.mark(m.id, went))}
              >
                {word}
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
