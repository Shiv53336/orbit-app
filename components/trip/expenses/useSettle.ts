"use client";

import { newId } from "@/lib/ids";
import { formatMoney, settlementId, type Transfer } from "@/lib/money";
import { removalEntry } from "@/lib/moneyTrace";
import { UNDO_MS, removeWithUndo } from "@/lib/ops";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import type { CurrencyCode, Payment } from "@/lib/types";
import { toast, toastError } from "../../ui/Toast";
import { useTripData } from "../TripContext";
import { holdTaps, waitForQuiet } from "./holdTaps";
import { useNames } from "./parts";

/**
 * A settle-up is told to the two people it is between, once the Undo has gone: the server sends nothing for a
 * payment that was taken back (lib/notify.ts).
 */
function tellPaid(tripId: string, paymentId: string) {
  setTimeout(() => notifyTrip(tripId, "payment", { id: paymentId }), UNDO_MS + 1500);
}

/**
 * Records that a payment was made, with Undo. The same from the bill, the Balances list and the UPI sheet.
 * `quiet`: no note at the foot of the screen, for the bill, which stamps itself PAID there and has its own Undo.
 */
export function useSettle() {
  const { trip, user, payments } = useTripData();
  const names = useNames();
  return async function markPaid(t: Transfer, currency: CurrencyCode, quiet = false): Promise<void> {
    // The second tap of a double tap must not pay the next person, whose button moves to this very place
    holdTaps();
    // The same id on the payer's and the receiver's phone, so both tapping records it once (lib/money.ts settlementId)
    const id = settlementId(t, currency, payments);
    try {
      await repo().add(trip.id, "payments", { id, tripId: trip.id, from: t.from, to: t.to, amountPaise: t.amountPaise, currency, createdAt: Date.now(), createdBy: user.id });
    } catch (e) {
      toastError((e as Error).message || "Couldn't save the payment");
      return;
    }
    // Saving can take a moment: the new button may only now be under the finger
    holdTaps();
    waitForQuiet();
    tellPaid(trip.id, id);
    if (!quiet) toast(`${names.You(t.from)} paid ${names.you(t.to)} ${formatMoney(t.amountPaise, currency)}`, { label: "Undo", run: () => void repo().remove(trip.id, "payments", id) });
  };
}

/**
 * Takes back many payments that were marked in one tap (BigSettle.tsx). Written to the money log as one line: 85 of
 * them would push everything else out of sight.
 */
export function useTakeBackAll() {
  const { trip, user } = useTripData();
  return async function takeBackAll(list: Payment[]): Promise<void> {
    holdTaps();
    waitForQuiet();
    const title = `${list.length} payments`;
    const total = { ...list[0], amountPaise: list.reduce((n, p) => n + p.amountPaise, 0) };
    const log = (restored = false) => void repo().add(trip.id, "moneyLog", { ...removalEntry(newId(), user.id, Date.now(), { payment: total }, restored), title }).catch(() => undefined);
    try {
      await Promise.all(list.map((p) => repo().remove(trip.id, "payments", p.id)));
    } catch (e) {
      toastError((e as Error).message || "Couldn't take them back");
      return;
    }
    log();
    toast(`${title} taken back, balances updated`, {
      label: "Undo",
      run: () => {
        void Promise.all(list.map((p) => repo().add(trip.id, "payments", p)));
        log(true);
      },
    });
  };
}

/** Takes a recorded payment back. It is written to the money log, unless it was made only a moment ago (a plain Undo). */
export function useTakeBack() {
  const { trip, user } = useTripData();
  return async function takeBack(p: Payment): Promise<void> {
    holdTaps();
    waitForQuiet();
    if (p.createdBy === user.id && Date.now() - p.createdAt < UNDO_MS) return repo().remove(trip.id, "payments", p.id);
    const log = (restored = false) => void repo().add(trip.id, "moneyLog", removalEntry(newId(), user.id, Date.now(), { payment: p }, restored)).catch(() => undefined);
    const undo = await removeWithUndo(trip.id, "payments", p);
    log();
    toast("Payment taken back, balances updated", {
      label: "Undo",
      run: () => {
        void undo();
        log(true);
      },
    });
  };
}
