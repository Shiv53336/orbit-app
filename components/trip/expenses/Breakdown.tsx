"use client";

import { useState } from "react";
import { splitByDefault } from "@/lib/agency";
import { dayDate, tripPhase } from "@/lib/dates";
import { currencyOf, formatMoney, type Ledger } from "@/lib/money";
import { byDay, dayShort } from "@/lib/moneyView";
import { expenseCategoryLabel } from "@/lib/theme";
import type { CurrencyCode, ExpenseCategory } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { useTripData } from "../TripContext";
import { useFold } from "./BigSettle";
import { CATEGORY_ORDER } from "./look";
import { useFit } from "../../ui/useFit";
import { Bar, Picture, Sec, useNames } from "./parts";

/** Up to this many days, each has its line; a longer trip lists the days with spending */
const ALL_DAYS = 10;

/** What the money went on: by type, by day, and by who paid. */
export function Breakdown({ ledger, cur, onCategory }: { ledger: Ledger; cur: CurrencyCode; /** Shows the expenses of one type */ onCategory: (c: ExpenseCategory) => void }) {
  const { trip, me, expenses: all } = useTripData();
  const expenses = all.filter((e) => currencyOf(e) === cur);
  const fm = (minor: number) => formatMoney(minor, cur);
  const total = ledger.totalPaise;
  const cats = CATEGORY_ORDER.map((c) => ({ c, amt: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amountPaise, 0) }))
    .filter((x) => x.amt > 0)
    .sort((a, b) => b.amt - a.amt);
  const groups = byDay(expenses);
  const spent = new Map(groups.filter((g) => g.day).map((g) => [g.day as number, g.total]));
  const phase = tripPhase(trip, new Date());
  const every = trip.days.length <= ALL_DAYS;
  // An expense can still sit on a day that has since been cut from the trip: it is listed too, so the days add up
  const days = [...new Set([...(every ? trip.days.map((_, i) => i + 1) : []), ...spent.keys()])].sort((a, b) => a - b);
  // Expenses saved without a day get their own row, so the days always add up to the total
  const undated = groups.find((g) => !g.day);
  const noDay = undated?.total ?? 0;
  const maxDay = Math.max(1, noDay, ...spent.values());
  // What a day came to: only money that has a day, over every day so far, also those when nothing was spent
  const passed = phase.phase === "live" ? phase.day : phase.phase === "done" ? trip.days.length : 0;
  const soFar = [...spent].filter(([d]) => !passed || d <= passed).reduce((n, [, amt]) => n + amt, 0);
  const aDay = soFar / Math.max(1, passed || spent.size);
  // On an agency trip the costs are the travellers', not its own staff's
  const among = trip.agency ? splitByDefault(trip).size : trip.members.length;
  const solo = trip.members.length === 1;
  const whole = (n: number) => fm(Math.round(n / 100) * 100);
  const facts = [
    { k: solo ? "Spent" : "Your share", v: fm(ledger.shares[me.id] ?? 0) },
    // Beside "Your share", which is one person's: this one is everybody's money
    { k: !solo ? "Group, a day" : phase.phase === "live" ? "A day, so far" : "A day", v: whole(aDay) },
  ];

  const figures = useFit<HTMLDivElement>(facts[0].v, facts[1].v);

  if (!total)
    return (
      <div className="mn-box">
        <p className="px-5 py-6 text-center t-title text-ink">No expenses in {cur} yet</p>
      </div>
    );

  return (
    <>
      <div ref={figures} className="mn-big">
        {facts.map((f) => (
          <div key={f.k}>
            {f.k}
            <span className="mn-fit">
              <b data-fit>{f.v}</b>
            </span>
          </div>
        ))}
      </div>

      <Sec title="What it went on" side={solo ? undefined : `${whole(total / Math.max(1, among))} a person`} />
      <div className="mn-box !mt-1">
        {cats.map(({ c, amt }) => {
          const pct = (amt / total) * 100;
          return (
            <button key={c} type="button" onClick={() => onCategory(c)} className="mn-br" aria-label={`${expenseCategoryLabel(c)}, ${fm(amt)}, ${Math.round(pct) || "under 1"} percent. Show these expenses`}>
              <Picture category={c} />
              <div>
                <p>
                  <span>
                    {expenseCategoryLabel(c)} <small>{Math.round(pct) || "<1"}%</small>
                  </span>
                  <b>{fm(amt)}</b>
                </p>
                <Bar pct={pct} />
              </div>
            </button>
          );
        })}
      </div>

      <Sec title="Day by day" />
      <div className="mn-box !mt-1">
        {days.map((d) => {
          const amt = spent.get(d) ?? 0;
          const ahead = phase.phase === "upcoming" || (phase.phase === "live" && d >= phase.day);
          return (
            <div key={d} className="mn-br mn-br-bare">
              <div>
                <p>
                  <span>{d <= trip.days.length ? dayShort(dayDate(trip, d), trip.days.length) : `Day ${d}`}</span>
                  {amt ? <b>{fm(amt)}</b> : <small>{ahead ? "Nothing yet" : "Nothing"}</small>}
                </p>
                {amt > 0 && <Bar pct={(amt / maxDay) * 100} />}
              </div>
            </div>
          );
        })}
        {undated && (
          <div className="mn-br mn-br-bare">
            <div>
              <p>
                <span>No day</span>
                <b>{fm(noDay)}</b>
              </p>
              <Bar pct={(noDay / maxDay) * 100} />
              <p className="!font-medium !text-muted mt-1.5">
                {undated.items.length} expense{undated.items.length === 1 ? " has" : "s have"} no day. Open {undated.items.length === 1 ? "it" : "one"} to set the day.
              </p>
            </div>
          </div>
        )}
      </div>

      <WhoPaid ledger={ledger} cur={cur} />
    </>
  );
}

/** Who paid how much, against their share: the quick answer to "who's been carrying the trip?" */
function WhoPaid({ ledger, cur }: { ledger: Ledger; cur: CurrencyCode }) {
  const { trip, me, expenses: all } = useTripData();
  const names = useNames();
  const [openId, setOpenId] = useState<string | null>(null);
  const fm = (minor: number) => formatMoney(minor, cur);
  const expenses = all.filter((e) => currencyOf(e) === cur);
  // Each person's own payments, grouped by type: the answer to "where did their money go?"
  const gone = Object.keys(ledger.paid).filter((id) => ledger.paid[id] && !trip.members.some((m) => m.id === id)).map((id) => ({ id, name: names.plain(id) }));
  const everyone: { id: string; name: string }[] = [...trip.members, ...gone];
  const rows = everyone.map((m) => {
    const theirs = expenses.filter((e) => (names.member(e.paidBy)?.id ?? e.paidBy) === m.id);
    const cats = CATEGORY_ORDER.map((c) => {
      const items = theirs.filter((e) => e.category === c).sort((a, b) => b.amountPaise - a.amountPaise);
      return { c, items, amt: items.reduce((sum, e) => sum + e.amountPaise, 0) };
    })
      .filter((x) => x.amt > 0)
      .sort((a, b) => b.amt - a.amt);
    return { m, paid: ledger.paid[m.id] ?? 0, share: ledger.shares[m.id] ?? 0, count: theirs.length, cats };
  });
  // Whoever paid the most first. In a big group those who paid nothing are a tap away.
  rows.sort((a, b) => b.paid - a.paid);
  const payers = rows.filter((r) => r.paid).length;
  const fold = useFold(rows.length, "people", Math.max(1, payers), 8);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.paid, r.share)));
  return (
    <>
      <Sec title="Who paid" />
      <div className="mn-box !mt-1">
        {rows.slice(0, fold.shown).map(({ m, paid, share, count, cats }) => {
          const open = openId === m.id;
          const you = m.id === me.id;
          return (
            <div key={m.id}>
              <button type="button" disabled={!count} aria-expanded={open} aria-controls={`wp-${m.id}`} onClick={() => setOpenId(open ? null : m.id)} className="mn-fold-row">
                <div className="mn-br !p-0">
                  <div>
                    <p>
                      <span>{you ? "You" : m.name}</span>
                      <b>{fm(paid)}</b>
                    </p>
                    <Bar pct={(paid / max) * 100} line={(share / max) * 100} />
                  </div>
                </div>
                <Icon name="chevronDown" className={cn("w-4 h-4 shrink-0 text-muted motion-safe:transition-transform motion-safe:duration-300", open && "rotate-180", !count && "opacity-0")} strokeWidth={2.4} />
              </button>
              <div id={`wp-${m.id}`} className="fold" data-open={open} inert={!open}>
                <div>
                  <div className="mn-sub">
                    <p>
                      {you ? "You" : m.name} paid for {count} expense{count === 1 ? "" : "s"}. {you ? "Your" : "Their"} own share is {fm(share)}.
                    </p>
                    {cats.map(({ c, items, amt }) => (
                      <div key={c}>
                        <p className="mn-sub-h">
                          <span>{expenseCategoryLabel(c)}</span>
                          <span>{fm(amt)}</span>
                        </p>
                        {items.map((e) => (
                          <p key={e.id}>
                            <span>
                              {e.title}, <span className="mn-nb">{e.day ? `day ${e.day}` : "no day"}</span>
                            </span>
                            <span>{fm(e.amountPaise)}</span>
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {payers < rows.length && fold.more}
      </div>
      <p className="mn-note">Tap a name to see where it went. The line on each bar is that person&apos;s own share.</p>
    </>
  );
}
