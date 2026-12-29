"use client";

import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { fmtDateTime } from "@/lib/dates";
import { useCollection } from "@/lib/hooks";
import { balanceCounts, settlePlan } from "@/lib/groups/bigSplit";
import { computeLedger, currencyMeta, currencyOf, formatMoney, stillOwed, type Ledger, type Transfer } from "@/lib/money";
import { removalLine, removals } from "@/lib/moneyTrace";
import type { CurrencyCode, Payment } from "@/lib/types";
import { PaperRow } from "../../paper";
import { Icon } from "../../ui/Icon";
import { useFlip } from "../../ui/motion";
import { RollingNumber } from "../../ui/SlidingTabs";
import { useTripData } from "../TripContext";
import { CollectOnBus, useFold } from "./BigSettle";
import { sentenceCase } from "./CurrencyWallet";
import { waitForQuiet } from "./holdTaps";
import { Face, Sec, useNames } from "./parts";
import { useSettle, useTakeBack } from "./useSettle";

/** Who pays whom, what has been paid, and where each person stands. */
export function Balances({ ledger, cur, onSettle, onCollect, onShare }: { ledger: Ledger; cur: CurrencyCode; /** Your own payment: the bill, open on it */ onSettle: (t: Transfer) => void; /** Someone pays you by UPI: your QR code */ onCollect: (t: Transfer) => void; onShare: () => void }) {
  const { trip, me, expenses, payments } = useTripData();
  const names = useNames();
  const markPaid = useSettle();
  // Expenses and settle-ups taken out of this currency's books, newest first (lib/moneyTrace.ts)
  const moneyLog = useCollection(trip.id, "moneyLog");
  const removed = removals(moneyLog).filter((l) => (l.currency ?? "INR") === cur);
  const owed = stillOwed(ledger.balances, ledger.transfers);
  const fm = (minor: number) => formatMoney(minor, cur);
  // UPI moves rupees only; other currencies settle any way the group likes, then "Mark paid".
  const upi = cur === "INR";

  // What I pay first, then what comes to me, then the rest
  const rank = (t: Transfer) => (t.from === me.id ? 0 : t.to === me.id ? 1 : 2);
  const sorted = [...ledger.transfers].sort((x, y) => rank(x) - rank(y));
  const done = payments.filter((p) => currencyOf(p) === cur).sort((a, b) => b.createdAt - a.createdAt);
  // A big group: many people paying one person are one line to collect on the bus, with the names a tap away
  const plan = settlePlan(sorted);
  const [showNames, setShowNames] = useState(false);
  // What I owe stays in view with the names folded away, with its own button
  const rows = showNames ? sorted : sorted.filter((t) => t.from === me.id || plan.rest.includes(t));
  const paidFold = useFold(done.length, "payments");
  const balanceFold = useFold(trip.members.length, "balances");
  const counts = balanceCounts(ledger.balances);
  // My own balance stays in view when the long list is folded
  const people = balanceFold.more ? [...trip.members.filter((m) => m.id === me.id), ...trip.members.filter((m) => m.id !== me.id)] : trip.members;
  // The bars keep their scale as people settle: measured against the balances before any payment
  const before = computeLedger(trip.members, expenses, [], cur).balances;
  const widest = Math.max(1, ...Object.values(ledger.balances).map(Math.abs), ...Object.values(before).map(Math.abs));
  // Settling up: the paid row leaves and everything under it slides up on a spring
  const box = useRef<HTMLDivElement>(null);
  // A row that has gone, or come back, puts another person's "Mark paid" where the last one was
  const list = rows.map((t) => `${t.from}-${t.to}-${t.amountPaise}`).join();
  const was = useRef(list);
  useLayoutEffect(() => {
    if (was.current !== list) waitForQuiet();
    was.current = list;
  }, [list]);
  useFlip(box, [sorted.map((t) => `${t.from}-${t.to}`).join(), done.length], cur);

  const small = !ledger.transfers.length && owed.length > 0;
  const n = ledger.transfers.length;

  return (
    <>
      <Sec first title={n ? `${n} payment${n > 1 ? "s settle" : " settles"} everything` : small ? "Only small change is left" : "Everything is settled"} />
      {small ? (
        // No single debt is worth a payment, but together they are: said as it is, not as "settled up"
        <p className="mn-note !mt-0">{owed.map((o) => `${o.id === me.id ? "You are" : `${names.plain(o.id)} is`} still owed ${fm(o.amountPaise)}`).join(". ")}, in shares too small to pay one by one. Round it up between you.</p>
      ) : (
        !n && !done.length && <p className="mn-note !mt-0">Nothing left to pay in {sentenceCase(currencyMeta(cur).name)}.</p>
      )}
      {plan.collections.map((c) => (
        <CollectOnBus key={c.to} c={c} cur={cur} lines={showNames} onLines={() => setShowNames((v) => !v)} />
      ))}
      {(rows.length > 0 || done.length > 0) && (
        <div ref={box} className="mn-box !mt-1">
          {rows.map((t) => {
            const toMe = t.to === me.id;
            const fromMe = t.from === me.id;
            return (
              <div key={`${t.from}-${t.to}`} data-flip={`t-${t.from}-${t.to}`} className="mn-pay">
                <div className="mn-pay-row">
                  <Pair from={t.from} to={t.to} />
                  <span>
                    <b>
                      {fromMe ? "You pay" : `${names.plain(t.from)} pays`} {names.you(t.to)}
                    </b>
                    <small>{fm(t.amountPaise)}</small>
                  </span>
                  {fromMe ? (
                    <button type="button" onClick={() => onSettle(t)} className="mn-btn mn-btn-gold">
                      Settle up
                    </button>
                  ) : (
                    !(toMe && upi) && (
                      <button type="button" data-money onClick={() => void markPaid(t, cur)} className="mn-btn mn-btn-line">
                        {toMe ? "Mark received" : "Mark paid"}
                      </button>
                    )
                  )}
                </div>
                {toMe && upi && (
                  <div className="mn-pay-acts">
                    <button type="button" onClick={() => onCollect(t)} className="mn-btn mn-btn-line">
                      Show my UPI QR
                    </button>
                    <button type="button" data-money onClick={() => void markPaid(t, cur)} className="mn-btn mn-btn-line">
                      Mark received
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {done.slice(0, paidFold.shown).map((p) => (
            <PaidRow key={p.id} p={p} />
          ))}
          {paidFold.more}
        </div>
      )}
      <div className="mn-foot">
        <PaperRow onClick={onShare}>Share who pays whom</PaperRow>
      </div>

      <Sec first title="Each person" side={balanceFold.more ? [counts.owe ? `${counts.owe} owe` : "", counts.owed ? `${counts.owed} ${counts.owed === 1 ? "is" : "are"} owed` : "", counts.settled ? `${counts.settled} settled` : ""].filter(Boolean).join(", ") : undefined} />
      <div className="mn-box !mt-1">
        {people.slice(0, balanceFold.shown).map((m) => {
          const net = ledger.balances[m.id] ?? 0;
          const you = m.id === me.id;
          const open = Math.abs(net) >= 50;
          const gotBack = done.filter((p) => names.member(p.to)?.id === m.id).reduce((a, p) => a + p.amountPaise, 0);
          const paidBack = done.filter((p) => names.member(p.from)?.id === m.id).reduce((a, p) => a + p.amountPaise, 0);
          return (
            <div key={m.id} className="mn-pn">
              <div>
                <Face member={m} />
                <div>
                  <b>{you ? "You" : m.name}</b>
                  <small>
                    {/* Each part stays whole when the line is too narrow for all of them */}
                    {[`Paid ${fm(ledger.paid[m.id] ?? 0)}`, `share ${fm(ledger.shares[m.id] ?? 0)}`, gotBack > 0 && `got back ${fm(gotBack)}`, paidBack > 0 && `paid back ${fm(paidBack)}`].filter(Boolean).map((part, i, all) => (
                      <Fragment key={i}>
                        <span className="mn-nb">{i < all.length - 1 ? `${part},` : part}</span>{" "}
                      </Fragment>
                    ))}
                  </small>
                </div>
                <em className={!open ? "mn-nil" : net > 0 ? "mn-pos" : "mn-neg"}>
                  <RollingNumber key={cur} value={Math.abs(net)} format={(v) => fm(Math.round(v))} />
                  <small>{!net ? "settled" : !open ? "small change" : net > 0 ? (you ? "get back" : "gets back") : you ? "owe" : "owes"}</small>
                </em>
              </div>
              <div className="mn-dv" aria-hidden>
                {open && <i style={{ [net > 0 ? "left" : "right"]: "50%", width: `${Math.max(1, (Math.abs(net) / widest) * 50)}%`, background: net > 0 ? "var(--color-success)" : "var(--pp-warn)" }} />}
              </div>
            </div>
          );
        })}
        {balanceFold.more}
      </div>

      {removed.length > 0 && (
        <>
          <Sec title="Removed" side="Kept so nothing leaves unseen" />
          <div className="mn-box !mt-1">
            {removed.slice(0, 8).map((l) => (
              <p key={l.id} className="px-4 py-3 t-body text-ink">
                {removalLine(l, trip.members)}
                <span className="block t-label text-muted">{fmtDateTime(l.at)}</span>
              </p>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** The two people of a payment, as overlapping faces */
function Pair({ from, to }: { from: string; to: string }) {
  const names = useNames();
  return (
    <span className="mn-who" aria-hidden>
      <Face member={names.member(from)} />
      <Face member={names.member(to)} />
    </span>
  );
}

/** A payment that was recorded, with Undo for one marked by mistake. Taking it back is written to the money log. */
function PaidRow({ p }: { p: Payment }) {
  const names = useNames();
  const takeBack = useTakeBack();
  const amount = formatMoney(p.amountPaise, currencyOf(p));
  return (
    <div data-flip={`p-${p.id}`} className="mn-pay">
      <div className="mn-pay-row">
        <Pair from={p.from} to={p.to} />
        <span>
          <b>
            {names.You(p.from)} paid {names.you(p.to)}
          </b>
          <small>{amount}</small>
          <time dateTime={new Date(p.createdAt).toISOString()}>{fmtDateTime(p.createdAt)}</time>
        </span>
        <div className="mn-paid">
          <em>
            <Icon name="check" className="w-4 h-4" strokeWidth={2.4} />
            Paid
          </em>
          <button type="button" aria-label={`Undo this payment of ${amount}`} onClick={() => void takeBack(p)}>
            Undo
          </button>
        </div>
      </div>
    </div>
  );
}
