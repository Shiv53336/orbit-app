"use client";

import { useState, type FormEvent } from "react";
import type { PayRow } from "@/lib/agency";
import { twinNotes } from "@/lib/groups/twins";
import { recordAmount, recordLine } from "@/lib/pay/lines";
import { WHY_MAX, ownOf, recordsOf, standing, withOwnPrice } from "@/lib/pay/plan";
import { amountText, bottomLine, isClient, leadingBottom, typedAmount, typedNote, typedZero } from "@/lib/pay/view";
import type { Member, PayRecord } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { firstName } from "../kit";
import { AmountInput, Due, Foot, StateChip, StepList } from "./parts";
import { Receipt } from "./Receipt";
import { RecordSheet } from "./RecordSheet";
import { RemindSheet } from "./RemindSheet";
import { usePay } from "./usePay";

/** "Cancelled" makes their price what the organiser keeps: the rest of what they paid shows as to give back (lib/pay/lines.ts) */
const REASONS = ["Child", "Single room", "Discount", "Cancelled"] as const;

/** A price of their own for one traveller, with a short reason, or back to the trip's price. */
function OwnPriceSheet({ member, onClose }: { member: Member; onClose: () => void }) {
  const { pay, currency, fmt, savePay } = usePay();
  const own = pay ? ownOf(pay, member.id) : null;
  const [price, setPrice] = useState(own ? amountText(own.price, currency) : "");
  const [why, setWhy] = useState(own?.why ?? "");
  const [error, setError] = useState<string | null>(null);
  if (!pay) return null;
  const p = typedZero(price) ? 0 : typedAmount(price, currency);
  const first = firstName(member.name);
  const read = typedNote(price, currency, `${first} goes free: nothing to pay.`);

  /** Undo: the price they had before, or the trip's */
  const back = () => savePay((now) => withOwnPrice(now, member.id, own));

  function save(e: FormEvent) {
    e.preventDefault();
    if (p == null) {
      setError(read ?? "Enter their price, or 0 for a free place.");
      document.getElementById("own-price")?.focus();
      return;
    }
    savePay((now) => withOwnPrice(now, member.id, { price: p, why }));
    toast(`${first} pays ${p ? fmt(p) : "nothing"}`, { label: "Undo", run: back });
    onClose();
  }

  function clear() {
    savePay((now) => withOwnPrice(now, member.id, null));
    toast(`${first} is back on the trip's price`, { label: "Undo", run: back });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} guard title={`${first}'s price`}>
      <form id="pay-own" onSubmit={save} noValidate>
        <AmountInput
          id="own-price"
          label={`Price for ${member.name}`}
          value={price}
          currency={currency}
          placeholder={amountText(pay.price, currency)}
          invalid={!!error}
          describedBy="own-price-note"
          onChange={(v) => {
            setPrice(v);
            setError(null);
          }}
        />
        <p id="own-price-note" className={cn("text-center", error ? "py-err" : "py-hint")} role={error ? "alert" : undefined}>
          {error ?? read ?? `The trip's price is ${fmt(pay.price)}. Type 0 for a free place.`}
        </p>
        <p id="own-why-label" className="py-lab mt-2">
          <span>Why</span>
          <small>optional</small>
        </p>
        <div role="group" aria-labelledby="own-why-label" className="py-pick mb-2.5">
          {REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={why === r} onClick={() => setWhy(why === r ? "" : r)}>
              {r}
            </button>
          ))}
        </div>
        <label htmlFor="own-why" className="sr-only">
          Or in your own words
        </label>
        <input id="own-why" className="py-wf" maxLength={WHY_MAX} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Or in your own words" autoComplete="off" aria-describedby="own-why-note" />
        <p id="own-why-note" className="py-hint" role="status">
          {/^cancel/i.test(why) ? "For someone who cancelled, the price is what you keep of their payment: 0 for a full refund. Whatever they paid above it shows as to give back. Add the refund when you return it." : "The traveller sees this beside their price."}
        </p>
        <Foot>
          <PaperButton type="submit" tone="navy" className="w-full">
            {p ? `Save ${fmt(p)}` : p === 0 ? "Save, nothing to pay" : "Save"}
          </PaperButton>
          {own && (
            <PaperButton tone="text" className="w-full" onClick={clear}>
              {`Use the trip's price, ${fmt(pay.price)}`}
            </PaperButton>
          )}
        </Foot>
      </form>
    </Sheet>
  );
}

type Open = "add" | "refund" | "remind" | "price" | "receipt" | { edit: PayRecord };

/**
 * One traveller's money as the people who run the trip see it: what is left, their price, the plan's steps, each
 * payment recorded (tap one to change or delete it, or to print its receipt), and the two things to do.
 */
function Account({ memberId, sheet }: { memberId: string; /** In the sheet over the list; else on the traveller's own page */ sheet?: boolean }) {
  const { trip, pay, today, fmt, day } = usePay();
  const [open, setOpen] = useState<Open | null>(null);
  const member = trip.members.find((m) => m.id === memberId);
  if (!pay || !member) return null;
  const s = standing(pay, memberId, today);
  const row: PayRow = { member, ...s };
  const records = recordsOf(pay, memberId);
  const main = sheet ? "gold" : "navy";
  const close = () => setOpen(null);
  const receipt = s.paid > 0 || records.length > 0;
  // They paid, and lead the trip now: no price, no steps and no reminders, only what came in and giving it back
  const client = isClient(trip, memberId);

  return (
    <>
      <Due bottom={client ? bottomLine(s, fmt, day) : leadingBottom(trip, member, s.paid)} fmt={fmt} />
      {client && (
        <ul className="py-lt mt-1.5">
          <li>
            <span className="py-what">
              {s.own ? "Their own price" : "Trip price"}
              {s.why && <small>{s.why}</small>}
            </span>
            <b>{fmt(s.price)}</b>
            <button type="button" className="py-link" onClick={() => setOpen("price")} aria-label={`Change the price for ${member.name}`}>
              Change
            </button>
          </li>
        </ul>
      )}
      {client && s.steps.length > 1 && (
        <section aria-label="Steps" className="border-t border-line">
          <StepList steps={s.steps} fmt={fmt} date={day} />
        </section>
      )}
      <section aria-label={records.some((r) => r.refund) ? "Payments and refunds" : "Payments received"} className={client ? "border-t border-line" : "mt-1.5"}>
        {records.length === 0 ? (
          <p className="py-none">{s.paid ? `${fmt(s.paid)} recorded earlier` : "Nothing paid yet"}</p>
        ) : (
          <ul className="py-lt">
            {records.map((r) => (
              <li key={r.id}>
                <button type="button" className="py-ln-btn" onClick={() => setOpen({ edit: r })} aria-label={`${r.refund ? "Refund" : "Payment"} of ${fmt(r.refund || r.amount)}, ${recordLine(r, day)}. Change it or see its receipt`}>
                  <span className="py-what">
                    {recordLine(r, day)}
                    {r.note && <small>{r.note}</small>}
                  </span>
                  <b>{recordAmount(r, fmt)}</b>
                  <Icon name="chevronRight" className="py-go w-[18px] h-[18px]" strokeWidth={2} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="pp-acts py-acts mt-3.5">
        {!client ? (
          <>
            {s.paid > 0 && (
              <PaperButton tone={main} onClick={() => setOpen("refund")}>
                Add refund
              </PaperButton>
            )}
            <PaperButton onClick={() => setOpen("receipt")}>See receipt</PaperButton>
          </>
        ) : s.over > 0 ? (
          <>
            <PaperButton tone={main} onClick={() => setOpen("refund")}>
              Add refund
            </PaperButton>
            <PaperButton onClick={() => setOpen("receipt")}>See receipt</PaperButton>
          </>
        ) : s.owes > 0 ? (
          <>
            <PaperButton tone={main} icon="plus" onClick={() => setOpen("add")}>
              Add payment
            </PaperButton>
            <PaperButton icon="chat" onClick={() => setOpen("remind")}>
              Remind
            </PaperButton>
          </>
        ) : (
          <>
            {receipt && (
              <PaperButton tone={main} onClick={() => setOpen("receipt")}>
                See receipt
              </PaperButton>
            )}
            <PaperButton icon="plus" onClick={() => setOpen("add")}>
              Add payment
            </PaperButton>
          </>
        )}
      </div>
      {client && (receipt || s.over > 0) && (
        <div className="py-links mt-1">
          {s.owes > 0 && (
            <button type="button" className="py-link" onClick={() => setOpen("receipt")}>
              See receipt
            </button>
          )}
          {s.over > 0 && (
            <button type="button" className="py-link" onClick={() => setOpen("add")}>
              Add payment
            </button>
          )}
          {s.paid > 0 && s.over === 0 && (
            <button type="button" className="py-link" onClick={() => setOpen("refund")}>
              Add a refund
            </button>
          )}
        </div>
      )}

      {open === "add" && <RecordSheet who={memberId} onClose={close} />}
      {open === "refund" && <RecordSheet who={memberId} refund onClose={close} />}
      {open === "remind" && <RemindSheet rows={[row]} onClose={close} />}
      {open === "price" && <OwnPriceSheet member={member} onClose={close} />}
      {open === "receipt" && <Receipt member={member} pay={pay} onClose={close} />}
      {open && typeof open === "object" && <RecordSheet who={memberId} edit={open.edit} onClose={close} />}
    </>
  );
}

/** The same on the traveller's own page, inside its white card. */
export function PersonPay({ memberId, className }: { memberId: string; className?: string }) {
  const { trip, pay, today } = usePay();
  if (!pay || !trip.members.some((m) => m.id === memberId)) return null;
  return (
    <div className={className}>
      <div className="pp-hd mb-2">
        <h2>Payment</h2>
        <StateChip standing={standing(pay, memberId, today)} />
      </div>
      <Account memberId={memberId} />
    </div>
  );
}

/** A sheet over the payments list. */
export function PersonPaySheet({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { trip } = usePay();
  const member = trip.members.find((m) => m.id === memberId);
  if (!member) return null;
  const twin = twinNotes(trip).get(member.id);
  return (
    <Sheet open onClose={onClose} title={member.name}>
      <div>
        {twin && <p className="py-hint py-hint-top mb-2.5">{twin[0].toUpperCase() + twin.slice(1)}</p>}
        <Account memberId={memberId} sheet />
      </div>
    </Sheet>
  );
}
