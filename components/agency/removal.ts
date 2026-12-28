"use client";

/**
 * Taking a traveller off an agency's list. Being on the list is what counts them: at roll call, in payments, rooms,
 * buses and the safety file. So removing someone who joined takes their access and their name in one go, unless the
 * group's shared expenses still need the name.
 */
import { formatMoney } from "@/lib/money";
import { withoutMember } from "@/lib/members";
import { paidOf } from "@/lib/pay/plan";
import { currentTrip } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { stepOf } from "@/lib/takeBack";
import type { Expense, Member, Payment, Trip } from "@/lib/types";
import { resetInvite } from "../trip/actions";
import { confirmAction } from "../ui/Confirm";
import { toast, toastError } from "../ui/Toast";
import { undoing } from "./people/records";

/** Shared expenses are split by name: taking the name away would change what everyone else owes. */
export function inExpenses(id: string, expenses: Expense[], payments: Payment[]): boolean {
  return expenses.some((e) => e.paidBy === id || e.splitAmong.includes(id)) || payments.some((p) => p.from === id || p.to === id);
}

/** What they paid, when removing them would take it out of the payments; 0 when the name stays for the shared expenses. */
export function paidByLeaver({ trip, expenses, payments }: { trip: Trip; expenses: Expense[]; payments: Payment[] }, member: Member): number {
  return trip.pay && !inExpenses(member.id, expenses, payments) ? paidOf(trip.pay, member.id) : 0;
}

/** Resolves true when the name is off the list. `asked`: the screen has asked already, and said what happens to the money. */
export async function removeTraveller({ trip, expenses, payments }: { trip: Trip; expenses: Expense[]; payments: Payment[] }, member: Member, { asked = false } = {}): Promise<boolean> {
  const keepName = inExpenses(member.id, expenses, payments);
  if (keepName && !member.userId) {
    toast(`${member.name} is in the group's shared expenses, so the name stays on the list`);
    return false;
  }
  const paid = trip.pay ? paidOf(trip.pay, member.id) : 0;
  const money = paid > 0 ? ` The ${formatMoney(paid, trip.pay!.currency)} they paid is no longer counted in your payments.` : "";
  // Someone who never joined and paid nothing comes off at once: Undo is there
  if (!asked && (member.userId || money)) {
    const ok = await confirmAction({
      title: `Remove ${member.name} from this trip?`,
      message: keepName
        ? "They lose access right away. Their name stays on your list, because the group's shared expenses use it."
        : `${member.userId ? "They lose access right away. " : ""}They come off the list, the roll call, their rooms and their bus.${money}`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return false;
  }
  try {
    if (member.userId) await repo().removeMember(trip.id, member.userId);
    if (!keepName) {
      // Off the trip as it is now: a room given to someone else while this was open must stay theirs
      const now = (await currentTrip(trip.id)) ?? trip;
      const patch = withoutMember(now, member.id);
      await repo().updateTrip(trip.id, patch, now);
      if (member.userId) toast(`${member.name} was removed from ${trip.name}`);
      else toast(`Removed ${member.name}`, { label: "Undo", run: undoing(trip.id, [stepOf(now, patch)]) });
    } else toast(`${member.name} was removed from ${trip.name}`);
    // They still have the old link, which would let them straight back in
    if (member.userId && (trip.joinPolicy ?? "open") !== "approval") await resetInvite(trip, { title: "Reset the invite link too?", message: `${member.name} can join again with the old one. People already on the trip stay.` });
    return !keepName;
  } catch (e) {
    toastError(`Couldn't remove ${member.name}: ${(e as Error).message}`);
    return false;
  }
}
