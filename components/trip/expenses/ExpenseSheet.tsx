"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { newSplit } from "@/lib/agency";
import { amountMarks, rawAmount, readableAmount } from "@/lib/amountInput";
import { track } from "@/lib/analytics";
import { dayDate, tripPhase } from "@/lib/dates";
import { guessCategory } from "@/lib/expenseGuess";
import { useBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { compressReceipt } from "@/lib/image";
import { amountChars, amountNote, coinOf, currencyOf, expenseNow, formatBytes, formatMoney, largeAmount, paiseToInput, parseRupees, phoneCurrency, splitByUnits, tripCurrencies } from "@/lib/money";
import { expenseEdit, withEdit } from "@/lib/moneyTrace";
import { dayLabel, dayShort, onLatest } from "@/lib/moneyView";
import { dayOfStop } from "@/lib/ops";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import { expenseCategoryLabel } from "@/lib/theme";
import { type CurrencyCode, type DocFile, type Expense, type ExpenseCategory, type SplitMode } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { PaperButton, paperBtn } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { StopPickerField, dayPick, parsePick, type StopPick } from "../StopPicker";
import { useTripData } from "../TripContext";
import { AmountBox } from "./AmountBox";
import { holdTaps } from "./holdTaps";
import { CATEGORY_ORDER, longest } from "./look";
import { Face, Picture, SheetTitle, radioKeys, useNames, useShowChosen } from "./parts";

function latestExpense(expenses: Expense[]): Expense | null {
  return expenses.reduce<Expense | null>((a, e) => (!a || e.createdAt > a.createdAt ? e : a), null);
}

/** The trip's last currency; the first expense uses the phone's region (₹ in India, € in France…). */
function lastUsedCurrency(expenses: Expense[]): CurrencyCode {
  const latest = latestExpense(expenses);
  return latest ? currencyOf(latest) : phoneCurrency();
}

/** Names in the forms: what a type is called when nobody named the expense is not a name someone gave it */
const isUntitled = (e: Pick<Expense, "title" | "category">) => e.title === expenseCategoryLabel(e.category);

/** More people than this: who paid is one row that scrolls, and who shares it starts folded into one line */
const BIG = 12;

/**
 * Add or edit an expense: the amount, what for, its type, who paid and who shares it, all on one sheet. The
 * day, the stop and the receipt are filled in and one tap away under them. "Use shares" gives someone two or
 * more shares; everyone on one share is an even split. Expenses saved earlier with exact amounts keep their
 * exact split until it's changed to shares.
 */
export function ExpenseSheet({ expense: saved, atStop = null, startCurrency = null, onSaved, onClose }: { expense: Expense | null; atStop?: string | null; startCurrency?: CurrencyCode | null; onSaved?: (e: Pick<Expense, "id" | "category">) => void; onClose: () => void }) {
  const { trip, me, user, expenses, payments } = useTripData();
  const names = useNames();
  // Ids from before a name on the list was linked to an account are read as the person's (lib/money.ts expenseNow)
  const expense = useMemo(() => (saved ? expenseNow(saved, trip.members) : null), [saved, trip.members]);
  const [, setUI] = useTripUI(trip.id);
  const phase = tripPhase(trip, new Date());
  // A new expense starts in the currency of the card in front of the wallet (the phone's region for a trip's first)
  const [currency, setCurrency] = useState<CurrencyCode>(() => (expense ? currencyOf(expense) : (startCurrency ?? lastUsedCurrency(expenses))));
  // As typed; the box shows it with the marks this currency's amounts have everywhere in the app (lib/amountInput.ts)
  const marks = useMemo(() => amountMarks(undefined, currency), [currency]);
  const [amount, setAmount] = useState(() => (expense ? rawAmount(expense.amountPaise, marks) : ""));
  const readable = readableAmount(amount, marks);
  function pickCurrency(c: CurrencyCode) {
    // "1200,50" in euros is "1200.50" in rupees where the two are written differently: the same amount
    const next = amountMarks(undefined, c);
    if (next.decimal !== marks.decimal && /^\d+(\.\d{0,2})?$/.test(readable)) setAmount(readable.replace(".", next.decimal));
    setBigOk(null);
    setError(null);
    setCurrency(c);
  }
  const [title, setTitle] = useState(expense && !isUntitled(expense) ? expense.title : "");
  const [category, setCategory] = useState<ExpenseCategory>(() => expense?.category ?? "Misc");
  /** The category follows the name ("Petrol" is Fuel, "Bangles" is Shopping) until someone picks one */
  const [pickedCat, setPickedCat] = useState(!!expense);
  const [more, setMore] = useState(false);
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? me.id);
  const [where, setWhere] = useState<StopPick>(() => {
    if (expense?.stopId && dayOfStop(trip, expense.stopId)) return expense.stopId;
    if (!expense && atStop && dayOfStop(trip, atStop)) return atStop;
    if (expense) return expense.day ? dayPick(expense.day) : "";
    // Before the trip it is a flight or a booking and has no day; after it, what is still coming in is from the last one
    if (phase.phase === "live") return dayPick(phase.day);
    return phase.phase === "done" ? dayPick(trip.days.length) : "";
  });
  // Exact amounts only for an expense saved that way before; everything new is split by shares
  const [mode, setMode] = useState<"shares" | "exact">(expense?.splitMode === "exact" ? "exact" : "shares");
  const [exact, setExact] = useState<Record<string, string>>(() =>
    Object.fromEntries(trip.members.map((m) => [m.id, expense?.exactShares?.[m.id] ? paiseToInput(expense.exactShares[m.id]) : ""])),
  );
  const [units, setUnits] = useState<Record<string, number>>(() => {
    const startIn = newSplit(trip, me.id);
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
  /** Minus and plus for each person, instead of who is in and who is not */
  const [steps, setSteps] = useState(() => Object.values(units).some((n) => n > 1));
  const big = trip.members.length > BIG;
  // On an agency trip a new one is only for this person: the names are there to add who shares it
  const [listed, setListed] = useState(!big || (!expense && !!trip.agency));
  const [receipt, setReceipt] = useState<{ blob: Blob; bytes: number } | null>(null);
  const [dropReceipt, setDropReceipt] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [bumped, setBumped] = useState<{ id: string; n: number } | null>(null);
  // A new expense starts in the amount. Focused without scrolling: while the sheet slides up the
  // field is still below the screen, and a plain focus would scroll the whole app up to reach it.
  const amountRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (expense) return;
    const t = setTimeout(() => amountRef.current?.focus({ preventScroll: true }), 30);
    return () => clearTimeout(t);
    // Only when it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const existingReceipt = dropReceipt ? null : (expense?.receipt ?? null);
  const receiptPreview = useObjectUrl(receipt?.blob ?? null);
  const existingUrl = useBlobUrl(existingReceipt?.blobKey);

  // The currencies under the amount: this trip's, then the one picked, three at most; the rest in the list beside it
  const quick = useMemo(() => {
    const base = expenses.length || payments.length ? tripCurrencies(expenses, payments) : [lastUsedCurrency(expenses)];
    const out = base.slice(0, 3);
    if (!out.includes(currency)) out.splice(Math.min(out.length, 2), 1, currency);
    return out;
  }, [expenses, payments, currency]);

  const [bigOk, setBigOk] = useState<number | null>(null);
  const fm = (minor: number) => formatMoney(minor, currency);
  const paise = parseRupees(readable, currency) ?? 0;
  // "12,50" or "8.900" can be meant two ways: the form says which one it took
  const amountRead = amountNote(readable, currency);
  // A slip of the finger (an extra zero or two) is caught before it lands in everyone's balance:
  // a large sum for its currency (₹1,00,000, or ₫30,000,000), and over 20 times the biggest expense in this currency so far.
  const biggest = Math.max(0, ...expenses.filter((x) => x.id !== expense?.id && currencyOf(x) === currency).map((x) => x.amountPaise));
  const unusual = paise >= largeAmount(currency) && paise > biggest * 20;
  const exactPaise = Object.fromEntries(Object.entries(exact).map(([id, v]) => [id, v.trim() ? (parseRupees(v, currency) ?? 0) : 0]));
  const exactSum = Object.values(exactPaise).reduce((s, v) => s + v, 0);
  const remaining = paise - exactSum;
  const unitRows = trip.members.map((m) => [m.id, units[m.id] ?? 0] as [string, number]).filter(([, n]) => n > 0);
  const totalUnits = unitRows.reduce((s, [, n]) => s + n, 0);
  const unitShares = paise && totalUnits ? splitByUnits(paise, unitRows, coinOf(currency)) : {};
  /** What stops it from being saved, in words; null when it can be */
  const wrong = !paise
    ? amount.trim()
      ? (parseRupees(readable, currency) === null && amountRead) || "Enter an amount above 0."
      : "Enter the amount you spent."
    : mode === "exact"
      ? remaining !== 0 || !exactSum
        ? `The amounts must add up to ${fm(paise)}.`
        : null
      : !totalUnits
        ? "Pick at least one person to split it with."
        : null;

  function setUnit(id: string, n: number) {
    const v = Math.min(9, Math.max(0, n));
    setError(null);
    setUnits((u) => ({ ...u, [id]: v }));
    setBumped((b) => ({ id, n: (b?.n ?? 0) + 1 }));
  }

  function setAll(n: 0 | 1) {
    setError(null);
    // Someone on two shares keeps them
    setUnits((u) => Object.fromEntries(trip.members.map((m) => [m.id, n ? Math.max(1, u[m.id] ?? 0) : 0])));
  }

  async function pickReceipt(file: File | undefined) {
    if (!file) return;
    try {
      const { blob } = await compressReceipt(file);
      setReceipt({ blob, bytes: blob.size });
      setDropReceipt(false);
      toast(blob.size < file.size ? `Receipt added, made smaller: ${formatBytes(file.size)} to ${formatBytes(blob.size)}` : "Receipt added");
    } catch {
      toastError("Couldn't read that image");
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (wrong) {
      setError(wrong);
      if (!paise) amountRef.current?.focus();
      return;
    }
    if (unusual && bigOk !== paise) {
      // "Tap again" has to be a tap of its own, not the second half of this one
      holdTaps();
      setBigOk(paise);
      setError(`${fm(paise)} is ${biggest ? "far more than anything else on this trip" : "a lot for one expense"}. Tap again if it's right.`);
      return;
    }
    // One tap, one expense; what comes up when the sheet has gone doesn't take its second half either
    if (sending.current) return;
    sending.current = true;
    holdTaps();
    setBusy(true);
    try {
      const id = expense?.id ?? newId();
      // The expense as it was last saved: someone else may have changed it while this form was open
      const live = expense ? expenses.find((x) => x.id === expense.id) : null;
      if (expense && !live) throw new Error("someone deleted this expense while you were changing it");
      const latest = live ? expenseNow(live, trip.members) : null;
      let file: DocFile | null = dropReceipt || receipt ? null : (latest?.receipt ?? null);
      if (receipt) {
        const blobKey = `receipt-${trip.id}-${id}-${Date.now().toString(36)}`;
        await repo().putBlob(blobKey, receipt.blob);
        file = { blobKey, name: `receipt-${title.trim().replace(/\W+/g, "-").slice(0, 30) || id}.jpg`, mime: receipt.blob.type || "image/jpeg", bytes: receipt.bytes };
      }
      const { stopId, day } = parsePick(trip, where);
      // One share each is an even split: saved as one, so it reads "Split 4 ways" everywhere
      const even = unitRows.every(([, n]) => n === 1);
      const splitMode: SplitMode = mode === "exact" ? "exact" : even ? "equal" : "shares";
      const typed = {
        // The description is optional: an expense with none is named after its category
        title: title.trim() || expenseCategoryLabel(category),
        amountPaise: paise,
        currency,
        category,
        paidBy,
        // Taken off the list while someone else is offline and still adding this: the payer keeps a name (lib/money.ts formerNames)
        paidByName: trip.members.find((m) => m.id === paidBy)?.name ?? expense?.paidByName,
        splitMode,
        splitAmong: splitMode === "exact" ? Object.keys(exactPaise).filter((k) => exactPaise[k] > 0) : unitRows.map(([id]) => id),
        exactShares: splitMode === "exact" ? Object.fromEntries(Object.entries(exactPaise).filter(([, v]) => v > 0)) : null,
        shareUnits: splitMode === "shares" ? Object.fromEntries(unitRows) : null,
        day,
        stopId,
      };
      const data = { ...(expense && latest ? onLatest(expense, typed, latest) : typed), receipt: file };
      // An edit leaves its trace on the expense: who, when and what it said before (lib/moneyTrace.ts)
      const edit = latest ? expenseEdit(latest, data, user.id, Date.now()) : null;
      if (latest) await repo().update(trip.id, "expenses", latest.id, edit ? { ...data, edits: withEdit(latest.edits, edit) } : data);
      else {
        await repo().add(trip.id, "expenses", { ...data, id, tripId: trip.id, createdAt: Date.now(), createdBy: user.id, ...(trip.members.length === 1 ? { alone: true } : {}) });
        notifyTrip(trip.id, "expense", { id });
        track("expense_added");
      }
      // The old photo goes once the change is kept: a save that was refused leaves the expense whole
      if ((dropReceipt || receipt) && latest?.receipt) void repo().deleteBlob(latest.receipt.blobKey).catch(() => {});
      toast(expense ? `${data.title} updated` : `${data.title} added (${fm(paise)})`);
      // Bring the saved expense's currency card to the front, so the new row is in the list
      setUI({ expCurrency: currency });
      onSaved?.({ id, category });
      onClose();
    } catch (err) {
      toastError(`Couldn't save: ${(err as Error).message}`);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const receiptUrl = receipt ? receiptPreview : existingUrl;
  const hasReceipt = !!(receipt || existingReceipt);
  const picked = parsePick(trip, where);
  const pickedStop = picked.stopId ? trip.days[picked.day! - 1]?.stops.find((s) => s.id === picked.stopId) : undefined;
  const even = new Set(unitRows.map(([, n]) => n)).size <= 1;
  // Whole coins may leave some people one paisa more than others: "about" then, never a rounded figure as if it were exact
  const each = Object.values(unitShares);
  const eachText = each.length && Math.min(...each) > 0 ? `${Math.min(...each) === Math.max(...each) ? "" : "about "}${fm(Math.min(...each))} each` : "";
  const splitTitle = mode === "exact" ? "Split by exact amounts" : !totalUnits ? "Split between" : unitRows.length === 1 ? `Only for ${names.you(unitRows[0][0])}` : even ? `Split between ${unitRows.length}${eachText ? `, ${eachText}` : ""}` : `Split by shares, ${totalUnits} in all`;
  const cta = busy ? "Saving" : unusual && bigOk === paise ? `Tap again to save ${fm(paise)}` : `${expense ? "Save" : "Add"} ${paise ? fm(paise) : "expense"}`;
  const grouped = trip.members.length > 8;
  // Tapping changes an expense as much as typing does: closing asks about both
  const state = JSON.stringify([currency, pickedCat && category, paidBy, where, mode, units, exact, dropReceipt, receipt?.bytes]);
  const [opened] = useState(state);
  // In a big group people are found by name
  const [payerFind, setPayerFind] = useState("");
  const [splitFind, setSplitFind] = useState("");
  const found = (q: string) => trip.members.filter((m) => (names.mine(m.id) ? `you ${m.name}` : m.name).toLowerCase().includes(q.trim().toLowerCase()));
  const payers = big ? found(payerFind) : trip.members;
  const sharers = big ? found(splitFind) : trip.members;
  const payerRow = useShowChosen<HTMLDivElement>(payerFind);
  const dayRow = useShowChosen<HTMLDivElement>(more);
  const everyName = longest(trip.members.map((m) => names.You(m.id)));
  /** Said over the button while the keyboard hides the rest */
  const who = `Paid by ${names.you(paidBy)}, ${mode === "exact" ? "split by exact amounts" : totalUnits ? (unitRows.length === 1 ? `for ${names.you(unitRows[0][0])} only` : `split between ${unitRows.length}`) : "split between nobody yet"}`;

  return (
    <Sheet
      open
      guard
      dirty={state !== opened}
      onClose={onClose}
      title={<SheetTitle>{expense ? "Edit expense" : "Add expense"}</SheetTitle>}
      footer={
        <div className="mn-dock">
          {error && (
            <p role="alert" className="mn-err !mt-0 mb-2.5">
              {error}
            </p>
          )}
          {!error && <p className="mn-who-line">{who}</p>}
          <PaperButton type="submit" form="expense-form" tone="navy" loading={busy} className="w-full">
            {cta}
          </PaperButton>
        </div>
      }
    >
      <form id="expense-form" onSubmit={save} noValidate className="mn-form -mt-2">
        {/* The two boxes are the halves of the form on a phone on its side (money.css .mn-form) */}
        <div className="mn-form-sum">
        <AmountBox
          raw={amount}
          onRaw={(v) => {
            setAmount(v);
            setBigOk(null);
            setError(null);
          }}
          marks={marks}
          currency={currency}
          onCurrency={pickCurrency}
          quick={quick}
          note={amountRead}
          inputRef={amountRef}
        />
        </div>

        <input
          id="ex-title"
          aria-label="What was it for?"
          maxLength={80}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (!pickedCat) setCategory(guessCategory(e.target.value) ?? "Misc");
          }}
          placeholder="What was it for?"
          autoComplete="off"
          className="mn-wf"
        />

        <div className="mn-cats" role="radiogroup" aria-label="Type of expense" onKeyDown={radioKeys} style={longest(CATEGORY_ORDER.map(expenseCategoryLabel))}>
          {CATEGORY_ORDER.map((c) => {
            const [a, b] = expenseCategoryLabel(c).split("/");
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={category === c}
                tabIndex={category === c ? 0 : -1}
                onClick={() => {
                  setPickedCat(true);
                  setCategory(c);
                }}
              >
                <Picture category={c} />
                {/* "Car/Parking" may break after its stroke, as nothing else on the row is that long */}
                <span>
                  {a}
                  {b && (
                    <>
                      /<wbr />
                      {b}
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mn-form-who">
        <div className="mn-lab" id="ex-payer-label">
          Paid by
        </div>
        {big && <Find value={payerFind} onChange={setPayerFind} label="Find who paid" />}
        <div ref={payerRow} className={cn("mn-g4", grouped && "mn-g4-row")} role="radiogroup" aria-labelledby="ex-payer-label" onKeyDown={radioKeys} style={everyName}>
          {!payers.length && <p className="mn-small">Nobody by that name</p>}
          {payers.map((m, i) => (
            <button key={m.id} type="button" role="radio" aria-checked={paidBy === m.id} tabIndex={paidBy === m.id || (!i && !payers.some((x) => x.id === paidBy)) ? 0 : -1} aria-label={names.mine(m.id) ? "You" : m.name} onClick={() => setPaidBy(m.id)}>
              <Face member={m} />
              <span>{names.You(m.id)}</span>
            </button>
          ))}
        </div>

        <div className="mn-lab">
          <span id="ex-split-label" aria-live="polite">
            {splitTitle}
          </span>
          {!listed ? (
            <button type="button" onClick={() => setListed(true)} className="mn-text">
              Change
            </button>
          ) : mode === "exact" ? (
            <button type="button" onClick={() => setMode("shares")} className="mn-text">
              Use shares
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                // Back to equal: whoever has any share has one
                if (steps) setUnits((u) => Object.fromEntries(Object.entries(u).map(([id, n]) => [id, n ? 1 : 0])));
                setSteps(!steps);
              }}
              className="mn-text"
            >
              {steps ? "Split equally" : "Use shares"}
            </button>
          )}
        </div>
        {listed && big && (
          <>
            <Find value={splitFind} onChange={setSplitFind} label="Find who shares it" />
            {mode === "shares" && (
              <div className="mn-all">
                <button type="button" onClick={() => setAll(1)} disabled={trip.members.every((m) => units[m.id])}>
                  Everyone
                </button>
                <button type="button" onClick={() => setAll(0)} disabled={!totalUnits}>
                  Nobody
                </button>
              </div>
            )}
            {!sharers.length && <p className="mn-small">Nobody by that name</p>}
          </>
        )}
        {!listed ? null : mode === "exact" ? (
          <>
            <div className="mn-shr">
              {sharers.map((m) => (
                <div key={m.id}>
                  <Face member={m} />
                  <span>{names.mine(m.id) ? "You" : m.name}</span>
                  <input
                    inputMode="decimal"
                    aria-label={`${m.name}'s amount`}
                    value={exact[m.id] ?? ""}
                    onChange={(e) => {
                      setError(null);
                      setExact((x) => ({ ...x, [m.id]: amountChars(e.target.value) }));
                    }}
                    placeholder="0"
                  />
                </div>
              ))}
            </div>
            <p role="status" className={cn("mt-1 t-body font-semibold text-right tabular-nums", remaining === 0 && paise > 0 ? "text-success" : "mn-neg")}>
              {remaining === 0 && paise > 0 ? "Adds up" : remaining < 0 ? `${fm(-remaining)} too much` : `Left to split: ${fm(remaining)}`}
            </p>
          </>
        ) : steps ? (
          <>
            <div className="mn-shr">
              {sharers.map((m) => {
                const n = units[m.id] ?? 0;
                return (
                  <div key={m.id}>
                    <Face member={m} />
                    <span>
                      {names.mine(m.id) ? "You" : m.name}
                      <small>{n ? (paise ? fm(unitShares[m.id] ?? 0) : `${n} share${n === 1 ? "" : "s"}`) : "Not in this"}</small>
                    </span>
                    <button type="button" onClick={() => setUnit(m.id, n - 1)} disabled={n <= 0} aria-label={`One share less for ${m.name}`}>
                      <Icon name="minus" className="w-5 h-5" strokeWidth={1.9} />
                    </button>
                    <b key={bumped?.id === m.id ? bumped.n : 0} className={cn(bumped?.id === m.id && "motion-safe:animate-[share-pop_0.35s_var(--ease-spring)]")} aria-live="polite">
                      <span className="sr-only">{m.name}: </span>
                      {n}
                      <span className="sr-only"> share{n === 1 ? "" : "s"}</span>
                    </b>
                    <button type="button" onClick={() => setUnit(m.id, n + 1)} disabled={n >= 9} aria-label={`One share more for ${m.name}`}>
                      <Icon name="plus" className="w-5 h-5" strokeWidth={1.9} />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="mn-small mt-1">
              Give someone 2 shares to have them pay double, like for a bigger room.
              {totalUnits > 1 && paise > 0 && <strong className="font-bold text-ink tabular-nums"> ≈{fm(Math.round(paise / totalUnits))} a share.</strong>}
            </p>
          </>
        ) : (
          <div className="mn-g4" role="group" aria-labelledby="ex-split-label" style={everyName}>
            {sharers.map((m) => {
              const on = (units[m.id] ?? 0) > 0;
              return (
                <button key={m.id} type="button" role="checkbox" aria-checked={on} aria-label={names.mine(m.id) ? "You" : m.name} onClick={() => setUnit(m.id, on ? 0 : 1)}>
                  <Face member={m} />
                  <span>{names.You(m.id)}</span>
                </button>
              );
            })}
          </div>
        )}

        <Fold title="Day, place and receipt" sub={[picked.day ? dayLabel(dayDate(trip, picked.day)) : "No day", pickedStop?.place, hasReceipt ? "receipt added" : "no receipt"].filter(Boolean).join(", ")} open={more} onToggle={() => setMore((o) => !o)}>
          <div className="mn-lab !mt-0" id="ex-day-label">
            Which day
          </div>
          <div ref={dayRow} className="mn-days" role="radiogroup" aria-labelledby="ex-day-label" onKeyDown={radioKeys}>
            {[0, ...trip.days.map((_, i) => i + 1)].map((d) => (
              <button key={d} type="button" role="radio" aria-checked={(picked.day ?? 0) === d} tabIndex={(picked.day ?? 0) === d ? 0 : -1} onClick={() => setWhere(d ? dayPick(d) : "")}>
                {d ? dayShort(dayDate(trip, d), trip.days.length) : "No day"}
              </button>
            ))}
          </div>
          <div className="mt-2.5">
            {/* The days set the day; this links a stop on it. It shows the stop, or the offer when none is linked. */}
            <StopPickerField id="ex-where" value={picked.stopId ?? ""} onChange={(v) => setWhere(v || (picked.day ? dayPick(picked.day) : ""))} allowDays generalLabel="Add the stop (optional)" title="Which day and stop?" />
          </div>
          <div className="mn-lab">Receipt</div>
          <div className="flex items-center gap-3">
            {receiptUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={receiptUrl} alt="Receipt" className="w-[52px] h-[52px] rounded-2xl object-cover shrink-0" />
            ) : (
              <span className="w-[52px] h-[52px] rounded-2xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
                <Icon name="paperclip" className="w-5 h-5" strokeWidth={1.9} />
              </span>
            )}
            <span className="flex-1 min-w-0">
              <span className="block t-body font-semibold text-ink">{hasReceipt ? "Receipt added" : "Add a photo of it"}</span>
              <span className="block mn-small">{receipt ? formatBytes(receipt.bytes) : existingReceipt ? formatBytes(existingReceipt.bytes) : "Made smaller on this phone"}</span>
            </span>
          </div>
          <div className="pp-acts mt-2.5">
            <label className={paperBtn("line", "cursor-pointer focus-within:ring-2 focus-within:ring-gold-400")}>
              {hasReceipt ? "Replace" : "Add photo"}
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
            {hasReceipt && (
              <PaperButton
                onClick={() => {
                  setReceipt(null);
                  setDropReceipt(true);
                }}
                className="mn-bin"
              >
                Remove
              </PaperButton>
            )}
          </div>
        </Fold>
        </div>
      </form>
    </Sheet>
  );
}

/** Finds a person by name in a group too big to look through */
function Find({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <span className="mn-find">
      <Icon name="search" className="w-[18px] h-[18px]" strokeWidth={2} />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder="Find a name" autoComplete="off" enterKeyHint="done" onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())} />
    </span>
  );
}

/** A line that says what's set, and opens to change it. */
function Fold({ title, sub, open, onToggle, children }: { title: string; sub: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="mn-more">
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full min-h-16 px-4 py-2.5 flex items-center gap-3 text-left">
        <span className="flex-1 min-w-0">
          <span className="block t-body font-bold text-ink">{title}</span>
          <span className="block mn-small">{sub}</span>
        </span>
        <Icon name="chevronDown" className={cn("w-5 h-5 text-muted shrink-0 motion-safe:transition-transform", open && "rotate-180")} strokeWidth={1.9} />
      </button>
      {open && <div className="px-3.5 pb-3.5">{children}</div>}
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
