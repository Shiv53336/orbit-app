"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useCollection } from "@/lib/hooks";
import { computeLedger, currencyOf, formatMoney, phoneCurrency, tripCurrencies, type Ledger, type Transfer } from "@/lib/money";
import { removals } from "@/lib/moneyTrace";
import type { CurrencyCode, Expense } from "@/lib/types";
import { useTripUI, type ExpenseView } from "@/lib/ui-state";
import { PaperRow, Ticket } from "../paper";
import { RollingNumber } from "../ui/SlidingTabs";
import { shareInvite } from "./actions";
import { BalanceTicket } from "./expenses/BalanceTicket";
import { Balances } from "./expenses/Balances";
import { BillScreen } from "./expenses/Bill";
import { Breakdown } from "./expenses/Breakdown";
import { CurrencyWallet, type WalletCard } from "./expenses/CurrencyWallet";
import { ExpenseDetail } from "./expenses/ExpenseDetail";
import { ExpenseList } from "./expenses/ExpenseList";
import { ExpenseSheet } from "./expenses/ExpenseSheet";
import { SummarySheet } from "./expenses/SummarySheet";
import { UpiSheet, type UpiTarget } from "./expenses/UpiSheet";
import { ViewSwitch } from "./expenses/ViewSwitch";
import "./expenses/money.css";
import { useExpenseArt } from "./expenses/parts";
import { useFit } from "../ui/useFit";
import { Removed } from "./expenses/Removed";
import { SoloBills } from "./expenses/SoloBills";
import { AddButton, TabBody, TripHeader } from "./parts";
import { useTripData } from "./TripContext";

const VIEWS: { key: ExpenseView; label: string }[] = [
  { key: "expenses", label: "Expenses" },
  { key: "balances", label: "Balances" },
  { key: "breakdown", label: "Breakdown" },
];

/**
 * What the trip cost and who owes whom: the total on the picture, your own balance on the ticket, then the
 * expenses by day, the balances, and what it went on. The pieces are in ./expenses.
 */
export function ExpensesTab() {
  const { trip, me, expenses, expensesLoading, payments } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [edit, setEdit] = useState<Expense | "new" | null>(null);
  /** "Add expense here" on a stop in the Plan: the new expense starts on that stop */
  const [presetStop, setPresetStop] = useState<string | null>(null);
  useEffect(() => {
    if (!ui.addExpenseAt) return;
    setPresetStop(ui.addExpenseAt);
    setEdit("new");
    setUI({ addExpenseAt: null });
  }, [ui.addExpenseAt, setUI]);
  const [detail, setDetail] = useState<Expense | null>(null);
  const [upi, setUpi] = useState<UpiTarget | null>(null);
  const [summary, setSummary] = useState(false);
  /** The bill is open, on one of my payments when it was opened from there */
  const [bill, setBill] = useState<{ first: { transfer: Transfer; currency: CurrencyCode } | null } | null>(null);
  // "See the bill" in Notifications
  useEffect(() => {
    if (!ui.settleOpen) return;
    setBill({ first: null });
    setUI({ settleOpen: false });
  }, [ui.settleOpen, setUI]);

  // A line in Notifications about one expense opens that one, once the expenses are here
  useEffect(() => {
    const e = ui.openExpense && expenses.find((x) => x.id === ui.openExpense);
    if (!e) return;
    setDetail(e);
    setUI({ openExpense: null });
  }, [ui.openExpense, expenses, setUI]);

  const currencies = useMemo(() => tripCurrencies(expenses, payments, phoneCurrency()), [expenses, payments]);
  const many = currencies.length > 1;
  const cur = ui.expCurrency && currencies.includes(ui.expCurrency) ? ui.expCurrency : currencies[0];
  // The trip's books, one per currency: nothing is converted
  const ledgers = useMemo(() => new Map(currencies.map((c) => [c, computeLedger(trip.members, expenses, payments, c, !!trip.agency)])), [currencies, trip.members, trip.agency, expenses, payments]);
  const ledger = ledgers.get(cur)!;
  const counts = useMemo(() => new Map(currencies.map((c) => [c, expenses.filter((e) => currencyOf(e) === c).length])), [currencies, expenses]);
  const mineOpen = (l: Ledger) => l.transfers.some((t) => t.from === me.id || t.to === me.id);
  const cards: WalletCard[] = currencies.map((c) => ({ currency: c, open: mineOpen(ledgers.get(c)!), totalMinor: ledgers.get(c)!.totalPaise, count: counts.get(c) ?? 0, myNet: ledgers.get(c)!.balances[me.id] ?? 0 }));
  const open = [...ledgers.values()].some(mineOpen);
  // The chosen currency comes first on the bill
  const billCurrencies = useMemo(() => [cur, ...currencies.filter((c) => c !== cur)], [cur, currencies]);

  const none = !expenses.length && !payments.length;
  const loading = !!expensesLoading && none;
  // Who deleted what stays to be read, also when it was all of it
  const moneyLog = useCollection(trip.id, "moneyLog");
  const removed = useMemo(() => removals(moneyLog), [moneyLog]);
  // Just one person on the trip: there's nothing to split yet, so it shows what was spent
  const solo = trip.members.length === 1;
  const artOf = useExpenseArt();
  const heading = useFit<HTMLSpanElement>(ledger.totalPaise, cur, loading);
  // Just saved: shown, whatever the list was showing before
  const landOn = useRef<string | null>(null);
  const [justSaved, setJustSaved] = useState<string | null>(null);
  function saved(e: Pick<Expense, "id" | "category">) {
    landOn.current = e.id;
    setJustSaved(e.id);
    if (ui.expCategory !== "All" && ui.expCategory !== e.category) setUI({ expCategory: "All" });
  }
  useEffect(() => {
    if (!landOn.current || edit) return;
    const row = document.querySelector(`[data-flip="${CSS.escape(landOn.current)}"]`);
    if (!row) return;
    landOn.current = null;
    row.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [expenses, edit, justSaved, ui.expCategory, ui.expCurrency]);

  const bar = useRef<HTMLDivElement>(null);
  /** Where to scroll to once the next view is on the page (setting it sooner is lost while the old one goes) */
  const landAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    const page = bar.current?.closest("main");
    if (page && landAt.current !== null) page.scrollTop = landAt.current;
    landAt.current = null;
  }, [ui.expView]);
  function setView(v: ExpenseView) {
    if (v === ui.expView) return;
    // Scrolled down a long list, the next view starts at its own top, right under the switch
    const tabs = bar.current;
    const page = tabs?.closest("main");
    const before = tabs?.previousElementSibling;
    if (tabs && page && before) {
      const top = before.getBoundingClientRect().bottom - page.getBoundingClientRect().top + page.scrollTop;
      const stuck = top - (parseFloat(getComputedStyle(tabs).top) || 0);
      if (page.scrollTop > stuck) landAt.current = stuck;
    }
    setUI({ expView: v });
  }

  return (
    <>
      <TabBody>
        <TripHeader
          title="Expenses"
          action={<AddButton onClick={() => setEdit("new")} label="Add expense" />}
          pill={many ? `Trip total in ${cur}` : "Trip total"}
          heading={
            loading ? (
              <span className="mn-total mn-wait" role="status" aria-label="Loading the expenses" />
            ) : (
              <span ref={heading} className="mn-fit">
                <span data-fit className="mn-total">
                  {/* key: another currency starts fresh instead of rolling from this one's figure */}
                  <RollingNumber key={cur} value={ledger.totalPaise} format={(n) => formatMoney(Math.round(n), cur)} />
                </span>
              </span>
            )
          }
          // With nothing logged, or nobody to share with, the trip's dates as on the other tabs
          sub={none || solo ? undefined : `Your share is ${formatMoney(ledger.shares[me.id] ?? 0, cur)}`}
        />
        {loading ? <TicketWait /> : <BalanceTicket ledger={ledger} cur={cur} many={many} count={counts.get(cur) ?? 0} open={open} emptied={removed.length > 0} onSettle={() => setBill({ first: null })} onAdd={() => setEdit("new")} onInvite={() => void shareInvite(trip)} />}
        <SoloBills />
        {none && !loading && <Removed list={removed} />}
        {!none && (
          <>
            {many && <CurrencyWallet cards={cards} value={cur} onChange={(c) => setUI({ expCurrency: c })} />}
            <ViewSwitch options={VIEWS} value={ui.expView} onChange={setView} label="Expenses view" barRef={bar} />
            <div key={ui.expView} className="animate-fade-up [animation-duration:0.18s]">
              {ui.expView === "expenses" && <ExpenseList cur={cur} many={many} artOf={artOf} show={justSaved} onOpen={setDetail} onAll={() => setUI({ expCategory: "All" })} />}
              {ui.expView === "balances" && <Balances ledger={ledger} cur={cur} onSettle={(t) => setBill({ first: { transfer: t, currency: cur } })} onCollect={(t) => setUpi({ transfer: t, mode: "collect" })} onShare={() => setSummary(true)} />}
              {ui.expView === "breakdown" && (
                <Breakdown
                  ledger={ledger}
                  cur={cur}
                  onCategory={(c) => {
                    setUI({ expCategory: c });
                    setView("expenses");
                  }}
                />
              )}
            </div>
            <div className="mn-foot">{ui.expView === "expenses" && <PaperRow onClick={() => setSummary(true)}>Share summary</PaperRow>}</div>
          </>
        )}
      </TabBody>

      {edit && (
        <ExpenseSheet
          key={edit === "new" ? `new-${presetStop ?? ""}` : edit.id}
          expense={edit === "new" ? null : edit}
          atStop={edit === "new" ? presetStop : null}
          startCurrency={none ? null : cur}
          onSaved={saved}
          onClose={() => {
            setEdit(null);
            setPresetStop(null);
          }}
        />
      )}
      {detail && (
        <ExpenseDetail
          expense={detail}
          art={artOf(detail)}
          onClose={() => setDetail(null)}
          onEdit={(e) => {
            setDetail(null);
            setEdit(e);
          }}
        />
      )}
      {bill && (
        <BillScreen
          currencies={billCurrencies}
          first={bill.first}
          covered={!!upi}
          onClose={() => setBill(null)}
          onUpi={(transfer, mode) => setUpi({ transfer, mode })}
          onCrowd={() => {
            setBill(null);
            setView("balances");
          }}
        />
      )}
      {/* After the bill, so it opens over it */}
      {upi && <UpiSheet target={upi} quiet={!!bill} onClose={() => setUpi(null)} />}
      {summary && <SummarySheet currencies={currencies} onClose={() => setSummary(false)} />}
    </>
  );
}

/** The ticket while the expenses are on their way: no word about them, since nothing is known yet. */
function TicketWait() {
  return (
    <Ticket className="mn-tk" stub={<div className="mn-wait-tk"><i /></div>}>
      <div className="mn-wait-tk" aria-hidden>
        <i />
        <i />
      </div>
    </Ticket>
  );
}
