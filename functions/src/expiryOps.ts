import type { Firestore } from "firebase-admin/firestore";
import { photosKeptUntil, type PlanTrip } from "../../lib/plans";

/**
 * Photos stay online for a while after a trip (lib/plans.ts, KEEP_DAYS). This reminds the group 30, 7 and 1 days
 * before, then removes the online copies. Photos already saved on a phone are never touched.
 *
 * It works in two modes. "list" only reports what it would do: nothing is sent, written or removed. "on" does it.
 *
 *   trips/{tripId}/meta/expiry   { sent: days already reminded, firstAt, lastAt }
 *   trips/{tripId}.photosGone    when the online copies were removed
 */
export type ExpiryMode = "list" | "on";

const DAY = 86_400_000;
export const REMIND_DAYS = [30, 7, 1] as const;
/** Nobody loses photos without a week's notice and a last reminder the day before, even if this job had stopped for a while. */
const NOTICE = 7 * DAY;
const LAST_CALL = 20 * 3_600_000;

interface Sent {
  sent?: number[];
  firstAt?: number;
  lastAt?: number;
}

type ExpiryTrip = PlanTrip & { name: string; memberUserIds?: string[]; photosGone?: number };

export interface ExpiryStep {
  tripId: string;
  do: "remind" | "remove";
  daysLeft: number;
}

/** What today brings for one trip, or null for nothing. */
export function nextStep(trip: PlanTrip & { photosGone?: number }, count: number, was: Sent, now: number): { do: "remind" | "remove"; daysLeft: number; mark: number } | null {
  const until = photosKeptUntil(trip);
  if (!until || !count || trip.photosGone) return null;
  const daysLeft = Math.ceil((until - now) / DAY);
  if (daysLeft > REMIND_DAYS[0]) return null;
  const sent = was.sent ?? [];
  if (daysLeft <= 0) {
    if (was.firstAt && was.lastAt && sent.includes(1) && now - was.firstAt >= NOTICE && now - was.lastAt >= LAST_CALL) return { do: "remove", daysLeft, mark: 0 };
    // Past the date without enough warning: start the warnings now, with the week they were promised
    if (!was.firstAt) return { do: "remind", daysLeft: 7, mark: 7 };
    if (!sent.includes(1) && now - was.firstAt >= NOTICE - DAY) return { do: "remind", daysLeft: 1, mark: 1 };
    return null;
  }
  // The closest reminder that is due; a missed bigger one isn't sent late
  const mark = [...REMIND_DAYS].reverse().find((d) => daysLeft <= d)!;
  return sent.includes(mark) ? null : { do: "remind", daysLeft, mark };
}

export function reminderText(name: string, daysLeft: number): { title: string; body: string } {
  const when = daysLeft <= 1 ? "tomorrow" : `in ${daysLeft} days`;
  return { title: `Save your photos from ${name}`, body: `Their online copies are removed ${when}. Open the album and download the ones you want to keep.` };
}

export interface ExpiryDeps {
  db: Firestore;
  /** Removes every file whose path starts with this */
  deleteFiles: (prefix: string) => Promise<void>;
  push: (uids: string[], msg: { title: string; body: string; tripId: string }) => Promise<void>;
  now?: () => number;
}

/** How long after its day a removal is still tried, and so how far back the daily job looks */
export const RETRY_DAYS = 30;

export async function runExpiry(mode: ExpiryMode, { db, deleteFiles, push, now = Date.now }: ExpiryDeps): Promise<ExpiryStep[]> {
  const at = now();
  // Trips whose photos leave soon, or left within the last month. Without the lower end the job read every
  // trip that ever expired, every morning, for ever: the list only grew. A removal that keeps failing is
  // tried for RETRY_DAYS, which is also how long a trip already cleared stays in the list.
  const due = await db
    .collection("trips")
    .where("keepUntil", "<=", at + REMIND_DAYS[0] * DAY)
    .where("keepUntil", ">", at - RETRY_DAYS * DAY)
    .get();
  const steps: ExpiryStep[] = [];
  for (const d of due.docs) {
    const trip = d.data() as ExpiryTrip;
    if (trip.photosGone) continue;
    try {
      const meta = d.ref.collection("meta");
      const [photos, expiry] = await Promise.all([meta.doc("photos").get(), meta.doc("expiry").get()]);
      const was = (expiry.data() ?? {}) as Sent;
      const step = nextStep(trip, Number(photos.data()?.count ?? 0), was, at);
      if (!step) continue;
      steps.push({ tripId: d.id, do: step.do, daysLeft: step.daysLeft });
      if (mode !== "on") continue;
      if (step.do === "remove") {
        // Asked again just before: a pass bought a minute ago keeps the photos
        const fresh = (await d.ref.get()).data() as ExpiryTrip | undefined;
        if (!fresh || (photosKeptUntil(fresh) ?? Infinity) > at) continue;
        // Photos and their thumbnails only; tickets and receipts in the same folder stay
        await deleteFiles(`trips/${d.id}/files/photo-${d.id}-`);
        await d.ref.update({ photosGone: at });
      } else {
        await push(trip.memberUserIds ?? [], { ...reminderText(trip.name, step.daysLeft), tripId: d.id });
        await meta.doc("expiry").set({ sent: [...(was.sent ?? []), step.mark], firstAt: was.firstAt ?? at, lastAt: at });
      }
    } catch (e) {
      // One trip's trouble doesn't stop the others; it is tried again tomorrow
      console.error("photo expiry", d.id, e);
    }
  }
  return steps;
}
