import { readJSON, writeJSON } from "./storage";
import type { Trip, UserId } from "./types";

const KEY = "orbit.v1.whoIsIn";
type Known = Record<string, Record<UserId, number>>;

/**
 * When this phone first saw each person on a trip. A trip from before `Member.joinedAt` doesn't say when someone
 * joined, so the phone notes who is new since it last looked. Everyone who is there the first time counts as
 * known (0): nobody "joined" just because the trip was opened on a new phone.
 */
export function noteWhoIsIn(trip: Pick<Trip, "id" | "memberUserIds">, now = Date.now()): Record<UserId, number> {
  const all = readJSON<Known>(KEY, {});
  const was = all[trip.id];
  if (was && trip.memberUserIds.every((u) => u in was)) return was;
  const next = Object.fromEntries(trip.memberUserIds.map((u) => [u, was?.[u] ?? (was ? now : 0)]));
  writeJSON(KEY, { ...all, [trip.id]: next });
  return next;
}
