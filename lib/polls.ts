import { minutesOf, sortStops } from "./dates";
import { newId } from "./ids";
import type { Day, Member, Poll, PollPin, Trip } from "./types";

/** Group polls: votes, tallies, deadlines and what Lock Decision does to the schedule. */

/** Members who picked at least one option. */
export function voterIds(poll: Poll, members?: Member[]): string[] {
  const valid = members ? new Set(members.map((m) => m.id)) : null;
  return Object.entries(poll.votes ?? {})
    .filter(([id, picks]) => picks.length > 0 && (!valid || valid.has(id)) && picks.some((o) => poll.options.some((x) => x.id === o)))
    .map(([id]) => id);
}

export function votersFor(poll: Poll, optionId: string, members?: Member[]): string[] {
  return voterIds(poll, members).filter((id) => poll.votes[id].includes(optionId));
}

export interface OptionTally {
  optionId: string;
  count: number;
  /** Bar width: share of all votes (single choice) or of voters (multi choice) */
  pct: number;
}

export function tally(poll: Poll, members?: Member[]): OptionTally[] {
  const counts = poll.options.map((o) => ({ optionId: o.id, count: votersFor(poll, o.id, members).length }));
  const denom = Math.max(1, poll.multi ? voterIds(poll, members).length : counts.reduce((s, c) => s + c.count, 0));
  return counts.map((c) => ({ ...c, pct: Math.round((c.count / denom) * 100) }));
}

/** Options with the most votes (several on a tie, none when nobody voted). */
export function leaders(poll: Poll, members?: Member[]): string[] {
  const t = tally(poll, members);
  const max = Math.max(0, ...t.map((x) => x.count));
  return max ? t.filter((x) => x.count === max).map((x) => x.optionId) : [];
}

/** The votes map after `memberId` taps an option: single choice moves or clears the vote, multi toggles it. */
export function castVote(poll: Poll, memberId: string, optionId: string): Record<string, string[]> {
  const mine = poll.votes[memberId] ?? [];
  const next = poll.multi ? (mine.includes(optionId) ? mine.filter((o) => o !== optionId) : [...mine, optionId]) : mine.includes(optionId) ? [] : [optionId];
  const votes = { ...poll.votes };
  if (next.length) votes[memberId] = next;
  else delete votes[memberId];
  return votes;
}

export type PollState = "open" | "closed" | "decided";

export function pollState(poll: Poll, now: number): PollState {
  if (poll.decision) return "decided";
  return poll.closesAt && now >= poll.closesAt ? "closed" : "open";
}

/** "Closes in 2h", "Closes in 25m", "Closes at 9:00 PM" (later than 12h) — null when there's no deadline. */
export function closesLabel(poll: Poll, now: number): string | null {
  if (!poll.closesAt || poll.decision) return null;
  const left = poll.closesAt - now;
  if (left <= 0) return "Voting closed";
  const min = Math.ceil(left / 60_000);
  if (min < 60) return `Closes in ${min}m`;
  if (min < 12 * 60) return `Closes in ${Math.round(min / 60)}h`;
  return `Closes ${new Date(poll.closesAt).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })}`;
}

/** Reads a clock time out of option text: "4:00 AM — beat traffic" → "04:00", "5 pm" → "17:00", "16:30" → "16:30". */
export function parseTimeText(text: string): string | null {
  for (const m of text.matchAll(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?!\d)/gi)) {
    let h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    const ap = m[3]?.toLowerCase().replace(/\./g, "");
    if (!ap && !m[2]) continue; // a bare number ("2 cars", "Day 3") isn't a time
    if (min > 59) continue;
    if (ap) {
      if (h < 1 || h > 12) continue;
      if (ap === "pm" && h !== 12) h += 12;
      if (ap === "am" && h === 12) h = 0;
    } else if (h > 23) continue;
    return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  }
  return null;
}

function addMinutes(hhmm: string, add: number): string {
  const t = Math.min(23 * 60 + 30, minutesOf(hhmm) + add);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** What locking an option would change, before it happens (shown in the Lock sheet). */
export type PinPlan =
  | { kind: "stay"; day: number; from: string | null; to: string }
  | { kind: "time"; day: number; stopId: string; place: string; from: string; to: string }
  | { kind: "stop"; day: number; place: string; note: string; time: string };

export function pinPlan(trip: Pick<Trip, "days">, poll: Poll, optionId: string): PinPlan | null {
  const option = poll.options.find((o) => o.id === optionId);
  const day = poll.day && poll.day >= 1 && poll.day <= trip.days.length ? poll.day : null;
  if (!option || !day) return null;
  const d = trip.days[day - 1];
  const stop = poll.stopId ? d.stops.find((s) => s.id === poll.stopId) : undefined;
  switch (poll.category) {
    case "Stay":
      return { kind: "stay", day, from: d.stay ?? null, to: option.text };
    case "Timing": {
      const to = parseTimeText(option.text);
      return stop && to ? { kind: "time", day, stopId: stop.id, place: stop.place, from: stop.time, to } : null;
    }
    case "Food":
    case "Activity":
      return { kind: "stop", day, place: option.text, note: option.note ?? "", time: stop ? addMinutes(stop.time, 60) : "12:00" };
    default:
      return null;
  }
}

/** Applies a plan to the days; returns the new days and the record Reopen needs to undo it. */
export function applyPin(days: Day[], plan: PinPlan, time?: string): { days: Day[]; pin: PollPin } {
  const i = plan.day - 1;
  if (plan.kind === "stay") {
    return { days: days.map((d, j) => (j === i ? { ...d, stay: plan.to } : d)), pin: { kind: "stay", day: plan.day, prev: plan.from, value: plan.to } };
  }
  if (plan.kind === "time") {
    return {
      days: days.map((d, j) => (j === i ? { ...d, stops: sortStops(d.stops.map((s) => (s.id === plan.stopId ? { ...s, time: plan.to } : s))) } : d)),
      pin: { kind: "time", stopId: plan.stopId, prev: plan.from, value: plan.to },
    };
  }
  const stop = { id: newId(), time: time && /^\d{2}:\d{2}$/.test(time) ? time : plan.time, place: plan.place, note: plan.note, chips: [{ text: "🗳️ Group pick", tone: "indigo" as const }] };
  return { days: days.map((d, j) => (j === i ? { ...d, stops: sortStops([...d.stops, stop]) } : d)), pin: { kind: "stop", day: plan.day, stopId: stop.id } };
}

/**
 * Reopen: put the schedule back, but only where it still shows what the poll set —
 * if someone edited it since, their edit stays. Returns null when there's nothing to undo.
 */
export function undoPin(days: Day[], pin: PollPin): Day[] | null {
  if (pin.kind === "stay") {
    const d = days[pin.day - 1];
    if (!d || d.stay !== pin.value) return null;
    return days.map((x, j) => (j === pin.day - 1 ? { ...x, stay: pin.prev ?? undefined } : x));
  }
  if (pin.kind === "time") {
    const hit = days.some((d) => d.stops.some((s) => s.id === pin.stopId && s.time === pin.value));
    if (!hit) return null;
    return days.map((d) => (d.stops.some((s) => s.id === pin.stopId) ? { ...d, stops: sortStops(d.stops.map((s) => (s.id === pin.stopId ? { ...s, time: pin.prev } : s))) } : d));
  }
  if (!days.some((d) => d.stops.some((s) => s.id === pin.stopId))) return null;
  return days.map((d) => ({ ...d, stops: d.stops.filter((s) => s.id !== pin.stopId) }));
}

/** One line for the decided card: what the decision did to the schedule. */
export function pinText(pin: PollPin, trip: Pick<Trip, "days">): string {
  if (pin.kind === "stay") return `Pinned as Day ${pin.day} stay ✓`;
  if (pin.kind === "time") {
    const day = trip.days.findIndex((d) => d.stops.some((s) => s.id === pin.stopId)) + 1;
    return day ? `Pinned to Day ${day} schedule ✓` : "Pinned to schedule ✓";
  }
  return `Added to Day ${pin.day} schedule ✓`;
}

/** WhatsApp nudge text for a poll. */
export function nudgeText(trip: Pick<Trip, "name" | "members">, poll: Poll, stopLabel: string | null, link: string | null): string {
  const voters = voterIds(poll, trip.members);
  const waiting = trip.members.filter((m) => !voters.includes(m.id)).map((m) => m.name);
  const t = tally(poll, trip.members);
  return [
    `📊 *Orbit Poll — ${trip.name}*`,
    `*${poll.question}*`,
    ...(stopLabel ? [`📍 ${stopLabel}`] : []),
    "",
    ...poll.options.map((o, i) => {
      const n = t[i].count;
      return `${i + 1}. ${o.text}${o.note ? ` (${o.note})` : ""} — ${n} vote${n === 1 ? "" : "s"}`;
    }),
    "",
    waiting.length ? `⏳ Waiting on: *${waiting.join(", ")}*` : "✅ Everyone has voted!",
    link ? `Vote in 1 tap on Orbit: ${link}` : "Vote in 1 tap on Orbit → Polls tab",
  ].join("\n");
}
