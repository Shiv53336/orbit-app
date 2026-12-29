"use client";

import { useEffect, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { findsPerson, greetName } from "@/lib/names";
import { recordOf, type SendWay } from "@/lib/people";
import { inviteLink } from "@/lib/router";
import { signReminder, type SignRow } from "@/lib/safetyFile/signed";
import { sharedCode } from "../../trip/actions";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { useListSearch } from "../People";
import { SheetTitle } from "../people/parts";
import { outgoing, send, useDevice, useDialCountries } from "../share";
import { CARD } from "./parts";

const SEND_ONE: Record<SendWay, string> = { whatsapp: "Send on WhatsApp", share: "Share reminder", copy: "Copy reminder" };
const SEND_NOTE: Record<SendWay, string> = {
  whatsapp: "Opens their WhatsApp chat with this message ready. You press send.",
  share: "You send it in your own chat, the way you always do.",
  copy: "Copies the message, to paste into your own chat or email.",
};

/** What every form reminder on this trip needs: the text for each person, and how it would go out from this device. */
function useFormReminders(formTitle: string) {
  const { trip } = useTripData();
  const device = useDevice();
  const countries = useDialCountries(trip);
  // The trip's own link: it opens the trip for someone already on it, and lets the others join first
  const [code, setCode] = useState(trip.code);
  useEffect(() => {
    let live = true;
    void sharedCode(trip)
      .then((c) => live && setCode(c))
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // Asked once for this trip
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id]);
  const title = `${trip.name}: ${formTitle}`;
  const textFor = (r: SignRow) => signReminder(trip, r.member, formTitle, inviteLink(code), r.state === "old");
  const outFor = (r: SignRow) => outgoing(recordOf(trip, r.member.id).phone, textFor(r), countries, device);
  return { trip, title, textFor, outFor };
}

/**
 * Reminders to sign. One traveller: their message, sent their way. Several: one private message each, sent
 * one after another from the list. A reminder never says anything about anyone's answers.
 */
export function SignRemindSheet({ rows, formTitle, onClose }: { rows: SignRow[]; formTitle: string; onClose: () => void }) {
  return rows.length === 1 ? <One row={rows[0]} formTitle={formTitle} onClose={onClose} /> : <Many rows={rows} formTitle={formTitle} onClose={onClose} />;
}

function One({ row, formTitle, onClose }: { row: SignRow; formTitle: string; onClose: () => void }) {
  const { trip, title, textFor, outFor } = useFormReminders(formTitle);
  const text = textFor(row);
  const out = outFor(row);
  const phone = recordOf(trip, row.member.id).phone;

  async function go(copy: boolean) {
    const r = copy ? ((await copyText(text)) ? "copied" : "failed") : await send(out, { title, text });
    if (r === "copied") toast("Reminder copied: paste it in your chat");
    if (r === "failed") toastError("Couldn't copy the reminder");
    else if (r !== "closed") onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>Reminder to sign</SheetTitle>}
      footer={
        <div className="space-y-2">
          <PaperButton tone="navy" className="w-full" onClick={() => void go(false)}>
            <Icon name={out.way === "copy" ? "copy" : out.way === "whatsapp" ? "send" : "share"} className="w-4 h-4" strokeWidth={2.2} />
            {SEND_ONE[out.way]}
          </PaperButton>
          {out.way === "whatsapp" && (
            <PaperButton className="w-full" onClick={() => void go(true)}>
              Copy the message
            </PaperButton>
          )}
        </div>
      }
    >
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted break-words">{`For ${row.member.name} · ${row.state === "old" ? "signed an earlier wording" : "not signed yet"}`}</p>
        <p className="pp-card p-3.5 t-label font-semibold font-mono text-ink whitespace-pre-wrap break-words">{text}</p>
        <p className="t-label text-muted">{SEND_NOTE[out.way]}</p>
        {phone && out.way !== "whatsapp" && <p className="t-label text-muted">To open their WhatsApp chat from here, save their number with its country code, like +44.</p>}
        {!row.member.userId && <p className="t-label text-muted">{greetName(row.member.name)} is not in the app yet. They can join with the link and sign, or sign on your phone: open their name and choose “Fill in on this phone”.</p>}
      </div>
    </Sheet>
  );
}

function Many({ rows, formTitle, onClose }: { rows: SignRow[]; formTitle: string; onClose: () => void }) {
  const { trip, title, textFor, outFor } = useFormReminders(formTitle);
  /** Member id → what happened when their reminder was sent from here */
  const [done, setDone] = useState<Record<string, "opened" | "copied">>({});
  const search = useListSearch(rows.length, `Search ${rows.length} travellers`);
  const listed = rows.filter((r) => findsPerson(search.query, r.member.name, recordOf(trip, r.member.id).phone));
  const next = rows.find((r) => !done[r.member.id]);
  const count = Object.keys(done).length;

  async function sendTo(r: SignRow) {
    const result = await send(outFor(r), { title, text: textFor(r) });
    // Closed without choosing anyone: they still have no reminder
    if (result === "closed") return;
    if (result === "failed") {
      toastError("Couldn't copy the reminder");
      return;
    }
    setDone((d) => ({ ...d, [r.member.id]: result }));
    if (result === "copied") toast(`Reminder for ${greetName(r.member.name)} copied: paste it in your chat with them`);
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>Reminders to sign</SheetTitle>}
      snapPoints={["half", "full"]}
      initialSnap="full"
      footer={
        next ? (
          <PaperButton tone="navy" className="w-full" onClick={() => void sendTo(next)}>
            <Icon name={outFor(next).way === "copy" ? "copy" : "send"} className="w-4 h-4 shrink-0" strokeWidth={2.2} />
            <span className="min-w-0 truncate">{`${outFor(next).way === "copy" ? "Copy for" : "Send to"} ${greetName(next.member.name)}`}</span>
          </PaperButton>
        ) : (
          <PaperButton tone="navy" className="w-full" onClick={onClose}>
            Done
          </PaperButton>
        )
      }
    >
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted">One private message each, with the link to the trip. Send them one after another.</p>
        <p className="t-label font-bold text-ink tabular-nums" aria-live="polite">{`${count} of ${rows.length} done`}</p>
        {search.box}
        {search.query && listed.length === 0 && <p className="t-label text-muted">No one by that name still has to sign.</p>}
        {listed.length > 0 && (
          <ul className={cn(CARD, "overflow-hidden divide-y divide-line")}>
            {listed.map((r) => {
              const way = outFor(r).way;
              const state = done[r.member.id];
              return (
                <li key={r.member.id} className="min-h-[62px] pl-3.5 pr-2.5 py-2.5 flex items-center gap-3">
                  <span className="flex-1 min-w-0">
                    <span className="block t-body font-semibold text-ink break-words">{r.member.name}</span>
                    <span className="flex flex-wrap items-center gap-x-2 t-caption font-medium text-muted">
                      {r.state === "old" ? "Signed an earlier wording" : r.member.userId ? "Not signed" : "Not signed · not in the app yet"}
                      {state && (
                        <span className="inline-flex items-center gap-1 font-bold text-success">
                          <Icon name="check" className="w-3.5 h-3.5" strokeWidth={2.8} />
                          {state === "copied" ? "Copied" : way === "whatsapp" ? "Chat opened" : "Shared"}
                        </span>
                      )}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void sendTo(r)}
                    aria-label={`${way === "copy" ? "Copy the reminder for" : "Send the reminder to"} ${r.member.name}`}
                    className="press min-h-12 px-3.5 rounded-xl bg-orbit-50 text-orbit-700 t-label font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {way === "copy" ? "Copy" : state ? "Again" : "Send"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
