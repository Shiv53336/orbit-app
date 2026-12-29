import { activityFor, type ActivityItem } from "./activity";
import { currencyOf, formatMoney } from "./money";
import { minutesOf } from "./dates";
import type { Booking, CurrencyCode, Expense, Member, MoneyLogEntry, Photo, Stop, Trip, TripDoc, UserId } from "./types";

/**
 * What the Notifications screen draws beside a line of activity (lib/activity.ts): the person who did it, the
 * amount or the newest photo, and for an urgent booking the stop it is for. The words stay the line's own.
 */
export interface ActivityFace {
  /** Who did it, when they are on the trip's list */
  who?: Member;
  /** "₹640", shown at the end of the row */
  amount?: string;
  /** The newest photo of a batch: its small copy */
  thumbKey?: string;
  booking?: Booking;
  /** The stop the booking is for, and its day */
  stop?: { stop: Stop; day: number };
  /** The day it is about: a day whose stops were moved */
  day?: number;
  /** Money this person owes `who` (lib/owe.ts), and in which currency */
  owe?: CurrencyCode;
  /** The line under the title without what is drawn elsewhere: "your share ₹160", "day 2" */
  detail: string;
  tripName: string;
}

export type FacedItem = ActivityItem & { face: ActivityFace };

export function withFaces(items: ActivityItem[], trip: Trip, data: { expenses: Expense[]; docs: TripDoc[]; photos: Photo[]; bookings: Booking[]; moneyLog?: MoneyLogEntry[] }): FacedItem[] {
  const byUser = (uid: UserId | undefined) => trip.members.find((m) => m.userId && m.userId === uid);
  const more = new Map<string, Partial<ActivityFace>>();
  for (const e of data.expenses) {
    more.set(`ex-${e.id}`, { who: byUser(e.createdBy), amount: formatMoney(e.amountPaise, currencyOf(e)) });
    const edit = e.edits?.[e.edits.length - 1];
    if (edit) more.set(`exed-${e.id}-${edit.at}`, { who: byUser(edit.by) });
  }
  for (const l of data.moneyLog ?? []) more.set(`rm-${l.id}`, { who: byUser(l.by) });
  for (const p of [...data.photos].sort((a, b) => a.uploadedAt - b.uploadedAt)) {
    const photo = { who: trip.members.find((m) => m.id === p.uploaderMemberId), thumbKey: p.thumbKey };
    // The line with the new ones ("-new") shows the newest; the one with those already seen, the newest of those
    const id = `ph-${trip.id}-${p.uploaderMemberId}`;
    const split = items.find((i) => i.id === id)?.at;
    if (split === undefined || p.uploadedAt <= split) more.set(id, photo);
    more.set(`${id}-new`, photo);
  }
  if (trip.lastShift) more.set(`shift-${trip.id}-${trip.lastShift.at}`, { who: byUser(trip.lastShift.by), day: trip.lastShift.day });
  for (const b of data.bookings) {
    const day = b.stopId ? trip.days.findIndex((d) => d.stops.some((s) => s.id === b.stopId)) : -1;
    more.set(`bk-${b.id}`, { booking: b, ...(day >= 0 ? { stop: { stop: trip.days[day].stops.find((s) => s.id === b.stopId)!, day: day + 1 } } : {}) });
  }
  return items.map((it) => {
    const face: Partial<ActivityFace> = { ...(it.by ? { who: byUser(it.by) } : {}), ...(it.day ? { day: it.day } : {}), ...more.get(it.id) };
    // The amount and the trip's name have places of their own on this screen
    let detail = it.sub === trip.name ? "" : it.sub.endsWith(trip.name) ? it.sub.slice(0, -trip.name.length).replace(/ · $/, "") : it.sub;
    // It follows a time here ("7:30 AM, days 1–2"); Vault keeps its capital
    detail = detail.replace(/^(Days?|Expense|Removed|Plan|Settled)\b/, (w) => w.toLowerCase());
    if (face.amount && detail.startsWith(face.amount)) detail = detail.slice(face.amount.length).replace(/^ · /, "");
    return { ...it, face: { ...face, detail, tripName: trip.name } };
  });
}

/** People waiting to be let in on the trips that are not followed in full: nobody's request goes unseen because the trip is far off. */
export function asksOn(trips: Trip[], followed: Trip[], userId: UserId, now: number): FacedItem[] {
  const skip = new Set(followed.map((t) => t.id));
  const none = { expenses: [], docs: [], photos: [], bookings: [] };
  return trips.filter((t) => !skip.has(t.id) && t.joinRequests?.length).flatMap((t) => withFaces(activityFor(t, userId, none, now), t, none).filter((a) => a.request));
}

/** What still needs an answer (an urgent booking, then a join request, then money owed) and the news below it. */
export function splitActivity<T extends ActivityItem>(items: T[]): { needs: T[]; news: T[] } {
  const urgent = items.filter((i) => i.id.startsWith("bk-"));
  const asks = items.filter((i) => i.request);
  const owed = items.filter((i) => i.id.startsWith("owe-"));
  const needs = [...urgent, ...asks, ...owed];
  return { needs, news: items.filter((i) => !needs.includes(i)) };
}

/** Today, Yesterday and Earlier, by the phone's own calendar. Empty groups are left out. */
export function byDay<T extends { at: number }>(items: T[], now: Date): { title: string; items: T[] }[] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  return [
    { title: "Today", items: items.filter((i) => i.at >= start) },
    { title: "Yesterday", items: items.filter((i) => i.at < start && i.at >= before) },
    { title: "Earlier", items: items.filter((i) => i.at < before) },
  ].filter((g) => g.items.length);
}

/** True while the booking's stop is still ahead: "Needed by 9:00 AM" makes no sense at noon. */
export function stillAhead(stop: { stop: Stop; day: number }, today: number, nowMin: number): boolean {
  return stop.day > today || (stop.day === today && minutesOf(stop.stop.time) > nowMin);
}
