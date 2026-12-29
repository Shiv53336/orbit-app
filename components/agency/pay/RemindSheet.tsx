"use client";

import { useMemo, useState } from "react";
import type { PayRow } from "@/lib/agency";
import { copyText } from "@/lib/clipboard";
import { askLine } from "@/lib/pay/lines";
import { DEFAULT_WORDING, WORDING_MAX, fillWording, groupReminder, learnWording, reminderFor, reminderText } from "@/lib/pay/remind";
import { twinNotes } from "@/lib/groups/twins";
import { useNow } from "@/lib/hooks";
import { findsPerson, greetName } from "@/lib/names";
import { LONG_LIST, recordOf, type SendWay } from "@/lib/people";
import type { Mark } from "@/lib/went";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { SwitchRow } from "../../ui/Toggle";
import { deliver, outgoing, shareOut, useDevice, useDialCountries, useShares } from "../share";
import { dayWord, useSentLog, type SentLog } from "../people/parts";
import { TripHowSheet } from "./HowSheet";
import { Area, Face, FindBox, Foot, NeverHolds, PayQr, shareQr } from "./parts";
import { usePay } from "./usePay";

const SEND_ONE: Record<SendWay, string> = { whatsapp: "Send on WhatsApp", share: "Share reminder", copy: "Copy reminder" };
const SEND_ICON = { whatsapp: "chat", share: "share", copy: "copy" } as const;
const SEND_NOTE: Record<SendWay, string> = {
  whatsapp: "Opens their WhatsApp chat with this message ready. You press send.",
  share: "You send it in your own chat, the way you always do.",
  copy: "Copies the message, to paste into your own chat or email.",
};

/** Someone who was written to this lately is not next in line again. After that the money is asked for once more. */
const FRESH_MS = 7 * 24 * 60 * 60_000;
const isFresh = (m: Mark | undefined, now: Date) => !!m && now.getTime() - m.at < FRESH_MS;
/** What the button says once it was tapped: only as much as the phone knows (lib/went.ts) */
const HOW = { sent: "Sent", opened: "Opened", copied: "Copied" } as const;
const SAID = { sent: "Reminded", opened: "Reminder opened", copied: "Reminder copied" } as const;
const saidWhen = (m: Mark, now: Date) => `${SAID[m.how]} ${dayWord(m.at, now)}`;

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
  const { trip } = usePay();
  // Kept on this phone, so closing the sheet does not forget who was written to
  const log = useSentLog(trip.id, "pay");
  return rows.length === 1 ? <RemindOne row={rows[0]} log={log} onClose={onClose} /> : <RemindMany rows={rows} log={log} onClose={onClose} />;
}

function RemindOne({ row, log, onClose }: { row: PayRow; log: SentLog; onClose: () => void }) {
  const now = useNow(60_000);
  const { trip, fmt, day, wording, saveWording, title, make, outFor } = useReminders();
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
  const before = log.of(row.member.id);

  function remember() {
    if (edited && keep && body.trim()) saveWording(reminder.situation, learnWording(body, reminder.values, reminder.wording));
  }

  async function go(how: "send" | "copy" | "email") {
    if (!body.trim()) return;
    if (how === "email") {
      remember();
      window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`;
      log.mark(row.member.id, "opened");
      onClose();
      return;
    }
    const r = how === "copy" ? ((await copyText(text)) ? "copied" : "failed") : await deliver(out, { title, text });
    if (r === "failed") return toastError("Couldn't copy the reminder");
    // The share window was closed without choosing anyone: nothing went out
    if (r === "closed") return;
    remember();
    if (r === "copied") toast("Reminder copied: paste it in your chat");
    log.mark(row.member.id, r);
    onClose();
  }

  function backToOrbit() {
    saveWording(reminder.situation, null);
    setBody(fillWording(DEFAULT_WORDING[reminder.situation], reminder.values));
    toast("Back to Orbit's wording");
  }

  return (
    <>
      <Sheet open onClose={onClose} title={`Remind ${first}`}>
        <div>
          <p className="py-hint py-hint-top">{[`${row.member.name}, ${askLine(row, fmt, day)}`, before && saidWhen(before, now)].filter(Boolean).join(". ")}</p>
          <Area id="remind-body" label="Your message" rows={5} maxLength={WORDING_MAX} value={body} onChange={(e) => setBody(e.target.value)} helper={edited ? undefined : "Change the words if you like. Write it in your own language."} />
          {edited && body.trim() && (
            <div className="mt-3">
              <SwitchRow id="remind-keep" title="Use my wording from now on" description="Orbit puts each traveller's name, amount and date in it." checked={keep} onChange={setKeep} />
            </div>
          )}
          {own && !edited && (
            <button type="button" onClick={backToOrbit} className="py-link">
              Go back to Orbit&apos;s wording
            </button>
          )}

          <section aria-labelledby="remind-how" className="mt-2">
            <div className="py-lab">
              <h3 id="remind-how">How to pay, under your message</h3>
              <button type="button" onClick={() => setHowOpen(true)} aria-label="Change how travellers pay you" className="py-link">
                {reminder.how.text ? "Change" : "Add"}
              </button>
            </div>
            <div className="py-upi py-upi-col">
              {reminder.how.text ? <p className="t-label font-medium text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{reminder.how.text}</p> : <p className="t-label text-muted">Nothing yet. Add your pay page, bank details{trip.pay?.currency === "INR" ? " or UPI ID" : ""}, and every reminder will carry it.</p>}
              {reminder.how.upiUrl && (
                <div className="pt-3 border-t border-line flex items-center gap-3">
                  <PayQr url={reminder.how.upiUrl} label={`UPI code for ${fmt(row.ask)} from ${row.member.name}`} />
                  <div className="min-w-0">
                    <p className="t-label text-muted [overflow-wrap:anywhere]">{`${first} can scan this to pay ${fmt(row.ask)}. Some chat apps don't open UPI links, so send the code as a picture too.`}</p>
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await shareQr(reminder.how.upiUrl!, `upi-${first}.png`, `UPI code for ${first}`);
                        if (r === "downloaded") toast("Saved the code as a picture");
                        if (r === "failed") toastError("Couldn't make the picture");
                      }}
                      className="py-link"
                    >
                      <Icon name="qr" className="w-[18px] h-[18px]" strokeWidth={2} />
                      Send the code
                    </button>
                  </div>
                </div>
              )}
              {reminder.from && <p className="pt-3 border-t border-line t-label text-muted whitespace-pre-wrap break-words">{reminder.from}</p>}
            </div>
          </section>

          <p className="py-hint">
            {SEND_NOTE[out.way]}
            {phone && out.way !== "whatsapp" && " To open their WhatsApp chat from here, save their number with its country code, like +44."}
          </p>
          <div className="pp-acts py-acts mt-3">
            <PaperButton disabled={!body.trim()} onClick={() => void go("email")}>
              Email
            </PaperButton>
            {out.way !== "copy" && (
              <PaperButton disabled={!body.trim()} onClick={() => void go("copy")}>
                Copy
              </PaperButton>
            )}
          </div>
          <NeverHolds />
          <Foot>
            <PaperButton tone="navy" icon={SEND_ICON[out.way]} className="w-full" disabled={!body.trim()} onClick={() => void go("send")}>
              {SEND_ONE[out.way]}
            </PaperButton>
          </Foot>
        </div>
      </Sheet>
      {howOpen && <TripHowSheet onClose={() => setHowOpen(false)} />}
    </>
  );
}

function RemindMany({ rows, log, onClose }: { rows: PayRow[]; log: SentLog; onClose: () => void }) {
  const { trip, pay, fmt, date, day, how, device, title, make, outFor } = useReminders();
  const shares = useShares();
  const now = useNow(60_000);
  const twins = useMemo(() => twinNotes(trip), [trip]);
  const [editing, setEditing] = useState<PayRow | null>(null);
  const [query, setQuery] = useState("");
  const long = rows.length > LONG_LIST;
  const listed = long ? rows.filter((r) => findsPerson(query.trim(), r.member.name, recordOf(trip, r.member.id).phone)) : rows;
  const fresh = (r: PayRow) => isFresh(log.of(r.member.id), now);
  const next = rows.find((r) => !fresh(r));
  const count = rows.filter(fresh).length;
  const textOf = (r: PayRow) => reminderText(make(r));
  // The group hears the next date that applies to anyone: the earliest one still ahead of somebody
  const nextDate = rows
    .map((r) => (r.late > 0 ? null : r.askBy))
    .filter((d): d is string => !!d)
    .sort()[0];

  async function sendTo(r: PayRow) {
    const text = textOf(r);
    const result = await deliver(outFor(r, text), { title, text });
    if (result === "failed") {
      toastError("Couldn't copy the reminder");
      return;
    }
    // Closed without choosing anyone is no reminder: the log keeps nothing, and this person stays next
    log.mark(r.member.id, result);
    if (result === "copied") toast(`Reminder for ${greetName(r.member.name)} copied: paste it in your chat with them`);
  }

  async function sendGroup() {
    const r = await shareOut(device, { title, text: groupReminder(trip, nextDate ? date(nextDate) : null, how) });
    if (r === "copied") toast("Group message copied: paste it in your group");
    if (r === "failed") toastError("Couldn't copy the message");
  }

  if (!pay) return null;
  /** Numbers that are kept without saying which country they are from */
  const noCode = rows.filter((r) => recordOf(trip, r.member.id).phone && outFor(r, "").way !== "whatsapp").length;
  const wayTo = next ? outFor(next, "").way : "share";
  return (
    <>
      <Sheet open onClose={onClose} title={`Remind ${rows.length} people`}>
        <div>
          <p className="py-hint py-hint-top mb-2.5">Each person gets their own amount in a private message. Tap a name to read or change theirs.</p>
          <p className={count ? "py-lab" : "sr-only"} aria-live="polite">
            {count > 0 && `${count} of ${rows.length} reminded in the last 7 days`}
          </p>
          {long && <FindBox value={query} onChange={setQuery} className="py-in" />}
          {listed.length === 0 ? (
            <p className="py-hint">No one by that name still owes.</p>
          ) : (
            <ul className="pp-card overflow-hidden divide-y divide-line">
              {listed.map((r) => {
                const way = outFor(r, "").way;
                const mark = log.of(r.member.id);
                const sent = fresh(r) ? mark : undefined;
                return (
                  <li key={r.member.id} className="py-rem">
                    <button type="button" onClick={() => setEditing(r)} aria-label={`Read the reminder for ${r.member.name}, ${askLine(r, fmt, day)}`}>
                      <Face member={r.member} small />
                      <span className="min-w-0">
                        <b>{r.member.name}</b>
                        <small>{[twins.get(r.member.id), askLine(r, fmt, day)].filter(Boolean).join(", ")}</small>
                        {mark && <small className={sent ? "py-pos" : undefined}>{saidWhen(mark, now)}</small>}
                      </span>
                    </button>
                    <button type="button" data-sent={sent ? "" : undefined} onClick={() => void sendTo(r)} aria-label={`${way === "copy" ? "Copy the reminder for" : "Send the reminder to"} ${r.member.name}${sent ? " again" : ""}`} className="py-send">
                      {/* Orbit can't see whether it was sent, so it says only what it did */}
                      {sent ? HOW[sent.how] : way === "copy" ? "Copy" : "Send"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {noCode > 0 && <p className="py-hint">{`${noCode === 1 ? "1 number has" : `${noCode} numbers have`} no country code, so Orbit can't tell whose chat to open. Add it in Travellers, like +44.`}</p>}
          <PaperButton className="w-full mt-3" onClick={() => void sendGroup()}>
            {shares ? "Share a message for the group" : "Copy a message for the group"}
          </PaperButton>
          <p className="py-hint text-center">It names no one and no amount.</p>
          <Foot>
            {next ? (
              <PaperButton tone="navy" icon={SEND_ICON[wayTo]} className="w-full" onClick={() => void sendTo(next)}>
                <span className="min-w-0 truncate">{`${wayTo === "copy" ? "Copy for" : "Send to"} ${greetName(next.member.name)}`}</span>
              </PaperButton>
            ) : (
              <PaperButton tone="navy" className="w-full" onClick={onClose}>
                Done
              </PaperButton>
            )}
          </Foot>
        </div>
      </Sheet>
      {editing && <RemindOne row={editing} log={log} onClose={() => setEditing(null)} />}
    </>
  );
}
