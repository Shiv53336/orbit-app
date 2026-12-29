import { currencyOf, expenseShares, formatMoney } from "./money";
import { editLine, removalLine, removals } from "./moneyTrace";
import type { MoneyLogEntry, Booking, Expense, Photo, TabKey, Trip, TripDoc, UserId } from "./types";

/** One line in the Notifications sheet, with where tapping it goes. */
export interface ActivityItem {
  id: string;
  tripId: string;
  at: number;
  title: string;
  sub: string;
  tab: TabKey | "hub";
  icon: "users" | "card" | "file" | "image" | "check" | "timer";
  /** A join request the owner can approve or decline right in the list */
  request?: { userId: UserId; name: string; tripName: string };
}

const DAY = 86_400_000;

/**
 * What changed in a trip that the signed-in person didn't do themselves:
 * join requests (owner only), new expenses, files and photos from others, and urgent bookings.
 */
export function activityFor(
  trip: Trip,
  userId: UserId,
  data: { expenses: Expense[]; docs: TripDoc[]; photos: Photo[]; bookings: Booking[]; moneyLog?: MoneyLogEntry[] },
  now: number,
): ActivityItem[] {
  const me = trip.members.find((m) => m.userId === userId);
  const nameOf = (memberId: string) => trip.members.find((m) => m.id === memberId)?.name.split(" ")[0] ?? "Someone";
  const nameOfUser = (uid: string) => trip.members.find((m) => m.userId === uid)?.name.split(" ")[0] ?? "Someone";
  const out: ActivityItem[] = [];

  if (trip.ownerId === userId)
    for (const r of trip.joinRequests ?? [])
      out.push({ id: `jr-${trip.id}-${r.userId}`, tripId: trip.id, at: r.requestedAt, title: `${r.name} wants to join ${trip.name}`, sub: "Join request", tab: "hub", icon: "users", request: { userId: r.userId, name: r.name, tripName: trip.name } });

  // Someone shifted the rest of a day: everyone else's plan moved under them
  const sh = trip.lastShift;
  if (sh && sh.by !== userId && now - sh.at < 2 * DAY)
    out.push({
      id: `shift-${trip.id}-${sh.at}`,
      tripId: trip.id,
      at: sh.at,
      title: sh.minutes <= 0 && sh.skipped ? `${nameOfUser(sh.by)} skipped ${sh.skipped === 1 ? "a stop" : `${sh.skipped} stops`} on Day ${sh.day}` : `${nameOfUser(sh.by)} moved the rest of Day ${sh.day} by ${sh.minutes >= 60 ? `${Math.floor(sh.minutes / 60)} h${sh.minutes % 60 ? ` ${sh.minutes % 60} min` : ""}` : `${sh.minutes} min`}`,
      sub: sh.minutes <= 0 && sh.skipped ? trip.name : `${sh.stops} ${sh.stops === 1 ? "stop has a new time" : "stops have new times"} · ${trip.name}`,
      tab: "itinerary",
      icon: "timer",
    });

  for (const e of data.expenses) {
    // A change someone else made to an expense: the newest one, said with what it was before
    const edit = e.edits?.[e.edits.length - 1];
    if (edit && edit.by !== userId && now - edit.at <= 7 * DAY)
      out.push({ id: `exed-${e.id}-${edit.at}`, tripId: trip.id, at: edit.at, title: `${editLine(edit, e, trip.members)}: ${e.title}`, sub: `Expense changed · ${trip.name}`, tab: "expenses", icon: "card" });
    if (e.createdBy === userId || now - e.createdAt > 7 * DAY) continue;
    const share = me ? expenseShares(e, trip.members)[me.id] ?? 0 : 0;
    const cur = currencyOf(e);
    // Named after the person who added it; the payer is said when that is someone else
    const adder = nameOfUser(e.createdBy);
    const payer = nameOf(e.paidBy);
    out.push({
      id: `ex-${e.id}`,
      tripId: trip.id,
      at: e.createdAt,
      title: `${adder} added ${e.title}${trip.members.find((m) => m.id === e.paidBy)?.userId === e.createdBy ? "" : ` (paid by ${payer})`}`,
      sub: `${formatMoney(e.amountPaise, cur)}${share ? ` · your share ${formatMoney(share, cur)}` : ""} · ${trip.name}`,
      tab: "expenses",
      icon: "card",
    });
  }

  // Expenses and settle-ups someone else took out of the books
  for (const l of removals(data.moneyLog ?? [])) {
    if (l.by === userId || now - l.at > 7 * DAY) continue;
    out.push({ id: `rm-${l.id}`, tripId: trip.id, at: l.at, title: removalLine(l, trip.members), sub: `Removed from expenses · ${trip.name}`, tab: "expenses", icon: "card" });
  }

  for (const d of data.docs) {
    if (d.createdBy === userId || d.visibility === "private" || now - d.createdAt > 7 * DAY) continue;
    out.push({ id: `doc-${d.id}`, tripId: trip.id, at: d.createdAt, title: `${nameOfUser(d.createdBy)} added ${d.title}`, sub: `Vault · ${trip.name}`, tab: "vault", icon: "file" });
  }

  // Photos come in batches: one line per person
  const batches = new Map<string, Photo[]>();
  for (const p of data.photos) {
    if (p.uploaderMemberId === me?.id || now - p.uploadedAt > 3 * DAY) continue;
    batches.set(p.uploaderMemberId, [...(batches.get(p.uploaderMemberId) ?? []), p]);
  }
  for (const [who, ps] of batches) {
    const days = [...new Set(ps.map((p) => p.day).filter((d): d is number => d !== null))].sort((a, b) => a - b);
    const when = days.length === 1 ? `Day ${days[0]} · ` : days.length > 1 ? `Days ${days[0]}–${days[days.length - 1]} · ` : "";
    out.push({
      id: `ph-${trip.id}-${who}`,
      tripId: trip.id,
      at: Math.max(...ps.map((p) => p.uploadedAt)),
      title: `${nameOf(who)} added ${ps.length} photo${ps.length === 1 ? "" : "s"}`,
      sub: `${when}${trip.name}`,
      tab: "photos",
      icon: "image",
    });
  }

  for (const b of data.bookings)
    if (!b.booked && b.tag === "Urgent") out.push({ id: `bk-${b.id}`, tripId: trip.id, at: b.createdAt, title: `${b.title} is urgent`, sub: `To-do · ${trip.name}`, tab: "todo", icon: "check" });

  return out.sort((a, b) => b.at - a.at);
}
