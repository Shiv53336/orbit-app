"use client";

import type { CSSProperties } from "react";
import { roomFor } from "@/lib/fit";
import { formatMoney, stillOwed, type Ledger } from "@/lib/money";
import { listNames } from "@/lib/moneyView";
import { settlePlan } from "@/lib/groups/bigSplit";
import type { CurrencyCode } from "@/lib/types";
import { PaperButton, Ticket } from "../../paper";
import { Icon } from "../../ui/Icon";
import { RollingNumber } from "../../ui/SlidingTabs";
import { useTripData } from "../TripContext";
import { useFit } from "../../ui/useFit";
import { useNames } from "./parts";

const sum = (l: { amountPaise: number }[]) => l.reduce((n, t) => n + t.amountPaise, 0);

/**
 * The ticket over the picture: what you owe and what you are owed in the chosen currency, to whom, and Settle up.
 * The figures are the payments the Balances view lists, so the two always say the same.
 */
export function BalanceTicket({
  ledger,
  cur,
  count,
  many,
  open,
  emptied = false,
  onSettle,
  onAdd,
  onInvite,
}: {
  ledger: Ledger;
  cur: CurrencyCode;
  /** Expenses in this currency */
  count: number;
  /** The trip has spent in more than one currency */
  many: boolean;
  /** Something is still to be paid by you or to you, in this or another currency: the bill has the way to do it */
  open: boolean;
  /** There were expenses, and every one was deleted */
  emptied?: boolean;
  onSettle: () => void;
  onAdd: () => void;
  onInvite: () => void;
}) {
  const { trip, me, expenses, payments } = useTripData();
  const names = useNames();
  const solo = trip.members.length === 1;
  const figures = useFit<HTMLDivElement>(ledger, cur);
  const add = (
    <PaperButton icon="plus" onClick={onAdd} aria-label="Add expense">
      <span>
        Add<span className="mn-wide"> expense</span>
      </span>
    </PaperButton>
  );

  if (!expenses.length && !payments.length)
    return (
      <Ticket
        className="mn-tk"
        label={emptied ? "No expenses left" : "No expenses yet"}
        stub={
          <>
            <PaperButton tone="gold" icon="plus" onClick={onAdd} className="w-full">
              Add the first expense
            </PaperButton>
            {/* Alone on the trip, there's no one to split with yet */}
            {solo && (
              <button type="button" onClick={onInvite} className="mn-text w-full mt-1.5 -mb-2 text-center">
                Invite your group to split costs
              </button>
            )}
          </>
        }
      >
        <h2 className="mn-h3">{emptied ? "No expenses left" : "No expenses yet"}</h2>
        <p className="pp-note">{emptied ? "What was deleted, and by whom, is below." : "Add what you spend and Orbit works out who owes whom."}</p>
      </Ticket>
    );

  if (solo)
    return (
      <Ticket
        className="mn-tk"
        label="Your spending"
        stub={
          <div className="pp-acts">
            <PaperButton tone="gold" onClick={onInvite}>
              Invite your group
            </PaperButton>
            {add}
          </div>
        }
      >
        <h2 className="mn-h3">
          {count} {count === 1 ? "expense" : "expenses"} so far
        </h2>
        <p className="pp-note">Just you on this trip. When others join, Orbit asks if you want to share these.</p>
      </Ticket>
    );

  const owe = ledger.transfers.filter((t) => t.from === me.id);
  const owed = ledger.transfers.filter((t) => t.to === me.id);
  const left = stillOwed(ledger.balances, ledger.transfers);
  const mySmall = left.find((o) => o.id === me.id);
  const stub = (
    <div className="pp-acts">
      <PaperButton tone="gold" onClick={onSettle}>
        {open ? "Settle up" : "See receipt"}
      </PaperButton>
      {add}
    </div>
  );

  if (!owe.length && !owed.length) {
    const debtors = [...new Set(ledger.transfers.map((t) => t.from))];
    const lenders = [...new Set(ledger.transfers.map((t) => t.to))];
    // Debts too small to pay one by one can still add up for whoever paid: said as it is, not as "all square"
    const small = !ledger.transfers.length && left.length > 0;
    return (
      <Ticket className="mn-tk" label="Your balance" live stub={stub}>
        <div className="mn-sq">
          <i aria-hidden>
            <Icon name="check" className="w-7 h-7" strokeWidth={2.6} />
          </i>
          <div className="min-w-0">
            <h2 className="mn-h3">{small ? "Only small change left" : ledger.transfers.length ? "You're settled" : "All square"}</h2>
            <p className="pp-note !mt-0">
              {small
                ? mySmall
                  ? `You are still owed ${formatMoney(mySmall.amountPaise, cur)}, in shares too small to pay one by one.`
                  : "What is left is too small to pay one by one."
                : lenders.some((id) => debtors.includes(id))
                  ? "Others on this trip still have costs to settle."
                  : ledger.transfers.length
                    ? `${listNames(debtors.map(names.plain))} still ${debtors.length > 1 ? "owe" : "owes"} ${listNames(lenders.map(names.plain))}.`
                    : many
                      ? `Nobody owes anything in ${cur}.`
                      : "Nobody owes anything on this trip."}
            </p>
          </div>
        </div>
      </Ticket>
    );
  }

  // Dozens of people owing one person are counted, not named
  const crowd = settlePlan(owed).collections[0];
  const side = (label: string, list: typeof owe, tone: string, who: string) => {
    const total = sum(list);
    return (
      <div style={{ "--room": roomFor(formatMoney(total, cur)) } as CSSProperties}>
        <span className="mn-k">{label}</span>
        <span className="mn-fit">
          <b data-fit className={total ? tone : "mn-nil"}>
            {/* key: another currency starts fresh instead of rolling from this one's figure */}
            <RollingNumber key={cur} value={total} format={(n) => formatMoney(Math.round(n), cur)} />
          </b>
        </span>
        <small>{who}</small>
      </div>
    );
  };
  return (
    <Ticket className="mn-tk" label="Your balance" live stub={stub}>
      <div ref={figures} className="mn-two">
        {side("You owe", owe, "mn-neg", owe.length ? `to ${listNames(owe.map((t) => names.plain(t.to)))}` : "nothing to pay")}
        {side("You're owed", owed, "mn-pos", !owed.length ? "by nobody" : crowd ? `by ${crowd.count} people` : `by ${listNames(owed.map((t) => names.plain(t.from)))}`)}
      </div>
    </Ticket>
  );
}
