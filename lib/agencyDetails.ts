/**
 * Changing an agency's details (components/agency/AgencySetup.tsx): on this phone at once, on the agency's account,
 * and on every trip of its own that has not finished, which carries a copy for its travellers.
 *
 * What the person is told comes from how those writes got on, never from how many were tried. And each change, an
 * undo too, starts from what was last written: a trip's change is sent as "from this to that" (lib/merge.ts), so a
 * change that starts from an older copy would send nothing, or bring back a value from before the last change.
 */
import { agencyNow, patchAgency, tripsToRefresh, type Agency, type AgencySaved } from "./agency";
import type { Repository } from "./repo/types";
import type { Trip, TripAgency, UserId } from "./types";

const FIELDS = ["name", "city", "phone", "logo"] as const;
type Shown = Pick<TripAgency, (typeof FIELDS)[number]>;
type Repo = Pick<Repository, "kind" | "updateTrip" | "allSaved">;

/** `base` with the details of `from`. A detail that is not there is taken out, not left behind as an empty one. */
function withDetails(base: TripAgency, from: Shown, fields: readonly (typeof FIELDS)[number][] = FIELDS): TripAgency {
  const out: TripAgency = { ...base };
  for (const f of fields) {
    if (from[f] === undefined) delete out[f];
    else Object.assign(out, { [f]: from[f] });
  }
  return out;
}

/** What was last written to each trip. For a moment after it, the screen's list of trips may not hold it yet. */
const written = new Map<string, { to: Shown; fresh: boolean }>();
const SEEN_MS = 3000;
const isSame = (a: unknown, b: unknown) => (a ?? "") === (b ?? "");

export interface OnTrips {
  /** Trips that show the details now */
  changed: number;
  /** Trips that would not take them */
  failed: number;
  /** Not confirmed yet: no signal, or a slow one. They go by themselves. */
  waiting: boolean;
}
const NOTHING: OnTrips = { changed: 0, failed: 0, waiting: false };

async function write(repo: Repo, list: { trip: Trip; from: TripAgency; to: TripAgency }[]): Promise<{ onTrips: OnTrips; done: typeof list }> {
  if (!list.length) return { onTrips: NOTHING, done: [] };
  const done: typeof list = [];
  await Promise.all(
    list.map(async (x) => {
      const id = x.trip.id;
      const note = { to: x.to, fresh: true };
      written.set(id, note);
      try {
        // Settles within a second: with the server's answer, or without one when it is slow (lib/repo/saved.ts)
        await repo.updateTrip(id, { agency: x.to }, { ...x.trip, agency: x.from });
        done.push(x);
        setTimeout(() => (note.fresh = false), SEEN_MS);
      } catch {
        // The trip goes back to what the server has
        if (written.get(id) === note) written.delete(id);
      }
    }),
  );
  const waiting = done.length > 0 && !(await repo.allSaved(300).catch(() => false));
  return { onTrips: { changed: done.length, failed: list.length - done.length, waiting }, done };
}

/** Puts the agency's details on its trips that still show others, and says how that went. `undo` puts back what each had. */
export function showOnTrips(repo: Repo, trips: Trip[], uid: UserId, agency: Agency, now: Date = new Date()): { saved: Promise<OnTrips>; undo: () => Promise<OnTrips> } {
  const live = trips.map((t) => (t.agency && written.get(t.id)?.fresh ? { ...t, agency: withDetails(t.agency, written.get(t.id)!.to) } : t));
  const writing = write(
    repo,
    tripsToRefresh(live, uid, agency, now).map((s) => ({ trip: s.trip, from: s.trip.agency!, to: s.agency })),
  );
  return {
    saved: writing.then((r) => r.onTrips),
    undo: async () => {
      const { done } = await writing;
      const back = done.map(({ trip, from, to }) => {
        const now = withDetails(to, written.get(trip.id)?.to ?? to);
        // Only what this change did, and only where nothing newer has been written since
        const mine = FIELDS.filter((f) => !isSame(from[f], to[f]) && isSame(now[f], to[f]));
        return { trip, from: now, to: withDetails(now, from, mine), any: mine.length > 0 };
      });
      return (await write(repo, back.filter((b) => b.any))).onTrips;
    },
  };
}

export interface DetailsSaved {
  account: AgencySaved;
  trips: OnTrips;
}

/** Changes some of the details everywhere. They show at once; `saved` says within about a second how that went. */
export function changeDetails(repo: Repo, trips: Trip[], uid: UserId, patch: Partial<Agency>): { saved: Promise<DetailsSaved>; undo: () => Promise<DetailsSaved> } | null {
  const was = agencyNow(uid);
  if (!was) return null;
  const cloud = repo.kind === "firebase";
  /** What to put back: each detail this change set, unless something newer has been saved over it. null and not undefined: the account's copy is merged field by field, and an absent one would stay */
  const back = () => {
    const now = agencyNow(uid);
    const keys = (Object.keys(patch) as (keyof Agency)[]).filter((k) => now && isSame(now[k], patch[k]));
    return Object.fromEntries(keys.map((k) => [k, was[k] ?? null])) as Partial<Agency>;
  };
  const both = async (account: Promise<AgencySaved>, onTrips: Promise<OnTrips>): Promise<DetailsSaved> => ({ account: await account, trips: await onTrips });
  const account = patchAgency(uid, patch, cloud);
  const shown = showOnTrips(repo, trips, uid, { ...was, ...patch });
  return { saved: both(account, shown.saved), undo: () => both(patchAgency(uid, back(), cloud), shown.undo()) };
}

/** What to tell the person. `done` is the change in a few words, "City removed". null: they were told already (lib/agency.ts AGENCY_SAVE_FAILED). */
export function sayDetails({ account, trips }: DetailsSaved, done = "Saved", offline = false): { text: string; problem: boolean } | null {
  const many = (n: number) => `${n} trip${n === 1 ? "" : "s"}`;
  if (account === "failed") return null;
  if (trips.failed) return { text: `${done}, but ${many(trips.failed)} still ${trips.failed === 1 ? "shows" : "show"} the old details. You can try again in Agency details.`, problem: true };
  if (!trips.changed) return { text: done, problem: false };
  if (offline) return { text: `${done} on this phone. ${many(trips.changed)} will change when you are online.`, problem: false };
  if (trips.waiting) return { text: `${done}. ${many(trips.changed)} will show it in a moment.`, problem: false };
  return { text: `${done}, and changed on ${many(trips.changed)}`, problem: false };
}
