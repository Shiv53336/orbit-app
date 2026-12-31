"use client";

import { useState } from "react";
import { dayDate, fmtDateTime } from "@/lib/dates";
import { useBlobUrlState } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { currencyOf, expenseShares, formatBytes, formatMoney, splitLabel } from "@/lib/money";
import { editLines, removalEntry } from "@/lib/moneyTrace";
import { dayLabel } from "@/lib/moneyView";
import { deleteExpense } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { expenseCategoryLabel } from "@/lib/theme";
import type { Expense } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { useStopIndex } from "../parts";
import { useTripData } from "../TripContext";
import { useFold } from "./BigSettle";
import { holdTaps } from "./holdTaps";
import { len } from "./look";
import { Picture, SheetTitle, useNames } from "./parts";
import { ReceiptView } from "./ReceiptView";

/** One expense: what it was, each person's part, the receipt, and who added or changed it. */
export function ExpenseDetail({ expense, art, onClose, onEdit }: { expense: Expense; art: string | null; onClose: () => void; onEdit: (e: Expense) => void }) {
  const { trip, user, expenses } = useTripData();
  const names = useNames();
  const stops = useStopIndex();
  const e = expenses.find((x) => x.id === expense.id) ?? expense;
  const fm = (minor: number) => formatMoney(minor, currencyOf(e));
  const shares = expenseShares(e, trip.members);
  const receipt = useBlobUrlState(e.receipt?.blobKey);
  const [large, setLarge] = useState(false);
  const at = e.stopId ? stops.get(e.stopId) : undefined;
  const day = at?.day ?? e.day;
  const split = splitLabel(e, trip.members);
  const outside = trip.members.filter((m) => !(m.id in shares));

  async function remove() {
    holdTaps();
    const undo = await deleteExpense(trip, e);
    // Written at once, so closing the app can't skip it; Undo writes that it was put back
    void repo().add(trip.id, "moneyLog", removalEntry(newId(), user.id, Date.now(), { expense: e })).catch(() => undefined);
    toast(`${e.title} deleted (${fm(e.amountPaise)})`, {
      label: "Undo",
      run: () => {
        void undo();
        void repo().add(trip.id, "moneyLog", removalEntry(newId(), user.id, Date.now(), { expense: e }, true)).catch(() => undefined);
      },
    });
    onClose();
  }
  const history = editLines(e, trip.members, user.id);
  // In a big group: yourself and a few more, the rest a tap away, so the receipt and the history stay near
  const parts = Object.entries(shares).sort(([a], [b]) => Number(names.mine(b)) - Number(names.mine(a)));
  const fold = useFold(parts.length, "people", 5, 12);

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        // What it was for is under the date, with its picture: a screen reader hears it first, as the sheet's name
        <SheetTitle>
          <span className="sr-only">{e.title}, </span>
          {day ? dayLabel(dayDate(trip, day)) : "No day"}
        </SheetTitle>
      }
      footer={
        <div className="pp-acts mn-dock">
          <PaperButton icon="pencil" onClick={() => onEdit(e)}>
            Edit
          </PaperButton>
          <PaperButton icon="trash" onClick={() => void remove()} className="mn-bin">
            Delete
          </PaperButton>
        </div>
      }
    >
      <div className="mn-sh">
        <Picture category={e.category} art={art} />
        <div>
          <b>{e.title}</b>
          <small>
            {expenseCategoryLabel(e.category)}, paid by {names.you(e.paidBy)}
          </small>
          {at && <small>At {at.stop.place}</small>}
        </div>
      </div>
      <div>
        <div className="mn-due pb-2">
          <span>Total</span>
          <b style={len(fm(e.amountPaise))}>{fm(e.amountPaise)}</b>
        </div>
        <div className="mn-lt">
          {(fold.more ? parts.slice(0, fold.shown) : Object.entries(shares)).map(([id, amt]) => {
            const n = e.splitMode === "shares" ? e.shareUnits?.[id] : undefined;
            return (
              <div key={id}>
                <span>
                  {names.mine(id) ? "You" : (names.member(id)?.name ?? "Former member")}
                  {n ? (
                    <small>
                      {n} share{n === 1 ? "" : "s"}
                    </small>
                  ) : null}
                </span>
                <b>{fm(amt)}</b>
              </div>
            );
          })}
          {/* A small group: the people it is not for are named. In a big one the count under the list says it. */}
          {outside.length > 0 && trip.members.length <= 8 && outside.map((m) => (
            <div key={m.id}>
              <span>{names.mine(m.id) ? "You" : m.name}</span>
              <b className="!font-medium text-muted">Not in this</b>
            </div>
          ))}
        </div>
        {fold.more}
        {split.kind !== "all" && <p className="mn-small mt-1">{split.kind === "subset" ? `Split between ${split.text}` : split.text}</p>}
      </div>
      {e.receipt && (
        <div>
          <h3 className="mn-h4 mb-2">
            Receipt <span className="font-medium text-muted">({formatBytes(e.receipt.bytes)})</span>
          </h3>
          <div className="pp-card overflow-hidden flex justify-center p-2">
            {receipt.url ? (
              <button type="button" onClick={() => setLarge(true)} aria-label="Open the receipt full screen" className="mn-rcpt">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={receipt.url} alt="Receipt" className="max-h-72 w-auto rounded-2xl" />
                <span aria-hidden>
                  <Icon name="search" className="w-[18px] h-[18px]" strokeWidth={2.2} />
                </span>
              </button>
            ) : receipt.missing ? (
              <p className="mn-small px-3 py-5 text-center">This photo hasn&apos;t come down to this phone yet. It shows here once you&apos;re online and it has been sent.</p>
            ) : (
              <div className="h-40 w-full bg-well animate-pulse rounded-2xl" role="status" aria-label="Loading the receipt" />
            )}
          </div>
        </div>
      )}
      <div>
        <h3 className="mn-h4">History</h3>
        <p className="mn-small">
          Added by {e.createdBy === user.id ? "you" : (trip.members.find((m) => m.userId === e.createdBy)?.name.split(" ")[0] ?? "someone")}, {fmtDateTime(e.createdAt)}
        </p>
        {history.map((h) => (
          <p key={h.at} className="mn-small mt-1">
            {h.text}, {fmtDateTime(h.at)}
          </p>
        ))}
      </div>
      {large && receipt.url && <ReceiptView url={receipt.url} title={e.title} onClose={() => setLarge(false)} />}
    </Sheet>
  );
}
