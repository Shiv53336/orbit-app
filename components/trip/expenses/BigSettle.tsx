"use client";

/**
 * Settling up in a big group (lib/groups/bigSplit.ts). A bill split between 86 people is 85 small payments to one
 * person: here they are one line, "85 people owe RM 1.40 each", collected in cash on the bus in one tap. The names
 * are one tap away for anyone who pays later. The amounts are the ones lib/money.ts worked out.
 */
import { useState, type ReactNode } from "react";
import { BIG_SPLIT, collectionLine, isBigGroup, type Collection } from "@/lib/groups/bigSplit";
import { formatMoney, settlementId } from "@/lib/money";
import { repo } from "@/lib/repo";
import type { CurrencyCode } from "@/lib/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../TripContext";
import { confirmAction } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { toast, toastError } from "../../ui/Toast";
import { holdTaps, waitForQuiet } from "./holdTaps";
import { useNames } from "./parts";

/** Many people paying one person, as one card. `children`: a row for each of them, a tap away in the same card. */
export function CollectOnBus({ c, cur, children }: { c: Collection; cur: CurrencyCode; children: ReactNode }) {
  const [lines, setLines] = useState(false);
  const { trip, me, user, isOwner, payments } = useTripData();
  const names = useNames();
  const [busy, setBusy] = useState(false);
  const fm = (minor: number) => formatMoney(minor, cur);
  const toMe = c.to === me.id;
  const who = names.you(c.to);
  // The one tap is for whoever holds the cash: the person owed, or the trip's organiser. Everyone else settles their own line.
  const collects = toMe || isOwner;

  async function collected() {
    // Not the question's "Mark all paid" either, when it comes up under a finger that is still tapping
    waitForQuiet({ also: '[role="dialog"] button:last-child' });
    if (!(await confirmAction({ title: `${fm(c.total)} collected in cash?`, message: `Marks all ${c.count} payments to ${who} as paid. You can undo it later too, under Balances.`, confirmLabel: "Mark all paid" }))) return;
    holdTaps();
    waitForQuiet();
    setBusy(true);
    const at = Date.now();
    // The ids each payer's own phone would use too, so someone who marks theirs paid meanwhile is not counted twice (lib/money.ts settlementId)
    const made = c.transfers.map((t) => ({ id: settlementId(t, cur, payments), tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, currency: cur, createdAt: at, createdBy: user.id }));
    try {
      await Promise.all(made.map((p) => repo().add(trip.id, "payments", p)));
      toast(`${fm(c.total)} collected from ${c.count} people`, { label: "Undo", run: () => void Promise.all(made.map((p) => repo().remove(trip.id, "payments", p.id))) });
    } catch (e) {
      toastError((e as Error).message || "Couldn't mark them paid");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Collect in cash" className="mn-box !mt-1">
      <div className="p-5 pb-3">
        <p className="mn-small font-semibold flex items-center gap-1.5">
          <Icon name="users" className="w-4 h-4" strokeWidth={2} />
          Collect in one go
        </p>
        <p className="mn-h3 mt-1 tabular-nums">{collectionLine(c, fm)}</p>
        <p className="pp-note tabular-nums">
          {fm(c.total)} in cash, for {who}.
        </p>
        {collects && (
          <PaperButton data-money tone="gold" loading={busy} onClick={() => void collected()} className="w-full mt-4">
            {toMe ? `I collected it: mark all ${c.count} paid` : `Collected: mark all ${c.count} paid`}
          </PaperButton>
        )}
        <button type="button" onClick={() => setLines((v) => !v)} aria-expanded={lines} className="mn-text w-full text-center mt-1">
          {lines ? "Hide the names" : `Show the ${c.count} names`}
        </button>
      </div>
      {lines && children}
    </section>
  );
}

/**
 * A long list in a big group: the first few rows, then "Show all 86". Short lists come back whole.
 * Returns how many rows to draw and the button to put under them.
 */
export function useFold(count: number, noun: string, first = 5, big = BIG_SPLIT): { shown: number; more: ReactNode } {
  const [open, setOpen] = useState(false);
  if (!isBigGroup(count, big)) return { shown: count, more: null };
  return {
    shown: open ? count : first,
    more: (
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mn-text w-full min-h-12 text-center">
        {open ? "Show fewer" : `Show all ${count} ${noun}`}
      </button>
    ),
  };
}
