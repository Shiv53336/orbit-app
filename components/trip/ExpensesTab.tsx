"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { copyText, shareOrCopy } from "@/lib/clipboard";
import { dayDate, fmtDateTime, fmtMonthDay, tripPhase } from "@/lib/dates";
import { useBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { compressReceipt } from "@/lib/image";
import {
  computeLedger,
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
import { dayOfStop, deleteExpense } from "@/lib/ops";
import { qrPath } from "@/lib/qr";
import { repo } from "@/lib/repo";
import { CATEGORY_STYLE } from "@/lib/theme";
import { CURRENCIES, EXPENSE_CATEGORIES, type CurrencyCode, type DocFile, type Expense, type ExpenseCategory, type Member, type SplitMode } from "@/lib/types";
import { useTripUI, type ExpenseView } from "@/lib/ui-state";
import { upiPayUrl } from "@/lib/upi";
import { Avatar } from "../ui/Avatar";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { EmptyCard, FilterPill, HeaderButton, SectionLabel, Segmented, TabBody, TripHeader, useStopIndex } from "./parts";
import { dayPick, parsePick, StopPickerField, type StopPick } from "./StopPicker";
import { memberName, useTripData } from "./TripContext";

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
  const [detail, setDetail] = useState<Expense | null>(null);
  const [upi, setUpi] = useState<UpiTarget | null>(null);
  const [summary, setSummary] = useState(false);
  const body = useRef<HTMLElement>(null);
  const currencies = useMemo(() => tripCurrencies(expenses, payments), [expenses, payments]);
  const cur = ui.expCurrency && currencies.includes(ui.expCurrency) ? ui.expCurrency : currencies[0];
  const ledger = useMemo(() => computeLedger(trip.members, expenses, payments, cur), [trip.members, expenses, payments, cur]);
  const fm = (minor: number) => formatMoney(minor, cur);

  const myNet = ledger.balances[me.id] ?? 0;
  const hero =
    myNet >= 50
      ? { text: `You're owed ${fm(myNet)}`, cls: "text-emerald-300", pill: "To Receive", pillCls: "bg-emerald-400/20 text-emerald-200 border-emerald-300/30" }
      : myNet <= -50
        ? { text: `You owe ${fm(-myNet)}`, cls: "text-amber-300", pill: "To Pay", pillCls: "bg-amber-400/20 text-amber-200 border-amber-300/30" }
        : { text: "All Settled ✓", cls: "text-emerald-300", pill: "Balanced", pillCls: "bg-emerald-400/20 text-emerald-200 border-emerald-300/30" };

  function setView(v: ExpenseView) {
    setUI({ expView: v });
  }

  return (
    <>
      <TripHeader
        subtitle={`${trip.members.length} traveler${trip.members.length === 1 ? "" : "s"} • ${currencies.map((c) => `${c} (${CURRENCY_META[c].symbol.trim()})`).join(" · ")}`}
        right={
          <HeaderButton onClick={() => setEdit("new")}>
            <Icon name="plus" className="w-3.5 h-3.5" strokeWidth={2.6} />
            <span>Add</span>
          </HeaderButton>
        }
      />
      <TabBody bodyRef={body}>
        <div className="px-3.5 pt-3 space-y-3.5">
          <section className="rounded-[26px] bg-linear-to-br from-indigo-600 via-indigo-700 to-violet-700 text-white p-4 shadow-lg shadow-indigo-900/20 relative overflow-hidden">
            <div className="w-36 h-36 rounded-full bg-white/10 absolute -right-10 -top-10 pointer-events-none" />
            <div className="w-24 h-24 rounded-full bg-violet-400/15 absolute -left-8 -bottom-8 pointer-events-none" />
            <div className="relative space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">Your Net Balance ({me.name})</p>
                  <p className={cn("text-xl font-extrabold tracking-tight tabular-nums mt-0.5", hero.cls)}>{hero.text}</p>
                </div>
                <span className={cn("px-2.5 py-1 rounded-full text-[10px] font-extrabold border shrink-0", hero.pillCls)}>{hero.pill}</span>
              </div>
              {currencies.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar" role="tablist" aria-label="Balance currency">
                  {currencies.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="tab"
                      aria-selected={c === cur}
                      onClick={() => setUI({ expCurrency: c })}
                      className={cn("shrink-0 px-2.5 py-1 rounded-full text-[10px] font-extrabold border transition", c === cur ? "bg-white text-indigo-700 border-white" : "bg-white/10 text-indigo-100 border-white/20")}
                    >
                      {CURRENCY_META[c].symbol.trim()} {c}
                    </button>
                  ))}
                  <span className="text-[10px] font-semibold text-indigo-200 pl-1 shrink-0">Kept separate — no conversion</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5 bg-white/10 rounded-2xl p-3 border border-white/10">
                <div>
                  <p className="text-[10px] font-semibold text-indigo-200">Total Trip Spend</p>
                  <p className="text-base font-extrabold tabular-nums mt-0.5">{fm(ledger.totalPaise)}</p>
                </div>
                <div className="border-l border-white/15 pl-3">
                  <p className="text-[10px] font-semibold text-indigo-200">Your Share</p>
                  <p className="text-base font-extrabold tabular-nums mt-0.5">{fm(ledger.shares[me.id] ?? 0)}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setView("balances")} className="py-2.5 px-3 rounded-xl bg-white text-indigo-800 hover:bg-indigo-50 active:scale-[0.98] text-xs font-extrabold shadow-xs transition">
                  Settle Up
                </button>
                <button type="button" onClick={() => setSummary(true)} className="py-2.5 px-3 rounded-xl bg-white/15 hover:bg-white/25 active:scale-[0.98] text-white text-xs font-bold border border-white/15 transition">
                  WhatsApp Summary
                </button>
              </div>
            </div>
          </section>

          <Segmented options={VIEWS} value={ui.expView} onChange={setView} />

          <div key={ui.expView} className="space-y-3.5 animate-fade-up [animation-duration:0.18s]">
            {ui.expView === "expenses" && <ExpenseFeed onOpen={setDetail} />}
            {ui.expView === "balances" && <Balances ledger={ledger} cur={cur} onUpi={setUpi} />}
            {ui.expView === "breakdown" && <Breakdown ledger={ledger} cur={cur} />}
          </div>
        </div>
      </TabBody>

      {edit && <ExpenseSheet key={edit === "new" ? "new" : edit.id} expense={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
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

function dayHeader(trip: { startDate: string; days: { title: string }[] }, day: number | null) {
  if (!day) return "Outside the trip days";
  return `Day ${day} • ${fmtMonthDay(dayDate(trip, day))} — ${trip.days[day - 1]?.title ?? ""}`;
}

function ExpenseFeed({ onOpen }: { onOpen: (e: Expense) => void }) {
  const { trip, expenses } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const stops = useStopIndex();
  const filtered = expenses.filter((e) => ui.expCategory === "All" || e.category === ui.expCategory);
  const groups = useMemo(() => {
    const m = new Map<number, Expense[]>();
    for (const e of filtered) m.set(e.day ?? 0, [...(m.get(e.day ?? 0) ?? []), e]);
    return [...m.entries()].sort((a, b) => (a[0] || 999) - (b[0] || 999)).map(([d, items]) => ({ day: d || null, items: items.sort((a, b) => b.createdAt - a.createdAt) }));
  }, [filtered]);

  return (
    <>
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-3.5 px-3.5">
        {(["All", ...EXPENSE_CATEGORIES] as const).map((c) => (
          <FilterPill key={c} active={ui.expCategory === c} onClick={() => setUI({ expCategory: c })}>
            {c === "All" ? "All" : `${CATEGORY_STYLE[c].emoji} ${c}`}
          </FilterPill>
        ))}
      </div>
      {groups.length === 0 ? (
        <EmptyCard title={ui.expCategory === "All" ? "No expenses yet" : `No expenses in ${ui.expCategory}`} hint="Tap + Add to log a trip expense — it splits instantly." />
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.day ?? 0} className="space-y-2">
              <h3 className="text-[11px] font-extrabold text-slate-500 px-1 truncate">{dayHeader(trip, g.day)}</h3>
              {g.items.map((e) => {
                const cat = CATEGORY_STYLE[e.category] ?? CATEGORY_STYLE.Misc;
                const at = e.stopId ? stops.get(e.stopId) : undefined;
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => onOpen(e)}
                    className="w-full text-left bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs hover:border-indigo-400 transition flex items-start gap-3"
                  >
                    <span className={cn("w-10 h-10 rounded-xl flex items-center justify-center text-base shrink-0", cat.soft)}>{cat.emoji}</span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900 leading-snug truncate">{e.title}</span>
                        <span className="text-sm font-extrabold tabular-nums text-slate-900 shrink-0">{formatMoney(e.amountPaise, currencyOf(e))}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] font-bold">
                        <span className="text-slate-500">
                          Paid by <strong className="text-slate-700">{memberName(trip, e.paidBy)}</strong>
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="text-indigo-600">{splitLabel(e, trip.members).text}</span>
                      </span>
                      {(at || e.receipt) && (
                        <span className="flex flex-wrap items-center gap-1.5 mt-2">
                          {at && <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[9px] font-bold truncate max-w-[200px]">📍 Day {at.day} • {at.stop.place}</span>}
                          {e.receipt && <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[9px] font-bold">🧾 Receipt</span>}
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
  // UPI moves rupees only; other currencies settle any way the group likes, then "Mark Paid".
  const upi = cur === "INR";

  async function markPaid(t: Transfer) {
    await repo().add(trip.id, "payments", { id: newId(), tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, currency: cur, createdAt: Date.now(), createdBy: user.id });
    toast(`Settled ${fm(t.amountPaise)} (${memberName(trip, t.from)} → ${memberName(trip, t.to)}) ✓`);
  }

  return (
    <>
      <div className="space-y-2.5">
        <SectionLabel right={<span className="text-[10px] font-bold text-indigo-600">Min. Transfers</span>}>Simplified Settlements</SectionLabel>
        {ledger.transfers.length === 0 ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 text-center space-y-1">
            <p className="text-sm font-extrabold text-emerald-800">Everyone is All Settled ✓</p>
            <p className="text-xs text-emerald-700/80">Zero pending transfers in {trip.name}.</p>
          </div>
        ) : (
          ledger.transfers.map((t) => {
            const toMe = t.to === me.id;
            const fromMe = t.from === me.id;
            return (
              <div key={`${t.from}-${t.to}`} className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 text-xs font-extrabold">
                    <span className="text-slate-900 truncate">{fromMe ? "You" : memberName(trip, t.from)}</span>
                    <span className="text-slate-400">→</span>
                    <span className="text-indigo-600 truncate">{toMe ? "You" : memberName(trip, t.to)}</span>
                  </div>
                  <span className="text-sm font-extrabold tabular-nums text-slate-900 shrink-0">{fm(t.amountPaise)}</span>
                </div>
                <div className={cn("grid gap-2", upi && (fromMe || toMe) ? "grid-cols-2" : "grid-cols-1")}>
                  {upi && fromMe && (
                    <button type="button" onClick={() => onUpi({ transfer: t, mode: "pay" })} className="py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold shadow-xs transition">
                      Pay via UPI
                    </button>
                  )}
                  {upi && toMe && (
                    <button type="button" onClick={() => onUpi({ transfer: t, mode: "collect" })} className="py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold shadow-xs transition">
                      Show my UPI QR
                    </button>
                  )}
                  <button type="button" onClick={() => markPaid(t)} className="py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-[11px] font-extrabold transition">
                    Mark Paid ✓
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="space-y-2">
        <SectionLabel>Member Balances</SectionLabel>
        {trip.members.map((m) => {
          const net = ledger.balances[m.id] ?? 0;
          const paid = ledger.paid[m.id] ?? 0;
          const share = ledger.shares[m.id] ?? 0;
          return (
            <div key={m.id} className="bg-white rounded-2xl p-3 border border-slate-200/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar member={m} className="w-9 h-9 text-xs" />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 truncate">
                    {m.name}
                    {m.id === me.id ? " (You)" : ""}
                  </p>
                  <p className="text-[10px] font-semibold text-slate-500 tabular-nums">
                    Paid {fm(paid)} • Share {fm(share)}
                  </p>
                </div>
              </div>
              <span className={cn("text-xs font-extrabold tabular-nums shrink-0", net >= 50 ? "text-emerald-600" : net <= -50 ? "text-amber-600" : "text-slate-400")}>
                {net >= 50 ? `+${fm(net)}` : net <= -50 ? fm(net) : "Settled"}
              </span>
            </div>
          );
        })}
      </div>

      {payments.some((p) => currencyOf(p) === cur) && (
        <div className="space-y-2">
          <SectionLabel>Recorded Payments</SectionLabel>
          {payments
            .filter((p) => currencyOf(p) === cur)
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((p) => (
              <div key={p.id} className="bg-white rounded-2xl px-3 py-2.5 border border-slate-200/80 flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate">
                  <strong className="text-slate-800">{memberName(trip, p.from)}</strong> paid <strong className="text-slate-800">{memberName(trip, p.to)}</strong>
                  <span className="block text-[10px] text-slate-400">{fmtDateTime(p.createdAt)}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="font-extrabold tabular-nums text-emerald-700">{fm(p.amountPaise)}</span>
                  <button
                    type="button"
                    aria-label="Undo this payment"
                    onClick={async () => {
                      const ok = await confirmAction({ title: "Undo this payment?", message: "The balance goes back to what it was before.", confirmLabel: "Undo", danger: true });
                      if (ok) await repo().remove(trip.id, "payments", p.id);
                    }}
                    className="p-1 text-slate-300 hover:text-rose-600"
                  >
                    <Icon name="x" className="w-3.5 h-3.5" />
                  </button>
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
          { lbl: "Daily Avg", val: formatINR(Math.round(total / activeDays / 100) * 100) },
          { lbl: "Top Spend", val: cats[0]?.amt ? cats[0].c.split(" ")[0] : "—", accent: true },
          { lbl: "Per Person", val: formatINR(Math.round(total / Math.max(1, trip.members.length) / 100) * 100) },
        ].map((s) => (
          <div key={s.lbl} className="bg-white rounded-2xl p-2.5 border border-slate-200/80 text-center">
            <p className="text-[9px] font-bold uppercase text-slate-400">{s.lbl}</p>
            <p className={cn("text-xs font-extrabold tabular-nums mt-0.5 truncate", s.accent ? "text-indigo-600" : "text-slate-900")}>{s.val}</p>
          </div>
        ))}
      </div>
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-3">
        <h2 className="text-xs font-extrabold text-slate-900">Spend by Category</h2>
        {cats.map(({ c, amt }) => {
          const pct = total ? Math.round((amt / total) * 100) : 0;
          return (
            <div key={c} className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-slate-700">
                  {CATEGORY_STYLE[c].emoji} {c}
                </span>
                <span className="tabular-nums text-slate-900">
                  {formatINR(amt)} <span className="text-slate-400 font-semibold">({pct}%)</span>
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div className={cn("h-full rounded-full transition-all duration-300", CATEGORY_STYLE[c].bar)} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-extrabold text-slate-900">Per-Day Spending</h2>
          <span className="text-[10px] font-semibold text-slate-400">
            {cur} ({CURRENCY_META[cur].symbol.trim()})
          </span>
        </div>
        {days.length ? (
          days.map(([d, amt]) => (
            <div key={d} className="flex items-center gap-2.5 text-xs">
              <span className="w-11 font-bold text-slate-500 shrink-0">Day {d}</span>
              <div className="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-indigo-600 rounded-full transition-all duration-300" style={{ width: `${Math.max(6, Math.round((amt / maxDay) * 100))}%` }} />
              </div>
              <span className="w-16 text-right font-extrabold tabular-nums text-slate-800 shrink-0">{formatINR(amt)}</span>
            </div>
          ))
        ) : (
          <p className="text-xs text-slate-400 text-center py-3">No daily spend logged yet.</p>
        )}
      </div>
    </>
  );
}

// ---------------- add / edit ----------------

function lastUsedCurrency(expenses: Expense[]): CurrencyCode {
  const latest = expenses.reduce<Expense | null>((a, e) => (!a || e.createdAt > a.createdAt ? e : a), null);
  return latest ? currencyOf(latest) : "INR";
}

const SPLIT_MODES: SplitMode[] = ["equal", "exact", "shares"];

function ExpenseSheet({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { trip, me, user, expenses } = useTripData();
  const phase = tripPhase(trip, new Date());
  const [amount, setAmount] = useState(expense ? paiseToInput(expense.amountPaise) : "");
  const [currency, setCurrency] = useState<CurrencyCode>(() => (expense ? currencyOf(expense) : lastUsedCurrency(expenses)));
  const [title, setTitle] = useState(expense?.title ?? "");
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? "Fuel & FASTag");
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? me.id);
  const [where, setWhere] = useState<StopPick>(() => {
    if (expense?.stopId && dayOfStop(trip, expense.stopId)) return expense.stopId;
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
  const valid = paise > 0 && !!title.trim() && (mode === "equal" ? among.length > 0 : mode === "exact" ? remaining === 0 && exactSum > 0 : totalUnits > 0);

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
      toast("Couldn't read that image");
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
        title: title.trim(),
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
      else await repo().add(trip.id, "expenses", { ...data, id, tripId: trip.id, createdAt: Date.now(), createdBy: user.id });
      toast(expense ? "Expense updated" : `Added ${data.title} (${fm(paise)}) ✓`);
      onClose();
    } catch (err) {
      toast(`Couldn't save: ${(err as Error).message}`);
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
          <span className="block">{expense ? "Edit Expense" : "Add Expense"}</span>
          <span className="block text-[11px] font-medium text-slate-400 tracking-normal mt-0.5">Saves on this device & updates splits instantly</span>
        </span>
      }
      footer={
        <button type="submit" form="expense-form" disabled={busy || !valid} className={primaryBtn}>
          {busy ? "Saving…" : expense ? "Save Changes" : "Save Expense"}
        </button>
      }
    >
      <form id="expense-form" onSubmit={save} className="space-y-3.5">
        <div className="grid grid-cols-[0.95fr_1.05fr] gap-2">
          <div className="min-w-0">
            <label className={labelCls} htmlFor="ex-amount">
              Amount
            </label>
            <div className="flex rounded-xl bg-slate-50 border border-slate-200 focus-within:border-orbit-600 focus-within:ring-2 focus-within:ring-orbit-500/20 overflow-hidden transition">
              <select
                aria-label="Currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="shrink-0 bg-slate-100 border-r border-slate-200 pl-2 pr-1 text-base md:text-xs font-extrabold text-slate-700 focus:outline-none"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                id="ex-amount"
                required
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="1200"
                className="min-w-0 flex-1 px-2.5 py-2.5 bg-transparent text-base md:text-sm font-extrabold tabular-nums text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </div>
          <div className="min-w-0">
            <label className={labelCls} htmlFor="ex-title">
              Description
            </label>
            <input id="ex-title" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Highway Diesel Refill" className={inputCls} />
          </div>
        </div>

        <div>
          <span className={labelCls}>Category</span>
          <div className="flex flex-wrap gap-1.5">
            {EXPENSE_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                aria-pressed={category === c}
                className={cn("px-2.5 py-1.5 rounded-xl text-[10px] font-bold border transition", category === c ? "bg-indigo-600 text-white border-indigo-600 shadow-xs" : "bg-slate-50 text-slate-600 border-slate-200")}
              >
                {CATEGORY_STYLE[c].emoji} {c}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="ex-payer">
            Paid By
          </label>
          <select id="ex-payer" value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className={selectCls}>
            {trip.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.id === me.id ? " (you)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="ex-where">
            Day & Stop
          </label>
          <StopPickerField id="ex-where" value={where} onChange={setWhere} allowDays generalLabel="No specific day" title="Which day & stop?" />
        </div>

        <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/70 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-slate-700">Split Mode</span>
            <div className="flex bg-slate-200/70 p-0.5 rounded-xl text-[10px] font-bold" role="group" aria-label="Split mode">
              {SPLIT_MODES.map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={cn("px-2.5 py-1 rounded-lg transition whitespace-nowrap", mode === m ? "bg-white text-indigo-600 shadow-xs" : "text-slate-500")}>
                  {m === "equal" ? "Equal" : m === "exact" ? `Exact (${sym})` : "Shares"}
                </button>
              ))}
            </div>
          </div>
          {mode === "equal" && (
            <div className="space-y-1.5">
              {trip.members.map((m) => (
                <label key={m.id} className="flex items-center justify-between py-1 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <input type="checkbox" checked={among.includes(m.id)} onChange={() => toggle(m.id)} className="w-4 h-4 accent-indigo-600 rounded" />
                    <span className="text-xs font-bold text-slate-700">{m.name}</span>
                  </span>
                  <span className="text-xs font-extrabold tabular-nums text-indigo-600">{fm(equalShares[m.id] ?? 0)}</span>
                </label>
              ))}
            </div>
          )}
          {mode === "exact" && (
            <div className="space-y-1.5">
              {trip.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">{m.name}</span>
                  <input
                    inputMode="decimal"
                    aria-label={`${m.name}'s share`}
                    value={exact[m.id] ?? ""}
                    onChange={(e) => setExact((x) => ({ ...x, [m.id]: e.target.value }))}
                    placeholder="0"
                    className="w-24 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-right text-base md:text-xs font-extrabold tabular-nums"
                  />
                </div>
              ))}
              <p className={cn("text-[11px] font-extrabold text-right tabular-nums", remaining === 0 && paise > 0 ? "text-emerald-600" : "text-amber-600")}>
                Remaining: {remaining === 0 && paise > 0 ? `${fm(0)} ✓` : fm(remaining)}
              </p>
            </div>
          )}
          {mode === "shares" && (
            <div className="space-y-1.5">
              {trip.members.map((m) => {
                const n = units[m.id] ?? 0;
                return (
                  <div key={m.id} className="flex items-center justify-between gap-2">
                    <span className={cn("text-xs font-bold truncate", n ? "text-slate-700" : "text-slate-400")}>{m.name}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="w-16 text-right text-xs font-extrabold tabular-nums text-indigo-600">{n ? fm(unitShares[m.id] ?? 0) : "—"}</span>
                      <span className="flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
                        <button type="button" onClick={() => bump(m.id, -1)} disabled={n === 0} aria-label={`One share less for ${m.name}`} className="w-8 h-8 text-sm font-extrabold text-slate-600 disabled:opacity-30">
                          −
                        </button>
                        <span className="w-6 text-center text-xs font-extrabold tabular-nums text-slate-900" aria-label={`${m.name}: ${n} share${n === 1 ? "" : "s"}`}>
                          {n}
                        </span>
                        <button type="button" onClick={() => bump(m.id, 1)} disabled={n >= 9} aria-label={`One share more for ${m.name}`} className="w-8 h-8 text-sm font-extrabold text-indigo-600 disabled:opacity-30">
                          +
                        </button>
                      </span>
                    </span>
                  </div>
                );
              })}
              <p className="text-[11px] text-slate-500 leading-snug pt-0.5">
                Give a couple or a family 2+ shares.{" "}
                {totalUnits ? (
                  <strong className="text-slate-700 tabular-nums">
                    {totalUnits} share{totalUnits === 1 ? "" : "s"}
                    {paise ? ` • ≈${fm(Math.round(paise / totalUnits))} each` : ""}
                  </strong>
                ) : (
                  <strong className="text-amber-600">Add at least one share.</strong>
                )}
              </p>
            </div>
          )}
        </div>

        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2.5">
          <span className="flex items-center gap-2.5 min-w-0">
            {receiptUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={receiptUrl} alt="Receipt" className="w-8 h-8 rounded-xl object-cover shrink-0" />
            ) : (
              <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-sm shrink-0">🧾</span>
            )}
            <span className="min-w-0">
              <span className="block text-xs font-bold text-slate-800">{receipt || existingReceipt ? "Receipt attached" : "Attach Receipt Photo"}</span>
              <span className="block text-[10px] text-slate-500 truncate">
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
                className="text-[11px] font-bold text-rose-600"
              >
                Remove
              </button>
            )}
            <label className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold">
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
    const ok = await confirmAction({ title: "Delete this expense?", message: `“${e.title}” (${formatINR(e.amountPaise)}) will be removed and balances recalculated.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    await deleteExpense(trip, e);
    toast("Expense deleted");
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={<span className="inline-block px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-extrabold">{CATEGORY_STYLE[e.category]?.emoji} {e.category}</span>}>
      <div className="-mt-2">
        <h3 className="text-base font-extrabold text-slate-900">{e.title}</h3>
        <p className="text-[11px] text-slate-500 mt-0.5">{at ? `Day ${at.day} • ${at.stop.place}` : e.day ? dayHeader(trip, e.day) : "No specific day"}</p>
      </div>
      <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/70 flex items-center justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Total Paid</p>
          <p className="text-xl font-extrabold tabular-nums text-slate-900">{formatINR(e.amountPaise)}</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-bold uppercase text-slate-400">Paid By</p>
          <p className="text-xs font-extrabold text-indigo-600 mt-0.5">{memberName(trip, e.paidBy)}</p>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Per-Member Breakdown • {splitLabel(e, trip.members).text}</p>
        <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/70 divide-y divide-slate-200/60">
          {Object.entries(shares).map(([id, amt]) => (
            <div key={id} className="py-1.5 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                {memberName(trip, id)}
                {e.splitMode === "shares" && e.shareUnits?.[id] ? <span className="text-slate-400 font-semibold"> × {e.shareUnits[id]}</span> : null}
              </span>
              <span className="font-extrabold tabular-nums text-slate-900">{formatINR(amt)}</span>
            </div>
          ))}
        </div>
      </div>
      {e.receipt && (
        <div className="space-y-2">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Attached Receipt • {formatBytes(e.receipt.bytes)} on this device</p>
          <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white flex justify-center p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {receiptUrl ? <img src={receiptUrl} alt="Receipt" className="max-h-72 w-auto rounded-xl" /> : <div className="h-40 w-full bg-slate-100 animate-pulse rounded-xl" />}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => onEdit(e)} className="py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold transition">
          Edit
        </button>
        <button type="button" onClick={remove} className="py-3 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-extrabold transition">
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

function UpiSheet({ target, onClose }: { target: UpiTarget; onClose: () => void }) {
  const { trip, user, me } = useTripData();
  const { transfer: t, mode } = target;
  const payee: Member | undefined = trip.members.find((m) => m.id === t.to);
  const payer = memberName(trip, t.from);
  const vpa = mode === "collect" ? (me.upiId ?? user.upiId ?? null) : (payee?.upiId ?? null);
  const url = vpa && payee ? upiPayUrl({ upiId: vpa, name: payee.name, amountPaise: t.amountPaise, note: `Orbit: ${trip.name}` }) : null;
  const onPhone = isNative() || (typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent));

  async function settle() {
    await repo().add(trip.id, "payments", { id: newId(), tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, createdAt: Date.now(), createdBy: user.id });
    toast(`Settled ${formatINR(t.amountPaise)} (${payer} → ${payee?.name ?? "member"}) ✓`);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block text-[10px] font-extrabold uppercase tracking-wider text-emerald-600">Instant UPI Settlement</span>
          <span className="block">{mode === "collect" ? `${payer} pays you` : `Pay ${payee?.name ?? "member"}`}</span>
        </span>
      }
    >
      <p className="text-[11px] text-slate-500 -mt-2">{mode === "collect" ? `Let ${payer} scan this with any UPI app — amount is filled in.` : "Opens your UPI app with the amount filled in. You confirm the payment there."}</p>
      <div className="text-center py-2 bg-slate-50 rounded-2xl border border-slate-200/70">
        <p className="text-[10px] font-bold uppercase text-slate-400">Settlement Amount</p>
        <p className="text-2xl font-extrabold tabular-nums text-indigo-600 mt-0.5">{formatINR(t.amountPaise)}</p>
      </div>
      {url && vpa ? (
        <>
          {(mode === "collect" || !onPhone) && (
            <div className="flex flex-col items-center space-y-2">
              <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
                <QrCode text={url} />
              </div>
              {mode === "pay" && <p className="text-[10px] text-slate-400">Scan with the UPI app on your phone</p>}
            </div>
          )}
          <div className="flex items-center justify-center gap-2">
            <span className="flex items-center gap-2 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200/70">
              <span className="text-xs font-bold text-slate-700">{vpa}</span>
              <button
                type="button"
                onClick={async () => toast((await copyText(vpa)) ? `Copied UPI ID: ${vpa}` : vpa)}
                className="text-[10px] font-extrabold text-indigo-600 hover:underline"
              >
                Copy
              </button>
            </span>
          </div>
          {mode === "pay" && onPhone && (
            <a href={url} className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-md shadow-indigo-600/20 transition flex items-center justify-center gap-1.5">
              Open UPI App (GPay / PhonePe / Paytm) ↗
            </a>
          )}
        </>
      ) : (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 leading-relaxed">
          {mode === "collect"
            ? "Add your UPI ID in your profile (My Orbits → your name) to show a QR here."
            : `${payee?.name ?? "They"} hasn't added a UPI ID yet. Pay them any way you like, then mark it settled.`}
        </p>
      )}
      <button type="button" onClick={settle} className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition">
        {mode === "collect" ? `${payer} Paid — Mark Settled ✓` : "I've Paid — Mark Settled ✓"}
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
      `Per Person Avg: *${fm(Math.round(l.totalPaise / n))}*`,
      "",
      `💸 *Simplified Settlements${tag}:*`,
      ...(l.transfers.length ? l.transfers.map((t) => `• ${memberName(trip, t.from)} → ${memberName(trip, t.to)}: *${fm(t.amountPaise)}*`) : ["✅ Everyone is all settled!"]),
    );
  }
  lines.push("", "_Tracked via Orbit_");
  const text = lines.join("\n");

  async function copy() {
    toast((await copyText(text)) ? "WhatsApp summary copied ✓" : "Couldn't copy — select the text instead");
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
          <span className="block text-[11px] font-semibold text-slate-500">Clean breakdown ready to paste</span>
        </span>
      }
    >
      <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed bg-emerald-50/70 text-slate-800 p-3.5 rounded-2xl border border-emerald-200/70 max-h-60 overflow-y-auto no-scrollbar select-text">{text}</pre>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={copy} className="py-3.5 rounded-2xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-extrabold shadow-md transition">
          Copy for WhatsApp
        </button>
        <button type="button" onClick={share} className="py-3.5 rounded-2xl bg-slate-900 text-white text-xs font-extrabold transition flex items-center justify-center gap-1.5">
          <Icon name="share" className="w-3.5 h-3.5" /> Share…
        </button>
      </div>
    </Sheet>
  );
}
