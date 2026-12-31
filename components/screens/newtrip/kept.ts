import { addDays, spanDays, toISODate } from "@/lib/dates";
import type { ArrangeMode } from "@/lib/arrange";
import { newId } from "@/lib/ids";
import { placeCase } from "@/lib/newTrip";
import type { Sight } from "@/lib/wikiPlaces";
import type { DayRange } from "../../ui/RangeCalendar";
import type { TripDraft } from "../NewOrbitSheet";
import type { BadgeChoice } from "./badge";
import type { Step, TripPlace } from "./NewTripFlow";

/** Everything somebody has filled in on New trip */
export interface TripInMaking {
  /** What New trip was opened with: the last trip's group, the suggested dates and what is said about them */
  draft?: TripDraft;
  step: Step;
  stays: TripPlace[];
  /** The days in each place were set by the person, not shared out by Orbit */
  daysByHand: boolean;
  /** The name as it was typed; null: it follows the places */
  typed: string | null;
  range: DayRange;
  /** There are no dates yet: only how many days, which `range` keeps */
  unsure: boolean;
  /** The dates have been seen, so the ticket shows them */
  dated: boolean;
  picked: Record<string, Sight[]>;
  mode: ArrangeMode;
  /** Who may join was changed from what the trip starts with; null: it was not */
  approve: boolean | null;
  coming: string[];
  badge: BadgeChoice | null;
}

/**
 * The trip somebody was making when New trip was closed, one for their own trips and one for client trips. It is
 * there again the next time New trip opens, until the trip is made or they start over. Kept while the app is open.
 */
const kept = new Map<string, TripInMaking>();
export const keptKey = (uid: string, agency: boolean): string => `${uid}|${agency ? "client" : "own"}`;
export const keptTrip = (key: string): TripInMaking | undefined => kept.get(key);
export const keepTrip = (key: string, t: TripInMaking) => void kept.set(key, t);
export const forgetTrip = (key: string) => void kept.delete(key);

/** New trip with nothing filled in but what it was opened with. */
export function blankTrip(draft?: TripDraft): TripInMaking {
  const range: DayRange = { from: draft?.start ?? toISODate(addDays(new Date(), 7)), to: draft?.end ?? toISODate(addDays(new Date(), 10)) };
  const place = draft?.place?.trim();
  return {
    draft,
    step: "where",
    stays: place ? [{ id: newId(), name: placeCase(place), coords: null, days: spanDays(range.from, range.to ?? range.from), fromHome: true }] : [],
    daysByHand: false,
    typed: draft?.name || null,
    range,
    unsure: false,
    dated: false,
    picked: {},
    mode: "spread",
    approve: null,
    coming: draft?.travelers ?? [],
    badge: null,
  };
}

/** Opened from the same place again (the same city still typed on an empty Home): it is the same trip. */
export const sameStart = (a: TripDraft | undefined, b: TripDraft): boolean =>
  !!a && (a.place ?? "").trim().toLowerCase() === (b.place ?? "").trim().toLowerCase() && a.name === b.name && (a.travelers ?? []).join() === (b.travelers ?? []).join();

/** Something was filled in that would be a pity to lose. */
export function hasWork(t: TripInMaking, start: TripInMaking): boolean {
  const places = (x: TripInMaking) => x.stays.map((s) => `${s.name}:${s.days}`).join();
  return (
    places(t) !== places(start) ||
    t.typed !== start.typed ||
    t.range.from !== start.range.from ||
    t.range.to !== start.range.to ||
    t.unsure !== start.unsure ||
    Object.values(t.picked).some((l) => l.length > 0) ||
    t.approve !== null ||
    t.coming.length !== start.coming.length ||
    !!t.badge
  );
}
