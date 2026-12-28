"use client";

import { useState, type FormEvent } from "react";
import { copyText } from "@/lib/clipboard";
import { newId } from "@/lib/ids";
import { amountNote, currencyMeta, paiseToInput, parseRupees } from "@/lib/money";
import { NOTE_MAX, REF_MAX, setRecordGone, standing, withRecord } from "@/lib/pay/plan";
import { METHOD_LABEL, receiptText } from "@/lib/pay/remind";
import { recordOf } from "@/lib/people";
import { PAY_METHODS, type Member, type PayMethod, type PayRecord, type TripPay } from "@/lib/types";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Segmented } from "../../ui/Segmented";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { CHOICE, EYEBROW, RecordNote, firstName } from "../kit";
import { PersonPicker } from "../People";
import { outgoing, send, useDevice, useDialCountries } from "../share";
import { usePay } from "./usePay";

const SEND_LABEL = { whatsapp: "Send the receipt on WhatsApp", share: "Share the receipt", copy: "Copy the receipt" } as const;

/**
 * What came in from one traveller: how much, when, how it was paid, and a reference. Saved as a record; no money
 * moves. `edit` changes or deletes a payment already recorded. After saving, the receipt is ready to send.
 */
export function RecordSheet({ who: initial, choices, edit, refund, onClose }: { who: string; /** Who can be picked: leave out to record for `who` only */ choices?: Member[]; edit?: PayRecord; /** Opens as a refund */ refund?: boolean; onClose: () => void }) {
  const { trip, user, pay, currency, today, fmt, date, savePay } = usePay();
  const people = choices?.length ? choices : trip.members.filter((m) => m.id === initial);
  const [who, setWho] = useState(edit?.memberId ?? (people.some((m) => m.id === initial) ? initial : (people[0]?.id ?? "")));
  /** Money given back to the traveller, not money in (a cancellation, an overpayment) */
  const [back, setBack] = useState(!!edit?.refund || !!refund);
  const [amount, setAmount] = useState(edit ? paiseToInput(edit.refund || edit.amount) : "");
  const [when, setWhen] = useState(edit ? (edit.date ?? "") : today);
  const [method, setMethod] = useState<PayMethod>(edit?.method ?? (currency === "INR" ? "upi" : "bank"));
  const [ref, setRef] = useState(edit?.ref ?? "");
  const [note, setNote] = useState(edit?.note ?? "");
  const [done, setDone] = useState<{ record: PayRecord; after: TripPay } | null>(null);
  const device = useDevice();
  const countries = useDialCountries(trip);
  if (!pay) return null;

  const m = trip.members.find((x) => x.id === who);
  // Where they stand without the payment being edited, so "still due after this" is right
  const base = edit ? setRecordGone(pay, edit.id, true) : pay;
  const before = standing(base, who, today);
  const got = parseRupees(amount, currency) ?? 0;
  const amountRead = amountNote(amount, currency);
  const quick = back ? [...new Set([before.over, before.paid])].filter((v) => v > 0) : [...new Set([before.ask, before.owes])].filter((v) => v > 0);
  // Nobody is given back more than they paid
  const tooMuchBack = back && got > before.paid;
  // UPI is offered where it is used: rupee trips, and a payment already marked that way
  const methods = PAY_METHODS.filter((k) => k !== "upi" || currency === "INR" || edit?.method === "upi");

  function save(e: FormEvent) {
    e.preventDefault();
    if (!m || !got || tooMuchBack) return;
    const record: PayRecord = { id: edit?.id ?? newId(), memberId: who, amount: back ? 0 : got, ...(back ? { refund: got } : {}), date: when || null, method, ref, note, by: edit?.by ?? user.id, at: edit?.at ?? Date.now() };
    const next = withRecord(pay!, record);
    void savePay(next);
    if (edit) {
      // Undo puts the payment back as it was
      toast("Payment changed", { label: "Undo", run: () => void savePay(withRecord(next, edit)) });
      onClose();
    } else setDone({ record: next.records![record.id], after: next });
  }

  function remove() {
    if (!edit || !m) return;
    const next = setRecordGone(pay!, edit.id, true);
    void savePay(next);
    toast(edit.refund ? `Deleted the refund of ${fmt(edit.refund)} to ${firstName(m.name)}` : `Deleted ${fmt(edit.amount)} from ${firstName(m.name)}`, { label: "Undo", run: () => void savePay(setRecordGone(next, edit.id, false)) });
    onClose();
  }

  if (done && m) {
    const text = receiptText(trip, m.name, done.record, standing(done.after, who, today), fmt, today);
    const out = outgoing(recordOf(trip, who).phone, text, countries, device);
    const go = async (copy: boolean) => {
      const r = copy ? ((await copyText(text)) ? "copied" : "failed") : await send(out, { title: `${trip.name}: receipt`, text });
      if (r === "copied") toast("Receipt copied: paste it in your chat");
      if (r === "failed") toastError("Couldn't copy the receipt");
      else onClose();
    };
    return (
      <Sheet
        open
        onClose={onClose}
        title="Payment recorded"
        footer={
          <div className="space-y-2">
            <Button size="lg" full onClick={() => void go(false)}>
              <Icon name={out.way === "copy" ? "copy" : out.way === "whatsapp" ? "send" : "share"} className="w-4 h-4" strokeWidth={2.2} />
              {SEND_LABEL[out.way]}
            </Button>
            <div className={cn("grid gap-2", out.way === "copy" ? "grid-cols-1" : "grid-cols-2")}>
              {out.way !== "copy" && (
                <Button variant="secondary" size="lg" full onClick={() => void go(true)}>
                  Copy
                </Button>
              )}
              <Button variant="secondary" size="lg" full onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="flex items-center gap-2 t-body font-bold text-success">
            <Icon name="check" className="w-5 h-5 shrink-0" strokeWidth={2.6} />
            {done.record.refund ? `${fmt(done.record.refund)} given back to ${m.name}` : `${fmt(done.record.amount)} from ${m.name}`}
          </p>
          <p className={EYEBROW}>Receipt for {firstName(m.name)}</p>
          <p className="-mt-1.5 bg-card rounded-2xl border border-line p-3.5 t-label font-semibold text-ink whitespace-pre-wrap break-words">{text}</p>
          <p className="t-label text-muted">You send it from your own chat. Made a mistake? Open {firstName(m.name)}&apos;s payments to change or delete it.</p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={onClose}
      guard
      title={back ? (edit ? "Change a refund" : "Record a refund") : edit ? "Change a payment" : "Record a payment"}
      snapPoints={["half", "full"]}
      initialSnap="full"
      footer={
        <div className="space-y-2">
          <Button type="submit" form="pay-record" size="lg" full disabled={!got || !m || tooMuchBack}>
            {got && m ? (back ? `Save · ${fmt(got)} back to ${firstName(m.name)}` : `Save · ${fmt(got)} from ${firstName(m.name)}`) : "Enter the amount"}
          </Button>
          {edit && (
            <Button variant="dangerSoft" size="lg" full onClick={remove}>
              <Icon name="trash" className="w-4 h-4" strokeWidth={2.2} />
              {back ? "Delete this refund" : "Delete this payment"}
            </Button>
          )}
        </div>
      }
    >
      <form id="pay-record" onSubmit={save} className="space-y-3">
        {!edit && people.length > 1 ? (
          <>
            <p className={EYEBROW}>Received from</p>
            <div className="-mt-1">
              <PersonPicker people={people} value={who} onChange={setWho} label="Received from" phoneOf={(c) => recordOf(trip, c.id).phone} />
            </div>
          </>
        ) : (
          m && <p className="t-label font-semibold text-muted break-words">{`From ${m.name}`}</p>
        )}
        {/* Money in, or money given back: a refund is a record of its own, so the books show both */}
        <Segmented
          label="What this is"
          options={[
            { key: "in", label: "Payment received" },
            { key: "back", label: "Refund given" },
          ]}
          value={back ? "back" : "in"}
          onChange={(v) => setBack(v === "back")}
        />
        <label htmlFor="pay-amt" className={cn(EYEBROW, "block")}>
          {back ? "Amount given back" : "Amount received"}
        </label>
        <div className="-mt-1 flex items-center gap-2 bg-card rounded-2xl border-[1.5px] border-line focus-within:border-orbit-600 shadow-xs pl-4 pr-2 transition-colors">
          <span aria-hidden className="t-display text-muted">
            {currencyMeta(currency).symbol}
          </span>
          <input id="pay-amt" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" autoFocus={!edit} aria-describedby={amountRead ? "pay-amt-read" : undefined} className="flex-1 min-w-0 min-h-14 bg-transparent outline-none t-display text-ink placeholder:text-placeholder" />
        </div>
        {amountRead && (
          <p id="pay-amt-read" role="status" className="t-label font-semibold text-muted">
            {amountRead}
          </p>
        )}
        {quick.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {quick.map((v) => (
              <button key={v} type="button" onClick={() => setAmount(paiseToInput(v))} className="press min-h-12 px-3 rounded-xl bg-orbit-50 text-orbit-700 t-label font-extrabold">
                {back ? (v === before.over ? `What is over ${fmt(v)}` : `All they paid ${fmt(v)}`) : v === before.owes ? `Full balance ${fmt(v)}` : `Due now ${fmt(v)}`}
              </button>
            ))}
          </div>
        )}
        {m && back ? (
          <p className={cn("t-label", tooMuchBack ? "font-semibold text-danger" : "text-muted")} role={tooMuchBack ? "alert" : undefined}>
            {tooMuchBack
              ? `${firstName(m.name)} has paid ${fmt(before.paid)}: a refund can't be more than that.`
              : got
                ? `After this, ${firstName(m.name)} will have paid ${fmt(before.paid - got)}.`
                : before.paid
                  ? `${m.name} has paid ${fmt(before.paid)}.`
                  : `${m.name} has paid nothing yet.`}
          </p>
        ) : m && got > before.owes ? (
          // More than is owed is nearly always a slip (an extra zero): said plainly before it is saved
          <p className="t-label font-semibold text-gold-800" role="status">
            That is {fmt(got - before.owes)} more than {firstName(m.name)} {before.owes ? `still owes (${fmt(before.owes)})` : "owes"}. Check the amount; saved like this, it shows as overpaid.
          </p>
        ) : (
          <p className="t-label text-muted">{m ? (got ? (got >= before.owes ? `${firstName(m.name)} will show as paid in full.` : `${fmt(before.owes - got)} will still be due after this.`) : before.owes ? `${m.name} still owes ${fmt(before.owes)}.` : `${m.name} has paid in full.`) : ""}</p>
        )}

        <TextField id="pay-when" label="Date received" type="date" max={today} value={when} onChange={(e) => setWhen(e.target.value)} helper={when && when !== today ? date(when) : undefined} />

        <p id="pay-how-label" className={EYEBROW}>
          How it was paid
        </p>
        <div role="radiogroup" aria-labelledby="pay-how-label" className="-mt-1 flex flex-wrap gap-1.5">
          {methods.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={method === k} onClick={() => setMethod(k)} className={CHOICE(method === k)}>
              {METHOD_LABEL[k]}
            </button>
          ))}
        </div>

        <TextField id="pay-ref" label="Reference (optional)" maxLength={REF_MAX} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Transfer or receipt number" autoComplete="off" helper="Goes on the receipt." />
        <TextField id="pay-note" label="Note (optional)" maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For your own records" autoComplete="off" helper="Only you and your tour leaders see the note." />
        <RecordNote />
      </form>
    </Sheet>
  );
}
