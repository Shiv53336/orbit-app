/**
 * Where a blob lives in Cloud Storage (firebase/storage.rules).
 *
 *   trips/{tripId}/files/{key}   photos, thumbnails, shared vault files, receipts (trip members)
 *   trips/{tripId}/tickets/{docId}/{key}   tickets for one traveller (them, and whoever runs the trip)
 *   users/{uid}/files/{key}      private vault files (only that user)
 *   badges/{key}                 trip badge covers, 256 px (any signed-in user with the key)
 *
 * Keys are made by the app: photo-<tripId>-<id>[-t], doc-<tripId>-<id>-<t>,
 * receipt-<tripId>-<id>-<t>, badge-<id>. Ids are lowercase alphanumeric.
 */

const TRIP_KEY = /^(?:photo|doc|receipt)-([a-z0-9]+)-[a-z0-9-]+$/;
const SAFE_KEY = /^[A-Za-z0-9._-]{1,200}$/;

export function tripIdOfKey(key: string): string | null {
  return TRIP_KEY.exec(key)?.[1] ?? null;
}

/** Who a file is for: everyone on the trip, only the person who added it, or one traveller. */
export type BlobScope = "trip" | "private" | "ticket";

const DOC_KEY = /^doc-([a-z0-9]+)-([a-z0-9]+)-[a-z0-9]+$/;

function ticketPath(key: string): string | null {
  const m = DOC_KEY.exec(key);
  return m ? `trips/${m[1]}/tickets/${m[2]}/${key}` : null;
}

/** Where a new blob is uploaded. null: nowhere (the key can't be stored safely). */
export function uploadPath(key: string, uid: string, scope: BlobScope = "trip"): string | null {
  if (!SAFE_KEY.test(key)) return null;
  if (key.startsWith("badge-")) return `badges/${key}`;
  if (scope === "ticket") return ticketPath(key);
  const tripId = tripIdOfKey(key);
  if (tripId && scope === "trip") return `trips/${tripId}/files/${key}`;
  return `users/${uid}/files/${key}`;
}

/** Where to look for a blob, most likely first (a vault file may be shared or private). */
export function readPaths(key: string, uid: string): string[] {
  if (!SAFE_KEY.test(key)) return [];
  if (key.startsWith("badge-")) return [`badges/${key}`];
  const tripId = tripIdOfKey(key);
  const mine = `users/${uid}/files/${key}`;
  if (!tripId) return [mine];
  const trip = `trips/${tripId}/files/${key}`;
  if (!key.startsWith("doc-")) return [trip];
  const ticket = ticketPath(key);
  return ticket ? [trip, ticket, mine] : [trip, mine];
}

/** Upload errors worth retrying later (offline, server busy) vs. ones that never succeed. */
export function retryable(code: string | undefined): boolean {
  return !/unauthorized|invalid|quota-exceeded|cannot-slice|no-default-bucket|object-not-found|server-file-wrong-size/.test(code ?? "");
}
