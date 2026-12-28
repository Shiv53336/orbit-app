"use client";

/**
 * Settling up in a big group (lib/groups/bigSplit.ts). A bill split between 86 people is 85 small payments to one
 * person: here they are one line, "85 people owe RM 1.40 each", collected in cash on the bus in one tap. The names
 * are one tap away for anyone who pays later. The amounts are the ones lib/money.ts worked out.
 */
import { useState, type ReactNode } from "react";
import { collectionLine, isBigGroup, type Collection } from "@/lib/groups/bigSplit";
import { newId } from "@/lib/ids";
import { formatMoney } from "@/lib/money";
import { repo } from "@/lib/repo";
import type { CurrencyCode } from "@/lib/types";
import { memberName, useTripData } from "../TripContext";
import { Button } from "../../ui/Button";
import { confirmAction } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { listCard } from "./look";

/** Many people paying one person, as one card. */
export function CollectOnBus({ c, cur, lines, onLines }: { c: Collection; cur: CurrencyCode; /** The names are showing below */ lines: boolean; onLines: () => void }) {
  const { trip, me, user, isOwner } = useTripData();
  const [busy, setBusy] = useState(false);
  const fm = (minor: number) => formatMoney(minor, cur);
  const toMe = c.to === me.id;
  const who = toMe ? "you" : memberName(trip, c.to);
  // The one tap is for whoever holds the cash: the person owed, or the trip's organiser. Everyone else settles their own line.
  const collects = toMe || isOwner;

  async function collected() {
    if (!(await confirmAction({ title: `${fm(c.total)} collected in cash?`, message: `Marks all ${c.count} payments to ${who} as paid. You can undo it.`, confirmLabel: "Mark all paid" }))) return;
    setBusy(true);
    const at = Date.now();
    const made = c.transfers.map((t) => ({ id: newId(), tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, currency: cur, createdAt: at, createdBy: user.id }));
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
    <section aria-label="Collect on the bus" className={cn(listCard, "p-4 space-y-3 mb-2.5 border-l-[5px] border-l-gold-400")}>
      <div>
        <p className="t-label font-semibold text-muted flex items-center gap-1.5">
          <Icon name="car" className="w-4 h-4" strokeWidth={2} />
          Collect on the bus
        </p>
        <p className="t-title font-bold text-ink mt-1 tabular-nums">{collectionLine(c, fm)}</p>
        <p className="t-label text-muted tabular-nums">
          {fm(c.total)} in cash, for {who}.
        </p>
      </div>
      {collects && (
        <Button size="lg" full loading={busy} onClick={() => void collected()}>
          {toMe ? `I collected it: mark all ${c.count} paid` : `Collected: mark all ${c.count} paid`}
        </Button>
      )}
      <button type="button" onClick={onLines} aria-expanded={lines} className="press w-full min-h-12 t-label font-semibold text-orbit-600">
        {lines ? "Hide the names" : `Show the ${c.count} names`}
      </button>
    </section>
  );
}

/**
 * A long list in a big group: the first few rows, then "Show all 86". Short lists come back whole.
 * Returns how many rows to draw and the button to put under them.
 */
export function useFold(count: number, noun: string, first = 5): { shown: number; more: ReactNode } {
  const [open, setOpen] = useState(false);
  if (!isBigGroup(count)) return { shown: count, more: null };
  return {
    shown: open ? count : first,
    more: (
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="press w-full min-h-12 border-t border-line t-label font-semibold text-orbit-600">
        {open ? "Show fewer" : `Show all ${count} ${noun}`}
      </button>
    ),
  };
}
