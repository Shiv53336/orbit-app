"use client";

import { splitByDefault } from "@/lib/agency";
import { track } from "@/lib/analytics";
import { guessCategory } from "@/lib/expenseGuess";
import { editLines, expenseEdit, removalEntry, removalLine, removals, withEdit } from "@/lib/moneyTrace";
import { notifyTrip } from "@/lib/push";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { auth } from "@/lib/auth";
import { copyText, shareOrCopy } from "@/lib/clipboard";
import { canShareText } from "@/lib/share";
import { dayDate, fmtDateTime, fmtMonthDay, tripPhase } from "@/lib/dates";
import { useBlobUrl, useCollection } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { compressReceipt } from "@/lib/image";
import {
  coinOf,
  stillOwed,
  amountChars,
  amountNote,
  computeLedger,
  currencyForLocale,
  currencyOf,
  currencyMeta,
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
  settlementId,
} from "@/lib/money";
import { isNative } from "@/lib/native";
import { UNDO_MS, dayOfStop, deleteExpense, removeWithUndo } from "@/lib/ops";
import { qrPath } from "@/lib/qr";
import { repo } from "@/lib/repo";
import { CATEGORY_STYLE, expenseCategoryLabel } from "@/lib/theme";
import { CURRENCIES, EXPENSE_CATEGORIES, type CurrencyCode, type DocFile, type Expense, type ExpenseCategory, type Member, type SplitMode } from "@/lib/types";
import { useTripUI, type ExpenseView } from "@/lib/ui-state";
import { NO_UPI_APP, openUpi, isValidUpi, normalizeUpi, upiPayUrl } from "@/lib/upi";
import { Avatar } from "../ui/Avatar";
import { Icon, type IconName } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls } from "../ui/form";
import { ExpensesArt } from "../ui/EmptyArt";
import { AddButton, TabBody, TripHeader, useStopIndex } from "./parts";
import { RollingNumber } from "../ui/SlidingTabs";
import { useFlip } from "../ui/motion";
import { balanceCounts, collectionLine, settlePlan } from "@/lib/groups/bigSplit";
import { BalanceHero, HERO_MUTED, HeroCard, heroBtn } from "./expenses/BalanceHero";
import { CollectOnBus, useFold } from "./expenses/BigSettle";
import { CurrencyWallet, sentenceCase, type WalletCard } from "./expenses/CurrencyWallet";
import { ViewSwitch } from "./expenses/ViewSwitch";
import { CAT_TINT, fieldLabel, listCard, slab } from "./expenses/look";
import { dayPick, parsePick, StopPickerField, type StopPick } from "./StopPicker";
import { memberName, useTripData } from "./TripContext";
import { shareInvite } from "./actions";

const VIEWS: { key: ExpenseView; label: string }[] = [
  { key: "expenses", label: "Expenses" },
  { key: "balances", label: "Balances" },
  { key: "breakdown", label: "Breakdown" },
];

type UpiTarget = { transfer: Transfer; mode: "pay" | "collect" };

/**
 * A settle-up is told to the two people it is between, once the Undo has gone: the server sends nothing for a
 * payment that was taken back (lib/notify.ts).
 */
function tellPaid(tripId: string, paymentId: string) {
  setTimeout(() => notifyTrip(tripId, "payment", { id: paymentId }), UNDO_MS + 1500);
}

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
  // In a big group the person who paid is owed by dozens: one line ("85 people owe RM 1.40 each"), not a screen of names
  const owedByMany = settlePlan(mine).collections.find((c) => c.to === me.id);
  const who = owedByMany
    ? [collectionLine(owedByMany, fm), ...mine.filter((t) => t.from === me.id).map((t) => `${fm(t.amountPaise)} to ${memberName(trip, t.to).split(" ")[0]}`)].join(" · ")
    : mine.map((t) => (t.from === me.id ? `${fm(t.amountPaise)} to ${memberName(trip, t.to).split(" ")[0]}` : `${fm(t.amountPaise)} from ${memberName(trip, t.from).split(" ")[0]}`)).join(" · ");
  // One wallet card per currency, each with its own total and your own balance in it
  const cards = useMemo<WalletCard[]>(
    () =>
      currencies.map((c) => {
        const l = computeLedger(trip.members, expenses, payments, c);
        return { currency: c, totalMinor: l.totalPaise, count: expenses.filter((e) => currencyOf(e) === c).length, myNet: l.balances[me.id] ?? 0 };
      }),
    [currencies, trip.members, expenses, payments, me.id],
  );

  const curCount = cards.find((c) => c.currency === cur)?.count ?? 0;

  function setView(v: ExpenseView) {
    setUI({ expView: v });
  }

  return (
    <>
      <TabBody bodyRef={body}>
        <TripHeader title="Expenses" action={expenses.length || payments.length ? <AddButton onClick={() => setEdit("new")} label="Add expense" /> : undefined} />
        {expenses.length === 0 && payments.length === 0 ? (
          <div className="p-4">
            <ExpensesEmpty solo={solo} onAdd={() => setEdit("new")} onInvite={() => void shareInvite(trip)} />
          </div>
        ) : (
          <>
            {currencies.length > 1 && (
              <div className="px-4.5 mt-4">
                <CurrencyWallet cards={cards} value={cur} onChange={(c) => setUI({ expCurrency: c })} />
              </div>
            )}
            <div className="px-4 pt-2 pb-6">
              {solo ? (
                <HeroCard label="Total trip spend">
                  <div className="relative z-[1] flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="t-label font-semibold" style={HERO_MUTED}>
                        Total trip spend
                      </p>
                      <p className="t-hero text-white mt-1">
                        <RollingNumber key={cur} value={ledger.totalPaise} format={(n) => fm(Math.round(n))} />
                      </p>
                      <p className="t-label font-semibold mt-1" style={HERO_MUTED}>
                        {curCount} {curCount === 1 ? "expense" : "expenses"} · just you on this trip
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/20 t-label font-semibold text-gold-400 shrink-0">Solo</span>
                  </div>
                  <div className="relative z-[1] grid grid-cols-2 gap-2 mt-3.5">
                    <button type="button" onClick={() => void shareInvite(trip)} className={heroBtn("main")}>
                      Invite your group
                    </button>
                    <button type="button" onClick={() => setSummary(true)} className={heroBtn("glass")}>
                      <Icon name="chat" className="w-[18px] h-[18px]" strokeWidth={2} />
                      Share summary
                    </button>
                  </div>
                </HeroCard>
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

              <ViewSwitch options={VIEWS} value={ui.expView} onChange={setView} label="Expenses view" className="mt-4 mb-3" />

              <div key={ui.expView} className="animate-fade-up [animation-duration:0.18s]">
                {ui.expView === "expenses" && <ExpenseFeed cur={cur} many={currencies.length > 1} onOpen={setDetail} />}
                {ui.expView === "balances" && <Balances ledger={ledger} cur={cur} onUpi={setUpi} />}
                {ui.expView === "breakdown" && <Breakdown ledger={ledger} cur={cur} />}
              </div>
            </div>
          </>
        )}
      </TabBody>

      {edit && (
        <ExpenseSheet
          key={edit === "new" ? `new-${presetStop ?? ""}` : edit.id}
          expense={edit === "new" ? null : edit}
          atStop={edit === "new" ? presetStop : null}
          startCurrency={expenses.length || payments.length ? cur : null}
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
    <div className="bg-card rounded-3xl border border-line shadow-xs px-5 pt-5 pb-6 text-center">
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
  // A new expense drops in and the rows under it make room on a spring (FLIP); a filter or another currency doesn't animate
  const list = useRef<HTMLDivElement>(null);
  useFlip(list, [filtered.map((e) => e.id).join()], `${cur}-${ui.expCategory}`);
  // Rows rise in one after another; only the first ten wait their turn
  let n = 0;
  const nextI = () => Math.min(10, n++);

  return (
    <>
      {/* Category filter (.fpills): white pills, the chosen one navy */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 py-0.5 mb-3" role="group" aria-label="Show a category">
        {(["All", ...EXPENSE_CATEGORIES] as const).map((c) => {
          const on = ui.expCategory === c;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              onClick={() => setUI({ expCategory: c })}
              className={cn(
                "relative shrink-0 min-h-[38px] px-3.5 rounded-full border t-label font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors duration-200",
                // 44 px to tap, 38 px to see
                "before:absolute before:-inset-y-[3px] before:inset-x-0 before:content-['']",
                on ? "bg-navy dark:bg-orbit-600 border-navy dark:border-orbit-600 text-white" : "bg-card border-line text-muted",
              )}
            >
              {c !== "All" && <Icon name={CATEGORY_STYLE[c].icon} className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />}
              {c === "All" ? "All" : expenseCategoryLabel(c)}
            </button>
          );
        })}
      </div>
      {groups.length === 0 ? (
        <div className="bg-card rounded-card border border-line p-[18px] text-center t-body font-semibold text-muted">
          {ui.expCategory === "All" ? (many ? `No expenses in ${cur} yet` : "No expenses yet") : `No expenses in ${expenseCategoryLabel(ui.expCategory)} yet`}
          <span className="block t-label font-semibold mt-0.5">Tap Add to log one. It splits right away.</span>
        </div>
      ) : (
        <div key={`${cur}-${ui.expCategory}`} ref={list}>
          {groups.map((g, gi) => (
            <div key={g.day ?? 0} className="stagger">
              <h3 data-flip={`day-${g.day ?? 0}`} className={cn("t-label font-semibold text-muted mx-1 mb-2", gi ? "mt-3.5" : "")} style={{ "--i": nextI() } as CSSProperties}>
                {dayHeader(trip, g.day)}
              </h3>
              {g.items.map((e) => {
                const at = e.stopId ? stops.get(e.stopId) : undefined;
                const c = currencyOf(e);
                // Your own part at a glance: what you lent if you paid, or your share if someone else did
                const mine = expenseShares(e, trip.members)[me.id] ?? 0;
                const yours = e.paidBy === me.id ? (e.amountPaise - mine > 0 ? `you lent ${formatMoney(e.amountPaise - mine, c)}` : "you paid") : mine ? `your share ${formatMoney(mine, c)}` : "not in this one";
                return (
                  <button
                    key={e.id}
                    data-flip={e.id}
                    type="button"
                    onClick={() => onOpen(e)}
                    style={{ "--i": nextI() } as CSSProperties}
                    className="long-row press w-full text-left bg-card rounded-2xl p-[13px] mb-2 border border-line shadow-xs hover:border-orbit-400 transition-colors flex items-start gap-3"
                  >
                    <span className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", CAT_TINT[e.category] ?? CAT_TINT.Misc)}>
                      <Icon name={(CATEGORY_STYLE[e.category] ?? CATEGORY_STYLE.Misc).icon} className="w-5 h-5" strokeWidth={2} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-start justify-between gap-2">
                        <span className="t-body font-bold text-ink min-w-0 line-clamp-2">{e.title}</span>
                        <span className="shrink-0 text-right">
                          <span className="block t-body font-semibold tabular-nums text-ink">{formatMoney(e.amountPaise, c)}</span>
                          <span className={cn("block t-label tabular-nums", e.paidBy === me.id ? "font-semibold text-orbit-600" : "font-semibold text-muted")}>{yours}</span>
                        </span>
                      </span>
                      <span className="block mt-0.5 t-label font-semibold text-muted">
                        Paid by <strong className="text-ink font-bold">{e.paidBy === me.id ? "You" : memberName(trip, e.paidBy)}</strong> · <span className="text-orbit-600 font-semibold">{splitLabel(e, trip.members).text}</span>
                      </span>
                      {(at || e.receipt) && (
                        <span className="flex flex-wrap items-center gap-1.5 mt-2">
                          {at && (
                            <span className="px-2 py-0.5 rounded-lg bg-well text-muted t-label font-bold max-w-full inline-flex items-start gap-1">
                              <Icon name="pin" className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span className="min-w-0 break-words">
                                Day {at.day} · {at.stop.place}
                              </span>
                            </span>
                          )}
                          {e.receipt && (
                            <span className="px-2 py-0.5 rounded-lg bg-orbit-50 text-orbit-600 t-label font-bold inline-flex items-center gap-1">
                              <Icon name="paperclip" className="w-3.5 h-3.5 shrink-0" />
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
  // Expenses and settle-ups taken out of this currency's books, newest first (lib/moneyTrace.ts)
  const moneyLog = useCollection(trip.id, "moneyLog");
  const removed = removals(moneyLog).filter((l) => (l.currency ?? "INR") === cur);
  const owed = stillOwed(ledger.balances, ledger.transfers);
  const fm = (minor: number) => formatMoney(minor, cur);
  // UPI moves rupees only; other currencies settle any way the group likes, then "Mark paid".
  const upi = cur === "INR";

  async function markPaid(t: Transfer) {
    // The same id on the payer's and the receiver's phone, so both tapping records it once (lib/money.ts settlementId)
    const id = settlementId(t, cur, payments);
    await repo().add(trip.id, "payments", { id, tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, currency: cur, createdAt: Date.now(), createdBy: user.id });
    tellPaid(trip.id, id);
    toast(`Settled ${fm(t.amountPaise)} (${memberName(trip, t.from)} → ${memberName(trip, t.to)})`, { label: "Undo", run: () => void repo().remove(trip.id, "payments", id) });
  }

  const sorted = [...ledger.transfers].sort((x, y) => Number(y.from === me.id || y.to === me.id) - Number(x.from === me.id || x.to === me.id));
  const mine = payments.filter((p) => currencyOf(p) === cur).sort((a, b) => b.createdAt - a.createdAt);
  // A big group: many people paying one person are one line to collect on the bus, with the names a tap away
  const plan = settlePlan(sorted);
  const [names, setNames] = useState(false);
  // What I owe stays in view with the names folded away, with its own pay buttons
  const rows = names ? sorted : sorted.filter((t) => t.from === me.id || plan.rest.includes(t));
  const paidFold = useFold(mine.length, "payments");
  const balanceFold = useFold(trip.members.length, "balances");
  const counts = balanceCounts(ledger.balances);
  // My own balance stays in view when the long list is folded
  const balanceRows = balanceFold.more ? [...trip.members.filter((m) => m.id === me.id), ...trip.members.filter((m) => m.id !== me.id)] : trip.members;
  // Settling up: the paid row leaves, everything under it slides up on a spring and the figures roll
  const box = useRef<HTMLDivElement>(null);
  useFlip(box, [sorted.map((t) => `${t.from}-${t.to}`).join(), mine.length], cur);

  return (
    <div ref={box}>
      <div className={slab}>
        <h3 className="t-label font-semibold text-ink">Who pays whom</h3>
        {ledger.transfers.length > 0 && <span className="t-label font-semibold text-muted">{ledger.transfers.length === 1 ? "1 payment settles it" : `${ledger.transfers.length} payments settle it`}</span>}
      </div>
      {plan.collections.map((c) => (
        <CollectOnBus key={c.to} c={c} cur={cur} lines={names} onLines={() => setNames((v) => !v)} />
      ))}
      {ledger.transfers.length === 0 && owed.length > 0 ? (
        // No single debt is worth a payment, but together they are: said as it is, not as "settled up"
        <div className="bg-card border border-line rounded-card p-[18px] text-center">
          <p className="t-body font-semibold text-ink">Only small change is left</p>
          <p className="t-label font-semibold text-muted mt-0.5">
            {owed.map((o) => `${o.id === me.id ? "You are" : `${memberName(trip, o.id)} is`} still owed ${fm(o.amountPaise)}`).join(". ")}, in shares too small to pay one by one. Round it up between you.
          </p>
        </div>
      ) : ledger.transfers.length === 0 ? (
        <div className="bg-success-tint border border-success-line rounded-card p-[18px] text-center">
          <p className="t-body font-semibold text-success flex items-center justify-center gap-2">
            <Icon name="check" className="w-[18px] h-[18px]" strokeWidth={2.8} />
            Everyone is settled up
          </p>
          <p className="t-label font-semibold text-muted mt-0.5">Nothing left to pay in {sentenceCase(currencyMeta(cur).name)}.</p>
        </div>
      ) : rows.length === 0 ? null : (
        <div className={listCard}>
          {rows.map((t, k) => {
            const toMe = t.to === me.id;
            const fromMe = t.from === me.id;
            const own = toMe || fromMe;
            return (
              <div key={`${t.from}-${t.to}`} data-flip={`t-${t.from}-${t.to}`} className={cn("px-4 py-3.5", k > 0 && "border-t border-line")}>
                <div className="flex items-center gap-2">
                  <span className={cn("flex-1 min-w-0 flex items-center gap-1.5 t-body text-ink", own ? "font-semibold" : "font-semibold")}>
                    <span className="truncate">{fromMe ? "You" : memberName(trip, t.from).split(" ")[0]}</span>
                    <Icon name="chevronRight" className="w-[15px] h-[15px] shrink-0" strokeWidth={2.6} />
                    <span className="truncate">{toMe ? "you" : memberName(trip, t.to).split(" ")[0]}</span>
                  </span>
                  <span className="t-body font-semibold tabular-nums text-ink shrink-0">{fm(t.amountPaise)}</span>
                  {!own && (
                    <button type="button" onClick={() => markPaid(t)} className="min-h-11 pl-2 t-label font-semibold text-orbit-600 shrink-0">
                      Mark paid
                    </button>
                  )}
                </div>
                {own && (
                  <div className="grid grid-cols-2 gap-2 mt-2.5">
                    {upi && fromMe && (
                      <button type="button" onClick={() => onUpi({ transfer: t, mode: "pay" })} className="press min-h-[46px] rounded-xl bg-navy dark:bg-orbit-600 text-white t-label font-semibold">
                        Pay with UPI
                      </button>
                    )}
                    {upi && toMe && (
                      <button type="button" onClick={() => onUpi({ transfer: t, mode: "collect" })} className="press min-h-[46px] rounded-xl bg-card border-[1.5px] border-orbit-600 text-orbit-600 t-label font-semibold">
                        Show my UPI QR
                      </button>
                    )}
                    <button type="button" onClick={() => markPaid(t)} className={cn("press min-h-[46px] rounded-xl bg-card border border-line text-ink t-label font-semibold", !upi && "col-span-2")}>
                      {toMe ? "Mark received" : "Mark paid"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {mine.length > 0 && (
        <>
          <div data-flip="rp-h" className={cn(slab, "mt-4")}>
            <h3 className="t-label font-semibold text-ink">Settled so far</h3>
            <span className="t-label font-semibold text-muted">Undo if marked by mistake</span>
          </div>
          <div data-flip="rp" className={listCard}>
            {mine.slice(0, paidFold.shown).map((p, k) => (
              <div key={p.id} className={cn("flex items-center gap-2 pl-4 pr-2 py-2", k > 0 && "border-t border-line")}>
                <span className="flex-1 min-w-0 t-label font-semibold text-ink">
                  {p.from === me.id ? "You" : memberName(trip, p.from)} paid {p.to === me.id ? "you" : memberName(trip, p.to)} <b className="font-semibold tabular-nums">{fm(p.amountPaise)}</b>
                  <span className="block text-muted">{fmtDateTime(p.createdAt)}</span>
                </span>
                <button
                  type="button"
                  aria-label={`Remove this payment of ${fm(p.amountPaise)}`}
                  className="min-h-11 px-3 rounded-xl t-label font-semibold text-orbit-600 hover:bg-well shrink-0"
                  onClick={async () => {
                    const undo = await removeWithUndo(trip.id, "payments", p);
                    void repo().add(trip.id, "moneyLog", removalEntry(newId(), user.id, Date.now(), { payment: p })).catch(() => undefined);
                    toast("Payment removed · balances updated", {
                      label: "Undo",
                      run: () => {
                        void undo();
                        void repo().add(trip.id, "moneyLog", removalEntry(newId(), user.id, Date.now(), { payment: p }, true)).catch(() => undefined);
                      },
                    });
                  }}
                >
                  Undo
                </button>
              </div>
            ))}
            {paidFold.more}
          </div>
        </>
      )}

      {removed.length > 0 && (
        <>
          <div className={cn(slab, "mt-4")}>
            <h3 className="t-label font-semibold text-ink">Removed</h3>
            <span className="t-label font-semibold text-muted">Kept so nothing leaves unseen</span>
          </div>
          <div className={listCard}>
            {removed.slice(0, 8).map((l, k) => (
              <p key={l.id} className={cn("px-4 py-2 t-label font-semibold text-ink", k > 0 && "border-t border-line")}>
                {removalLine(l, trip.members)}
                <span className="block text-muted">{fmtDateTime(l.at)}</span>
              </p>
            ))}
          </div>
        </>
      )}

      <div data-flip="mb-h" className={cn(slab, "mt-4")}>
        <h3 className="t-label font-semibold text-ink">Member balances</h3>
        {balanceFold.more && <span className="t-label font-semibold text-muted text-right">{[counts.owe ? `${counts.owe} owe` : "", counts.owed ? `${counts.owed} ${counts.owed === 1 ? "is" : "are"} owed` : "", counts.settled ? `${counts.settled} settled` : ""].filter(Boolean).join(" · ")}</span>}
      </div>
      <div data-flip="mb" className={listCard}>
        {balanceRows.slice(0, balanceFold.shown).map((m, k) => {
          const net = ledger.balances[m.id] ?? 0;
          const paid = ledger.paid[m.id] ?? 0;
          const share = ledger.shares[m.id] ?? 0;
          const gotBack = mine.filter((p) => p.to === m.id).reduce((a, p) => a + p.amountPaise, 0);
          const paidBack = mine.filter((p) => p.from === m.id).reduce((a, p) => a + p.amountPaise, 0);
          return (
            <div key={m.id} className={cn("flex items-center gap-2.5 px-4 py-[11px]", k > 0 && "border-t border-line")}>
              <Avatar member={m} className="w-[34px] h-[34px] t-label font-semibold" />
              <div className="flex-1 min-w-0">
                <p className="t-body font-bold text-ink truncate">{m.id === me.id ? "You" : m.name}</p>
                <p className="t-label font-semibold text-muted tabular-nums">
                  Paid {fm(paid)} · share {fm(share)}
                  {gotBack > 0 && ` · got back ${fm(gotBack)}`}
                  {paidBack > 0 && ` · paid back ${fm(paidBack)}`}
                </p>
              </div>
              <span className={cn("t-body font-semibold tabular-nums shrink-0", net >= 50 ? "text-orbit-600" : net <= -50 ? "text-gold-800" : "text-muted")}>
                {Math.abs(net) >= 50 ? <RollingNumber value={net} format={(n) => (n > 0 ? `+${fm(n)}` : fm(n))} /> : "Settled"}
              </span>
            </div>
          );
        })}
        {balanceFold.more}
      </div>
    </div>
  );
}

function Breakdown({ ledger, cur }: { ledger: Ledger; cur: CurrencyCode }) {
  const { trip, expenses: all } = useTripData();
  const expenses = all.filter((e) => currencyOf(e) === cur);
  const fm = (minor: number) => formatMoney(minor, cur);
  const total = ledger.totalPaise;
  const cats = EXPENSE_CATEGORIES.map((c) => ({ c, amt: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amountPaise, 0) }))
    .filter((x) => x.amt > 0)
    .sort((a, b) => b.amt - a.amt);
  const byDay = new Map<number, number>();
  for (const e of expenses) if (e.day) byDay.set(e.day, (byDay.get(e.day) ?? 0) + e.amountPaise);
  const days = [...byDay.entries()].sort((a, b) => a[0] - b[0]);
  // Expenses saved without a day get their own row, so the days always add up to the total
  const undated = expenses.filter((e) => !e.day);
  const noDay = undated.reduce((s, e) => s + e.amountPaise, 0);
  const maxDay = Math.max(1, noDay, ...days.map((d) => d[1]));
  const activeDays = Math.max(1, days.length);

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {[
          { lbl: "Per day", val: fm(Math.round(total / activeDays / 100) * 100) },
          { lbl: "Top spend", val: cats[0] ? expenseCategoryLabel(cats[0].c).split(" ")[0] : "—", accent: true },
          { lbl: "Per person", val: fm(Math.round(total / Math.max(1, trip.members.length) / 100) * 100) },
        ].map((s) => (
          <div key={s.lbl} className="bg-card rounded-2xl px-2.5 py-[11px] border border-line min-w-0">
            <p className="t-label font-semibold text-muted leading-tight">{s.lbl}</p>
            <p className={cn("t-title font-semibold tabular-nums mt-0.5 truncate", s.accent ? "text-gold-800" : "text-ink")}>{s.val}</p>
          </div>
        ))}
      </div>

      <div className={cn(slab, "mt-4")}>
        <h3 className="t-label font-semibold text-ink">Spend by category</h3>
      </div>
      <div className={cn(listCard, "px-4 py-3.5 space-y-[11px]")}>
        {cats.map(({ c, amt }) => (
          <Bar key={c} label={expenseCategoryLabel(c)} value={`${fm(amt)} · ${total ? Math.round((amt / total) * 100) : 0}%`} pct={total ? (amt / total) * 100 : 0} />
        ))}
      </div>

      <div className={cn(slab, "mt-4")}>
        <h3 className="t-label font-semibold text-ink">Spend by day</h3>
      </div>
      <div className={cn(listCard, "px-4 py-3.5 space-y-[11px]")}>
        {days.length || noDay > 0 ? (
          <>
            {days.map(([d, amt]) => (
              <Bar key={d} label={`Day ${d}`} value={fm(amt)} pct={(amt / maxDay) * 100} gold />
            ))}
            {noDay > 0 && (
              <>
                <Bar label="No day" value={fm(noDay)} pct={(noDay / maxDay) * 100} gold />
                <p className="t-label text-muted">
                  {undated.length} expense{undated.length === 1 ? " has" : "s have"} no day. Set a day on {undated.length === 1 ? "it" : "them"} to move {undated.length === 1 ? "it" : "them"} into the right day.
                </p>
              </>
            )}
          </>
        ) : (
          <p className="t-label font-semibold text-muted text-center py-2">No daily spend logged yet.</p>
        )}
      </div>

      <WhoPaid ledger={ledger} cur={cur} />
    </>
  );
}

/** One labelled bar (.brow): the label and figure over a warm track; a fill that grows in; an optional share line */
function Bar({ label, value, pct, gold = false, line }: { label: string; value: string; pct: number; gold?: boolean; line?: number }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setW(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return (
    <div>
      <div className="flex justify-between gap-2 t-label font-bold text-ink mb-[5px]">
        <span className="truncate">{label}</span>
        <span className="font-semibold text-muted tabular-nums shrink-0">{value}</span>
      </div>
      <div className="relative h-[9px] rounded-md bg-well">
        <div className="absolute inset-0 rounded-md overflow-hidden">
          <div
            className={cn("h-full rounded-md motion-safe:transition-[width] motion-safe:duration-700", gold ? "bg-gold-500" : "bg-orbit-600")}
            style={{ width: `${Math.max(pct > 0 ? 2 : 0, w)}%`, transitionTimingFunction: "var(--ease-spring)" }}
          />
        </div>
        {line !== undefined && <span aria-hidden className="absolute -top-0.5 -bottom-0.5 w-0.5 rounded-md bg-ink" style={{ left: `calc(${line}% - 1px)` }} />}
      </div>
    </div>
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

/**
 * Add or edit an expense, as in the mockup: the amount with the trip's currencies beside it, what
 * for, category, who paid, which day, and a split by shares (a tick to put someone in, − and + for
 * more shares). Everyone on one share is an even split. Expenses saved earlier with exact amounts
 * keep their exact split until it's changed to shares.
 */
function ExpenseSheet({ expense, atStop = null, startCurrency = null, onClose }: { expense: Expense | null; atStop?: string | null; startCurrency?: CurrencyCode | null; onClose: () => void }) {
  const { trip, me, user, expenses, payments } = useTripData();
  const [, setUI] = useTripUI(trip.id);
  const phase = tripPhase(trip, new Date());
  const [amount, setAmount] = useState(expense ? paiseToInput(expense.amountPaise) : "");
  // A new expense starts in the currency of the card in front of the wallet (the phone's region for a trip's first)
  const [currency, setCurrency] = useState<CurrencyCode>(() => (expense ? currencyOf(expense) : (startCurrency ?? lastUsedCurrency(expenses))));
  const [title, setTitle] = useState(expense?.title ?? "");
  const [category, setCategory] = useState<ExpenseCategory>(() => expense?.category ?? lastUsedCategory(expenses, user.id));
  /** The category follows the name ("Petrol" is Fuel) until someone picks one */
  const [pickedCat, setPickedCat] = useState(!!expense);
  // A new expense shows the amount and the name; one being edited opens everything
  const [who, setWho] = useState(!!expense);
  const [more, setMore] = useState(!!expense);
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? me.id);
  const [where, setWhere] = useState<StopPick>(() => {
    if (expense?.stopId && dayOfStop(trip, expense.stopId)) return expense.stopId;
    if (!expense && atStop && dayOfStop(trip, atStop)) return atStop;
    if (expense) return expense.day ? dayPick(expense.day) : "";
    return dayPick(phase.phase === "live" ? phase.day : 1);
  });
  // Exact amounts only for an expense saved that way before; everything new is split by shares
  const [mode, setMode] = useState<"shares" | "exact">(expense?.splitMode === "exact" ? "exact" : "shares");
  const [exact, setExact] = useState<Record<string, string>>(() =>
    Object.fromEntries(trip.members.map((m) => [m.id, expense?.exactShares?.[m.id] ? paiseToInput(expense.exactShares[m.id]) : ""])),
  );
  const [units, setUnits] = useState<Record<string, number>>(() => {
    // A new expense on an agency trip starts between the travellers, without the agency's own people
    const startIn = splitByDefault(trip);
    const among = (expense?.splitAmong ?? []).filter((id) => trip.members.some((m) => m.id === id));
    return Object.fromEntries(
      trip.members.map((m) => {
        if (!expense) return [m.id, startIn.has(m.id) ? 1 : 0];
        if (expense.splitMode === "shares") return [m.id, Math.max(0, Math.floor(expense.shareUnits?.[m.id] ?? 0))];
        // Equal (or exact, if switched to shares): one share each for the people in it
        return [m.id, !among.length || among.includes(m.id) ? 1 : 0];
      }),
    );
  });
  const [receipt, setReceipt] = useState<{ blob: Blob; bytes: number } | null>(null);
  const [dropReceipt, setDropReceipt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bumped, setBumped] = useState<{ id: string; n: number } | null>(null);
  // A new expense starts in the amount. Focused without scrolling: while the sheet slides up the
  // field is still below the screen, and a plain focus would scroll the whole app up to reach it.
  const amountRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (expense) return;
    const t = setTimeout(() => amountRef.current?.focus({ preventScroll: true }), 30);
    return () => clearTimeout(t);
  }, [expense]);
  const existingReceipt = dropReceipt ? null : expense?.receipt ?? null;
  const receiptPreview = useObjectUrl(receipt?.blob ?? null);
  const existingUrl = useBlobUrl(existingReceipt?.blobKey);

  // The currencies beside the amount: this trip's, then the one picked, three at most; the rest in "More"
  const quick = useMemo(() => {
    const base = expenses.length || payments.length ? tripCurrencies(expenses, payments) : [lastUsedCurrency(expenses)];
    const out = base.slice(0, 3);
    if (!out.includes(currency)) out.splice(Math.min(out.length, 2), 1, currency);
    return out;
  }, [expenses, payments, currency]);

  const [bigOk, setBigOk] = useState<number | null>(null);
  const fm = (minor: number) => formatMoney(minor, currency);
  const sym = currencyMeta(currency).symbol.trim();
  const paise = parseRupees(amount, currency) ?? 0;
  // "12,50" or "8.900" can be meant two ways: the form says which one it took
  const amountRead = amountNote(amount, currency);
  // A slip of the finger (an extra zero or two) is caught before it lands in everyone's balance:
  // 1,00,000 or more, and over 20 times the biggest expense in this currency so far.
  const biggest = Math.max(0, ...expenses.filter((x) => x.id !== expense?.id && currencyOf(x) === currency).map((x) => x.amountPaise));
  const unusual = paise >= 100_000_00 && paise > biggest * 20;
  const exactPaise = Object.fromEntries(Object.entries(exact).map(([id, v]) => [id, v.trim() ? parseRupees(v, currency) ?? 0 : 0]));
  const exactSum = Object.values(exactPaise).reduce((s, v) => s + v, 0);
  const remaining = paise - exactSum;
  const unitRows = trip.members.map((m) => [m.id, units[m.id] ?? 0] as [string, number]).filter(([, n]) => n > 0);
  const totalUnits = unitRows.reduce((s, [, n]) => s + n, 0);
  const unitShares = paise && totalUnits ? splitByUnits(paise, unitRows, coinOf(currency)) : {};
  const valid = paise > 0 && (mode === "exact" ? remaining === 0 && exactSum > 0 : totalUnits > 0);

  function setUnit(id: string, n: number) {
    const v = Math.min(9, Math.max(0, n));
    setUnits((u) => ({ ...u, [id]: v }));
    setBumped((b) => ({ id, n: (b?.n ?? 0) + 1 }));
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
      if (mode === "exact" && remaining !== 0) toast(`Exact amounts must add up to ${fm(paise)}`);
      if (mode === "shares" && !totalUnits) toast("Give at least one person a share");
      return;
    }
    if (unusual && bigOk !== paise) {
      setBigOk(paise);
      toast(`${fm(paise)} is far more than anything on this trip. Tap Save again if it's right.`);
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
      // One share each is an even split: saved as one, so it reads "Split 4 ways" everywhere
      const even = unitRows.every(([, n]) => n === 1);
      const splitMode: SplitMode = mode === "exact" ? "exact" : even ? "equal" : "shares";
      const data = {
        // The description is optional: an expense with none is named after its category
        title: title.trim() || expenseCategoryLabel(category),
        amountPaise: paise,
        currency,
        category,
        paidBy,
        splitMode,
        splitAmong: splitMode === "exact" ? Object.keys(exactPaise).filter((k) => exactPaise[k] > 0) : unitRows.map(([id]) => id),
        exactShares: splitMode === "exact" ? Object.fromEntries(Object.entries(exactPaise).filter(([, v]) => v > 0)) : null,
        shareUnits: splitMode === "shares" ? Object.fromEntries(unitRows) : null,
        day,
        stopId,
        receipt: file,
      };
      // An edit leaves its trace on the expense: who, when and what it said before (lib/moneyTrace.ts)
      const edit = expense ? expenseEdit(expense, data, user.id, Date.now()) : null;
      if (expense) await repo().update(trip.id, "expenses", expense.id, edit ? { ...data, edits: withEdit(expense.edits, edit) } : data);
      else {
        await repo().add(trip.id, "expenses", { ...data, id, tripId: trip.id, createdAt: Date.now(), createdBy: user.id });
        notifyTrip(trip.id, "expense", { id });
        track("expense_added");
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
  const pickedDay = parsePick(trip, where).day;
  const even = mode === "shares" && new Set(unitRows.map(([, n]) => n)).size <= 1;
  const payer = trip.members.find((m) => m.id === paidBy);
  const whoTitle = `Paid by ${paidBy === me.id ? "you" : (payer?.name.split(" ")[0] ?? "someone")}, split ${mode === "exact" ? "by amount" : even ? "equally" : "by shares"}`;
  const inIt = mode === "exact" ? Object.values(exactPaise).filter((v) => v > 0).length : unitRows.length;
  const whoSub = `${inIt} ${inIt === 1 ? "person" : "people"}${even && paise && unitRows.length ? `, ${fm(Math.round(paise / unitRows.length))} each` : ""}`;
  const cta = busy
    ? "Saving…"
    : !paise
      ? amount.trim()
        ? "Enter an amount above 0"
        : "Enter an amount"
      : mode === "shares" && !totalUnits
        ? "Give at least one person a share"
        : mode === "exact" && remaining !== 0
          ? `Amounts must add up to ${fm(paise)}`
          : unusual && bigOk === paise
            ? `Tap again to save ${fm(paise)}`
            : expense
              ? "Save changes"
              : `Save expense · ${fm(paise)}`;
  const chip = (on: boolean) =>
    cn(
      "press shrink-0 min-h-11 px-3 rounded-xl border t-label font-bold inline-flex items-center gap-1.5 transition-colors duration-200",
      on ? "bg-navy dark:bg-orbit-600 border-navy dark:border-orbit-600 text-white" : "bg-well border-line text-muted",
    );

  return (
    <Sheet
      open
      guard
      onClose={onClose}
      title={expense ? "Edit expense" : "Add expense"}
      footer={
        <button
          type="submit"
          form="expense-form"
          disabled={busy || !valid}
          className="press w-full min-h-14 rounded-2xl bg-navy dark:bg-orbit-600 text-white t-title font-semibold flex items-center justify-center px-4 disabled:bg-control/45 disabled:text-white disabled:shadow-none truncate"
          style={valid ? { boxShadow: "0 10px 24px -8px rgba(20, 33, 61, 0.5)" } : undefined}
        >
          {cta}
        </button>
      }
    >
      <form id="expense-form" onSubmit={save} className="-mt-1">
        <p className="t-label font-semibold text-muted mb-3">Everyone on the trip sees it right away.</p>

        {/* Amount, with the trip's currencies beside it (.amtin) */}
        <div className="flex items-center gap-2 bg-card rounded-2xl pl-4 pr-2 py-1.5 shadow-lift border-[1.5px] border-line focus-within:border-navy dark:focus-within:border-orbit-600 transition-colors">
          <span className="t-hero text-muted shrink-0" aria-hidden>
            {sym}
          </span>
          <label htmlFor="ex-amount" className="sr-only">
            Amount in {currencyMeta(currency).name}
          </label>
          <input
            id="ex-amount"
            ref={amountRef}
            aria-describedby={amountRead ? "ex-amount-read" : undefined}
            required
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => {
              setAmount(amountChars(e.target.value));
              setBigOk(null);
            }}
            placeholder="0"
            className="min-w-0 flex-1 min-h-14 bg-transparent t-hero tabular-nums text-ink placeholder:text-placeholder focus:outline-none"
          />
          <div role="radiogroup" aria-label="Currency" className="shrink-0 flex gap-1 bg-well rounded-xl p-[3px]">
            {quick.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={currency === c}
                onClick={() => setCurrency(c)}
                className={cn("min-h-10 min-w-11 px-2 rounded-lg t-label font-semibold transition-colors", currency === c ? "bg-card text-ink shadow-xs" : "text-muted")}
              >
                {c}
              </button>
            ))}
            <span className="relative min-h-10 min-w-10 rounded-lg text-muted flex items-center justify-center focus-within:ring-2 focus-within:ring-gold-400">
              <Icon name="chevronDown" className="w-4 h-4" strokeWidth={2.4} />
              <select
                aria-label="Another currency"
                value={quick.includes(currency) ? "" : currency}
                onChange={(e) => e.target.value && setCurrency(e.target.value as CurrencyCode)}
                className="absolute inset-0 opacity-0 cursor-pointer"
              >
                <option value="">More currencies</option>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c} · {currencyMeta(c).name}
                  </option>
                ))}
              </select>
            </span>
          </div>
        </div>
        {amountRead && (
          <p id="ex-amount-read" role="status" className="mt-1.5 px-1 t-label font-semibold text-muted">
            {amountRead}
          </p>
        )}

        <label className={fieldLabel} htmlFor="ex-title">
          What for
        </label>
        <input
          id="ex-title"
          maxLength={80}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            const g = pickedCat ? null : guessCategory(e.target.value);
            if (g) setCategory(g);
          }}
          placeholder="Taxi, dinner, museum tickets"
          autoComplete="off"
          className="w-full min-h-[50px] px-3.5 rounded-2xl bg-card border-[1.5px] border-line t-body font-semibold text-ink placeholder:text-placeholder outline-none focus:border-navy dark:focus:border-orbit-600 transition-colors"
        />

        {/* Two fields are enough: who paid, the split and the rest are filled in, and one tap away */}
        <div className="mt-4 space-y-2.5">
          <FoldRow icon="users" title={whoTitle} sub={whoSub} open={who} onToggle={() => setWho((o) => !o)}>
        <span className={fieldLabel} id="ex-payer-label">
          Paid by
        </span>
        <div className="flex gap-2.5 overflow-x-auto no-scrollbar -mx-1 px-1 py-1" role="radiogroup" aria-labelledby="ex-payer-label">
          {trip.members.map((m) => {
            const on = paidBy === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPaidBy(m.id)}
                className={cn("press shrink-0 min-w-[60px] px-1 py-1.5 rounded-2xl flex flex-col items-center gap-[5px] t-label font-bold transition-colors", on ? "text-ink" : "text-muted")}
              >
                <Avatar member={m} className={cn("w-11 h-11 t-body font-semibold transition-shadow", on && "ring-2 ring-navy dark:ring-orbit-600 ring-offset-[3px] ring-offset-card")} />
                <span className="max-w-20 truncate">{m.id === me.id ? "You" : m.name.split(" ")[0]}</span>
              </button>
            );
          })}
        </div>

        {mode === "shares" ? (
          <>
            <div className={cn(fieldLabel, "flex justify-between gap-2")}>
              <span>Split by shares</span>
              {totalUnits > 0 && (
                <span className="tabular-nums">
                  {totalUnits} share{totalUnits === 1 ? "" : "s"} in all
                </span>
              )}
            </div>
            <div className={listCard}>
              {trip.members.map((m, k) => {
                const n = units[m.id] ?? 0;
                const on = n > 0;
                const name = m.id === me.id ? "You" : m.name;
                return (
                  <div key={m.id} className={cn("flex items-center gap-2.5 min-h-[58px] pl-2.5 pr-3 py-2", k > 0 && "border-t border-line")}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      aria-label={`Split with ${m.name}`}
                      onClick={() => setUnit(m.id, on ? 0 : 1)}
                      className="w-11 h-11 flex items-center justify-center shrink-0"
                    >
                      <span
                        className={cn(
                          "w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-colors duration-200",
                          on ? "bg-navy dark:bg-orbit-600 border-navy dark:border-orbit-600 text-white" : "border-control/60",
                        )}
                      >
                        <Icon name="check" className={cn("w-3.5 h-3.5 transition-opacity", on ? "opacity-100" : "opacity-0")} strokeWidth={3.4} />
                      </span>
                    </button>
                    <Avatar member={m} className="w-8 h-8 t-label font-semibold" />
                    <span className={cn("flex-1 min-w-0 t-body font-bold truncate", on ? "text-ink" : "text-muted")}>
                      {name}
                      <span className="block t-label font-bold text-muted tabular-nums">{on ? (paise ? fm(unitShares[m.id] ?? 0) : "—") : "Not in this one"}</span>
                    </span>
                    <span className="flex items-center bg-well rounded-xl shrink-0">
                      <button
                        type="button"
                        onClick={() => setUnit(m.id, n - 1)}
                        disabled={n <= 0}
                        aria-label={`One share less for ${m.name}`}
                        className="w-11 h-11 flex items-center justify-center text-ink disabled:text-control/50"
                      >
                        <Icon name="minus" className="w-4 h-4" strokeWidth={2.8} />
                      </button>
                      <b
                        key={bumped?.id === m.id ? bumped.n : 0}
                        className={cn("min-w-[22px] text-center t-body font-semibold text-ink tabular-nums", bumped?.id === m.id && "motion-safe:animate-[share-pop_0.35s_var(--ease-spring)]")}
                        aria-live="polite"
                      >
                        <span className="sr-only">{m.name}: </span>
                        {n}
                        <span className="sr-only"> share{n === 1 ? "" : "s"}</span>
                      </b>
                      <button
                        type="button"
                        onClick={() => setUnit(m.id, n + 1)}
                        disabled={n >= 9}
                        aria-label={`One share more for ${m.name}`}
                        className="w-11 h-11 flex items-center justify-center text-ink disabled:text-control/50"
                      >
                        <Icon name="plus" className="w-4 h-4" strokeWidth={2.8} />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="t-label font-semibold text-muted mt-1.5 mx-0.5">
              Give someone 2 shares to have them pay double, like for a bigger room.
              {totalUnits > 1 && paise > 0 && <strong className="text-ink tabular-nums"> ≈{fm(Math.round(paise / totalUnits))} a share.</strong>}
            </p>
          </>
        ) : (
          <>
            <div className={cn(fieldLabel, "flex justify-between gap-2")}>
              <span>Split by exact amounts</span>
              <button type="button" onClick={() => setMode("shares")} className="-my-3 min-h-11 normal-case tracking-normal text-orbit-600">
                Split by shares
              </button>
            </div>
            <div className={listCard}>
              {trip.members.map((m, k) => (
                <div key={m.id} className={cn("flex items-center gap-3 min-h-14 px-3 py-2", k > 0 && "border-t border-line")}>
                  <Avatar member={m} className="w-8 h-8 t-label font-semibold" />
                  <span className="flex-1 min-w-0 t-body font-bold text-ink truncate">{m.id === me.id ? "You" : m.name}</span>
                  <input
                    inputMode="decimal"
                    aria-label={`${m.name}'s amount`}
                    value={exact[m.id] ?? ""}
                    onChange={(e) => setExact((x) => ({ ...x, [m.id]: amountChars(e.target.value) }))}
                    placeholder="0"
                    className="w-24 min-h-11 px-2.5 rounded-xl bg-well border border-control text-right t-body font-semibold tabular-nums text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-600"
                  />
                </div>
              ))}
              <p className={cn("px-3 py-2.5 border-t border-line t-label font-bold text-right tabular-nums", remaining === 0 && paise > 0 ? "text-success" : "text-gold-800")}>
                {remaining === 0 && paise > 0 ? "Adds up" : `Left to split: ${fm(remaining)}`}
              </p>
            </div>
          </>
        )}

          </FoldRow>
          <FoldRow icon="tag" title="More" sub={[expenseCategoryLabel(category), pickedDay ? `Day ${pickedDay}` : "No day", receipt || existingReceipt ? "receipt attached" : "no receipt"].join(", ")} open={more} onToggle={() => setMore((o) => !o)}>
        <span className={fieldLabel} id="ex-cat-label">
          Category
        </span>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="ex-cat-label">
          {EXPENSE_CATEGORIES.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={category === c} onClick={() => {
                setPickedCat(true);
                setCategory(c);
              }} className={chip(category === c)}>
              <Icon name={CATEGORY_STYLE[c].icon} className="w-[15px] h-[15px]" strokeWidth={2.2} />
              {expenseCategoryLabel(c)}
            </button>
          ))}
        </div>

        <span className={fieldLabel} id="ex-day-label">
          Which day
        </span>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 py-0.5" role="radiogroup" aria-labelledby="ex-day-label">
          {[0, ...trip.days.map((_, i) => i + 1)].map((d) => (
            <button key={d} type="button" role="radio" aria-checked={(pickedDay ?? 0) === d} onClick={() => setWhere(d ? dayPick(d) : "")} className={chip((pickedDay ?? 0) === d)}>
              {d ? `Day ${d}` : "No day"}
            </button>
          ))}
        </div>
        <div className="mt-2">
          {/* The chips set the day; this links a stop on it. It shows the stop, or the offer when none is linked. */}
          <StopPickerField
            id="ex-where"
            value={parsePick(trip, where).stopId ?? ""}
            onChange={(v) => setWhere(v || (pickedDay ? dayPick(pickedDay) : ""))}
            allowDays
            generalLabel="Add the stop (optional)"
            title="Which day & stop?"
          />
        </div>

        <span className={fieldLabel}>Receipt</span>
        <div className={cn("flex items-center gap-3 pl-3 pr-2.5 py-2.5 rounded-2xl border-[1.5px]", receipt || existingReceipt ? "bg-success-tint border-success-line" : "bg-card border-dashed border-line")}>
          {receiptUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={receiptUrl} alt="Receipt" className="w-10 h-10 rounded-xl object-cover shrink-0" />
          ) : (
            <span className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
              <Icon name="paperclip" className="w-5 h-5" />
            </span>
          )}
          <span className="flex-1 min-w-0">
            <span className="block t-label font-semibold text-ink">{receipt || existingReceipt ? "Receipt attached" : "Attach a receipt photo"}</span>
            <span className="block t-label font-semibold text-muted truncate">
              {receipt ? `Compressed to ${formatBytes(receipt.bytes)}` : existingReceipt ? formatBytes(existingReceipt.bytes) : "Auto-compressed on this device"}
            </span>
          </span>
          {(receipt || existingReceipt) && (
            <button
              type="button"
              onClick={() => {
                setReceipt(null);
                setDropReceipt(true);
              }}
              className="min-h-11 px-1.5 t-label font-semibold text-danger shrink-0"
            >
              Remove
            </button>
          )}
          <label className="press shrink-0 min-h-10 px-3.5 rounded-xl bg-orbit-600 text-white t-label font-semibold inline-flex items-center cursor-pointer focus-within:ring-2 focus-within:ring-gold-400">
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
        </div>
          </FoldRow>
        </div>
      </form>
    </Sheet>
  );
}

/** A line that says what's set, and opens to change it. */
function FoldRow({ icon, title, sub, open, onToggle, children }: { icon: IconName; title: string; sub: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-card">
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full min-h-16 px-3.5 py-2.5 flex items-center gap-3 text-left">
        <Icon name={icon} className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={2} />
        <span className="flex-1 min-w-0">
          <span className="block t-body font-semibold text-ink">{title}</span>
          <span className="block t-label text-muted">{sub}</span>
        </span>
        <Icon name="chevronDown" className={cn("w-4 h-4 text-muted shrink-0 transition-transform", open && "rotate-180")} strokeWidth={2.4} />
      </button>
      {open && <div className="px-3.5 pb-3.5 -mt-3">{children}</div>}
    </div>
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
  const { trip, me, user, expenses } = useTripData();
  const stops = useStopIndex();
  const e = expenses.find((x) => x.id === expense.id) ?? expense;
  const fm = (minor: number) => formatMoney(minor, currencyOf(e));
  const shares = expenseShares(e, trip.members);
  const receiptUrl = useBlobUrl(e.receipt?.blobKey);
  const at = e.stopId ? stops.get(e.stopId) : undefined;
  const eyebrow = "t-label font-semibold text-muted";

  async function remove() {
    const undo = await deleteExpense(trip, e);
    // Written at once, so closing the app can't skip it; Undo writes that it was put back
    void repo().add(trip.id, "moneyLog", removalEntry(newId(), user.id, Date.now(), { expense: e })).catch(() => undefined);
    toast(`Deleted “${e.title}” (${fm(e.amountPaise)})`, {
      label: "Undo",
      run: () => {
        void undo();
        void repo().add(trip.id, "moneyLog", removalEntry(newId(), user.id, Date.now(), { expense: e }, true)).catch(() => undefined);
      },
    });
    onClose();
  }
  const history = editLines(e, trip.members);

  return (
    <Sheet
      open
      onClose={onClose}
      title={e.title}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={remove} className="press min-h-14 rounded-2xl bg-card border border-line text-danger t-title font-semibold">
            Delete
          </button>
          <button type="button" onClick={() => onEdit(e)} className="press min-h-14 rounded-2xl bg-navy dark:bg-orbit-600 text-white t-title font-semibold" style={{ boxShadow: "0 10px 24px -8px rgba(20, 33, 61, 0.5)" }}>
            Edit
          </button>
        </div>
      }
    >
      <p className="t-label font-semibold text-muted -mt-1 flex items-center gap-1.5 flex-wrap">
        <span>{at ? `Day ${at.day} · ${at.stop.place}` : e.day ? dayHeader(trip, e.day) : "No specific day"}</span>
        <span aria-hidden>·</span>
        <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-lg t-label font-bold", CAT_TINT[e.category] ?? CAT_TINT.Misc)}>
          <Icon name={CATEGORY_STYLE[e.category]?.icon ?? "bag"} className="w-3.5 h-3.5" />
          {expenseCategoryLabel(e.category)}
        </span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-card rounded-2xl p-3 border border-line min-w-0">
          <p className={eyebrow}>Total paid</p>
          <p className="t-headline tabular-nums text-ink mt-0.5 truncate">{fm(e.amountPaise)}</p>
        </div>
        <div className="bg-card rounded-2xl p-3 border border-line min-w-0">
          <p className={eyebrow}>Paid by</p>
          <p className="t-headline text-ink mt-0.5 truncate">{e.paidBy === me.id ? "You" : memberName(trip, e.paidBy)}</p>
        </div>
      </div>
      <div>
        <p className={cn(eyebrow, "mx-0.5 mb-2")}>Each person · {splitLabel(e, trip.members).text}</p>
        <div className={listCard}>
          {Object.entries(shares).map(([id, amt], k) => {
            const m = trip.members.find((x) => x.id === id);
            const n = e.splitMode === "shares" ? e.shareUnits?.[id] : undefined;
            return (
              <div key={id} className={cn("flex items-center gap-2.5 px-4 py-[11px]", k > 0 && "border-t border-line")}>
                {m && <Avatar member={m} className="w-[34px] h-[34px] t-label font-semibold" />}
                <span className="flex-1 min-w-0">
                  <span className="block t-body font-bold text-ink truncate">{id === me.id ? "You" : memberName(trip, id)}</span>
                  {n ? <span className="block t-label font-semibold text-muted">{n} share{n === 1 ? "" : "s"}</span> : null}
                </span>
                <span className="t-body font-semibold tabular-nums text-ink shrink-0">{fm(amt)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div>
        <p className={cn(eyebrow, "mx-0.5 mb-1")}>History</p>
        <p className="t-label text-ink/80 mx-0.5">
          Added by {e.createdBy === user.id ? "you" : (trip.members.find((m) => m.userId === e.createdBy)?.name.split(" ")[0] ?? "someone")} · {fmtDateTime(e.createdAt)}
        </p>
        {history.map((h) => (
          <p key={h.at} className="t-label text-ink/80 mx-0.5 mt-1">
            {h.text} · {fmtDateTime(h.at)}
          </p>
        ))}
      </div>
      {e.receipt && (
        <div>
          <p className={cn(eyebrow, "mx-0.5 mb-2")}>Attached receipt · {formatBytes(e.receipt.bytes)} on this device</p>
          <div className="rounded-2xl overflow-hidden border border-line bg-card flex justify-center p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {receiptUrl ? <img src={receiptUrl} alt="Receipt" className="max-h-72 w-auto rounded-xl" /> : <div className="h-40 w-full bg-well animate-pulse rounded-xl" />}
          </div>
        </div>
      )}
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
  const { trip, user, me, payments } = useTripData();
  const { transfer: t, mode } = target;
  const payee: Member | undefined = trip.members.find((m) => m.id === t.to);
  const payer = memberName(trip, t.from);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const vpa = mode === "collect" ? (justAdded ?? me.upiId ?? user.upiId ?? null) : (payee?.upiId ?? null);
  const url = vpa && payee ? upiPayUrl({ upiId: vpa, name: payee.name, amountPaise: t.amountPaise, note: `Orbit: ${trip.name}` }) : null;
  const onPhone = isNative() || (typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent));

  async function settle() {
    const id = settlementId(t, "INR", payments);
    await repo().add(trip.id, "payments", { id, tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, createdAt: Date.now(), createdBy: user.id });
    tellPaid(trip.id, id);
    toast(`Settled ${formatINR(t.amountPaise)} (${payer} → ${payee?.name ?? "member"})`, { label: "Undo", run: () => void repo().remove(trip.id, "payments", id) });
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
            <a
              href={url}
              onClick={(e) => {
                e.preventDefault();
                // Says so when no UPI app took the link (lib/upi.ts)
                openUpi(url, () => toast(NO_UPI_APP));
              }}
              className={buttonCls({ variant: "primary", size: "lg", full: true })}
            >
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
      ...(currencies.length > 1 ? ["", `*${currencyMeta(c).symbol.trim()} ${c}*`] : []),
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
          <span className="block">WhatsApp group summary</span>
          <span className="block t-label font-semibold text-muted mt-0.5">Clean breakdown, ready to paste in your group.</span>
        </span>
      }
    >
      <pre className="whitespace-pre-wrap font-mono t-label font-semibold bg-card text-ink p-3.5 rounded-2xl border border-line max-h-60 overflow-y-auto no-scrollbar select-text">{text}</pre>
      {canShareText() ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={copy} className="press min-h-12 px-2 rounded-2xl bg-card border border-line hover:bg-well text-ink t-body font-bold whitespace-nowrap transition flex items-center justify-center gap-2">
            <Icon name="chat" className="w-[18px] h-[18px] text-orbit-600" strokeWidth={1.9} />
            Copy summary
          </button>
          <button type="button" onClick={share} className={buttonCls({ variant: "primary", size: "lg" })}>
            <Icon name="share" className="w-[18px] h-[18px]" strokeWidth={2} />
            Share…
          </button>
        </div>
      ) : (
        // No share sheet here (a laptop browser): "Share…" could only copy, so one honest button
        <button type="button" onClick={copy} className={buttonCls({ variant: "primary", size: "lg", full: true })}>
          <Icon name="copy" className="w-[18px] h-[18px]" strokeWidth={2} />
          Copy summary
        </button>
      )}
    </Sheet>
  );
}

/** Who paid how much, against their share: the quick answer to "who's been carrying the trip?" */
function WhoPaid({ ledger, cur }: { ledger: Ledger; cur: CurrencyCode }) {
  const { trip, me, expenses: all } = useTripData();
  const [openId, setOpenId] = useState<string | null>(null);
  const fm = (minor: number) => formatMoney(minor, cur);
  const expenses = all.filter((e) => currencyOf(e) === cur);
  // Each person's own payments, grouped by category: the answer to "where did their money go?"
  const rows = trip.members.map((m) => {
    const theirs = expenses.filter((e) => e.paidBy === m.id);
    const cats = EXPENSE_CATEGORIES.map((c) => {
      const items = theirs.filter((e) => e.category === c).sort((a, b) => b.amountPaise - a.amountPaise);
      return { c, items, amt: items.reduce((sum, e) => sum + e.amountPaise, 0) };
    })
      .filter((x) => x.amt > 0)
      .sort((a, b) => b.amt - a.amt);
    return { m, paid: ledger.paid[m.id] ?? 0, share: ledger.shares[m.id] ?? 0, count: theirs.length, cats };
  });
  const max = Math.max(1, ...rows.map((r) => Math.max(r.paid, r.share)));
  if (!ledger.totalPaise) return null;
  return (
    <>
      <div className={cn(slab, "mt-4")}>
        <h3 className="t-label font-semibold text-ink">Who paid</h3>
        <span className="t-label font-semibold text-muted">Tap a name to see where it went</span>
      </div>
      <div className={cn(listCard, "px-4 py-1")}>
        {rows.map(({ m, paid, share, count, cats }, k) => {
          const open = openId === m.id;
          const you = m.id === me.id;
          return (
            <div key={m.id} className={cn(k > 0 && "border-t border-line")}>
              <button
                type="button"
                disabled={!count}
                aria-expanded={open}
                aria-controls={`wp-${m.id}`}
                onClick={() => setOpenId(open ? null : m.id)}
                className="w-full min-h-11 py-3 flex items-center gap-2.5 text-left"
              >
                <div className="flex-1 min-w-0">
                  <Bar label={you ? "You" : m.name} value={`paid ${fm(paid)}`} pct={(paid / max) * 100} line={(share / max) * 100} />
                </div>
                <Icon name="chevronDown" className={cn("w-4 h-4 shrink-0 text-muted transition-transform duration-300", open && "rotate-180", !count && "opacity-0")} strokeWidth={2.4} />
              </button>
              <div id={`wp-${m.id}`} className="fold" data-open={open}>
                <div>
                  <div className="pb-3.5 space-y-2">
                    <p className="t-label font-semibold text-muted">
                      {you ? "You" : m.name} paid for {count} expense{count === 1 ? "" : "s"} · {you ? "your" : "their"} own share is {fm(share)}
                    </p>
                    {cats.map(({ c, items, amt }) => (
                      <div key={c} className="rounded-xl bg-well px-3 py-2.5">
                        <div className="flex justify-between gap-2 t-label font-semibold text-ink">
                          <span className="truncate">{expenseCategoryLabel(c)}</span>
                          <span className="tabular-nums shrink-0">{fm(amt)}</span>
                        </div>
                        {items.map((e) => (
                          <div key={e.id} className="flex justify-between gap-3 t-label mt-1.5">
                            <span className="min-w-0">
                              <span className="block font-semibold text-ink truncate">{e.title}</span>
                              <span className="block text-muted">{e.day ? `Day ${e.day}` : "No day"}</span>
                            </span>
                            <span className="font-semibold text-ink tabular-nums shrink-0">{fm(e.amountPaise)}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="t-label text-muted px-1 mt-2">The line on each bar is that person&apos;s own share.</p>
    </>
  );
}
