"use client";

import { useState, type FormEvent } from "react";
import { addDays, parseISODate, toISODate } from "@/lib/dates";
import { currencyForLocale, currencyMeta, formatMoney } from "@/lib/money";
import { MAX_PARTS, hasPayments, planParts, planProblem, stepLabels } from "@/lib/pay/plan";
import { amountText, payDay, typedAmount, typedNote } from "@/lib/pay/view";
import { CURRENCIES, type CurrencyCode, type PayPart } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { AmountInput, Field, Foot, NeverHolds } from "./parts";
import { usePay } from "./usePay";

interface Row {
  amount: string;
  due: string;
}

/** The dates most agencies ask for, as days before the trip starts */
const BEFORE = [
  [14, "2 weeks before"],
  [7, "1 week before"],
  [0, "The first day"],
] as const;

/**
 * What each traveller pays and when: the price, and either one date for all of it or a plan in steps
 * (a booking amount, or up to three instalments, before the balance). Leaving the plan out keeps
 * payments exactly as they were: one price, one date.
 */
export function PriceSheet({ onClose }: { onClose: () => void }) {
  const { trip, pay, today, savePay } = usePay();
  const saved = pay ? planParts(pay) : [];
  const [price, setPrice] = useState(pay ? amountText(pay.price, pay.currency) : "");
  const [currency, setCurrency] = useState<CurrencyCode>(pay?.currency ?? currencyForLocale(typeof navigator === "undefined" ? undefined : navigator.language));
  const [due, setDue] = useState(pay?.due ?? "");
  const [steps, setSteps] = useState(saved.length > 0);
  const [rows, setRows] = useState<Row[]>(saved.length ? saved.map((p) => ({ amount: amountText(p.amount, pay!.currency), due: p.due ?? "" })) : [{ amount: "", due: "" }]);
  const quick = BEFORE.map(([days, label]) => ({ label, iso: trip.startDate ? toISODate(addDays(parseISODate(trip.startDate), -days)) : "" }))
    // A day that has already gone would make everyone overdue at once
    .filter((q) => q.iso && (q.iso >= today || q.iso === pay?.due));
  /** The date field shows once it is asked for, or when the date is not one of the usual ones */
  const [own, setOwn] = useState(!!due && !quick.some((q) => q.iso === due));
  const [error, setError] = useState<string | null>(null);

  const p = typedAmount(price, currency);
  const locked = hasPayments(pay);
  const parts: PayPart[] = steps ? rows.map((r) => ({ amount: typedAmount(r.amount, currency) ?? 0, due: r.due || null })) : [];
  const live = parts.filter((x) => x.amount > 0);
  const labels = stepLabels(steps ? rows.length : 0);
  const problem = p ? planProblem(p, parts, due || null) : null;
  const rest = p ? p - live.reduce((n, x) => n + x.amount, 0) : null;
  const patch = (i: number, next: Partial<Row>) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...next } : r)));
  const note = typedNote(price, currency, "Enter a price above 0. For someone who goes free, change the price on their own payments.");
  /** What is wrong with a step's amount, or null. A step with a date and no amount is asked about when it is saved, not while it is being filled in. */
  const wrong = (r: Row): string | null => (r.amount.trim() && typedAmount(r.amount, currency) == null ? typedNote(r.amount, currency) : null);
  const [asked, setAsked] = useState(false);

  function save(e: FormEvent) {
    e.preventDefault();
    if (!p) {
      setError(note ?? "Enter the price for one person.");
      document.getElementById("pay-price")?.focus();
      return;
    }
    // A step that can't be read is never left out in silence: the plan would ask for something else than was meant
    const bad = steps ? rows.findIndex((r) => wrong(r) || (r.due && !r.amount.trim())) : -1;
    if (bad >= 0) {
      setAsked(true);
      document.getElementById(`pay-part-${bad}`)?.focus();
      return;
    }
    if (problem) return;
    savePay((now) => ({ ...now, price: p, currency, due: due || null, parts: live }));
    const was = pay;
    // Undo writes every field that changed, so nothing of the new plan stays behind
    toast(`${formatMoney(p, currency)} for each person`, was ? { label: "Undo", run: () => savePay((now) => ({ ...now, price: was.price, currency: was.currency, due: was.due ?? null, parts: was.parts ?? [] })) } : undefined);
    onClose();
  }

  return (
    <Sheet open onClose={onClose} guard title={pay ? "Change the price" : "Set the price"}>
      <form id="pay-setup" onSubmit={save} noValidate>
        <AmountInput
          id="pay-price"
          label="Price for each person"
          value={price}
          currency={currency}
          invalid={!!error}
          describedBy="pay-price-note"
          onChange={(v) => {
            setPrice(v);
            setError(null);
          }}
        />
        <p className="py-cur">
          for each person{!locked && ", in"}
          {!locked && (
            <span>
              {currencyMeta(currency).name}
              <Icon name="chevronDown" className="w-4 h-4" strokeWidth={2.4} />
              <select id="pay-cur" aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {`${currencyMeta(c).name}, ${currencyMeta(c).symbol.trim()}`}
                  </option>
                ))}
              </select>
            </span>
          )}
        </p>
        <p id="pay-price-note" className={cn("text-center", error ? "py-err" : note ? "py-hint" : "sr-only")} role={error ? "alert" : undefined}>
          {error ?? note}
        </p>

        {steps &&
          rows.map((r, i) => {
            const bad = wrong(r) ?? (asked && r.due && !r.amount.trim() ? `Enter the amount${rows.length > 1 ? ", or remove this step" : ""}.` : null);
            const read = bad ?? typedNote(r.amount, currency);
            return (
              <fieldset key={i} className="mt-2">
                <legend className="py-lab w-full">
                  <span>{labels[i]}</span>
                  {rows.length > 1 && (
                    <button type="button" className="py-link" aria-label={`Remove ${labels[i].toLowerCase()}`} onClick={() => setRows((list) => list.filter((_, j) => j !== i))}>
                      Remove
                    </button>
                  )}
                </legend>
                <div className="grid grid-cols-2 gap-2.5">
                  <Step id={`pay-part-${i}`} label={`${labels[i]}, amount`}>
                    <input id={`pay-part-${i}`} inputMode="decimal" autoComplete="off" value={r.amount} onChange={(e) => patch(i, { amount: e.target.value })} placeholder="Amount" aria-invalid={bad ? true : undefined} aria-describedby={read ? `pay-part-${i}-msg` : undefined} className="py-wf" />
                  </Step>
                  <Step id={`pay-part-due-${i}`} label={`${labels[i]}, pay by`}>
                    <input id={`pay-part-due-${i}`} type="date" value={r.due} onChange={(e) => patch(i, { due: e.target.value })} className="py-wf" />
                  </Step>
                </div>
                {read && (
                  <p id={`pay-part-${i}-msg`} className={bad ? "py-err" : "py-hint"} role={bad ? "alert" : undefined}>
                    {read}
                  </p>
                )}
              </fieldset>
            );
          })}
        {steps && rows.length < MAX_PARTS && (
          <button type="button" className="py-link" onClick={() => setRows((list) => [...list, { amount: "", due: "" }])}>
            <Icon name="plus" className="w-[18px] h-[18px]" strokeWidth={2} />
            Add an instalment
          </button>
        )}

        <div className="mt-2">
          <p id="pay-by" className="py-lab">
            <span>{steps ? `${labels[rows.length]}, pay by` : "Pay by"}</span>
            {steps && rest != null && rest >= 0 && !rows.some(wrong) && <small className="tabular-nums">{`${formatMoney(rest, currency)} is left`}</small>}
          </p>
          <div className="py-pick" role="group" aria-labelledby="pay-by">
            {quick.map((q) => (
              <button
                key={q.label}
                type="button"
                aria-pressed={!own && due === q.iso}
                onClick={() => {
                  setDue(q.iso);
                  setOwn(false);
                }}
              >
                {q.label}
              </button>
            ))}
            <button type="button" aria-pressed={own} onClick={() => setOwn(true)}>
              Another date
            </button>
            <button
              type="button"
              aria-pressed={!own && !due}
              onClick={() => {
                setDue("");
                setOwn(false);
              }}
            >
              No date
            </button>
          </div>
          {own && <Field id="pay-due" label="Date" type="date" value={due} onChange={(e) => setDue(e.target.value)} />}
          <p className="py-hint" aria-live="polite">
            {due ? `After ${payDay(due, today)}, whoever still owes shows as overdue.` : "Nobody shows as overdue without a date."}
          </p>
        </div>

        <button type="button" className="py-link" onClick={() => setSteps((v) => !v)}>
          {steps ? "Ask for it all at once" : "Ask for it in steps"}
        </button>
        <p className="py-hint py-hint-top">{steps ? "A reminder asks only for the step that is due." : "A booking amount first, or up to four instalments."}</p>
        {/* Fixed once money is written down: another currency would re-read every amount recorded */}
        {locked && <p className="py-hint">{`The currency stays ${currencyMeta(currency).name}: payments are already recorded in it.`}</p>}
        {!pay && <NeverHolds>A record only. Travellers pay you the way they always do.</NeverHolds>}

        <Foot>
          {problem && (
            <p className="py-err mb-2" role="alert">
              {problem}
            </p>
          )}
          <PaperButton type="submit" tone="navy" className="w-full" disabled={!!problem}>
            Save
          </PaperButton>
        </Foot>
      </form>
    </Sheet>
  );
}

function Step({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      {children}
    </div>
  );
}
