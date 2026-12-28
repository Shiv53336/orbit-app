import { readJSON, writeJSON } from "./storage";
import type { TripFeedback } from "./types";

/**
 * Which travellers were written back to from this phone, so the Feedback page can say so. Kept on the phone only:
 * the answers themselves have no place for it, and the message goes out in the person's own chat, where Orbit can't
 * see it. The key starts with "orbit.", so signing out wipes it with the rest (lib/wipe.ts).
 */
const KEY = (tripId: string) => `orbit.v1.feedbackReplies.${tripId}`;

/** Member id → when they were written to */
export type Replies = Record<string, number>;

export function readReplies(tripId: string): Replies {
  const r = readJSON<Replies>(KEY(tripId), {});
  return r && typeof r === "object" ? r : {};
}

export function keepReply(tripId: string, memberId: string, at: number): Replies {
  const next = { ...readReplies(tripId), [memberId]: at };
  writeJSON(KEY(tripId), next);
  return next;
}

/** Someone who changed their answer after the reply has said something new: they count as not answered. */
export function replied(replies: Replies, memberId: string, f: Pick<TripFeedback, "at">): boolean {
  return (replies[memberId] ?? 0) > f.at;
}
