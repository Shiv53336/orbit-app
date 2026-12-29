import { sharesBookings } from "./agency";
import { fmtTime, tripPhase } from "./dates";
import { currencyOf, expenseShares, formatMoney } from "./money";
import { editLine, removalLine, removals } from "./moneyTrace";
import { UPDATE_TITLE } from "./notify";
import { planWords } from "./planLog";
import type { MoneyLogEntry, Booking, Expense, Payment, Photo, TabKey, Trip, TripDoc, UserId } from "./types";

/** One line in the Notifications sheet, with where tapping it goes. */
export interface ActivityItem {
  id: string;
  tripId: string;
  at: number;
  title: string;
  sub: string;
  tab: TabKey | "hub";
  icon: "users" | "card" | "file" | "image" | "check" | "timer" | "map" | "bell";
  /** A join request the owner can approve or decline right in the list */
  request?: { userId: UserId; name: string; tripName: string };
  /** Who did it, for the face beside it */
  by?: UserId;
  /** The day of the plan it is about */
  day?: number;
  /** What a tap opens in its tab: that expense, that paper */
  open?: { expense: string } | { doc: string };
  /** The reader's own doing (a booking they marked urgent): on the list, but never "new" */
  mine?: boolean;
}

const DAY = 86_400_000;
/** Things one person did this close together are one line */
const TOGETHER = 30 * 60_000;

/**
 * One person's things in batches: those of one go together, and what came since the reader last looked apart from
 * what they have already seen, or one new photo would bring back the nine before it as new.
 */
export function inBatches<T>(list: T[], at: (x: T) => number, seenAt: number, gap = TOGETHER): T[][] {
  const out: T[][] = [];
  let last = 0;
  for (const x of [...list].sort((a, b) => at(a) - at(b))) {
    const t = at(x);
    if (!out.length || t - last > gap || (last <= seenAt && t > seenAt)) out.push([x]);
    else out[out.length - 1].push(x);
    last = t;
  }
  return out;
}

/** "Day 4", "Days 1 and 9", "Days 1–3 and 9": every day that is named has something in it. */
export function daysWords(days: number[]): string {
  const runs: [number, number][] = [];
  for (const d of [...new Set(days)].sort((a, b) => a - b)) {
    const r = runs[runs.length - 1];
    if (r && d === r[1] + 1) r[1] = d;
    else runs.push([d, d]);
  }
  // Two days in a row are two days, not a stretch
  const parts = runs.flatMap(([a, b]) => (a === b ? [`${a}`] : b === a + 1 ? [`${a}`, `${b}`] : [`${a}–${b}`]));
  if (!parts.length) return "";
  return `${parts.length === 1 && /^\d+$/.test(parts[0]) ? "Day" : "Days"} ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]}`;
}

const byPerson = <T>(list: T[], who: (x: T) => string): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(who(x), [...(m.get(who(x)) ?? []), x]);
  return m;
};

/**
 * What changed in a trip that the signed-in person didn't do themselves:
 * join requests (owner only), changes to the plan, the agency's updates, who joined, new expenses, settled debts,
 * files and photos from others, and urgent bookings. `seenAt`: when they last looked. `joined`: when this phone
 * first saw each person on the trip, for those whose joining time the trip itself doesn't hold.
 */
export function activityFor(
  trip: Trip,
  userId: UserId,
  data: { expenses: Expense[]; docs: TripDoc[]; photos: Photo[]; bookings: Booking[]; moneyLog?: MoneyLogEntry[]; payments?: Payment[] },
  now: number,
  seenAt = 0,
  joined: Record<UserId, number> = {},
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
  const updates = (trip.updates ?? []).filter((u) => u.by !== userId && now - u.at <= 7 * DAY);
  // An agency that runs late writes both: its own words say more
  const inWords = (at: number, by: UserId) => updates.some((u) => u.by === by && Math.abs(u.at - at) < 60_000);
  if (sh && sh.by !== userId && now - sh.at < 2 * DAY && !inWords(sh.at, sh.by))
    out.push({
      id: `shift-${trip.id}-${sh.at}`,
      tripId: trip.id,
      at: sh.at,
      title: sh.minutes <= 0 && sh.skipped ? `${nameOfUser(sh.by)} skipped ${sh.skipped === 1 ? "a stop" : `${sh.skipped} stops`} on Day ${sh.day}` : `${nameOfUser(sh.by)} moved the rest of Day ${sh.day} by ${sh.minutes >= 60 ? `${Math.floor(sh.minutes / 60)} h${sh.minutes % 60 ? ` ${sh.minutes % 60} min` : ""}` : `${sh.minutes} min`}`,
      sub: sh.minutes <= 0 && sh.skipped ? trip.name : `${sh.stops} ${sh.stops === 1 ? "stop has a new time" : "stops have new times"} · ${trip.name}`,
      tab: "itinerary",
      icon: "timer",
    });

  // Everything else someone changed in the plan
  for (const [by, list] of byPerson((trip.planLog ?? []).filter((c) => c.by !== userId && now - c.at <= 7 * DAY), (c) => c.by))
    for (const b of inBatches(list, (c) => c.at, seenAt)) {
      const words = planWords(b, fmtTime);
      if (!words) continue;
      const last = b[b.length - 1];
      const days = new Set(b.map((c) => c.day));
      out.push({ id: `plan-${last.id}`, tripId: trip.id, at: last.at, title: `${nameOfUser(by)} ${words}`, sub: `Plan · ${trip.name}`, tab: "itinerary", icon: "map", by, ...(days.size === 1 && last.day && last.what !== "removed" ? { day: last.day } : {}) });
    }

  // What the agency told the group: a change of time, where to meet
  for (const u of updates) out.push({ id: `up-${trip.id}-${u.id}`, tripId: trip.id, at: u.at, title: `${UPDATE_TITLE[u.kind] ?? "Update"}: ${u.text}`, sub: `${trip.agency && u.by === trip.agency.ownerId ? trip.agency.name : nameOfUser(u.by)} · ${trip.name}`, tab: "itinerary", icon: u.kind === "note" ? "bell" : "timer", by: u.by });

  // Who joined. Whoever lets people in one by one knows already
  if (!(trip.ownerId === userId && trip.joinPolicy === "approval"))
    for (const m of trip.members) {
      const at = m.joinedAt ?? (m.userId ? joined[m.userId] : 0);
      if (!m.userId || m.userId === userId || m.role === "owner" || !at || now - at > 7 * DAY) continue;
      out.push({ id: `in-${trip.id}-${m.userId}`, tripId: trip.id, at, title: `${m.name.split(" ")[0]} joined the trip`, sub: trip.name, tab: "itinerary", icon: "users", by: m.userId });
    }

  // A debt between me and someone else that they marked as paid
  for (const p of data.payments ?? []) {
    if (!me || p.createdBy === userId || (p.from !== me.id && p.to !== me.id) || now - p.createdAt > 7 * DAY) continue;
    const sum = formatMoney(p.amountPaise, p.currency ?? "INR");
    const who = nameOfUser(p.createdBy);
    const payer = trip.members.find((m) => m.id === p.from);
    const title = p.to === me.id ? (payer?.userId === p.createdBy ? `${who} paid you ${sum}` : `${who} marked ${nameOf(p.from)}'s ${sum} to you as paid`) : `${who} marked your ${sum}${trip.members.find((m) => m.id === p.to)?.userId === p.createdBy ? "" : ` to ${nameOf(p.to)}`} as paid`;
    out.push({ id: `pay-${p.id}`, tripId: trip.id, at: p.createdAt, title, sub: `Settled · ${trip.name}`, tab: "expenses", icon: "card", by: p.createdBy });
  }

  for (const e of data.expenses) {
    // A change someone else made to an expense: the newest one, said with what it was before
    const edit = e.edits?.[e.edits.length - 1];
    if (edit && edit.by !== userId && now - edit.at <= 7 * DAY)
      out.push({ id: `exed-${e.id}-${edit.at}`, tripId: trip.id, at: edit.at, title: `${editLine(edit, e, trip.members)}: ${e.title}`, sub: `Expense changed · ${trip.name}`, tab: "expenses", icon: "card", open: { expense: e.id } });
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
      open: { expense: e.id },
    });
  }

  // Expenses and settle-ups someone else took out of the books
  for (const l of removals(data.moneyLog ?? [])) {
    if (l.by === userId || now - l.at > 7 * DAY) continue;
    out.push({ id: `rm-${l.id}`, tripId: trip.id, at: l.at, title: removalLine(l, trip.members), sub: `Removed from expenses · ${trip.name}`, tab: "expenses", icon: "card" });
  }

  // Papers added in one go are one line, as photos are
  const docs = data.docs.filter((d) => d.createdBy !== userId && d.visibility !== "private" && now - d.createdAt <= 7 * DAY);
  for (const [by, list] of byPerson(docs, (d) => d.createdBy))
    for (const b of inBatches(list, (d) => d.createdAt, seenAt)) {
      const last = b[b.length - 1];
      const one = b.length === 1;
      out.push({ id: one ? `doc-${last.id}` : `docs-${last.id}-${b.length}`, tripId: trip.id, at: last.createdAt, title: `${nameOfUser(by)} added ${one ? last.title : `${b.length} files`}`, sub: `Vault · ${trip.name}`, tab: "vault", icon: "file", by, ...(one ? { open: { doc: last.id } } : {}) });
    }

  // Photos come in batches: one line per person, and one more for what came since the last look
  const photos = data.photos.filter((p) => p.uploaderMemberId !== me?.id && now - p.uploadedAt <= 3 * DAY);
  for (const [who, list] of byPerson(photos, (p) => p.uploaderMemberId))
    for (const ps of inBatches(list, (p) => p.uploadedAt, seenAt, Infinity)) {
      const days = daysWords(ps.map((p) => p.day).filter((d): d is number => d !== null));
      const last = ps[ps.length - 1];
      out.push({
        id: `ph-${trip.id}-${who}${ps.length < list.length && last.uploadedAt > seenAt ? "-new" : ""}`,
        tripId: trip.id,
        at: last.uploadedAt,
        title: `${nameOf(who)} added ${ps.length} photo${ps.length === 1 ? "" : "s"}`,
        sub: `${days ? `${days} · ` : ""}${trip.name}`,
        tab: "photos",
        icon: "image",
      });
    }

  // Still to book: for whoever can book it (on a client trip the agency and its leaders), and only until the trip is over
  const urgent = sharesBookings(trip, userId) ? data.bookings.filter((b) => !b.booked && b.tag === "Urgent") : [];
  if (urgent.length && tripPhase(trip, new Date(now)).phase !== "done")
    for (const b of urgent) out.push({ id: `bk-${b.id}`, tripId: trip.id, at: b.createdAt, title: `${b.title} is urgent`, sub: `To-do · ${trip.name}`, tab: "todo", icon: "check", ...(b.createdBy === userId ? { mine: true } : {}) });

  return out.sort((a, b) => b.at - a.at);
}

/** How many of these are new to the reader: what the bell counts. */
export const unreadOf = (items: ActivityItem[], seenAt: number) => items.filter((a) => !a.mine && a.at > seenAt).length;
