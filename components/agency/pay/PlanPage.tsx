"use client";

import { useState, type FormEvent } from "react";
import { amountNote, currencyMeta, currencyForLocale, formatMoney, paiseToInput, parseRupees } from "@/lib/money";
import { MAX_PARTS, hasPayments, planParts, planProblem, stepLabels } from "@/lib/pay/plan";
import { CURRENCIES, type CurrencyCode, type PayPart, type TripPay } from "@/lib/types";
import { Button } from "../../ui/Button";
import { Select, TextField } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Segmented } from "../../ui/Segmented";
import { AgencyPage, CARD, EYEBROW, RecordNote } from "../kit";
import { cn } from "../../ui/cn";
import { SMALL, TEXT_BTN } from "./parts";
import { usePay } from "./usePay";

type Mode = "once" | "steps";
interface Row {
  amount: string;
  due: string;
}

/**
 * What each traveller pays and when: the price, and either one date for all of it or a plan in steps
 * (a booking amount, or up to three instalments, before the balance). Leaving the plan out keeps
 * payments exactly as they were: one price, one date.
 */
export function PlanPage({ onClose, onSaved }: { /** Back, without saving */ onClose: () => void; onSaved: () => void }) {
  const { pay, savePay } = usePay();
  const saved = pay ? planParts(pay) : [];
  const [price, setPrice] = useState(pay ? paiseToInput(pay.price) : "");
  const [currency, setCurrency] = useState<CurrencyCode>(pay?.currency ?? currencyForLocale(typeof navigator === "undefined" ? undefined : navigator.language));
  const [due, setDue] = useState(pay?.due ?? "");
  const [mode, setMode] = useState<Mode>(saved.length ? "steps" : "once");
  const [rows, setRows] = useState<Row[]>(saved.length ? saved.map((p) => ({ amount: paiseToInput(p.amount), due: p.due ?? "" })) : [{ amount: "", due: "" }]);

  const p = parseRupees(price, currency);
  const locked = hasPayments(pay);
  const parts: PayPart[] = mode === "steps" ? rows.map((r) => ({ amount: parseRupees(r.amount, currency) ?? 0, due: r.due || null })) : [];
  const live = parts.filter((x) => x.amount > 0);
  const labels = stepLabels(mode === "steps" ? rows.length : 0);
  const problem = p ? planProblem(p, parts, due || null) : null;
  const rest = p ? p - live.reduce((n, x) => n + x.amount, 0) : null;
  const patch = (i: number, next: Partial<Row>) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...next } : r)));

  function save(e: FormEvent) {
    e.preventDefault();
    if (!p || problem) return;
    const next: TripPay = { ...(pay ?? { paid: {} }), price: p, currency, due: due || null, parts: live };
    void savePay(next);
    onSaved();
  }

  return (
    <AgencyPage
      title="Payments"
      backLabel={pay ? "Back to Payments" : "Back to Manage"}
      onClose={onClose}
      footer={
        <Button type="submit" form="pay-setup" size="lg" full disabled={!p || !!problem}>
          {pay ? "Save" : "Start tracking"}
        </Button>
      }
    >
      <form id="pay-setup" onSubmit={save} className="space-y-4 pt-1">
        <p className="t-body font-semibold text-muted">Set what each traveller pays. Then record what comes in and see who still owes.</p>
        <div className="flex gap-2">
          <div className="flex-1">
            <TextField id="pay-price" label="Price per person" required inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g., 18500" autoFocus={!pay} helper={amountNote(price, currency) ?? "Someone with a different price? Set it on their own row."} />
          </div>
          <div className="w-28">
            {/* Fixed once money is written down: another currency would re-read every amount recorded */}
            <Select id="pay-cur" label="Currency" value={currency} disabled={locked} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c} {currencyMeta(c).symbol}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {locked && <p className="t-label text-muted -mt-2">The currency stays as it is: payments are already recorded in it.</p>}

        <div className="space-y-2">
          <p id="pay-mode" className={EYEBROW}>
            When it is paid
          </p>
          <Segmented
            label="When it is paid"
            value={mode}
            onChange={setMode}
            options={[
              { key: "once", label: "All at once" },
              { key: "steps", label: "In steps" },
            ]}
          />
        </div>

        {mode === "once" ? (
          <TextField id="pay-due" label="Pay in full by (optional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} helper="After this date, anyone who still owes shows as overdue." />
        ) : (
          <div className={cn(CARD, "p-3.5 space-y-3.5")}>
            {rows.map((r, i) => (
              <fieldset key={i} className="space-y-1.5">
                <legend className="w-full flex items-center justify-between gap-2">
                  <span className="t-body font-bold text-ink">{labels[i]}</span>
                  {rows.length > 1 && (
                    <button type="button" onClick={() => setRows((list) => list.filter((_, j) => j !== i))} aria-label={`Remove ${labels[i].toLowerCase()}`} className={cn(TEXT_BTN, "-my-2 text-muted")}>
                      Remove
                    </button>
                  )}
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  <TextField id={`pay-part-${i}`} label="Amount" inputMode="decimal" value={r.amount} onChange={(e) => patch(i, { amount: e.target.value })} placeholder="e.g., 5000" helper={amountNote(r.amount, currency) ?? undefined} />
                  <TextField id={`pay-part-due-${i}`} label="Pay by (optional)" type="date" value={r.due} onChange={(e) => patch(i, { due: e.target.value })} />
                </div>
              </fieldset>
            ))}
            {rows.length < MAX_PARTS && (
              <button type="button" onClick={() => setRows((list) => [...list, { amount: "", due: "" }])} className={SMALL}>
                <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
                Add an instalment
              </button>
            )}
            <div className="pt-3 border-t border-line space-y-1.5">
              <p className="t-body font-bold text-ink">{labels[rows.length]}</p>
              <p className="t-label text-muted tabular-nums">{rest != null && rest >= 0 ? `The rest of each person's price: ${formatMoney(rest, currency)} on the price above.` : "The rest of each person's price."}</p>
              <TextField id="pay-due" label="Pay by (optional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </div>
          </div>
        )}
        {problem && (
          <p role="alert" className="t-label font-semibold text-danger">
            {problem}
          </p>
        )}
        {mode === "steps" && !problem && <p className="t-label text-muted">A reminder asks only for the step that is due. After a step&apos;s date, what is still unpaid of it shows as overdue.</p>}
        <RecordNote>A record only. Orbit never collects or holds money. Travellers pay you the way they always do.</RecordNote>
      </form>
    </AgencyPage>
  );
}
