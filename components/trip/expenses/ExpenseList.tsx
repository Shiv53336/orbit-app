"use client";

import { useMemo, useRef, type CSSProperties } from "react";
import { dayDate } from "@/lib/dates";
import { currencyOf, expenseShares, formatMoney, splitLabel } from "@/lib/money";
import { byDay, dayLabel } from "@/lib/moneyView";
import { expenseCategoryLabel } from "@/lib/theme";
import type { CurrencyCode, Expense } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { useFlip } from "../../ui/motion";
import { useTripData } from "../TripContext";
import { CATEGORY_ORDER, longest } from "./look";
import { Picture, useNames, type useExpenseArt } from "./parts";

/** From this many expenses on, the types are offered over the list. Below it, a type is one tap away in Breakdown. */
const FILTER_FROM = 7;

/** Too long to stand beside its amount: the name has the whole line. Any other amount goes under it by itself where there is no room (money.css .mn-ex). */
const isLong = (title: string) => title.length > 36;

/** The expenses by day, the latest day first, each day with its own total. */
export function ExpenseList({ cur, many, artOf, onOpen, onAll }: { cur: CurrencyCode; many: boolean; artOf: ReturnType<typeof useExpenseArt>; onOpen: (e: Expense) => void; onAll: () => void }) {
  const { trip, expenses } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  // With more than one currency, the list follows the card in front of the wallet
  const inCur = useMemo(() => expenses.filter((e) => !many || currencyOf(e) === cur), [expenses, many, cur]);
  const filter = ui.expCategory;
  const groups = useMemo(() => byDay(inCur.filter((e) => filter === "All" || e.category === filter)), [inCur, filter]);
  const types = CATEGORY_ORDER.filter((c) => c === filter || inCur.some((e) => e.category === c));
  // Days rise in one after another; only the first few wait their turn
  let n = 0;

  return (
    <>
      {(filter !== "All" || (inCur.length >= FILTER_FROM && types.length > 1)) && (
        <div className="mn-chips" role="group" aria-label="Show one type of expense">
          {(["All", ...types] as const).map((c) => (
            <button key={c} type="button" aria-pressed={filter === c} onClick={() => setUI({ expCategory: c })}>
              {c === "All" ? "All" : expenseCategoryLabel(c)}
            </button>
          ))}
        </div>
      )}
      {groups.length === 0 ? (
        <div className="mn-box">
          <div className="px-5 py-6 text-center">
            <p className="t-title text-ink">{filter === "All" ? (many ? `No expenses in ${cur} yet` : "No expenses yet") : `No expenses for ${expenseCategoryLabel(filter)}`}</p>
            {filter === "All" ? (
              <p className="pp-note">Tap Add to put one in. It is split right away.</p>
            ) : (
              <button type="button" onClick={onAll} className="mn-text">
                Show all expenses
              </button>
            )}
          </div>
        </div>
      ) : (
        <div key={`${cur}-${filter}`} className="stagger">
          {groups.map((g) => (
            <Day key={g.day ?? 0} group={g} cur={cur} artOf={artOf} onOpen={onOpen} style={{ "--i": Math.min(4, n++) } as CSSProperties} />
          ))}
        </div>
      )}
    </>
  );
}

function Day({ group: g, cur, artOf, onOpen, style }: { group: ReturnType<typeof byDay>[number]; cur: CurrencyCode; artOf: ReturnType<typeof useExpenseArt>; onOpen: (e: Expense) => void; style: CSSProperties }) {
  const { trip, me } = useTripData();
  const names = useNames();
  // A new expense drops in and the rows under it make room on a spring (FLIP)
  const box = useRef<HTMLDivElement>(null);
  useFlip(box, [g.items.map((e) => e.id).join()]);
  const solo = trip.members.length === 1;
  return (
    <section style={style}>
      <div className="mn-gh">
        <h3>
          {g.day ? dayLabel(dayDate(trip, g.day)) : "No day"}
          {g.day && <span className="sr-only">{[`, day ${g.day}`, trip.days[g.day - 1]?.title].filter(Boolean).join(", ")}</span>}
        </h3>
        <b>{formatMoney(g.total, cur)}</b>
      </div>
      <div ref={box} className="mn-box">
        {g.items.map((e) => {
          const c = currencyOf(e);
          // Your own part at a glance: what you lent if you paid, or your share if someone else did
          const mine = expenseShares(e, trip.members)[me.id] ?? 0;
          const lent = e.amountPaise - mine;
          const split = splitLabel(e, trip.members);
          // Between everyone is the usual way and says nothing; anything else is told
          const how = split.kind === "all" ? "" : split.kind === "subset" ? `, split between ${split.text}` : split.kind === "exact" ? ", split by amount" : ", split by shares";
          return (
            <button key={e.id} data-flip={e.id} type="button" onClick={() => onOpen(e)} className={cn("mn-ex", isLong(e.title) && "mn-ex-long")}>
              <Picture category={e.category} art={artOf(e)} className="mn-pic" />
              <span className="mn-ex-in">
                <span style={longest([e.title])}>
                  <b>{e.title}</b>
                  <small>
                    {/* Alone on the trip everything is paid by you: its type says more */}
                    {solo ? expenseCategoryLabel(e.category) : `Paid by ${names.you(e.paidBy)}${how}`}
                    {e.receipt && (
                      <span className="mn-nb">
                        {" "}
                        <Icon name="paperclip" className="inline w-3.5 h-3.5 -mt-0.5" strokeWidth={2} />
                        <span className="sr-only">, with a receipt</span>
                      </span>
                    )}
                  </small>
                </span>
                <span className="mn-amt">
                  <b className="mn-nb">{formatMoney(e.amountPaise, c)}</b>
                  {solo ? null : names.mine(e.paidBy) ? (
                    lent > 0 ? (
                      <small className="mn-pos">
                        You lent <span className="mn-nb">{formatMoney(lent, c)}</span>
                      </small>
                    ) : (
                      <small>Just for you</small>
                    )
                  ) : mine ? (
                    <small>
                      Your share <span className="mn-nb">{formatMoney(mine, c)}</span>
                    </small>
                  ) : (
                    <small>Not yours</small>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
