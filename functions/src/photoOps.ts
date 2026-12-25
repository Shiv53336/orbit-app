import type { Firestore } from "firebase-admin/firestore";
import { keepUntilFrom, TERMS, type TripPlan } from "../../lib/plans";
import { tripEndMs } from "./billingOps";

/**
 * Counting photos, on an injected Firestore so tests can run it against a fake.
 *
 *   trips/{tripId}/meta/photos        { count }: what the security rules compare with the plan's limit
 *   entitlements/{uid}.proPhotos      photos on all of a person's Pro trips together
 */
interface TripLike {
  ownerId: string;
  plan?: TripPlan;
  proBy?: string | null;
  terms?: number;
  keepUntil?: number;
  startDate?: string;
  days?: unknown[];
}

export const payerOf = (t: Pick<TripLike, "ownerId" | "proBy">) => t.proBy || t.ownerId;

export function photoOps(db: Firestore, now: () => number = Date.now) {
  const trips = () => db.collection("trips");

  /** Adds up a person's Pro trips. */
  async function countPro(uid: string): Promise<number> {
    const [own, given] = await Promise.all([trips().where("ownerId", "==", uid).get(), trips().where("proBy", "==", uid).get()]);
    const ids = new Set([...own.docs, ...given.docs].filter((d) => (d.data() as TripLike).plan === "pro" && payerOf(d.data() as TripLike) === uid).map((d) => d.id));
    const counts = await Promise.all([...ids].map(async (id) => Number((await trips().doc(id).collection("meta").doc("photos").get()).data()?.count ?? 0)));
    const total = counts.reduce((a, b) => a + b, 0);
    await db.collection("entitlements").doc(uid).set({ proPhotos: total }, { merge: true });
    return total;
  }

  return {
    countPro,

    /** Counts a trip's photos again. The first one fixes how long they are all kept. */
    async recount(tripId: string): Promise<number> {
      const ref = trips().doc(tripId);
      const done = await db.runTransaction(async (tx) => {
        const trip = (await tx.get(ref)).data() as TripLike | undefined;
        if (!trip) return null;
        const count = (await tx.get(ref.collection("photos").count())).data().count;
        tx.set(ref.collection("meta").doc("photos"), { count, at: now() });
        if (count > 0 && (trip.terms ?? 0) >= TERMS && !trip.keepUntil) tx.update(ref, { keepUntil: keepUntilFrom(trip.plan, tripEndMs(trip, now()), now()) });
        return { count, trip };
      });
      if (!done) return 0;
      if (done.trip.plan === "pro") await countPro(payerOf(done.trip));
      return done.count;
    },
  };
}
