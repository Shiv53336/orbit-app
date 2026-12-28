/**
 * Two phones changing the same groups or the same head count: what each one did is kept (lib/merge.ts calls these).
 * A bus leader counts with no signal; when the phone is back, the ticks join everyone else's instead of replacing them.
 *
 * Pure, and it imports only types, so lib/merge.ts stays as light as it was.
 */
import type { RollCall, SubGroup } from "../types";

/** Additions and removals of ids, not the whole list. The same rule as mergeSet in lib/merge.ts, kept here so that file can import this one. */
export function mergeIds(before: string[], after: string[], theirs: string[]): string[] {
  const b = new Set(before);
  const a = new Set(after);
  const out = theirs.filter((x) => a.has(x) || !b.has(x));
  for (const x of after) if (!b.has(x) && !out.includes(x)) out.push(x);
  return out;
}

const pick = <T>(b: T, a: T, t: T): T => (a === b ? t : a);

/** A traveller is on one bus and in one family (lib/groups/groups.ts). */
const ONE_EACH: SubGroup["kind"][] = ["bus", "family"];

/**
 * Three-way merge of the groups: each group is added, removed or renamed on its own, and its people are merged as
 * additions and removals, so two organisers filling two buses at once both keep their work. Someone I moved to a bus
 * leaves the bus the other phone had them on.
 */
export function mergeGroups(before: SubGroup[], after: SubGroup[], theirs: SubGroup[]): SubGroup[] {
  const B = new Map(before.map((g) => [g.id, g]));
  const A = new Map(after.map((g) => [g.id, g]));
  const T = new Map(theirs.map((g) => [g.id, g]));
  const out: SubGroup[] = [];
  /** Group id → the people I put there */
  const mine = new Map<string, string[]>();
  for (const a of after) {
    const b = B.get(a.id);
    const t = T.get(a.id);
    if (!t) {
      if (!b) out.push(a); // new, and not on the server yet
      continue; // else: removed on the other phone
    }
    const base = b ?? { ...t, members: [] as string[] };
    const leader = pick(base.leader ?? null, a.leader ?? null, t.leader ?? null);
    out.push({ id: a.id, name: pick(base.name, a.name, t.name), kind: pick(base.kind, a.kind, t.kind), ...(leader ? { leader } : {}), members: mergeIds(base.members, a.members, t.members) });
    mine.set(
      a.id,
      a.members.filter((id) => !base.members.includes(id)),
    );
  }
  for (const t of theirs) if (!A.has(t.id) && !B.has(t.id)) out.push(t);
  // One bus and one family each: where both phones placed the same person, my placing is the later one
  return out.map((g) => {
    if (!ONE_EACH.includes(g.kind)) return g;
    const moved = new Set(out.filter((o) => o.id !== g.id && o.kind === g.kind).flatMap((o) => mine.get(o.id) ?? []));
    return g.members.some((id) => moved.has(id)) ? { ...g, members: g.members.filter((id) => !moved.has(id)) } : g;
  });
}

// ---------------------------------------------------------------------------
// Roll call
// ---------------------------------------------------------------------------

type Roll = RollCall | null | undefined;

/** Two phones that start a head count within this time of each other are counting the same group. */
export const SAME_COUNT_MS = 30 * 60_000;

/** The same head count: the same start, or for counts from older apps (no start) the same label. */
function sameCount(x: RollCall, y: RollCall): boolean {
  return x.started != null || y.started != null ? x.started === y.started : x.label === y.label;
}

/** Started on two phones at about the same time */
function twins(x: RollCall, y: RollCall): boolean {
  return x.started != null && y.started != null && Math.abs(x.started - y.started) <= SAME_COUNT_MS;
}

function mergeCounted(a: RollCall["counted"], t: RollCall["counted"]): RollCall["counted"] {
  if (!a || !t) return a ?? t;
  const out = { ...t };
  for (const [id, c] of Object.entries(a)) if (!out[id] || c.at >= out[id].at) out[id] = c;
  return out;
}

/** One count out of mine and the server's. `base`: the ticks I started from (none when I began this count myself). */
function joined(base: string[], a: RollCall, t: RollCall, baseAway: string[] = []): RollCall {
  const first = (t.started ?? Infinity) <= (a.started ?? Infinity) ? t : a;
  const last = a.at >= t.at ? a : t;
  const counted = mergeCounted(a.counted, t.counted);
  const away = mergeIds(baseAway, a.away ?? [], t.away ?? []);
  const off = new Set(away);
  // Anything else kept on the record (by another part of the app) stays: mine over theirs
  return { ...t, ...a, label: first.label, here: mergeIds(base, a.here, t.here).filter((id) => !off.has(id)), at: last.at, by: last.by, ...(a.away || t.away ? { away } : {}), ...(first.started != null ? { started: first.started } : {}), ...(counted ? { counted } : {}) };
}

/**
 * Three-way merge of the head count. `before` is the count I was looking at, `after` is what I made of it, `theirs`
 * is what the server holds now.
 *
 *  - The same count on all three: ticks and unticks are merged one by one (two leaders, one count).
 *  - I began a new count and the server still has the one I replaced: mine replaces it.
 *  - I began a new count and so did someone else, within half an hour (two bus leaders, both without signal): it is
 *    one count, with everyone's ticks, under the label of whoever began first.
 *  - Otherwise the count that began later is the current one. Counts from older apps (no start time) keep the old
 *    rule: mine replaces theirs.
 */
export function mergeRollCall(before: Roll, after: Roll, theirs: Roll): Roll {
  if (!after || !theirs) return after;
  const mineNew = !before || !sameCount(before, after);
  const theirsNew = !before || !sameCount(before, theirs);
  if (!mineNew && !theirsNew) return { ...joined(before!.here, after, theirs, before!.away), label: pick(before!.label, after.label, theirs.label) };
  if (mineNew && !theirsNew) return after;
  if (twins(after, theirs)) return joined(mineNew ? [] : before!.here, after, theirs, mineNew ? [] : before!.away);
  if (after.started == null || theirs.started == null) return after;
  return theirs.started > after.started ? theirs : after;
}
