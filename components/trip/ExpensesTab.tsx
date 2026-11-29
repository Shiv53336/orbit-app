"use client";

import { useMemo, useState, type FormEvent } from "react";
import { fmtMonthDay, tripPhase } from "@/lib/dates";
import { newId } from "@/lib/ids";
import { computeLedger, formatINR, paiseToInput, parseRupees, type Transfer } from "@/lib/money";
import { isNative } from "@/lib/native";
import { repo } from "@/lib/repo";
import { upiPayUrl } from "@/lib/upi";
import { CATEGORY_STYLE } from "@/lib/theme";
import { EXPENSE_CATEGORIES, type Expense, type ExpenseCategory, type Payment } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { Avatar } from "../ui/Avatar";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { memberName, useTripData } from "./TripContext";

export function ExpensesTab() {
  const { trip, me, user, expenses, payments } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [edit, setEdit] = useState<Expense | "new" | null>(null);
  const [showSettled, setShowSettled] = useState(false);

  const ledger = useMemo(() => computeLedger(trip.members, expenses, payments), [trip.members, expenses, payments]);
  const myNet = ledger.balances[me.id] ?? 0;
  const myShare = ledger.shares[me.id] ?? 0;

  const byCategory = EXPENSE_CATEGORIES.map((c) => ({ c, total: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amountPaise, 0) })).filter((x) => x.total > 0);

  const items = useMemo(() => {
    let list = expenses;
    if (ui.expCategory !== "All") list = list.filter((e) => e.category === ui.expCategory);
    if (ui.expDay) list = list.filter((e) => e.day === ui.expDay);
    return [...list].sort((a, b) => b.createdAt - a.createdAt);
  }, [expenses, ui.expCategory, ui.expDay]);
  const filteredTotal = items.reduce((s, e) => s + e.amountPaise, 0);

  const settledList = useMemo(() => [...payments].sort((a, b) => b.createdAt - a.createdAt), [payments]);
  // UPI apps live on phones; hide the link on desktop browsers.
  const canUpi = isNative() || (typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent));
  const label = (id: string) => (id === me.id ? `${memberName(trip, id)} (you)` : memberName(trip, id));

  async function markSettled(t: Transfer) {
    const p: Payment = { id: newId(), tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, createdAt: Date.now(), createdBy: user.id };
    await repo().add(trip.id, "payments", p);
    toast(`${memberName(trip, t.from)} paid ${memberName(trip, t.to)} ${formatINR(t.amountPaise)} ✓`, {
      label: "Undo",
      run: () => repo().remove(trip.id, "payments", p.id),
    });
  }

  const netTone = myNet >= 50 ? "owed" : myNet <= -50 ? "owe" : "square";

  return (
    <>
      <div className="bg-white rounded-3xl p-5 border border-slate-100 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-500">Total Orbit Spend</p>
            <h3 className="text-2xl font-extrabold text-slate-900 mt-0.5">{formatINR(ledger.totalPaise)}</h3>
          </div>
          <button type="button" onClick={() => setEdit("new")} className="px-3.5 py-2 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white text-xs font-bold shadow-sm flex items-center gap-1 transition shrink-0">
            <Icon name="plus" className="w-3.5 h-3.5" strokeWidth={2.6} />
            <span>Add Expense</span>
          </button>
        </div>

        {byCategory.length > 0 && (
          <div className="space-y-2">
            <div className="flex h-2 rounded-full overflow-hidden bg-slate-100">
              {byCategory.map(({ c, total }) => (
                <div key={c} className={CATEGORY_STYLE[c].bar} style={{ width: `${(total / ledger.totalPaise) * 100}%` }} title={`${c} ${formatINR(total)}`} />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {byCategory.map(({ c, total }) => (
                <span key={c} className="flex items-center gap-1 text-[11px] text-slate-500">
                  <span className={cn("w-2 h-2 rounded-full", CATEGORY_STYLE[c].bar)} />
                  {c} <span className="font-bold text-slate-700">{formatINR(total)}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <div className="bg-slate-50 rounded-2xl p-3">
            <p className="text-[11px] text-slate-500 font-medium">Your Share</p>
            <p className="text-base font-bold text-slate-800 mt-0.5">{formatINR(myShare)}</p>
          </div>
          <div className={cn("rounded-2xl p-3", netTone === "owe" ? "bg-rose-50" : "bg-emerald-50")}>
            <p className={cn("text-[11px] font-medium", netTone === "owe" ? "text-rose-700" : "text-emerald-700")}>
              {netTone === "owed" ? "You are owed" : netTone === "owe" ? "You owe" : "You're all square"}
            </p>
            <p className={cn("text-base font-bold mt-0.5", netTone === "owe" ? "text-rose-800" : "text-emerald-800")}>{formatINR(Math.abs(myNet) < 50 ? 0 : Math.abs(myNet))}</p>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">Who Owes Whom</h4>
        {ledger.transfers.length === 0 ? (
          <div className="bg-emerald-50 text-emerald-800 rounded-2xl p-3.5 text-xs font-semibold text-center">{expenses.length ? "All settled up in this orbit!" : "Add an expense to start splitting."}</div>
        ) : (
          ledger.transfers.map((t) => {
            const from = trip.members.find((m) => m.id === t.from);
            const to = trip.members.find((m) => m.id === t.to);
            const involvesMe = t.from === me.id || t.to === me.id;
            const upiUrl = canUpi && t.from === me.id && to?.upiId ? upiPayUrl({ upiId: to.upiId, name: to.name, amountPaise: t.amountPaise, note: `Orbit: ${trip.name}` }) : null;
            return (
              <div key={`${t.from}-${t.to}`} className={cn("bg-white rounded-2xl p-3.5 border shadow-sm flex items-center justify-between gap-2", involvesMe ? "border-orbit-200" : "border-slate-100")}>
                <div className="flex items-center gap-2.5 min-w-0">
                  {from && <Avatar member={from} className="w-8 h-8 text-xs" />}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">
                      {label(t.from)} → {label(t.to)}
                    </p>
                    <p className="text-xs font-extrabold text-orbit-700">{formatINR(t.amountPaise)}</p>
                    {upiUrl && (
                      <a href={upiUrl} className="inline-flex items-center gap-1 mt-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800">
                        Pay via UPI →
                      </a>
                    )}
                  </div>
                </div>
                <button type="button" onClick={() => markSettled(t)} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-orbit-600 hover:bg-orbit-700 text-white transition shrink-0">
                  Mark Settled
                </button>
              </div>
            );
          })
        )}
        {settledList.length > 0 && (
          <div className="px-1">
            <button type="button" onClick={() => setShowSettled((v) => !v)} className="text-[11px] font-bold text-slate-500 hover:text-orbit-700">
              {showSettled ? "Hide" : "Show"} settled payments ({settledList.length})
            </button>
            {showSettled && (
              <div className="mt-2 space-y-1.5">
                {settledList.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 bg-emerald-50/70 rounded-xl px-3 py-2 text-[11px]">
                    <span className="text-emerald-800 font-semibold truncate">
                      ✓ {memberName(trip, p.from)} paid {memberName(trip, p.to)} {formatINR(p.amountPaise)}
                    </span>
                    <button type="button" onClick={() => repo().remove(trip.id, "payments", p.id)} className="text-emerald-700/80 hover:text-rose-600 font-bold shrink-0">
                      Undo
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1 gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Expense History</h4>
          {ui.expDay && (
            <button type="button" onClick={() => setUI({ expDay: null })} className="text-[11px] font-bold text-orbit-600 underline">
              Day {ui.expDay} only • Show all days
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(["All", ...EXPENSE_CATEGORIES] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setUI({ expCategory: c })}
              className={cn(
                "shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition",
                ui.expCategory === c ? "bg-orbit-600 text-white border-orbit-600" : "bg-white text-slate-600 border-slate-200",
              )}
            >
              {c}
            </button>
          ))}
        </div>

        {items.length === 0 ? (
          <div className="text-center py-6 text-xs text-slate-400">No expenses match this filter.</div>
        ) : (
          <div className="space-y-2.5">
            {(ui.expDay || ui.expCategory !== "All") && <p className="text-[11px] text-slate-400 px-1">{items.length} shown • {formatINR(filteredTotal)}</p>}
            {items.map((e) => {
              const n = e.splitAmong.length || trip.members.length;
              return (
                <button key={e.id} type="button" onClick={() => setEdit(e)} className="w-full text-left bg-white rounded-2xl p-3.5 border border-slate-100 shadow-sm flex items-center justify-between gap-2 hover:border-orbit-200 transition">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-slate-50 flex items-center justify-center text-base shrink-0" aria-hidden>
                      {CATEGORY_STYLE[e.category].emoji}
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-slate-800 truncate">{e.title}</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {e.day ? `Day ${e.day} • ` : ""}
                        {e.category} • Paid by <span className="font-semibold text-slate-700">{memberName(trip, e.paidBy)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-extrabold text-slate-900">{formatINR(e.amountPaise)}</p>
                    <p className="text-[10px] text-slate-400">{n === trip.members.length ? `Split ${n} ways` : `Split among ${n}`}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {edit && <ExpenseSheet key={edit === "new" ? "new" : edit.id} expense={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ExpenseSheet({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { trip, me, user } = useTripData();
  const [ui] = useTripUI(trip.id);
  const phase = tripPhase(trip, new Date());
  const defaultDay = ui.expDay ?? (phase.phase === "live" ? phase.day : null);

  const [title, setTitle] = useState(expense?.title ?? "");
  const [amount, setAmount] = useState(expense ? paiseToInput(expense.amountPaise) : "");
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? "Food");
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? me.id);
  const [day, setDay] = useState<string>(expense ? (expense.day ? String(expense.day) : "") : defaultDay ? String(defaultDay) : "");
  const [split, setSplit] = useState<string[]>(expense?.splitAmong.length ? expense.splitAmong : trip.members.map((m) => m.id));

  const paise = parseRupees(amount);
  const each = paise && split.length ? Math.round(paise / split.length) : 0;
  const uneven = !!paise && split.length > 0 && paise % split.length !== 0;

  function toggle(id: string) {
    setSplit((s) => (s.includes(id) ? s.filter((x) => x !== id) : trip.members.map((m) => m.id).filter((m) => m === id || s.includes(m))));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!paise || !split.length) return;
    const data = { title: title.trim(), amountPaise: paise, category, paidBy, day: day ? Number(day) : null, splitAmong: split };
    if (expense) {
      await repo().update(trip.id, "expenses", expense.id, data);
      toast("Expense updated");
    } else {
      await repo().add(trip.id, "expenses", { ...data, id: newId(), tripId: trip.id, createdAt: Date.now(), createdBy: user.id });
      toast(`Added ${formatINR(paise)} expense`);
    }
    onClose();
  }

  async function remove() {
    if (!expense) return;
    const ok = await confirmAction({ title: "Delete expense?", message: `“${expense.title}” (${formatINR(expense.amountPaise)}) will be removed and balances recalculated.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    await repo().remove(trip.id, "expenses", expense.id);
    toast("Expense deleted", { label: "Undo", run: () => repo().add(trip.id, "expenses", expense) });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={expense ? "Edit Expense" : "Add Orbit Expense"}>
      <form onSubmit={save} className="space-y-3.5">
        <div>
          <label className={labelCls} htmlFor="exp-title">
            Description
          </label>
          <input id="exp-title" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Boat Ride / Dinner" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="exp-amount">
              Amount (₹)
            </label>
            <input id="exp-amount" required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1500" className={cn(inputCls, "font-bold", amount && !paise && "border-rose-300")} />
          </div>
          <div>
            <label className={labelCls} htmlFor="exp-cat">
              Category
            </label>
            <select id="exp-cat" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} className={selectCls}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_STYLE[c].emoji} {c}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="exp-payer">
              Paid By
            </label>
            <select id="exp-payer" value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className={selectCls}>
              {trip.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.id === me.id ? " (you)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="exp-day">
              Itinerary Day
            </label>
            <select id="exp-day" value={day} onChange={(e) => setDay(e.target.value)} className={selectCls}>
              <option value="">No specific day</option>
              {trip.days.map((_, i) => (
                <option key={i} value={i + 1}>
                  Day {i + 1}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <span className={labelCls}>Split equally between</span>
          <div className="flex flex-wrap gap-1.5">
            {trip.members.map((m) => {
              const on = split.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(m.id)}
                  className={cn("px-2.5 py-1.5 rounded-full text-xs font-bold border transition flex items-center gap-1", on ? "bg-orbit-600 text-white border-orbit-600" : "bg-white text-slate-500 border-slate-200")}
                >
                  {on && <Icon name="check" className="w-3 h-3" strokeWidth={3} />}
                  {m.name}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">
            {split.length === 0
              ? "Pick at least one person."
              : paise
                ? `${uneven ? "≈ " : ""}${formatINR(each)} each across ${split.length} ${split.length === 1 ? "person" : "people"}`
                : `Split equally among ${split.length === trip.members.length ? "all members" : `${split.length} people`} of this orbit.`}
          </p>
        </div>
        <button type="submit" disabled={!paise || !split.length || !title.trim()} className={primaryBtn}>
          {expense ? "Save Changes" : "Save Expense"}
        </button>
        {expense && (
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Added {fmtMonthDay(new Date(expense.createdAt))}</span>
            <button type="button" onClick={remove} className="font-bold text-rose-600">
              Delete expense
            </button>
          </div>
        )}
      </form>
    </Sheet>
  );
}
