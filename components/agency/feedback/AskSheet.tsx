"use client";

import { shareOrCopy } from "@/lib/clipboard";
import { fmtSpan } from "@/lib/dates";
import { askText, lastAnswerDay } from "@/lib/feedback";
import { findsPerson } from "@/lib/names";
import { recordOf } from "@/lib/people";
import type { Member } from "@/lib/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Avatar } from "../../ui/Avatar";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { useListSearch } from "../People";
import { deliver, outgoing, useDevice, useDialCountries, useShares } from "../share";

/** Member id → what is known about the message to them: "sent" only when the phone said so */
export type Asked = Record<string, "sent" | "opened" | "copied">;

const HOW = { sent: "Sent", opened: "Opened", copied: "Copied" } as const;

/**
 * Ask the travellers who have not answered: a message each, in their own chat, or one message for the whole group.
 * `asked` is kept by the page, so closing the sheet does not forget who was asked.
 */
export function AskSheet({ waiting, noApp, asked, onAsked, onClose }: { waiting: Member[]; noApp: number; asked: Asked; onAsked: (id: string, how: Asked[string]) => void; onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  const last = lastAnswerDay(trip);
  const search = useListSearch(waiting.length, `Search ${waiting.length} travellers`);
  const shown = waiting.filter((m) => findsPerson(search.query, m.name, recordOf(trip, m.id).phone));
  const title = `${trip.name}: how was the trip?`;
  const outFor = (m: Member) => outgoing(recordOf(trip, m.id).phone, askText(trip, m.name), countries, device);

  async function askOne(m: Member) {
    const r = await deliver(outFor(m), { title, text: askText(trip, m.name) });
    if (r === "failed") return toastError("Couldn't copy the message");
    if (r === "closed") return;
    onAsked(m.id, r);
    if (r === "copied") toast(`Message for ${m.name} copied: paste it in your chat with them`);
  }
  async function askGroup() {
    const r = await shareOrCopy({ title, text: askText(trip) });
    if (r === "copied") toast("Message copied: paste it in your group");
    if (r === "failed") toastError("Couldn't copy the message");
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={waiting.length === 1 ? "Ask 1 person" : `Ask ${waiting.length} people`}
      footer={
        <div className="pp-acts">
          <PaperButton tone="line" onClick={() => void askGroup()}>
            {shares ? "Ask the group" : "Copy for group"}
          </PaperButton>
          <PaperButton tone="navy" onClick={onClose}>
            Done
          </PaperButton>
        </div>
      }
    >
      <p className="t-body text-muted">
        It takes them a minute. They can answer until {fmtSpan(last, last)}.{noApp > 0 ? ` ${noApp === 1 ? "1 traveller is" : `${noApp} travellers are`} not in the app, so they can't answer.` : ""}
      </p>
      {search.box}
      {search.query && shown.length === 0 && <p className="t-label text-muted">Nobody by that name is still to answer.</p>}
      {shown.length > 0 && (
        <ul className="pp-card overflow-hidden">
          {shown.map((m) => {
            const copy = outFor(m).way === "copy";
            const did = asked[m.id];
            return (
              <li key={m.id} className="fb-ask">
                <Avatar member={m} className="w-10 h-10 t-body" />
                <span>
                  <b>{m.name}</b>
                  <small>No answer yet</small>
                </span>
                <button type="button" onClick={() => void askOne(m)} aria-label={`${did ? "Ask again" : copy ? "Copy the message for" : "Ask"} ${m.name}`} className={cn("fb-send", did && "fb-send-gone")}>
                  {did ? HOW[did] : copy ? "Copy" : "Send"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
