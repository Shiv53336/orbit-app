"use client";

import { dayDate, fmtDateTime } from "@/lib/dates";
import { useBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { currencyOf, expenseShares, formatBytes, formatMoney, splitLabel } from "@/lib/money";
import { editLines, removalEntry } from "@/lib/moneyTrace";
import { dayLabel } from "@/lib/moneyView";
import { deleteExpense } from "@/lib/ops";
import { creditLine, type PlacePhoto } from "@/lib/placePhoto";
import { repo } from "@/lib/repo";
import { expenseCategoryLabel } from "@/lib/theme";
import type { Expense } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { useStopIndex } from "../parts";
import { useTripData } from "../TripContext";
import { holdTaps } from "./holdTaps";
import { len } from "./look";
import { Picture, SheetTitle, useNames } from "./parts";

/** One expense: what it was, each person's part, the receipt, and who added or changed it. */
export function ExpenseDetail({ expense, photo, onClose, onEdit }: { expense: Expense; photo: PlacePhoto | null; onClose: () => void; onEdit: (e: Expense) => void }) {
  const { trip, user, expenses } = useTripData();
  const names = useNames();
  const stops = useStopIndex();
  const e = expenses.find((x) => x.id === expense.id) ?? expense;
  const fm = (minor: number) => formatMoney(minor, currencyOf(e));
  const shares = expenseShares(e, trip.members);
  const receiptUrl = useBlobUrl(e.receipt?.blobKey);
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
  const history = editLines(e, trip.members);

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>{day ? dayLabel(dayDate(trip, day)) : "No specific day"}</SheetTitle>}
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
        <Picture category={e.category} photo={photo} />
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
          {Object.entries(shares).map(([id, amt]) => {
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
        {split.kind !== "all" && <p className="mn-small mt-1">{split.kind === "subset" ? `Split between ${split.text}` : split.text}</p>}
      </div>
      {e.receipt && (
        <div>
          <h3 className="mn-h4 mb-2">
            Receipt <span className="font-medium text-muted">({formatBytes(e.receipt.bytes)} on this device)</span>
          </h3>
          <div className="pp-card overflow-hidden flex justify-center p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {receiptUrl ? <img src={receiptUrl} alt="Receipt" className="max-h-72 w-auto rounded-2xl" /> : <div className="h-40 w-full bg-well animate-pulse rounded-2xl" />}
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
        {photo && (
          <a href={photo.source} target="_blank" rel="noopener noreferrer" className="mn-small underline underline-offset-2 min-h-11 flex items-center">
            {creditLine(photo)}
          </a>
        )}
      </div>
    </Sheet>
  );
}
