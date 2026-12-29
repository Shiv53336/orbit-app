"use client";

import { useState, type FormEvent } from "react";
import { newId } from "@/lib/ids";
import { shortNames, twinNotes } from "@/lib/groups/twins";
import { findsPerson } from "@/lib/names";
import { NOTE_MAX, REF_MAX, setRecordGone, standing, withRecord } from "@/lib/pay/plan";
import { METHOD_LABEL } from "@/lib/pay/remind";
import { METHOD_SHORT, amountText, isClient, roleNow, typedAmount, typedNote } from "@/lib/pay/view";
import { recordOf } from "@/lib/people";
import { PAY_METHODS, type Member, type PayMethod, type PayRecord, type TripPay } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { firstName } from "../kit";
import { MethodPic } from "./MethodPic";
import { AmountInput, Face, Field, FindBox, Foot } from "./parts";
import { Receipt } from "./Receipt";
import { usePay } from "./usePay";

/** Up to this many people are side by side as faces; more are a list to search */
const FACES = 5;

/**
 * What came in from one traveller: how much, who, how it was paid, and if wanted the date, a reference and a note.
 * Saved as a record; no money moves. `edit` changes or deletes a payment already recorded. After saving, the
 * receipt is printed and ready to send, and closing it offers Undo.
 */
export function RecordSheet({ who: initial, choices, edit, refund, onClose }: { who: string; /** Who can be picked: leave out to record for `who` only */ choices?: Member[]; edit?: PayRecord; /** Opens as a refund */ refund?: boolean; onClose: () => void }) {
  const { trip, user, pay, currency, today, fmt, day, savePay } = usePay();
  const people = choices?.length ? choices : trip.members.filter((m) => m.id === initial);
  /** Which of two people with the same name, so money is not written down for the other one */
  const twins = twinNotes(trip);
  const short = shortNames(people, twins);
  const [who, setWho] = useState(edit?.memberId ?? (people.some((m) => m.id === initial) ? initial : (people[0]?.id ?? "")));
  /** Money given back to the traveller, not money in (a cancellation, an overpayment) */
  const [back, setBack] = useState(!!edit?.refund || !!refund);
  // null: nothing typed yet, so the box follows what the person picked owes (or gets back)
  const [typed, setTyped] = useState<string | null>(edit ? amountText(edit.refund || edit.amount, currency) : null);
  const [when, setWhen] = useState(edit ? (edit.date ?? "") : today);
  const [method, setMethod] = useState<PayMethod>(edit?.method ?? (currency === "INR" ? "upi" : "bank"));
  const [ref, setRef] = useState(edit?.ref ?? "");
  const [note, setNote] = useState(edit?.note ?? "");
  const [more, setMore] = useState(!!edit);
  const [picking, setPicking] = useState(false);
  const [paper, setPaper] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ record: PayRecord; after: TripPay } | null>(null);
  if (!pay) return null;

  const m = trip.members.find((x) => x.id === who);
  // Where they stand without the payment being edited, so "still due after this" is right
  const base = edit ? setRecordGone(pay, edit.id, true) : pay;
  const before = standing(base, who, today);
  const owed = back ? (isClient(trip, who) ? before.over : before.paid) : before.ask || before.owes;
  const amount = typed ?? (owed ? amountText(owed, currency) : "");
  // As it will be kept: half a yen typed is a whole one, whichever way the form is sent
  const got = typedAmount(amount, currency) ?? 0;
  const amountRead = typed != null ? typedNote(amount, currency) : null;
  /** Someone who leads the trip now owes nothing: what they paid before can be corrected or given back */
  const client = isClient(trip, who);
  const quick = (back ? [...new Set([client ? before.over : 0, before.paid])] : client ? [...new Set([before.ask, before.owes])] : []).filter((v) => v > 0 && v !== got);
  // Nobody is given back more than they paid
  const tooMuchBack = back && got > before.paid;
  // UPI is offered where it is used: rupee trips, and a payment already marked that way
  const methods = [...PAY_METHODS].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).filter((k) => k !== "upi" || currency === "INR" || edit?.method === "upi");
  const first = m ? firstName(m.name) : "";

  function save(e: FormEvent) {
    e.preventDefault();
    if (!m) return;
    if (!got) {
      setError(amountRead ?? "Enter the amount.");
      document.getElementById("pay-amt")?.focus();
      return;
    }
    if (tooMuchBack) return;
    const record: PayRecord = { id: edit?.id ?? newId(), memberId: who, amount: back ? 0 : got, ...(back ? { refund: got } : {}), date: when || null, method, ref, note, by: edit?.by ?? user.id, at: edit?.at ?? Date.now() };
    const next = savePay((now) => withRecord(now, record));
    if (edit) {
      // Undo puts the payment back as it was
      toast(back ? "Refund changed" : "Payment changed", { label: "Undo", run: () => savePay((now) => withRecord(now, edit)) });
      onClose();
    } else setDone({ record: next.records![record.id], after: next });
  }

  function remove() {
    if (!edit || !m) return;
    savePay((now) => setRecordGone(now, edit.id, true));
    toast(edit.refund ? `Deleted the refund of ${fmt(edit.refund)} to ${first}` : `Deleted ${fmt(edit.amount)} from ${first}`, { label: "Undo", run: () => savePay((now) => setRecordGone(now, edit.id, false)) });
    onClose();
  }

  if (done && m) {
    // The trip's own copy once the payment is in it, so a payment added on another phone meanwhile is on the paper too
    const now = pay.records?.[done.record.id] ? pay : done.after;
    return (
      <Receipt
        member={m}
        pay={now}
        recordId={done.record.id}
        onClose={(sent) => {
          onClose();
          if (sent) return;
          const { amount: came, refund: went } = done.record;
          toast(went ? `Refund of ${fmt(went)} to ${first} added` : `${fmt(came)} from ${first} added`, { label: "Undo", run: () => savePay((p) => setRecordGone(p, done.record.id, true)) });
        }}
      />
    );
  }

  /** What saving this would mean, in one line under the amount */
  let means = "";
  if (m && back) {
    means = got ? `${first} will have paid ${fmt(before.paid - got)} after this.` : before.paid ? `${first} has paid ${fmt(before.paid)}.` : `${first} has paid nothing yet.`;
  } else if (m && !client) {
    means = `${first} ${roleNow(trip, m)}, so nothing more is due.`;
  } else if (m) {
    means = !got ? (before.owes ? `${first} still owes ${fmt(before.owes)}.` : `${first} has paid in full.`) : got >= before.owes ? `${first} will show as paid in full.` : `${fmt(before.owes - got)} will still be left.`;
  }
  const extra = [when === today ? "Today" : when ? day(when) : "No date", ref.trim(), note.trim()].filter(Boolean).join(", ");

  return (
    <>
      <Sheet open onClose={onClose} guard title={back ? (edit ? "Change a refund" : "Add refund") : edit ? "Change a payment" : "Add payment"}>
        <form id="pay-record" onSubmit={save} noValidate>
          <AmountInput
            id="pay-amt"
            label={back ? "Amount given back" : "Amount received"}
            value={amount}
            currency={currency}
            invalid={!!error || tooMuchBack}
            describedBy="pay-amt-read"
            onChange={(v) => {
              setTyped(v);
              setError(null);
            }}
          />
          <div id="pay-amt-read" className="py-read" role="status">
            {error ? (
              <span className="py-err">{error}</span>
            ) : tooMuchBack ? (
              <span className="py-err">{`${first} has paid ${fmt(before.paid)}: a refund can't be more than that.`}</span>
            ) : !back && m && client && got > before.owes ? (
              // More than is owed is nearly always a slip (an extra zero): said plainly before it is saved
              <span className="py-err">{`That is ${fmt(got - before.owes)} more than ${first} ${before.owes ? `still owes (${fmt(before.owes)})` : "owes"}. Check the amount: saved like this, it shows as overpaid.`}</span>
            ) : (
              <span>{[amountRead, means].filter(Boolean).join(". ")}</span>
            )}
            {quick.map((v) => (
              <button key={v} type="button" className="py-link" onClick={() => setTyped(amountText(v, currency))}>
                {back ? (v === before.over ? `What is over, ${fmt(v)}` : `All they paid, ${fmt(v)}`) : v === before.owes ? `All of it, ${fmt(v)}` : `Due now, ${fmt(v)}`}
              </button>
            ))}
          </div>

          <p className="py-lab" id="pay-who-label">
            <span>{back ? "Given back to" : "Paid by"}</span>
          </p>
          {edit || people.length < 2 ? (
            m && (
              <p className="flex items-center gap-3 t-body font-semibold text-ink">
                <Face member={m} small />
                <span className="min-w-0 break-words">{[m.name, twins.get(m.id)].filter(Boolean).join(", ")}</span>
              </p>
            )
          ) : people.length <= FACES ? (
            <div role="radiogroup" aria-labelledby="pay-who-label" className="py-faces" data-n={people.length}>
              {people.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={p.id === who} aria-label={[p.name, twins.get(p.id)].filter(Boolean).join(", ")} onClick={() => setWho(p.id)}>
                  <Face member={p} small />
                  <span>{short.get(p.id)}</span>
                </button>
              ))}
            </div>
          ) : (
            <button type="button" className="py-wf py-who" aria-labelledby="pay-who-label pay-who-name" onClick={() => setPicking(true)}>
              {m && <Face member={m} small />}
              <span id="pay-who-name">{m && [m.name, twins.get(m.id)].filter(Boolean).join(", ")}</span>
              <Icon name="chevronDown" className="w-[18px] h-[18px] shrink-0 text-muted" strokeWidth={2.2} />
            </button>
          )}

          <p className="py-lab" id="pay-how-label">
            <span>How</span>
          </p>
          <div role="radiogroup" aria-labelledby="pay-how-label" className="py-hows">
            {methods.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={method === k} aria-label={METHOD_LABEL[k]} onClick={() => setMethod(k)}>
                <MethodPic kind={k} currency={currency} />
                {METHOD_SHORT[k]}
              </button>
            ))}
          </div>

          {!more ? (
            <button type="button" className="py-o mt-2" aria-expanded={false} onClick={() => setMore(true)}>
              <span>
                {extra}
                <small>Change the date, or add a reference or note</small>
              </span>
              <Icon name="chevronDown" className="w-[18px] h-[18px] shrink-0 text-muted" strokeWidth={2.2} />
            </button>
          ) : (
            <>
              <Field id="pay-when" label={back ? "Date given back" : "Date received"} type="date" max={today} value={when} onChange={(e) => setWhen(e.target.value)} />
              <Field id="pay-ref" label="Reference" note="optional" maxLength={REF_MAX} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Transfer or receipt number" autoComplete="off" helper="Goes on the receipt." />
              <Field id="pay-note" label="Note" note="optional" maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For your own records" autoComplete="off" helper="Only you and your tour leaders see the note." />
              {/* Money in, or money given back: a refund is a record of its own, so the books show both */}
              <div className="flex flex-col items-start mt-1">
                {edit && (
                  <button type="button" className="py-link" onClick={() => setPaper(true)}>
                    See its receipt
                  </button>
                )}
                {(before.paid > 0 || back) && (
                  <button type="button" className="py-link" onClick={() => setBack((v) => !v)}>
                    {back ? "This was money received, not given back" : "This was money given back, not received"}
                  </button>
                )}
              </div>
            </>
          )}

          <Foot>
            <PaperButton type="submit" tone="navy" className="w-full" disabled={tooMuchBack}>
              {edit ? (got ? `Save ${fmt(got)}` : "Save") : back ? (got ? `Add refund of ${fmt(got)}` : "Add refund") : got ? `Add ${fmt(got)}` : "Add payment"}
            </PaperButton>
            {edit && (
              <PaperButton tone="text" icon="trash" className="w-full py-neg" onClick={remove}>
                {edit.refund ? "Delete this refund" : "Delete this payment"}
              </PaperButton>
            )}
          </Foot>
        </form>
      </Sheet>
      {paper && edit && m && <Receipt member={m} pay={pay} recordId={edit.id} onClose={() => setPaper(false)} />}
      {picking && (
        <WhoSheet
          title={back ? "Who got it back?" : "Who paid?"}
          people={people}
          value={who}
          line={(id) => {
            const s = standing(pay, id, today);
            return [twins.get(id), s.owes ? `${fmt(s.owes)} to pay` : s.paid || s.price ? `${fmt(s.paid)} paid` : "Nothing to pay"].filter(Boolean).join(", ");
          }}
          phone={(id) => recordOf(trip, id).phone}
          onPick={(id) => {
            setWho(id);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

const ORDER: PayMethod[] = ["upi", "cash", "bank", "card", "other"];

/** Everyone who can be picked, with what they still owe. A trip of 150 is searched by name or number. */
function WhoSheet({ title, people, value, line, phone, onPick, onClose }: { title: string; people: Member[]; value: string; line: (id: string) => string; phone: (id: string) => string; onPick: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const found = people.filter((m) => findsPerson(query.trim(), m.name, phone(m.id)));
  return (
    <Sheet open onClose={onClose} title={title} snapPoints={["half", "full"]} initialSnap="full" headerExtra={people.length > 8 && <FindBox value={query} onChange={setQuery} className="py-in" />}>
      {found.length === 0 ? (
        <p className="py-hint">No one by that name on this list.</p>
      ) : (
        <div className="pp-card overflow-hidden divide-y divide-line">
          {found.map((m) => (
            <button key={m.id} type="button" className="py-ex" aria-pressed={m.id === value} onClick={() => onPick(m.id)}>
              <Face member={m} />
              <span>
                <b>{m.name}</b>
                <small>{line(m.id)}</small>
              </span>
              {m.id === value && <Icon name="check" className="w-5 h-5 shrink-0 text-success" strokeWidth={2.6} />}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
