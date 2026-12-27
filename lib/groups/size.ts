/**
 * How big a trip record is, the way Firestore counts it. A record may be at most 1 MiB, and a trip keeps its
 * plan, members, rooms, groups and roll call in one record, so the people limit (lib/plans.ts PEOPLE_LIMIT) is
 * only as high as this stays small. lib/groups/size.test.ts measures it.
 *
 * Pure: no storage and no browser APIs.
 */

/** Firestore's limit for one record */
export const RECORD_MAX = 1_048_576;
/** A trip at the people limit may use this share of it. The rest is room for a heavier plan than the one measured. */
export const SAFE_SHARE = 0.5;

const utf8 = new TextEncoder();
const text = (s: string) => utf8.encode(s).length + 1;

/** One value's size: text is its UTF-8 bytes plus one, a number eight, true/false/null one, a list or a map the sum of its parts (a map's field names count as text). */
export function valueBytes(v: unknown): number {
  if (v === undefined) return 0;
  if (v === null || typeof v === "boolean") return 1;
  if (typeof v === "number") return 8;
  if (typeof v === "string") return text(v);
  if (Array.isArray(v)) return v.reduce<number>((n, x) => n + valueBytes(x), 0);
  if (typeof v === "object") return Object.entries(v as Record<string, unknown>).reduce((n, [k, x]) => (x === undefined ? n : n + text(k) + valueBytes(x)), 0);
  return 0;
}

/** A whole record at `path` ("trips/abc"): its name, its fields and Firestore's 32 bytes on top. */
export function recordBytes(path: string, data: unknown): number {
  const name = path.split("/").reduce((n, part) => n + text(part), 16);
  return name + valueBytes(data) + 32;
}

/** The share of the limit a record uses, 0 to 1 and beyond */
export function recordShare(path: string, data: unknown): number {
  return recordBytes(path, data) / RECORD_MAX;
}
