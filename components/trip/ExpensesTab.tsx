"use client";

import { notifyTrip } from "@/lib/push";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import { copyText, shareOrCopy } from "@/lib/clipboard";
import { dayDate, fmtDateTime, fmtMonthDay, tripPhase } from "@/lib/dates";
import { useBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { compressReceipt } from "@/lib/image";
import {
  computeLedger,
  currencyForLocale,
  currencyOf,
  CURRENCY_META,
  expenseShares,
  formatBytes,
  formatINR,
  formatMoney,
  paiseToInput,
  parseRupees,
  splitByUnits,
  splitLabel,
  tripCurrencies,
  type Ledger,
  type Transfer,
} from "@/lib/money";
import { isNative } from "@/lib/native";
import { dayOfStop, deleteExpense, removeWithUndo } from "@/lib/ops";
import { qrPath } from "@/lib/qr";
import { repo } from "@/lib/repo";
import { CATEGORY_STYLE, expenseCategoryLabel } from "@/lib/theme";
import { CURRENCIES, EXPENSE_CATEGORIES, type CurrencyCode, type DocFile, type Expense, type ExpenseCategory, type Member, type SplitMode } from "@/lib/types";
import { useTripUI, type ExpenseView } from "@/lib/ui-state";
import { isValidUpi, normalizeUpi, upiPayUrl } from "@/lib/upi";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { IconButton } from "../ui/Button";
import { Stepper } from "../ui/Stepper";
import { Checkbox } from "../ui/Toggle";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";
import { ExpensesArt } from "../ui/EmptyArt";
import { EmptyCard, FilterPill, SectionLabel, Segmented, TabBody, TripHeader, useStopIndex } from "./parts";
import { RollingNumber } from "../ui/SlidingTabs";
import { BalanceHero } from "./expenses/BalanceHero";
import { CurrencyWallet, type WalletCard } from "./expenses/CurrencyWallet";
import { dayPick, parsePick, StopPickerField, type StopPick } from "./StopPicker";
import { memberName, useTripData } from "./TripContext";
import { shareInvite } from "./actions";

const VIEWS: { key: ExpenseView; label: string }[] = [
  { key: "expenses", label: "Expenses" },
  { key: "balances", label: "Balances" },
  { key: "breakdown", label: "Breakdown" },
];

type UpiTarget = { transfer: Transfer; mode: "pay" | "collect" };

export function ExpensesTab() {
  const { trip, me, expenses, payments } = useTripData();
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
  const body = useRef<HTMLElement>(null);
  const currencies = useMemo(() => tripCurrencies(expenses, payments), [expenses, payments]);
  const cur = ui.expCurrency && currencies.includes(ui.expCurrency) ? ui.expCurrency : currencies[0];
  const ledger = useMemo(() => computeLedger(trip.members, expenses, payments, cur), [trip.members, expenses, payments, cur]);
  const fm = (minor: number) => formatMoney(minor, cur);

  const myNet = ledger.balances[me.id] ?? 0;
  // Just one person on the trip: there's nothing to split yet, so show what was spent
  const solo = trip.members.length === 1;
  // Who you pay, or who pays you: the same transfers the Balances view settles with
  const mine = ledger.transfers.filter((t) => t.from === me.id || t.to === me.id);
  const who = mine.map((t) => (t.from === me.id ? `${fm(t.amountPaise)} to ${memberName(trip, t.to).split(" ")[0]}` : `${fm(t.amountPaise)} from ${memberName(trip, t.from).split(" ")[0]}`)).join(" · ");
  // One wallet card per currency, each with its own total and your own balance in it
  const cards = useMemo<WalletCard[]>(
    () =>
      currencies.map((c) => {
        const l = computeLedger(trip.members, expenses, payments, c);
        return { currency: c, totalMinor: l.totalPaise, count: expenses.filter((e) => currencyOf(e) === c).length, myNet: l.balances[me.id] ?? 0 };
      }),
    [currencies, trip.members, expenses, payments, me.id],
  );

  function setView(v: ExpenseView) {
    setUI({ expView: v });
  }

  return (
    <>
      <TripHeader title="Expenses" />
      <TabBody bodyRef={body}>
        <div className="px-3.5 pt-2 pb-1 flex items-end justify-between gap-2.5">
          <div className="min-w-0">
            <p className="t-label font-semibold uppercase tracking-[0.08em] text-muted truncate">{trip.name}</p>
            <h2 className="t-hero text-ink mt-0.5">Expenses</h2>
          </div>
          <button
            type="button"
            onClick={() => setEdit("new")}
            className="press shrink-0 min-h-11 pl-3 pr-4 rounded-full bg-navy dark:bg-orbit-600 text-white t-body font-semibold inline-flex items-center gap-1.5 shadow-[0_8px_18px_-8px_rgba(20,33,61,0.6)]"
          >
            <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
            Add expense
          </button>
        </div>
        {expenses.length === 0 && payments.length === 0 ? (
          <div className="p-3.5">
            <ExpensesEmpty solo={solo} onAdd={() => setEdit("new")} onInvite={() => void shareInvite(trip)} />
          </div>
        ) : (
        <div className="px-3.5 pt-3 space-y-3.5">
          <div className="px-0.5">
            <CurrencyWallet cards={cards} value={cur} onChange={(c) => setUI({ expCurrency: c })} />
          </div>
          {solo ? (
            <section className="relative overflow-hidden rounded-[28px] bg-hero text-white p-4.5 shadow-deep space-y-3">
              <span aria-hidden className="absolute -right-16 -top-20 w-56 h-56 rounded-full border-2 border-gold-400/20" />
              <div className="relative flex items-center justify-between gap-2">
                <p className="t-label font-semibold uppercase tracking-[0.08em] text-hero-muted">Total trip spend</p>
                <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/20 t-label font-semibold text-gold-400">Solo</span>
              </div>
              <div className="relative">
                <p className="t-display text-white">
                  <RollingNumber key={cur} value={ledger.totalPaise} format={(n) => fm(Math.round(n))} />
                </p>
                <p className="t-label font-semibold text-hero-muted mt-0.5">
                  {cards.find((c) => c.currency === cur)?.count ?? 0} {cards.find((c) => c.currency === cur)?.count === 1 ? "expense" : "expenses"} · just you on this trip
                </p>
              </div>
              <div className="relative grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void shareInvite(trip)} className="press min-h-12 px-3 rounded-[14px] bg-gold-400 text-ongold t-label font-semibold">
                  Invite your group
                </button>
                <button type="button" onClick={() => setSummary(true)} className="press min-h-12 px-3 rounded-[14px] bg-white/10 hover:bg-white/15 text-white t-label font-semibold border border-white/20 inline-flex items-center justify-center gap-1.5">
                  <Icon name="chat" className="w-4 h-4" strokeWidth={1.9} />
                  Share summary
                </button>
              </div>
            </section>
          ) : (
            <BalanceHero
              cur={cur}
              myNet={myNet}
              who={who}
              totalMinor={ledger.totalPaise}
              shareMinor={ledger.shares[me.id] ?? 0}
              onSettle={() => setView("balances")}
              onSummary={() => setSummary(true)}
            />
          )}

          <Segmented options={VIEWS} value={ui.expView} onChange={setView} label="Expenses view" className="mt-1" />

          <div key={ui.expView} className="space-y-3.5 animate-fade-up [animation-duration:0.18s] pb-4">
            {ui.expView === "expenses" && <ExpenseFeed cur={cur} many={currencies.length > 1} onOpen={setDetail} />}
            {ui.expView === "balances" && <Balances ledger={ledger} cur={cur} onUpi={setUpi} />}
            {ui.expView === "breakdown" && <Breakdown ledger={ledger} cur={cur} />}
          </div>
        </div>
        )}
      </TabBody>

      {edit && (
        <ExpenseSheet
          key={edit === "new" ? `new-${presetStop ?? ""}` : edit.id}
          expense={edit === "new" ? null : edit}
          atStop={edit === "new" ? presetStop : null}
          onClose={() => {
            setEdit(null);
            setPresetStop(null);
          }}
        />
      )}
      {detail && (
        <ExpenseDetail
          expense={detail}
          onClose={() => setDetail(null)}
          onEdit={(e) => {
            setDetail(null);
            setEdit(e);
          }}
        />
      )}
      {upi && <UpiSheet target={upi} onClose={() => setUpi(null)} />}
      {summary && <SummarySheet currencies={currencies} onClose={() => setSummary(false)} />}
    </>
  );
}

/** No expenses or payments yet: what the tab does, and the first expense one tap away. */
function ExpensesEmpty({ solo, onAdd, onInvite }: { solo: boolean; onAdd: () => void; onInvite: () => void }) {
  return (
    <div className="bg-card rounded-[26px] border border-line shadow-xs px-5 pt-5 pb-6 text-center">
      <ExpensesArt />
      <h2 className="mt-3.5 t-headline text-ink">No expenses yet</h2>
      <p className="t-body text-muted mt-1.5 mx-auto max-w-[290px]">Log the taxi, the hotel or a coffee stop. Orbit splits it with your group and shows who owes whom.</p>
      <button type="button" onClick={onAdd} className={buttonCls({ variant: "primary", size: "lg", className: "mt-5 px-6" })}>
        <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
        Log first expense
      </button>
      {/* Alone on the trip, there's no one to split with yet */}
      {solo && (
        <button type="button" onClick={onInvite} className="mt-2 mx-auto min-h-11 px-4 t-label font-semibold text-orbit-700 flex items-center justify-center">
          Invite your group to split costs
        </button>
      )}
    </div>
  );
}

function dayHeader(trip: { startDate: string; days: { title: string }[] }, day: number | null) {
  if (!day) return "Outside the trip days";
  return `Day ${day} · ${fmtMonthDay(dayDate(trip, day))} — ${trip.days[day - 1]?.title ?? ""}`;
}

function ExpenseFeed({ cur, many, onOpen }: { cur: CurrencyCode; many: boolean; onOpen: (e: Expense) => void }) {
  const { trip, me, expenses } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const stops = useStopIndex();
  // With more than one currency, the list follows the card in front of the wallet
  const filtered = expenses.filter((e) => (!many || currencyOf(e) === cur) && (ui.expCategory === "All" || e.category === ui.expCategory));
  const groups = useMemo(() => {
    const m = new Map<number, Expense[]>();
    for (const e of filtered) m.set(e.day ?? 0, [...(m.get(e.day ?? 0) ?? []), e]);
    return [...m.entries()].sort((a, b) => (a[0] || 999) - (b[0] || 999)).map(([d, items]) => ({ day: d || null, items: items.sort((a, b) => b.createdAt - a.createdAt) }));
  }, [filtered]);
  // Rows rise in one after another; only the first ten wait their turn
  let n = 0;
  const nextI = () => Math.min(10, n++);

  return (
    <>
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-3.5 px-3.5">
        {(["All", ...EXPENSE_CATEGORIES] as const).map((c) => (
          <FilterPill key={c} active={ui.expCategory === c} onClick={() => setUI({ expCategory: c })}>
            {c === "All" ? "All" : (
              <>
                <Icon name={CATEGORY_STYLE[c].icon} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                {expenseCategoryLabel(c)}
              </>
            )}
          </FilterPill>
        ))}
      </div>
      {groups.length === 0 ? (
        <EmptyCard
          title={ui.expCategory === "All" ? (many ? `No expenses in ${cur} yet` : "No expenses yet") : `No expenses in ${expenseCategoryLabel(ui.expCategory)}`}
          hint="Tap Add expense to log a trip expense. It splits instantly."
        />
      ) : (
        <div key={`${cur}-${ui.expCategory}`} className="space-y-4">
          {groups.map((g) => (
            <div key={g.day ?? 0} className="space-y-2 stagger">
              <h3 className="t-label font-semibold text-muted px-1 truncate" style={{ "--i": nextI() } as CSSProperties}>
                {dayHeader(trip, g.day)}
              </h3>
              {g.items.map((e) => {
                const cat = CATEGORY_STYLE[e.category] ?? CATEGORY_STYLE.Misc;
                const at = e.stopId ? stops.get(e.stopId) : undefined;
                // Your own part at a glance: what you lent if you paid, or your share if someone else did
                const mine = expenseShares(e, trip.members)[me.id] ?? 0;
                const yours = e.paidBy === me.id ? (e.amountPaise - mine > 0 ? `you lent ${formatMoney(e.amountPaise - mine, currencyOf(e))}` : "you paid") : mine ? `your share ${formatMoney(mine, currencyOf(e))}` : "not in this one";
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => onOpen(e)}
                    style={{ "--i": nextI() } as CSSProperties}
                    className="press w-full text-left bg-card rounded-[18px] p-3.5 border border-line shadow-xs hover:border-orbit-400 transition-colors flex items-start gap-3"
                  >
                    <span className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", cat.soft)}>
                      <Icon name={cat.icon} className="w-5 h-5" strokeWidth={1.9} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-start justify-between gap-2">
                        <span className="t-body font-semibold text-ink truncate">{e.title}</span>
                        <span className="shrink-0 text-right">
                          <span className="block t-body font-semibold tabular-nums text-ink">{formatMoney(e.amountPaise, currencyOf(e))}</span>
                          <span className={cn("block t-label tabular-nums", e.paidBy === me.id ? "font-semibold text-orbit-600" : "font-medium text-muted")}>{yours}</span>
                        </span>
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 mt-0.5 t-label">
                        <span className="text-muted">
                          Paid by <strong className="text-ink font-semibold">{memberName(trip, e.paidBy)}</strong>
                        </span>
                        <span className="text-muted" aria-hidden>·</span>
                        <span className="text-orbit-700 font-semibold">{splitLabel(e, trip.members).text}</span>
                      </span>
                      {(at || e.receipt) && (
                        <span className="flex flex-wrap items-center gap-1.5 mt-2">
                          {at && (
                            <span className="px-2 py-0.5 rounded-lg bg-well text-muted t-label font-semibold truncate max-w-[220px]">
                              <Icon name="pin" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                              Day {at.day} · {at.stop.place}
                            </span>
                          )}
                          {e.receipt && (
                            <span className="px-2 py-0.5 rounded-lg bg-orbit-50 text-orbit-700 t-label font-semibold">
                              <Icon name="paperclip" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                              Receipt
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function Balances({ ledger, cur, onUpi }: { ledger: Ledger; cur: CurrencyCode; onUpi: (t: UpiTarget) => void }) {
  const { trip, me, user, payments } = useTripData();
  const fm = (minor: number) => formatMoney(minor, cur);
  // UPI moves rupees only; other currencies settle any way the group likes, then "Mark paid".
  const upi = cur === "INR";

  async function markPaid(t: Transfer) {
    await repo().add(trip.id, "payments", { id: newId(), tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, currency: cur, createdAt: Date.now(), createdBy: user.id });
    toast(`Settled ${fm(t.amountPaise)} (${memberName(trip, t.from)} → ${memberName(trip, t.to)})`);
  }

  return (
    <>
      <div className="space-y-2.5">
        <SectionLabel right={ledger.transfers.length > 0 ? <span className="t-label text-muted">{ledger.transfers.length === 1 ? "1 payment settles it" : `${ledger.transfers.length} payments settle it`}</span> : undefined}>
          Who pays whom
        </SectionLabel>
        {ledger.transfers.length === 0 ? (
          <div className="bg-orbit-50 border border-orbit-100 rounded-2xl p-5 text-center space-y-1">
            <p className="t-title text-orbit-700 flex items-center justify-center gap-2">
              <Icon name="check" className="w-5 h-5" strokeWidth={2.8} />
              Everyone is settled up
            </p>
            <p className="t-label text-muted">Nothing left to pay in {trip.name}.</p>
          </div>
        ) : (
          <div className="bg-card rounded-2xl border border-line divide-y divide-line px-4">
            {[...ledger.transfers]
              .sort((x, y) => Number(y.from === me.id || y.to === me.id) - Number(x.from === me.id || x.to === me.id))
              .map((t) => {
                const toMe = t.to === me.id;
                const fromMe = t.from === me.id;
                const mine = toMe || fromMe;
                return (
                  <div key={`${t.from}-${t.to}`} className="py-3.5 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className={cn("flex-1 min-w-0 flex items-center gap-1.5 t-body text-ink", mine ? "font-semibold" : "font-semibold")}>
                        <span className="truncate">{fromMe ? "You" : memberName(trip, t.from).split(" ")[0]}</span>
                        <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.6} />
                        <span className="truncate">{toMe ? "you" : memberName(trip, t.to).split(" ")[0]}</span>
                      </span>
                      <span className="t-body font-semibold tabular-nums text-ink shrink-0">{fm(t.amountPaise)}</span>
                      {!mine && (
                        <button type="button" onClick={() => markPaid(t)} className="min-h-11 pl-2 t-label font-semibold text-orbit-600 shrink-0">
                          Mark paid
                        </button>
                      )}
                    </div>
                    {mine && (
                      <div className="grid grid-cols-2 gap-2">
                        {upi && fromMe && (
                          <button type="button" onClick={() => onUpi({ transfer: t, mode: "pay" })} className="min-h-12 rounded-xl bg-orbit-600 text-white t-label font-semibold">
                            Pay with UPI
                          </button>
                        )}
                        {upi && toMe && (
                          <button type="button" onClick={() => onUpi({ transfer: t, mode: "collect" })} className="min-h-12 rounded-xl bg-card border-[1.5px] border-orbit-600 text-orbit-600 t-label font-semibold">
                            Show my UPI QR
                          </button>
                        )}
                        <button type="button" onClick={() => markPaid(t)} className={cn("min-h-12 rounded-xl bg-card border border-line text-ink t-label font-semibold", !upi && "col-span-2")}>
                          {toMe ? "Mark received" : "Mark paid"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <SectionLabel>Member balances</SectionLabel>
        {trip.members.map((m) => {
          const net = ledger.balances[m.id] ?? 0;
          const paid = ledger.paid[m.id] ?? 0;
          const share = ledger.shares[m.id] ?? 0;
          return (
            <div key={m.id} className="bg-card rounded-2xl p-3 border border-line flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar member={m} className="w-9 h-9 t-label" />
                <div className="min-w-0">
                  <p className="t-label font-semibold text-ink truncate">
                    {m.name}
                    {m.id === me.id ? " (You)" : ""}
                  </p>
                  <p className="t-label font-semibold text-muted tabular-nums">
                    Paid {fm(paid)} · Share {fm(share)}
                  </p>
                </div>
              </div>
              <span className={cn("t-label font-semibold tabular-nums shrink-0", net >= 50 ? "text-orbit-600" : net <= -50 ? "text-gold-800" : "text-muted")}>
                {net >= 50 ? `+${fm(net)}` : net <= -50 ? fm(net) : "Settled"}
              </span>
            </div>
          );
        })}
      </div>

      {payments.some((p) => currencyOf(p) === cur) && (
        <div className="space-y-2">
          <SectionLabel>Recorded payments</SectionLabel>
          {payments
            .filter((p) => currencyOf(p) === cur)
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((p) => (
              <div key={p.id} className="bg-card rounded-2xl px-3 py-2.5 border border-line flex items-center justify-between gap-2 t-label">
                <span className="min-w-0 truncate">
                  <strong className="text-ink">{memberName(trip, p.from)}</strong> paid <strong className="text-ink">{memberName(trip, p.to)}</strong>
                  <span className="block t-label text-muted">{fmtDateTime(p.createdAt)}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="font-semibold tabular-nums text-ink">{fm(p.amountPaise)}</span>
                  <IconButton
                    icon="x"
                    tone="plain"
                    label={`Remove this payment of ${fm(p.amountPaise)}`}
                    className="-my-2 -mr-2"
                    iconClassName="w-4 h-4"
                    onClick={async () => {
                      const undo = await removeWithUndo(trip.id, "payments", p);
                      toast("Payment removed · balances updated", { label: "Undo", run: () => void undo() });
                    }}
                  />
                </span>
              </div>
            ))}
        </div>
      )}
    </>
  );
}

function Breakdown({ ledger, cur }: { ledger: Ledger; cur: CurrencyCode }) {
  const { trip, expenses: all } = useTripData();
  const expenses = all.filter((e) => currencyOf(e) === cur);
  const formatINR = (minor: number) => formatMoney(minor, cur);
  const total = ledger.totalPaise;
  const cats = EXPENSE_CATEGORIES.map((c) => ({ c, amt: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amountPaise, 0) })).sort((a, b) => b.amt - a.amt);
  const byDay = new Map<number, number>();
  for (const e of expenses) if (e.day) byDay.set(e.day, (byDay.get(e.day) ?? 0) + e.amountPaise);
  const days = [...byDay.entries()].sort((a, b) => a[0] - b[0]);
  const maxDay = Math.max(1, ...days.map((d) => d[1]));
  const activeDays = Math.max(1, days.length);

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {[
          { lbl: "Per day", val: formatINR(Math.round(total / activeDays / 100) * 100) },
          { lbl: "Top spend", val: cats[0]?.amt ? expenseCategoryLabel(cats[0].c).split(" ")[0] : "—", accent: true },
          { lbl: "Per person", val: formatINR(Math.round(total / Math.max(1, trip.members.length) / 100) * 100) },
        ].map((s) => (
          <div key={s.lbl} className="bg-card rounded-2xl p-2.5 border border-line text-center">
            <p className="t-label font-semibold text-muted">{s.lbl}</p>
            <p className={cn("t-label font-semibold tabular-nums mt-0.5 truncate", s.accent ? "text-orbit-600" : "text-ink")}>{s.val}</p>
          </div>
        ))}
      </div>
      <div className="bg-card rounded-2xl p-4 border border-line shadow-xs space-y-3">
        <h2 className="t-label font-semibold text-ink">Spend by category</h2>
        {cats.map(({ c, amt }) => {
          const pct = total ? Math.round((amt / total) * 100) : 0;
          return (
            <div key={c} className="space-y-1">
              <div className="flex items-center justify-between t-label font-semibold">
                <span className="text-ink">
                  <Icon name={CATEGORY_STYLE[c].icon} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                  {expenseCategoryLabel(c)}
                </span>
                <span className="tabular-nums text-ink">
                  {formatINR(amt)} <span className="text-muted font-semibold">({pct}%)</span>
                </span>
              </div>
              <div className="w-full h-2 bg-well rounded-full overflow-hidden">
                <div className="h-full rounded-full bg-orbit-600 transition-all duration-300" style={{ width: `${Math.max(2, pct)}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <WhoPaid ledger={ledger} cur={cur} />

      <div className="bg-card rounded-2xl p-4 border border-line shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="t-label font-semibold text-ink">Spend by day</h2>
          <span className="t-label font-semibold text-muted">
            {cur} ({CURRENCY_META[cur].symbol.trim()})
          </span>
        </div>
        {days.length ? (
          days.map(([d, amt]) => (
            <div key={d} className="flex items-center gap-2.5 t-label">
              <span className="w-11 font-semibold text-muted shrink-0">Day {d}</span>
              <div className="flex-1 h-3 bg-well rounded-full overflow-hidden">
                <div className="h-full bg-orbit-600 rounded-full transition-all duration-300" style={{ width: `${Math.max(6, Math.round((amt / maxDay) * 100))}%` }} />
              </div>
              <span className="w-16 text-right font-semibold tabular-nums text-ink shrink-0">{formatINR(amt)}</span>
            </div>
          ))
        ) : (
          <p className="t-label text-muted text-center py-3">No daily spend logged yet.</p>
        )}
      </div>
    </>
  );
}

// ---------------- add / edit ----------------

function latestExpense(expenses: Expense[]): Expense | null {
  return expenses.reduce<Expense | null>((a, e) => (!a || e.createdAt > a.createdAt ? e : a), null);
}

/** The trip's last currency; the first expense uses the phone's region (₹ in India, € in France…). */
function lastUsedCurrency(expenses: Expense[]): CurrencyCode {
  const latest = latestExpense(expenses);
  return latest ? currencyOf(latest) : currencyForLocale(typeof navigator === "undefined" ? undefined : navigator.language);
}

/** The category this person picked last on this trip; Food for their first one. */
function lastUsedCategory(expenses: Expense[], userId: string): ExpenseCategory {
  const mine = latestExpense(expenses.filter((e) => e.createdBy === userId));
  return mine && (EXPENSE_CATEGORIES as readonly string[]).includes(mine.category) ? mine.category : "Food";
}

const SPLIT_MODES: SplitMode[] = ["equal", "exact", "shares"];

function ExpenseSheet({ expense, atStop = null, onClose }: { expense: Expense | null; atStop?: string | null; onClose: () => void }) {
  const { trip, me, user, expenses } = useTripData();
  const [, setUI] = useTripUI(trip.id);
  const phase = tripPhase(trip, new Date());
  const [amount, setAmount] = useState(expense ? paiseToInput(expense.amountPaise) : "");
  const [currency, setCurrency] = useState<CurrencyCode>(() => (expense ? currencyOf(expense) : lastUsedCurrency(expenses)));
  const [title, setTitle] = useState(expense?.title ?? "");
  const [category, setCategory] = useState<ExpenseCategory>(() => expense?.category ?? lastUsedCategory(expenses, user.id));
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? me.id);
  const [where, setWhere] = useState<StopPick>(() => {
    if (expense?.stopId && dayOfStop(trip, expense.stopId)) return expense.stopId;
    if (!expense && atStop && dayOfStop(trip, atStop)) return atStop;
    if (expense) return expense.day ? dayPick(expense.day) : "";
    return dayPick(phase.phase === "live" ? phase.day : 1);
  });
  const [mode, setMode] = useState<SplitMode>(expense?.splitMode ?? "equal");
  const [among, setAmong] = useState<string[]>(() => {
    const valid = (expense?.splitAmong ?? []).filter((id) => trip.members.some((m) => m.id === id));
    return valid.length ? valid : trip.members.map((m) => m.id);
  });
  const [exact, setExact] = useState<Record<string, string>>(() =>
    Object.fromEntries(trip.members.map((m) => [m.id, expense?.exactShares?.[m.id] ? paiseToInput(expense.exactShares[m.id]) : ""])),
  );
  const [units, setUnits] = useState<Record<string, number>>(() =>
    Object.fromEntries(trip.members.map((m) => [m.id, expense?.splitMode === "shares" ? Math.max(0, Math.floor(expense.shareUnits?.[m.id] ?? 0)) : 1])),
  );
  const [receipt, setReceipt] = useState<{ blob: Blob; bytes: number } | null>(null);
  const [dropReceipt, setDropReceipt] = useState(false);
  const [busy, setBusy] = useState(false);
  const existingReceipt = dropReceipt ? null : expense?.receipt ?? null;
  const receiptPreview = useObjectUrl(receipt?.blob ?? null);
  const existingUrl = useBlobUrl(existingReceipt?.blobKey);

  const fm = (minor: number) => formatMoney(minor, currency);
  const sym = CURRENCY_META[currency].symbol.trim();
  const paise = parseRupees(amount) ?? 0;
  const equalShares = paise && among.length ? expenseShares({ amountPaise: paise, splitAmong: among, paidBy } as Expense, trip.members) : {};
  const exactPaise = Object.fromEntries(Object.entries(exact).map(([id, v]) => [id, v.trim() ? parseRupees(v) ?? 0 : 0]));
  const exactSum = Object.values(exactPaise).reduce((s, v) => s + v, 0);
  const remaining = paise - exactSum;
  const unitRows = trip.members.map((m) => [m.id, units[m.id] ?? 0] as [string, number]).filter(([, n]) => n > 0);
  const totalUnits = unitRows.reduce((s, [, n]) => s + n, 0);
  const unitShares = paise && totalUnits ? splitByUnits(paise, unitRows) : {};
  const valid = paise > 0 && (mode === "equal" ? among.length > 0 : mode === "exact" ? remaining === 0 && exactSum > 0 : totalUnits > 0);

  function toggle(id: string) {
    setAmong((a) => (a.includes(id) ? (a.length > 1 ? a.filter((x) => x !== id) : a) : [...a, id]));
  }

  function bump(id: string, by: number) {
    setUnits((u) => ({ ...u, [id]: Math.min(9, Math.max(0, (u[id] ?? 0) + by)) }));
  }

  async function pickReceipt(file: File | undefined) {
    if (!file) return;
    try {
      const { blob } = await compressReceipt(file);
      setReceipt({ blob, bytes: blob.size });
      setDropReceipt(false);
      toast(`Receipt compressed: ${formatBytes(file.size)} → ${formatBytes(blob.size)}`);
    } catch {
      toastError("Couldn't read that image");
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!valid) {
      if (mode === "exact" && remaining !== 0) toast(`Exact shares must total ${fm(paise)}`);
      if (mode === "shares" && !totalUnits) toast("Give at least one person a share");
      return;
    }
    setBusy(true);
    try {
      const id = expense?.id ?? newId();
      let file: DocFile | null = existingReceipt;
      if ((dropReceipt || receipt) && expense?.receipt) await repo().deleteBlob(expense.receipt.blobKey);
      if (receipt) {
        const blobKey = `receipt-${trip.id}-${id}-${Date.now().toString(36)}`;
        await repo().putBlob(blobKey, receipt.blob);
        file = { blobKey, name: `receipt-${title.trim().replace(/\W+/g, "-").slice(0, 30) || id}.jpg`, mime: receipt.blob.type || "image/jpeg", bytes: receipt.bytes };
      }
      const { stopId, day } = parsePick(trip, where);
      const data = {
        // The description is optional: an expense with none is named after its category
        title: title.trim() || category,
        amountPaise: paise,
        currency,
        category,
        paidBy,
        splitMode: mode,
        splitAmong: mode === "equal" ? among : mode === "exact" ? Object.keys(exactPaise).filter((k) => exactPaise[k] > 0) : unitRows.map(([id]) => id),
        exactShares: mode === "exact" ? Object.fromEntries(Object.entries(exactPaise).filter(([, v]) => v > 0)) : null,
        shareUnits: mode === "shares" ? Object.fromEntries(unitRows) : null,
        day,
        stopId,
        receipt: file,
      };
      if (expense) await repo().update(trip.id, "expenses", expense.id, data);
      else {
        await repo().add(trip.id, "expenses", { ...data, id, tripId: trip.id, createdAt: Date.now(), createdBy: user.id });
        notifyTrip(trip.id, "expense", { id });
      }
      toast(expense ? "Expense updated" : `Added ${data.title} (${fm(paise)})`);
      // Bring the saved expense's currency card to the front, so the new row is in the list
      setUI({ expCurrency: currency });
      onClose();
    } catch (err) {
      toastError(`Couldn't save: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const receiptUrl = receipt ? receiptPreview : existingUrl;

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">{expense ? "Edit expense" : "Add expense"}</span>
          <span className="block t-label text-muted mt-0.5">Everyone on the trip sees it right away</span>
        </span>
      }
      footer={
        <button type="submit" form="expense-form" disabled={busy || !valid} className={primaryBtn}>
          {busy ? "Saving…" : expense ? "Save changes" : paise ? `Save expense · ${fm(paise)}` : "Save expense"}
        </button>
      }
    >
      <form id="expense-form" onSubmit={save} className="space-y-4">
        <div className="flex items-center gap-2 bg-card rounded-[18px] pl-4 pr-2 py-1.5 shadow-lift border-[1.5px] border-line focus-within:border-orbit-600 transition-colors">
          <span className="t-hero text-muted shrink-0" aria-hidden>
            {sym}
          </span>
          <label htmlFor="ex-amount" className="sr-only">
            Amount
          </label>
          <input
            id="ex-amount"
            required
            autoFocus={!expense}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            className="min-w-0 flex-1 min-h-14 bg-transparent t-hero tabular-nums text-ink placeholder:text-placeholder focus:outline-none"
          />
          <select
            aria-label="Currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="shrink-0 min-h-11 px-2.5 rounded-xl bg-well border border-line t-label font-semibold text-ink focus:outline-none focus:border-orbit-600"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls} htmlFor="ex-title">
            What for (optional)
          </label>
          <input id="ex-title" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Taxi, dinner, museum tickets" className={inputCls} />
        </div>

        <div>
          <span className={labelCls} id="ex-cat-label">
            Category
          </span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="ex-cat-label">
            {EXPENSE_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                aria-pressed={category === c}
                className={cn(
                  "press min-h-11 px-3 rounded-[13px] t-label font-semibold border inline-flex items-center gap-1.5 transition-colors",
                  category === c ? "bg-navy dark:bg-orbit-600 text-white border-navy dark:border-orbit-600 shadow-xs" : "bg-well text-muted border-line",
                )}
              >
                <Icon name={CATEGORY_STYLE[c].icon} className="w-3.5 h-3.5" />
                {expenseCategoryLabel(c)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className={labelCls} id="ex-payer-label">
            Paid by
          </span>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 py-1" role="radiogroup" aria-labelledby="ex-payer-label">
            {trip.members.map((m) => {
              const on = paidBy === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPaidBy(m.id)}
                  className={cn("press shrink-0 min-w-16 px-1 py-1.5 rounded-2xl flex flex-col items-center gap-1.5 t-label font-semibold transition-colors", on ? "text-ink" : "text-muted")}
                >
                  <Avatar member={m} className={cn("w-11 h-11 t-body transition-shadow", on && "ring-[2.5px] ring-orbit-600 ring-offset-2 ring-offset-card")} />
                  <span className="max-w-20 truncate">{m.id === me.id ? "You" : m.name.split(" ")[0]}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="ex-where">
            Day & stop
          </label>
          <StopPickerField id="ex-where" value={where} onChange={setWhere} allowDays generalLabel="No specific day" title="Which day & stop?" />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="t-label text-muted">Split</span>
            {mode === "shares" && totalUnits > 0 && (
              <span className="t-label font-semibold text-muted tabular-nums">
                {totalUnits} share{totalUnits === 1 ? "" : "s"} in all
              </span>
            )}
          </div>
          <Segmented
            label="How to split"
            options={SPLIT_MODES.map((m) => ({ key: m, label: m === "equal" ? "Equal" : m === "exact" ? `Exact (${sym})` : "Shares" }))}
            value={mode}
            onChange={setMode}
          />
          <div className="bg-card rounded-[18px] border border-line shadow-xs divide-y divide-line">
            {mode === "equal" &&
              trip.members.map((m) => {
                const on = among.includes(m.id);
                return (
                  <label key={m.id} className="flex items-center gap-3 min-h-14 px-3 py-2 cursor-pointer">
                    <Checkbox checked={on} onChange={() => toggle(m.id)} label={`Split with ${m.name}`} />
                    <Avatar member={m} className="w-8 h-8 t-label" />
                    <span className="flex-1 min-w-0">
                      <span className={cn("block t-body font-semibold truncate", on ? "text-ink" : "text-muted")}>{m.name}</span>
                      {!on && <span className="block t-label font-semibold text-muted">Not in this one</span>}
                    </span>
                    <span className="t-label font-semibold tabular-nums text-orbit-700 shrink-0">{on ? fm(equalShares[m.id] ?? 0) : "—"}</span>
                  </label>
                );
              })}
            {mode === "exact" && (
              <>
                {trip.members.map((m) => (
                  <div key={m.id} className="flex items-center gap-3 min-h-14 px-3 py-2">
                    <Avatar member={m} className="w-8 h-8 t-label" />
                    <span className="flex-1 min-w-0 t-body font-semibold text-ink truncate">{m.name}</span>
                    <input
                      inputMode="decimal"
                      aria-label={`${m.name}'s share`}
                      value={exact[m.id] ?? ""}
                      onChange={(e) => setExact((x) => ({ ...x, [m.id]: e.target.value }))}
                      placeholder="0"
                      className="w-24 min-h-11 px-2.5 rounded-xl bg-well border border-control text-right text-base font-semibold tabular-nums text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-600"
                    />
                  </div>
                ))}
                <p className={cn("px-3 py-2.5 t-label font-semibold text-right tabular-nums", remaining === 0 && paise > 0 ? "text-success" : "text-gold-800")}>
                  {remaining === 0 && paise > 0 ? "Adds up" : `Remaining: ${fm(remaining)}`}
                </p>
              </>
            )}
            {mode === "shares" &&
              trip.members.map((m) => {
                const n = units[m.id] ?? 0;
                return (
                  <div key={m.id} className="flex items-center gap-3 min-h-14 px-3 py-1.5">
                    <Avatar member={m} className={cn("w-8 h-8 t-label transition-opacity", !n && "opacity-60")} />
                    <span className="flex-1 min-w-0">
                      <span className={cn("block t-body font-semibold truncate", n ? "text-ink" : "text-muted")}>{m.name}</span>
                      <span className={cn("block t-label font-semibold tabular-nums", n ? "text-orbit-700" : "text-muted")}>{n ? (paise ? fm(unitShares[m.id] ?? 0) : "—") : "Not in this one"}</span>
                    </span>
                    <Stepper value={n} onChange={(v) => bump(m.id, v - n)} min={0} max={9} decLabel={`One share less for ${m.name}`} incLabel={`One share more for ${m.name}`} className="shrink-0">
                      <span className="sr-only">{m.name}: </span>
                      {n}
                      <span className="sr-only"> share{n === 1 ? "" : "s"}</span>
                    </Stepper>
                  </div>
                );
              })}
          </div>
          {mode === "shares" && (
            <p className="t-label text-muted px-1">
              Give a couple or a family 2+ shares, or someone a bigger room.{" "}
              {totalUnits ? (
                <strong className="text-ink tabular-nums">{paise ? `≈${fm(Math.round(paise / totalUnits))} a share` : ""}</strong>
              ) : (
                <strong className="text-gold-800">Add at least one share.</strong>
              )}
            </p>
          )}
        </div>

        <div className="p-3 rounded-[18px] bg-card border border-line shadow-xs flex items-center justify-between gap-2.5">
          <span className="flex items-center gap-2.5 min-w-0">
            {receiptUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={receiptUrl} alt="Receipt" className="w-10 h-10 rounded-xl object-cover shrink-0" />
            ) : (
              <span className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-700 flex items-center justify-center shrink-0">
                <Icon name="paperclip" className="w-5 h-5" />
              </span>
            )}
            <span className="min-w-0">
              <span className="block t-label font-semibold text-ink">{receipt || existingReceipt ? "Receipt attached" : "Attach a receipt photo"}</span>
              <span className="block t-label text-muted truncate">
                {receipt ? `Compressed to ${formatBytes(receipt.bytes)}` : existingReceipt ? formatBytes(existingReceipt.bytes) : "Auto-compressed on this device"}
              </span>
            </span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            {(receipt || existingReceipt) && (
              <button
                type="button"
                onClick={() => {
                  setReceipt(null);
                  setDropReceipt(true);
                }}
                className="min-h-11 px-1 t-label font-semibold text-danger"
              >
                Remove
              </button>
            )}
            <label className="press min-h-11 px-3.5 rounded-xl bg-navy dark:bg-orbit-600 text-white t-label font-semibold inline-flex items-center cursor-pointer focus-within:ring-2 focus-within:ring-orbit-400">
              {receipt || existingReceipt ? "Replace" : "Add"}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  void pickReceipt(f);
                }}
              />
            </label>
          </span>
        </div>
      </form>
    </Sheet>
  );
}

function useObjectUrl(blob: Blob | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

function ExpenseDetail({ expense, onClose, onEdit }: { expense: Expense; onClose: () => void; onEdit: (e: Expense) => void }) {
  const { trip, expenses } = useTripData();
  const stops = useStopIndex();
  const e = expenses.find((x) => x.id === expense.id) ?? expense;
  const formatINR = (minor: number) => formatMoney(minor, currencyOf(e));
  const shares = expenseShares(e, trip.members);
  const receiptUrl = useBlobUrl(e.receipt?.blobKey);
  const at = e.stopId ? stops.get(e.stopId) : undefined;

  async function remove() {
    const undo = await deleteExpense(trip, e);
    toast(`Deleted “${e.title}” (${formatINR(e.amountPaise)})`, { label: "Undo", run: () => void undo() });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={<span className="inline-block px-2 py-0.5 rounded-md bg-orbit-50 text-orbit-700 t-label font-semibold"><Icon name={CATEGORY_STYLE[e.category]?.icon ?? "bag"} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
{expenseCategoryLabel(e.category)}</span>}>
      <div className="-mt-2">
        <h3 className="t-title text-ink">{e.title}</h3>
        <p className="t-label text-muted mt-0.5">{at ? `Day ${at.day} · ${at.stop.place}` : e.day ? dayHeader(trip, e.day) : "No specific day"}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-well rounded-2xl p-3 border border-line min-w-0">
          <p className="t-label font-semibold text-muted">Total paid</p>
          <p className="t-headline tabular-nums text-ink mt-0.5 truncate">{formatINR(e.amountPaise)}</p>
        </div>
        <div className="bg-well rounded-2xl p-3 border border-line min-w-0">
          <p className="t-label font-semibold text-muted">Paid by</p>
          <p className="t-headline text-orbit-700 mt-0.5 truncate">{memberName(trip, e.paidBy)}</p>
        </div>
      </div>
      <div className="space-y-2">
        <p className="t-label font-semibold text-muted">Per-member breakdown · {splitLabel(e, trip.members).text}</p>
        <div className="bg-well rounded-2xl p-3 border border-line divide-y divide-line/60">
          {Object.entries(shares).map(([id, amt]) => (
            <div key={id} className="py-1.5 flex items-center justify-between t-label">
              <span className="font-semibold text-ink">
                {memberName(trip, id)}
                {e.splitMode === "shares" && e.shareUnits?.[id] ? <span className="text-muted font-semibold"> × {e.shareUnits[id]}</span> : null}
              </span>
              <span className="font-semibold tabular-nums text-ink">{formatINR(amt)}</span>
            </div>
          ))}
        </div>
      </div>
      {e.receipt && (
        <div className="space-y-2">
          <p className="t-label font-semibold text-muted">Attached receipt · {formatBytes(e.receipt.bytes)} on this device</p>
          <div className="rounded-2xl overflow-hidden border border-line bg-card flex justify-center p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {receiptUrl ? <img src={receiptUrl} alt="Receipt" className="max-h-72 w-auto rounded-xl" /> : <div className="h-40 w-full bg-well animate-pulse rounded-xl" />}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => onEdit(e)} className="py-3 rounded-2xl bg-well hover:bg-line text-ink t-label font-semibold transition">
          Edit
        </button>
        <button type="button" onClick={remove} className="py-3 rounded-2xl bg-danger-tint hover:bg-danger-line/50 text-danger border border-danger-line t-label font-semibold transition">
          Delete Expense
        </button>
      </div>
    </Sheet>
  );
}

// ---------------- UPI ----------------

function QrCode({ text }: { text: string }) {
  const { size, d } = useMemo(() => qrPath(text), [text]);
  return (
    <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} className="w-[168px] h-[168px] block" shapeRendering="crispEdges" role="img" aria-label="UPI payment QR code">
      <rect x="-2" y="-2" width={size + 4} height={size + 4} fill="#fff" />
      <path d={d} fill="#0f172a" />
    </svg>
  );
}

/** Settle up asks for your UPI ID here, the first time someone pays you in rupees (not at sign-up). */
function AddUpiId({ onSaved }: { onSaved: (vpa: string) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const error = value.trim() && !isValidUpi(value) ? "Use the format name@bank, like yourname@upi" : null;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!value.trim() || error) return;
    setBusy(true);
    try {
      const u = await auth().updateProfile({ upiId: normalizeUpi(value) });
      await repo().syncMemberProfile(u);
      onSaved(u.upiId ?? normalizeUpi(value));
      toast("UPI ID saved to your profile");
    } catch (err) {
      toastError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="rounded-2xl bg-gold-50 border border-gold-200 p-3 space-y-2">
      <label htmlFor="settle-upi" className="block t-label text-ink">
        Add your UPI ID to show a QR
      </label>
      <div className="flex gap-2">
        <input
          id="settle-upi"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="yourname@upi"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="email"
          aria-invalid={!!error}
          className={cn(inputCls, "flex-1 min-w-0")}
        />
        <button type="submit" disabled={busy || !value.trim() || !!error} className={buttonCls({ variant: "primary", size: "md", className: "shrink-0" })}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
      <p className={cn("t-label", error ? "text-danger" : "text-muted")}>{error ?? "Saved to your profile; you can change it there later."}</p>
    </form>
  );
}

function UpiSheet({ target, onClose }: { target: UpiTarget; onClose: () => void }) {
  const { trip, user, me } = useTripData();
  const { transfer: t, mode } = target;
  const payee: Member | undefined = trip.members.find((m) => m.id === t.to);
  const payer = memberName(trip, t.from);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const vpa = mode === "collect" ? (justAdded ?? me.upiId ?? user.upiId ?? null) : (payee?.upiId ?? null);
  const url = vpa && payee ? upiPayUrl({ upiId: vpa, name: payee.name, amountPaise: t.amountPaise, note: `Orbit: ${trip.name}` }) : null;
  const onPhone = isNative() || (typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent));

  async function settle() {
    await repo().add(trip.id, "payments", { id: newId(), tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, createdAt: Date.now(), createdBy: user.id });
    toast(`Settled ${formatINR(t.amountPaise)} (${payer} → ${payee?.name ?? "member"})`);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block t-label font-semibold text-muted">Settle up with UPI</span>
          <span className="block">{mode === "collect" ? `${payer} pays you` : `Pay ${payee?.name ?? "member"}`}</span>
        </span>
      }
    >
      <p className="t-label text-muted -mt-2">{mode === "collect" ? `Let ${payer} scan this with any UPI app — amount is filled in.` : "Opens your UPI app with the amount filled in. You confirm the payment there."}</p>
      <div className="text-center py-2 bg-well rounded-2xl border border-line">
        <p className="t-label font-semibold text-muted">Settlement amount</p>
        <p className="t-headline tabular-nums text-orbit-600 mt-0.5">{formatINR(t.amountPaise)}</p>
      </div>
      {url && vpa ? (
        <>
          {(mode === "collect" || !onPhone) && (
            <div className="flex flex-col items-center space-y-2">
              <div className="p-3 bg-card rounded-2xl border border-line shadow-xs">
                <QrCode text={url} />
              </div>
              {mode === "pay" && <p className="t-label text-muted">Scan with the UPI app on your phone</p>}
            </div>
          )}
          <div className="flex items-center justify-center gap-2">
            <span className="flex items-center gap-2 bg-well px-3 py-1.5 rounded-xl border border-line">
              <span className="t-label font-semibold text-ink">{vpa}</span>
              <button
                type="button"
                onClick={async () => toast((await copyText(vpa)) ? `Copied UPI ID: ${vpa}` : vpa)}
                className="t-label font-semibold text-orbit-600 hover:underline"
              >
                Copy
              </button>
            </span>
          </div>
          {mode === "pay" && onPhone && (
            <a href={url} className={buttonCls({ variant: "primary", size: "lg", full: true })}>
              Open UPI app (GPay / PhonePe / Paytm)
              <Icon name="external" className="w-4 h-4" />
            </a>
          )}
        </>
      ) : mode === "collect" ? (
        <AddUpiId onSaved={setJustAdded} />
      ) : (
        <p className="t-label text-gold-800 bg-gold-50 border border-gold-200 rounded-xl p-3">
          {`${payee?.name ?? "They"} hasn't added a UPI ID yet. Pay them any way you like, then mark it settled.`}
        </p>
      )}
      <button type="button" onClick={settle} className={buttonCls({ variant: "primary", size: "lg", full: true })}>
        {mode === "collect" ? `${payer} paid — mark settled` : "I've paid — mark settled"}
      </button>
    </Sheet>
  );
}

function SummarySheet({ currencies, onClose }: { currencies: CurrencyCode[]; onClose: () => void }) {
  const { trip, expenses, payments } = useTripData();
  const n = Math.max(1, trip.members.length);
  const lines = [`🧭 *${trip.name} — Expense Summary*`];
  for (const c of currencies) {
    const l = computeLedger(trip.members, expenses, payments, c);
    const fm = (minor: number) => formatMoney(minor, c);
    const tag = currencies.length > 1 ? ` (${c})` : "";
    lines.push(
      ...(currencies.length > 1 ? ["", `*${CURRENCY_META[c].symbol.trim()} ${c}*`] : []),
      `Total Trip Spend${tag}: *${fm(l.totalPaise)}*`,
      `Per person: *${fm(Math.round(l.totalPaise / n))}*`,
      "",
      `💸 *Simplified Settlements${tag}:*`,
      ...(l.transfers.length ? l.transfers.map((t) => `• ${memberName(trip, t.from)} → ${memberName(trip, t.to)}: *${fm(t.amountPaise)}*`) : ["✅ Everyone is all settled!"]),
    );
  }
  lines.push("", "_Tracked via Orbit_");
  const text = lines.join("\n");

  async function copy() {
    toast((await copyText(text)) ? "WhatsApp summary copied" : "Couldn't copy — select the text instead");
    onClose();
  }

  async function share() {
    const r = await shareOrCopy({ title: `${trip.name} expenses`, text });
    if (r === "copied") toast("Summary copied — paste it in WhatsApp");
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">WhatsApp Group Summary</span>
          <span className="block t-label font-semibold text-muted">Clean breakdown ready to paste</span>
        </span>
      }
    >
      <pre className="whitespace-pre-wrap font-sans t-label bg-success-tint/70 text-ink p-3.5 rounded-2xl border border-success-line/70 max-h-60 overflow-y-auto no-scrollbar select-text">{text}</pre>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={copy} className="min-h-12 rounded-2xl bg-card border border-line hover:bg-well text-ink t-body font-semibold transition flex items-center justify-center gap-2">
          <Icon name="chat" className="w-[18px] h-[18px] text-orbit-600" strokeWidth={1.9} />
          Copy for WhatsApp
        </button>
        <button type="button" onClick={share} className={buttonCls({ variant: "primary", size: "lg" })}>
          <Icon name="share" className="w-[18px] h-[18px]" strokeWidth={2} />
          Share…
        </button>
      </div>
    </Sheet>
  );
}

/** Who paid how much, against an even share: the quick answer to "who's been carrying the trip?" */
function WhoPaid({ ledger, cur }: { ledger: Ledger; cur: CurrencyCode }) {
  const { trip, me } = useTripData();
  const rows = trip.members.map((m) => ({ m, paid: ledger.paid[m.id] ?? 0, share: ledger.shares[m.id] ?? 0 })).sort((a, b) => b.paid - a.paid);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.paid, r.share)));
  if (!ledger.totalPaise) return null;
  return (
    <div className="bg-card rounded-2xl p-4 border border-line shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="t-label font-semibold text-ink">Who paid</h2>
        <span className="t-label text-muted">Line = their share</span>
      </div>
      {rows.map(({ m, paid, share }) => (
        <div key={m.id} className="space-y-1">
          <div className="flex items-center justify-between t-label">
            <span className="font-semibold text-ink truncate">{m.id === me.id ? "You" : m.name}</span>
            <span className="tabular-nums font-semibold text-ink">{formatMoney(paid, cur)}</span>
          </div>
          <div className="relative w-full h-2 bg-well rounded-full">
            <div className="h-full rounded-full bg-orbit-600" style={{ width: `${Math.max(paid ? 2 : 0, (paid / max) * 100)}%` }} />
            <span className="absolute -top-1 w-0.5 h-4 rounded-full bg-gold-500" style={{ left: `calc(${(share / max) * 100}% - 1px)` }} aria-hidden />
          </div>
        </div>
      ))}
    </div>
  );
}
