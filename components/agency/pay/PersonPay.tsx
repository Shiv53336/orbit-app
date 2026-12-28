"use client";

import { useState, type FormEvent } from "react";
import type { PayRow } from "@/lib/agency";
import { amountNote, paiseToInput, parseRupees } from "@/lib/money";
import { recordAmount, askLine, laterLine, recordLine } from "@/lib/pay/lines";
import { WHY_MAX, ownOf, recordsOf, standing, withOwnPrice } from "@/lib/pay/plan";
import { receiptText } from "@/lib/pay/remind";
import { recordOf } from "@/lib/people";
import type { Member, PayRecord } from "@/lib/types";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { CHOICE, Chip, EYEBROW, GOLD_BAR, Progress, firstName } from "../kit";
import { outgoing, send, useDevice, useDialCountries } from "../share";
import { StepList, TEXT_BTN, standingChip } from "./parts";
import { RecordSheet } from "./RecordSheet";
import { RemindSheet } from "./RemindSheet";
import { usePay } from "./usePay";

/** "Cancelled" makes their price what the organiser keeps: the rest of what they paid shows as to give back (lib/pay/lines.ts) */
const REASONS = ["Child", "Single room", "Discount", "Cancelled"] as const;

/** A price of their own for one traveller, with a short reason, or back to the trip's price. */
function OwnPriceSheet({ member, onClose }: { member: Member; onClose: () => void }) {
  const { pay, currency, fmt, savePay } = usePay();
  const own = pay ? ownOf(pay, member.id) : null;
  const [price, setPrice] = useState(own ? paiseToInput(own.price) : "");
  const [why, setWhy] = useState(own?.why ?? "");
  if (!pay) return null;
  const free = /^0+([.,]0+)?$/.test(price.trim());
  const p = free ? 0 : parseRupees(price, currency);
  const first = firstName(member.name);

  function save(e: FormEvent) {
    e.preventDefault();
    if (p == null) return;
    const before = pay!;
    void savePay(withOwnPrice(before, member.id, { price: p, why }));
    toast(`${first} pays ${p ? fmt(p) : "nothing"}`, { label: "Undo", run: () => void savePay(withOwnPrice(before, member.id, own)) });
    onClose();
  }

  function clear() {
    const before = pay!;
    void savePay(withOwnPrice(before, member.id, null));
    toast(`${first} is back on the trip's price`, { label: "Undo", run: () => void savePay(withOwnPrice(before, member.id, own)) });
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      guard
      title={`${first}'s price`}
      footer={
        <div className="space-y-2">
          <Button type="submit" form="pay-own" size="lg" full disabled={p == null}>
            {p == null ? "Enter the price" : p === 0 ? "Save · nothing to pay" : `Save · ${fmt(p)}`}
          </Button>
          {own && (
            <Button variant="secondary" size="lg" full onClick={clear}>
              {`Use the trip's price, ${fmt(pay.price)}`}
            </Button>
          )}
        </div>
      }
    >
      <form id="pay-own" onSubmit={save} className="space-y-3">
        <p className="t-label font-semibold text-muted break-words">{`The trip's price is ${fmt(pay.price)}. Give ${member.name} a different one: a child, a single room, a discount.`}</p>
        <TextField id="own-price" label="Their price" required inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={paiseToInput(pay.price)} autoFocus helper={amountNote(price, currency) ?? "Type 0 for a free place."} />
        <p id="own-why-label" className={EYEBROW}>
          Why (optional)
        </p>
        <div role="group" aria-labelledby="own-why-label" className="-mt-1 flex flex-wrap gap-1.5">
          {REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={why === r} onClick={() => setWhy(why === r ? "" : r)} className={CHOICE(why === r)}>
              {r}
            </button>
          ))}
        </div>
        {/^cancel/i.test(why) && (
          <p className="t-label font-semibold text-ink/80" role="status">
            For someone who cancelled, the price is what you keep of their payment: 0 for a full refund. Whatever they paid above it shows as to give back; record the refund when you return it.
          </p>
        )}
        <TextField id="own-why" label="Or in your own words" maxLength={WHY_MAX} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Early booking" autoComplete="off" helper="The traveller sees this beside their price." />
      </form>
    </Sheet>
  );
}

/**
 * One traveller's money as the people who run the trip see it: what is due now, their price, the plan's steps,
 * each payment recorded (tap one to change or delete it), and the two things to do: remind, and record.
 */
export function PersonPay({ memberId, className }: { memberId: string; className?: string }) {
  const { trip, pay, today, fmt, date } = usePay();
  const [recording, setRecording] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [editing, setEditing] = useState<PayRecord | null>(null);
  const [reminding, setReminding] = useState(false);
  const [pricing, setPricing] = useState(false);
  const device = useDevice();
  const countries = useDialCountries(trip);
  const member = trip.members.find((m) => m.id === memberId);
  if (!pay || !member) return null;
  const s = standing(pay, memberId, today);
  const row: PayRow = { member, ...s };
  const records = recordsOf(pay, memberId);
  const chip = standingChip(s);
  const later = laterLine(s, fmt, date);

  async function sendReceipt(r: PayRecord) {
    const text = receiptText(trip, member!.name, r, s, fmt, today);
    const result = await send(outgoing(recordOf(trip, memberId).phone, text, countries, device), { title: `${trip.name}: receipt`, text });
    if (result === "copied") toast("Receipt copied: paste it in your chat");
    if (result === "failed") toastError("Couldn't copy the receipt");
  }

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="t-title font-bold text-ink">Payment</h2>
        <Chip tone={chip.tone}>{chip.text}</Chip>
      </div>
      <div>
        <p className="t-headline font-bold text-ink tabular-nums">{askLine(s, fmt, date)}</p>
        <p className="t-label text-muted tabular-nums">
          {fmt(s.paid)} of {fmt(s.price)} paid{later ? `. ${later}` : ""}
        </p>
      </div>
      <Progress value={s.paid} total={s.price} fill={GOLD_BAR} height="h-2" label={`${fmt(s.paid)} of ${fmt(s.price)} paid`} />

      <div className="flex items-center justify-between gap-2 border-t border-line pt-1.5">
        <p className="min-w-0 t-label text-muted break-words">
          <span className="font-semibold text-ink tabular-nums">{s.own ? `Their own price: ${fmt(s.price)}` : `Trip price: ${fmt(s.price)}`}</span>
          {s.why ? `, ${s.why}` : ""}
        </p>
        <button type="button" onClick={() => setPricing(true)} aria-label={`Change the price for ${member.name}`} className={cn(TEXT_BTN, "-mr-2 shrink-0")}>
          Change
        </button>
      </div>

      {s.steps.length > 1 && (
        <div className="border-t border-line">
          <StepList steps={s.steps} fmt={fmt} date={date} />
        </div>
      )}

      <div className="border-t border-line pt-2.5">
        <h3 className={EYEBROW}>{records.some((r) => r.refund) ? "Payments and refunds" : "Payments received"}</h3>
        {records.length === 0 ? (
          <p className="t-label text-muted mt-1">None recorded yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {records.map((r) => (
              <li key={r.id} className="flex items-center gap-1">
                <button type="button" onClick={() => setEditing(r)} aria-label={`Change the ${r.refund ? "refund" : "payment"} of ${fmt(r.refund || r.amount)}${r.date ? ` on ${date(r.date)}` : ""}`} className="press flex-1 min-w-0 min-h-12 py-2 text-left">
                  <span className="block t-body font-semibold text-ink tabular-nums">{recordAmount(r, fmt)}</span>
                  <span className="block t-label text-muted break-words">{recordLine(r, date)}</span>
                  {r.note && <span className="block t-label text-muted italic break-words">{r.note}</span>}
                </button>
                <button type="button" onClick={() => void sendReceipt(r)} aria-label={`Send the receipt for ${fmt(r.refund || r.amount)}`} className={cn(TEXT_BTN, "-mr-2 shrink-0")}>
                  Receipt
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={cn("grid gap-2.5", s.owes > 0 ? "grid-cols-2" : "grid-cols-1")}>
        {s.owes > 0 && (
          <Button variant="secondary" size="md" full onClick={() => setReminding(true)}>
            Send reminder
          </Button>
        )}
        <Button variant="secondary" size="md" full onClick={() => setRecording(true)}>
          Record payment
        </Button>
      </div>
      {/* Money to give back (an overpayment, a cancellation): one tap to write the refund down */}
      {s.paid > 0 && (
        <Button variant={s.over > 0 ? "primary" : "ghost"} size="md" full onClick={() => setRefunding(true)}>
          {s.over > 0 ? `Record refund · ${fmt(s.over)} to give back` : "Record a refund"}
        </Button>
      )}

      {recording && <RecordSheet who={memberId} onClose={() => setRecording(false)} />}
      {refunding && <RecordSheet who={memberId} refund onClose={() => setRefunding(false)} />}
      {editing && <RecordSheet who={memberId} edit={editing} onClose={() => setEditing(null)} />}
      {reminding && <RemindSheet rows={[row]} onClose={() => setReminding(false)} />}
      {pricing && <OwnPriceSheet member={member} onClose={() => setPricing(false)} />}
    </div>
  );
}

/** The same, as a sheet over the payments list. */
export function PersonPaySheet({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { trip } = usePay();
  const member = trip.members.find((m) => m.id === memberId);
  if (!member) return null;
  return (
    <Sheet open onClose={onClose} title={member.name} snapPoints={["half", "full"]} initialSnap="full">
      <PersonPay memberId={memberId} />
    </Sheet>
  );
}
