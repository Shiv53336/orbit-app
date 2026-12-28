/**
 * A trip's record has been deleted: clear everything that hung on it.
 *
 * The files have to go from here. The phone that deleted the trip can't remove them afterwards, because the
 * storage rules ask the trip's record who was on the trip, and that record is gone: every photo, ticket and
 * receipt used to stay in Cloud Storage for good.
 *
 *   trips/{tripId}/files/…     photos, thumbnails, originals, shared vault files, receipts
 *   trips/{tripId}/tickets/…   tickets for one traveller
 *
 * Trip ids are lowercase letters and digits, so the prefix with its closing slash matches this trip only.
 */
export interface TripGoneDeps {
  /** Everything still stored under trips/{tripId} in the database */
  deleteRecords(tripId: string): Promise<unknown>;
  /** Every file in Cloud Storage whose path starts with the prefix */
  deleteFiles(prefix: string): Promise<unknown>;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,200}$/;

export async function clearTrip(tripId: string, deps: TripGoneDeps): Promise<void> {
  // Never a prefix that could reach another trip's files, or all of them
  if (!SAFE_ID.test(tripId)) throw new Error(`trip id not safe to clear: ${JSON.stringify(tripId)}`);
  // Both are tried even when one fails, and a failure is reported, not swallowed
  const done = await Promise.allSettled([deps.deleteRecords(tripId), deps.deleteFiles(`trips/${tripId}/`)]);
  const failed = done.filter((d): d is PromiseRejectedResult => d.status === "rejected");
  if (failed.length) throw new Error(`trip ${tripId} not fully cleared: ${failed.map((f) => (f.reason as Error)?.message ?? String(f.reason)).join("; ")}`);
}
