"use client";

import { useState } from "react";
import type { PayRow } from "@/lib/agency";
import { copyText } from "@/lib/clipboard";
import { askLine } from "@/lib/pay/lines";
import { DEFAULT_WORDING, WORDING_MAX, fillWording, groupReminder, learnWording, reminderFor, reminderText } from "@/lib/pay/remind";
import { findsPerson, greetName } from "@/lib/names";
import { recordOf, type SendWay } from "@/lib/people";
import { Button } from "../../ui/Button";
import { TextArea } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { SwitchRow } from "../../ui/Toggle";
import { cn } from "../../ui/cn";
import { CARD, EYEBROW } from "../kit";
import { useListSearch } from "../People";
import { outgoing, send, shareOut, useDevice, useDialCountries, useShares } from "../share";
import { TripHowSheet } from "./HowSheet";
import { Avatar, NeverHolds, PayQr, SMALL, TEXT_BTN, shareQr } from "./parts";
import { usePay } from "./usePay";

const SEND_ONE: Record<SendWay, string> = { whatsapp: "Send on WhatsApp", share: "Share reminder", copy: "Copy reminder" };
const SEND_NOTE: Record<SendWay, string> = {
  whatsapp: "Opens their WhatsApp chat with this message ready. You press send.",
  share: "You send it in your own chat, the way you always do.",
  copy: "Copies the message, to paste into your own chat or email.",
};

/** What every reminder on this trip needs: each traveller's message, and how it would go out from this device. */
function useReminders() {
  const p = usePay();
  const device = useDevice();
  const countries = useDialCountries(p.trip);
  const title = `${p.trip.name}: payment reminder`;
  const make = (r: PayRow) => reminderFor(p.trip, r.member.name, r, { fmt: p.fmt, today: p.today, how: p.how, wording: p.wording });
  const outFor = (r: PayRow, text: string) => outgoing(recordOf(p.trip, r.member.id).phone, text, countries, device);
  return { ...p, device, title, make, outFor };
}

/**
 * Payment reminders. One traveller: their message, which the organiser can reword, with how to pay under it.
 * Several: one private message each, sent one after another from the list, so nobody sees what anyone else
 * owes; the group message names no one and no amount.
 */
export function RemindSheet({ rows, onClose }: { rows: PayRow[]; onClose: () => void }) {
  return rows.length === 1 ? <RemindOne row={rows[0]} onClose={onClose} /> : <RemindMany rows={rows} onClose={onClose} />;
}

function RemindOne({ row, onClose, onSent }: { row: PayRow; onClose: () => void; onSent?: (result: "opened" | "copied") => void }) {
  const { trip, fmt, date, wording, saveWording, title, make, outFor } = useReminders();
  const reminder = make(row);
  const [body, setBody] = useState(reminder.body);
  const [keep, setKeep] = useState(true);
  const [howOpen, setHowOpen] = useState(false);
  const edited = body.trim() !== reminder.body;
  const own = !!wording[reminder.situation]?.trim();
  const text = reminderText(reminder, body);
  const out = outFor(row, text);
  const phone = recordOf(trip, row.member.id).phone;
  const first = greetName(row.member.name);

  function remember() {
    if (edited && keep && body.trim()) saveWording(reminder.situation, learnWording(body, reminder.values, reminder.wording));
  }

  async function go(how: "send" | "copy" | "email") {
    if (!body.trim()) return;
    if (how === "email") {
      remember();
      window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`;
      onSent?.("opened");
      onClose();
      return;
    }
    const r = how === "copy" ? ((await copyText(text)) ? "copied" : "failed") : await send(out, { title, text });
    if (r === "failed") return toastError("Couldn't copy the reminder");
    remember();
    if (r === "copied") toast("Reminder copied: paste it in your chat");
    onSent?.(r);
    onClose();
  }

  function backToOrbit() {
    saveWording(reminder.situation, null);
    setBody(fillWording(DEFAULT_WORDING[reminder.situation], reminder.values));
    toast("Back to Orbit's wording");
  }

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={`Reminder to ${first}`}
        snapPoints={["half", "full"]}
        initialSnap="full"
        footer={
          <div className="space-y-2">
            <Button size="lg" full disabled={!body.trim()} onClick={() => void go("send")}>
              <Icon name={out.way === "copy" ? "copy" : out.way === "whatsapp" ? "send" : "share"} className="w-4 h-4" strokeWidth={2.2} />
              {SEND_ONE[out.way]}
            </Button>
            <div className={cn("grid gap-2", out.way === "copy" ? "grid-cols-1" : "grid-cols-2")}>
              <Button variant="secondary" size="lg" full disabled={!body.trim()} onClick={() => void go("email")}>
                Email
              </Button>
              {out.way !== "copy" && (
                <Button variant="secondary" size="lg" full disabled={!body.trim()} onClick={() => void go("copy")}>
                  Copy
                </Button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="t-label font-semibold text-muted break-words">{`For ${row.member.name} · ${askLine(row, fmt, date)}`}</p>
          <TextArea id="remind-body" label="Your message" rows={5} maxLength={WORDING_MAX} value={body} onChange={(e) => setBody(e.target.value)} className="bg-card" helper={edited ? undefined : "Change the words if you like. Write it in your own language."} />
          {edited && body.trim() && <SwitchRow id="remind-keep" title="Use my wording from now on" description="Orbit puts each traveller's name, amount and date in it." checked={keep} onChange={setKeep} />}
          {own && !edited && (
            <button type="button" onClick={backToOrbit} className={cn(TEXT_BTN, "-my-1.5 px-0")}>
              Go back to Orbit&apos;s wording
            </button>
          )}

          <section aria-label="How to pay" className={cn(CARD, "p-3.5 space-y-2")}>
            <div className="flex items-center justify-between gap-2">
              <h3 className={EYEBROW}>How to pay, added under your message</h3>
              <button type="button" onClick={() => setHowOpen(true)} aria-label="Change how travellers pay you" className={cn(TEXT_BTN, "-my-2 -mr-2")}>
                {reminder.how.text ? "Change" : "Add"}
              </button>
            </div>
            {reminder.how.text ? <p className="t-label font-semibold text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{reminder.how.text}</p> : <p className="t-label text-muted">Nothing yet. Add your pay page, bank details{trip.pay?.currency === "INR" ? " or UPI ID" : ""}, and every reminder will carry it.</p>}
            {reminder.how.upiUrl && (
              <div className="pt-2 border-t border-line flex items-center gap-3">
                <PayQr url={reminder.how.upiUrl} label={`UPI code for ${fmt(row.ask)} from ${row.member.name}`} className="w-24 h-24 shrink-0 border border-line" />
                <div className="min-w-0 space-y-1.5">
                  <p className="t-label text-muted">{`${first} can scan this to pay ${fmt(row.ask)}. Some chat apps don't open UPI links, so send the code as a picture too.`}</p>
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await shareQr(reminder.how.upiUrl!, `upi-${first}.png`, `UPI code for ${first}`);
                      if (r === "downloaded") toast("Saved the code as a picture");
                      if (r === "failed") toastError("Couldn't make the picture");
                    }}
                    className={SMALL}
                  >
                    <Icon name="qr" className="w-4 h-4" strokeWidth={2.2} />
                    Send the code
                  </button>
                </div>
              </div>
            )}
            {reminder.from && <p className="pt-2 border-t border-line t-label text-muted whitespace-pre-wrap break-words">{reminder.from}</p>}
          </section>

          <NeverHolds />
          <p className="t-label text-muted">{SEND_NOTE[out.way]}</p>
          {phone && out.way !== "whatsapp" && <p className="t-label text-muted">{`To open their WhatsApp chat from here, save their number with its country code, like +44.`}</p>}
        </div>
      </Sheet>
      {howOpen && <TripHowSheet onClose={() => setHowOpen(false)} />}
    </>
  );
}

function RemindMany({ rows, onClose }: { rows: PayRow[]; onClose: () => void }) {
  const { trip, pay, fmt, date, how, device, title, make, outFor } = useReminders();
  const shares = useShares();
  /** Member id → what happened when their reminder was sent from here */
  const [done, setDone] = useState<Record<string, "opened" | "copied">>({});
  const [editing, setEditing] = useState<PayRow | null>(null);
  const search = useListSearch(rows.length, `Search ${rows.length} travellers`);
  const listed = rows.filter((r) => findsPerson(search.query, r.member.name, recordOf(trip, r.member.id).phone));
  const next = rows.find((r) => !done[r.member.id]);
  const count = Object.keys(done).length;
  const textOf = (r: PayRow) => reminderText(make(r));
  // The group hears the next date that applies to anyone: the earliest one still ahead of somebody
  const nextDate = rows
    .map((r) => (r.late > 0 ? null : r.askBy))
    .filter((d): d is string => !!d)
    .sort()[0];

  async function sendTo(r: PayRow) {
    const text = textOf(r);
    const result = await send(outFor(r, text), { title, text });
    if (result === "failed") {
      toastError("Couldn't copy the reminder");
      return;
    }
    setDone((d) => ({ ...d, [r.member.id]: result }));
    if (result === "copied") toast(`Reminder for ${greetName(r.member.name)} copied: paste it in your chat with them`);
  }

  async function sendGroup() {
    const r = await shareOut(device, { title, text: groupReminder(trip, nextDate ? date(nextDate) : null, how) });
    if (r === "copied") toast("Group message copied: paste it in your group");
    if (r === "failed") toastError("Couldn't copy the message");
  }

  if (!pay) return null;
  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title="Payment reminders"
        snapPoints={["half", "full"]}
        initialSnap="full"
        footer={
          <div className="space-y-2">
            {next ? (
              <Button size="lg" full onClick={() => void sendTo(next)}>
                <Icon name={outFor(next, "").way === "copy" ? "copy" : "send"} className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                <span className="min-w-0 truncate">{`${outFor(next, "").way === "copy" ? "Copy for" : "Send to"} ${greetName(next.member.name)}`}</span>
              </Button>
            ) : (
              <Button size="lg" full onClick={onClose}>
                Done
              </Button>
            )}
            <Button variant="secondary" size="lg" full onClick={() => void sendGroup()}>
              {shares ? "Share a group message" : "Copy a group message"}
            </Button>
            <p className="t-label text-muted text-center">The group message names no one and no amount.</p>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="t-label font-semibold text-muted">One private message each, so nobody sees what anyone else owes. Each asks for what is due now and says how to pay. Tap a name to read or reword theirs.</p>
          <p className="t-label font-bold text-ink tabular-nums" aria-live="polite">{`${count} of ${rows.length} done`}</p>
          {search.box}
          {search.query && listed.length === 0 && <p className="t-label text-muted">No one by that name still owes.</p>}
          {listed.length > 0 && (
            <ul className={cn(CARD, "overflow-hidden divide-y divide-line")}>
              {listed.map((r) => {
                const way = outFor(r, "").way;
                const state = done[r.member.id];
                return (
                  <li key={r.member.id} className="min-h-[62px] pl-3.5 pr-2.5 flex items-center gap-1">
                    <button type="button" onClick={() => setEditing(r)} aria-label={`Read the reminder for ${r.member.name}`} className="press flex-1 min-w-0 min-h-[62px] py-2.5 flex items-center gap-3 text-left">
                      <Avatar name={r.member.name} />
                      <span className="flex-1 min-w-0">
                        <span className="block t-body font-semibold text-ink break-words">{r.member.name}</span>
                        <span className="flex flex-wrap items-center gap-x-2 t-caption font-medium text-muted tabular-nums">
                          {askLine(r, fmt, date)}
                          {state && (
                            <span className="inline-flex items-center gap-1 font-bold text-success">
                              <Icon name="check" className="w-3.5 h-3.5" strokeWidth={2.8} />
                              {state === "copied" ? "Copied" : way === "whatsapp" ? "Chat opened" : "Shared"}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                    <button type="button" onClick={() => void sendTo(r)} aria-label={`${way === "copy" ? "Copy the reminder for" : "Send the reminder to"} ${r.member.name}`} className={SMALL}>
                      {way === "copy" ? "Copy" : state ? "Again" : "Send"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <NeverHolds />
        </div>
      </Sheet>
      {editing && <RemindOne row={editing} onClose={() => setEditing(null)} onSent={(result) => setDone((d) => ({ ...d, [editing.member.id]: result }))} />}
    </>
  );
}
