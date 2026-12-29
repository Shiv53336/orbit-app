"use client";

import { useState } from "react";
import { splitByDefault } from "@/lib/agency";
import { currencyOf, formatMoney } from "@/lib/money";
import { expenseEdit, withEdit } from "@/lib/moneyTrace";
import { listNames } from "@/lib/moneyView";
import { repo } from "@/lib/repo";
import type { CurrencyCode, Expense } from "@/lib/types";
import { PaperButton } from "../../paper";
import { toast, toastError } from "../../ui/Toast";
import { useTripData } from "../TripContext";
import { useNames } from "./parts";

/**
 * Bills this person saved while they were alone on the trip stay theirs when others join. Asked once: share them with
 * the group, or keep them. Nothing is split without a yes.
 */
export function SoloBills() {
  const { trip, user, expenses } = useTripData();
  const names = useNames();
  const [busy, setBusy] = useState(false);
  const mine = expenses.filter((e) => e.alone && names.mine(e.paidBy));
  if (trip.members.length < 2 || !mine.length) return null;
  const sums = new Map<CurrencyCode, number>();
  for (const e of mine) sums.set(currencyOf(e), (sums.get(currencyOf(e)) ?? 0) + e.amountPaise);
  const total = listNames([...sums].map(([c, n]) => formatMoney(n, c)));

  async function answer(share: boolean) {
    setBusy(true);
    const at = Date.now();
    const patch = (e: Expense): Partial<Expense> => {
      if (!share) return { alone: false };
      const next = { splitMode: "equal" as const, splitAmong: [...splitByDefault(trip)], exactShares: null, shareUnits: null, alone: false };
      const edit = expenseEdit(e, { ...e, ...next }, user.id, at);
      return { ...next, ...(edit ? { edits: withEdit(e.edits, edit) } : {}) };
    };
    try {
      await Promise.all(mine.map((e) => repo().update(trip.id, "expenses", e.id, patch(e))));
      const back = () => void Promise.all(mine.map((e) => repo().update(trip.id, "expenses", e.id, { splitMode: e.splitMode ?? "equal", splitAmong: e.splitAmong, exactShares: e.exactShares ?? null, shareUnits: e.shareUnits ?? null, edits: e.edits ?? [], alone: true })));
      toast(share ? `Shared: ${total}` : "They stay yours", { label: "Undo", run: back });
    } catch (e) {
      toastError((e as Error).message || "Couldn't save that");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Your earlier bills" className="mn-box mn-solo">
      <div className="p-5">
        <h2 className="mn-h3">Share your earlier {mine.length === 1 ? "bill" : "bills"}?</h2>
        <p className="pp-note">
          {mine.length === 1 ? `${mine[0].title}, ${total}, is` : `${mine.length} bills, ${total}, are`} from before the others joined, and still only yours.
        </p>
        <div className="pp-acts mt-4">
          <PaperButton tone="gold" loading={busy} onClick={() => void answer(true)}>
            Share with everyone
          </PaperButton>
          <PaperButton disabled={busy} onClick={() => void answer(false)}>
            Keep {mine.length === 1 ? "it" : "them"} mine
          </PaperButton>
        </div>
      </div>
    </section>
  );
}
