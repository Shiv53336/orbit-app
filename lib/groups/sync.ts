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

/** What a count says about one person: here, not coming, or neither yet */
type Mark = "here" | "away" | "";
type Marks = Pick<RollCall, "here" | "away">;

function marks(r: Marks): (id: string) => Mark {
  const here = new Set(r.here);
  const away = new Set(r.away ?? []);
  // Someone in both lists was ticked by an older app, which does not know about "not coming": they are here
  return (id) => (here.has(id) ? "here" : away.has(id) ? "away" : "");
}

const everyId = (...rolls: Marks[]) => [...new Set(rolls.flatMap((r) => [...r.here, ...(r.away ?? [])]))];

function withMarks(r: RollCall, ids: string[], markOf: (id: string) => Mark): RollCall {
  const away = ids.filter((id) => markOf(id) === "away");
  return { ...r, here: ids.filter((id) => markOf(id) === "here"), ...(away.length || r.away ? { away } : {}) };
}

/**
 * The change between two states of a count (`from` to `to`), made on a third (`onto`): only the people it was about.
 * This is how a tap is taken back without touching what other leaders tapped since.
 */
export function shiftMarks(from: RollCall, to: RollCall, onto: RollCall, at: number): RollCall {
  const [f, t, o] = [marks(from), marks(to), marks(onto)];
  const ids = everyId(onto, to, from);
  const changed = ids.filter((id) => f(id) !== t(id));
  const picked = new Set(changed);
  const counted = mergeCounted(from.counted, to.counted, onto.counted);
  const { counted: _counted, ...rest } = withMarks(onto, ids, (id) => (picked.has(id) ? t(id) : o(id)));
  return {
    ...rest,
    ...(counted ? { counted } : {}),
    ...(changed.length ? { tapped: { ...onto.tapped, ...Object.fromEntries(changed.map((id) => [id, Math.max(at, (onto.tapped?.[id] ?? 0) + 1)])) } } : {}),
  };
}

function mergeCounted(b: RollCall["counted"], a: RollCall["counted"], t: RollCall["counted"]): RollCall["counted"] {
  if (!a && !t) return undefined;
  const same = (x?: { by: string; at: number }, y?: { by: string; at: number }) => x?.by === y?.by && x?.at === y?.at;
  const out: NonNullable<RollCall["counted"]> = {};
  for (const id of new Set([...Object.keys(t ?? {}), ...Object.keys(a ?? {})])) {
    const [was, mine, theirs] = [b?.[id], a?.[id], t?.[id]];
    const now = same(mine, was) ? theirs : same(theirs, was) ? mine : (mine?.at ?? 0) >= (theirs?.at ?? 0) ? mine : theirs;
    if (now) out[id] = now;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Whether the group has moved on from this count. Any tap after "Let's go" opens it again: somebody saw that a person
 * is not on the bus after all, and that must not be lost because another phone had already left.
 */
function mergeLeft(b: number | undefined, a: RollCall, t: RollCall): number | undefined {
  const left = a.left === b ? t.left : t.left === b ? a.left : Math.max(a.left ?? 0, t.left ?? 0);
  return left && Math.max(a.at, t.at) <= left ? left : undefined;
}

/**
 * One count out of mine and the server's. `base`: the marks I started from (nobody here, when I began this count
 * myself). Where both phones changed the same person, the newest tap is right. `since`: my taps from before this
 * time were made on a count the other phone has started again, so they are not part of this one.
 */
function joined(base: Marks & Pick<RollCall, "counted" | "left">, a: RollCall, t: RollCall, since = 0): RollCall {
  const first = (t.started ?? Infinity) <= (a.started ?? Infinity) ? t : a;
  const last = a.at >= t.at ? a : t;
  const counted = mergeCounted(base.counted, a.counted, t.counted);
  const [b, mine, theirs] = [marks(base), marks(a), marks(t)];
  const when = (r: RollCall, id: string) => r.tapped?.[id] ?? r.at;
  const markOf = (id: string): Mark => {
    if (mine(id) === b(id) || mine(id) === theirs(id) || when(a, id) < since) return theirs(id);
    if (theirs(id) === b(id)) return mine(id);
    return when(a, id) >= when(t, id) ? mine(id) : theirs(id);
  };
  const tapped = { ...t.tapped };
  for (const [id, at] of Object.entries(a.tapped ?? {})) if (at >= since && at > (tapped[id] ?? 0)) tapped[id] = at;
  const left = mergeLeft(base.left, a, t);
  // Anything else kept on the record (by another part of the app) stays: mine over theirs
  const { left: _left, counted: _counted, tapped: _tapped, away: _away, ...rest } = { ...t, ...a };
  return withMarks(
    {
      ...rest,
      ...(a.away || t.away ? { away: [] } : {}),
      label: first.label,
      at: last.at,
      by: last.by,
      ...(first.started != null ? { started: first.started } : {}),
      ...(counted ? { counted } : {}),
      ...(Object.keys(tapped).length ? { tapped } : {}),
      ...(left ? { left } : {}),
    },
    everyId(t, a),
    markOf,
  );
}

/** "Not coming" said on the old count while I was beginning the next one: it holds for the rest of the day, so for mine too. */
function keepAway(before: RollCall, after: RollCall, theirs: RollCall): RollCall {
  const [b, t, mine] = [marks(before), marks(theirs), marks(after)];
  const more = (theirs.away ?? []).filter((id) => t(id) === "away" && b(id) !== "away" && !mine(id) && !after.tapped?.[id]);
  return more.length && sameDay(theirs.at, after.started ?? after.at) ? { ...after, away: [...(after.away ?? []), ...more] } : after;
}

/** The same day on this phone's calendar */
export const sameDay = (x: number, y: number) => new Date(x).toDateString() === new Date(y).toDateString();

/**
 * Three-way merge of the head count. `before` is the count I was looking at, `after` is what I made of it, `theirs`
 * is what the server holds now.
 *
 *  - The same count on all three: the changes are merged person by person (two leaders, one count).
 *  - I began a new count and the server still has the one I replaced: mine replaces it, with anyone marked "not
 *    coming" meanwhile. Going back to the count before (Undo of "Start again") keeps what others ticked since.
 *  - I began a new count and so did someone else, within half an hour (two bus leaders, both without signal): it is
 *    one count, with everyone's ticks, under the label of whoever began first.
 *  - Otherwise the count that began later is the current one. Counts from older apps (no start time) keep the old
 *    rule: mine replaces theirs.
 */
export function mergeRollCall(before: Roll, after: Roll, theirs: Roll): Roll {
  if (!after || !theirs) return after;
  const mineNew = !before || !sameCount(before, after);
  const theirsNew = !before || !sameCount(before, theirs);
  if (!mineNew && !theirsNew) return { ...joined(before!, after, theirs), label: pick(before!.label, after.label, theirs.label) };
  if (mineNew && !theirsNew) return before!.started != null && after.started != null && after.started < before!.started ? shiftMarks(before!, theirs, after, theirs.at) : keepAway(before!, after, theirs);
  if (twins(after, theirs)) return mineNew ? joined({ here: [], away: before?.away }, after, theirs) : joined(before!, after, theirs, theirs.started! > after.started! ? theirs.started! : 0);
  if (after.started == null || theirs.started == null) return after;
  return theirs.started > after.started ? theirs : after;
}
