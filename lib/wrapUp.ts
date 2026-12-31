/** What Home's card says about a trip that has just ended: worked out here, so the screen only draws it. */

export type WrapUpStep = "video" | "settle" | "next";

export interface WrapUp {
  /** "6 days, 14 stops, 32 photos." */
  trip: string;
  /** "You owe ¥15,040.", "All settled.", or "" on a trip without expenses */
  money: string;
  /** The buttons, the gold one first */
  steps: WrapUpStep[];
}

const list = (names: string[]) => (names.length > 2 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join(" and "));
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * The trip itself comes first, with its video; the money is the second line, with a button of its own while it is
 * open, so a friend who is slow to pay holds nothing up. Once the video has been opened the money leads, and with
 * both behind this person the next trip does. `owed` and `owe`: this person's own open amounts, as they are shown.
 */
export function wrapUp(t: { days: number; stops: number; photos: number; owed: string[]; owe: string[]; /** Somebody on the trip still owes somebody */ open: boolean; /** The trip has expenses at all */ spent: boolean; /** The video was opened from here */ seen: boolean }): WrapUp {
  const mine = t.owed.length + t.owe.length > 0;
  const money = mine
    ? [t.owed.length ? `You're owed ${list(t.owed)}.` : "", t.owe.length ? `You owe ${list(t.owe)}.` : ""].filter(Boolean).join(" ")
    : // Two others may still owe each other: then it is only this person who is done
      !t.spent ? "" : t.open ? "You're settled." : "All settled.";
  const steps: WrapUpStep[] = [...(!t.seen && t.stops ? (["video"] as const) : []), ...(mine ? (["settle"] as const) : [])];
  return {
    trip: `${[count(t.days, "day"), t.stops ? count(t.stops, "stop") : "", t.photos ? count(t.photos, "photo") : ""].filter(Boolean).join(", ")}.`,
    money,
    steps: steps.length ? steps : ["next"],
  };
}
