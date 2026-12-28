/**
 * What is really known about a message that was handed over to another app. Orbit cannot see inside WhatsApp, so
 * "sent" is said only where the phone's share sheet reports that an app took the message, or where the person
 * says so. Opening a chat, or copying the words, is only that.
 */
import { isNative } from "./native";

/** "closed": the share sheet was closed without choosing anyone */
export type Went = "sent" | "opened" | "copied" | "closed" | "failed";

/** The phone's share sheet. "failed": there is none, or it did not open. */
export async function shareSheet(data: { title: string; text: string }): Promise<Exclude<Went, "copied">> {
  if (isNative()) {
    try {
      const { Share } = await import("@capacitor/share");
      const r = await Share.share({ ...data, dialogTitle: data.title });
      // Android names the app that was chosen; without a name nobody knows
      return r.activityType ? "sent" : "opened";
    } catch (e) {
      return /cancel/i.test((e as Error)?.message ?? "") ? "closed" : "failed";
    }
  }
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return "failed";
  try {
    await navigator.share(data);
    return "sent";
  } catch (e) {
    return (e as DOMException)?.name === "AbortError" ? "closed" : "failed";
  }
}

/** When someone was last written to from this phone, and how much is known about it */
export interface Mark {
  at: number;
  how: "sent" | "opened" | "copied";
}

/** A mark as it was kept. Older app versions kept only the time, for a message that was opened. */
export function readMark(kept: unknown): Mark | undefined {
  if (typeof kept === "number") return { at: kept, how: "opened" };
  const m = kept as Partial<Mark> | null | undefined;
  if (!m || typeof m.at !== "number") return undefined;
  return { at: m.at, how: m.how === "sent" || m.how === "copied" ? m.how : "opened" };
}

/** The mark after one more try. A message known to be sent today stays sent when its chat is opened once more. */
export function nextMark(old: Mark | undefined, how: Mark["how"], now: number): Mark {
  if (old?.how === "sent" && how !== "sent" && new Date(old.at).toDateString() === new Date(now).toDateString()) return old;
  return { at: now, how };
}

/** "Asked today", or only as much as is known: "Message opened today" */
export const markWords = (m: Mark, day: string): string => `${m.how === "sent" ? "Asked" : m.how === "copied" ? "Message copied" : "Message opened"} ${day}`;
