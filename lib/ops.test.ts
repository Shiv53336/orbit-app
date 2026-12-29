import { beforeEach, describe, expect, it, vi } from "vitest";
import { daysInFront } from "./dates";
import { daysInUse, frontBlocker, resizeDays, setTripDates, shiftDays, shrinkBlocker, withStop } from "./ops";
import type { Booking, Day, Expense, Photo, Stop, Trip, TripDoc } from "./types";

const saved = vi.hoisted(() => ({ trip: [] as unknown[], items: [] as string[], lists: {} as Record<string, unknown[]> }));
vi.mock("./repo", () => ({
  repo: () => ({
    updateTrip: async (_id: string, patch: unknown) => void saved.trip.push(patch),
    update: async (_id: string, name: string, id: string, patch: unknown) => void saved.items.push(`${name} ${id} ${JSON.stringify(patch)}`),
    listen: (_id: string, name: string, cb: (list: unknown[]) => void) => (cb(saved.lists[name] ?? []), () => undefined),
  }),
}));

const stop = (id: string, time: string): Stop => ({ id, time, place: id, note: "" });
const days: Day[] = [
  { title: "One", stops: [stop("a", "09:00"), stop("b", "13:00")] },
  { title: "Two", stops: [stop("c", "10:00")] },
];

describe("withStop", () => {
  it("adds a new stop in time order", () => {
    expect(withStop(days, 2, stop("d", "08:00"))[1].stops.map((s) => s.id)).toEqual(["d", "c"]);
  });

  it("updates a stop where it is", () => {
    const out = withStop(days, 1, { ...stop("b", "08:30"), place: "Fort" });
    expect(out[0].stops.map((s) => s.id)).toEqual(["b", "a"]);
    expect(out[0].stops[0].place).toBe("Fort");
    expect(out[1]).toBe(days[1]);
  });

  it("moves a stop to another day without leaving a copy behind", () => {
    const out = withStop(days, 2, stop("b", "13:00"));
    expect(out[0].stops.map((s) => s.id)).toEqual(["a"]);
    expect(out[1].stops.map((s) => s.id)).toEqual(["c", "b"]);
  });

  it("keeps what the leader added near a stop when the stop is edited or moved", () => {
    const near = [{ id: "n1", kind: "toilets" as const, text: "Clean toilets at the east gate, free", by: "u1", at: 1 }];
    const withNear: Day[] = [{ title: "One", stops: [stop("a", "09:00"), { ...stop("b", "13:00"), near }] }, days[1]];
    // the stop form builds the stop again from its own fields, without `near`
    expect(withStop(withNear, 1, { ...stop("b", "14:00"), place: "Fort" })[0].stops[1].near).toEqual(near);
    expect(withStop(withNear, 2, stop("b", "14:00"))[1].stops[1].near).toEqual(near);
    // an edit that names `near` itself wins, and a stop without any gains nothing
    expect(withStop(withNear, 1, { ...stop("b", "14:00"), near: [] })[0].stops[1].near).toEqual([]);
    expect("near" in withStop(withNear, 1, stop("a", "09:30"))[0].stops[0]).toBe(false);
  });
});

describe("changing a trip's length", () => {
  const none = { photos: [], expenses: [], docs: [] };

  it("adds empty days at the end and cuts from the end", () => {
    const longer = resizeDays(days, 4);
    expect(longer.map((d) => d.title)).toEqual(["One", "Two", "Day 3 Highlights", "Day 4 Highlights"]);
    expect(longer[3].stops).toEqual([]);
    expect(resizeDays(days, 1).map((d) => d.title)).toEqual(["One"]);
  });

  it("won't cut days that still hold stops or things placed on them", () => {
    expect(daysInUse({ days }, 1, none)).toBe(true);
    const quiet: Day[] = [...days, { title: "Three", stops: [] }];
    expect(shrinkBlocker({ days: quiet }, 2, none)).toBeNull();
    expect(shrinkBlocker({ days: quiet }, 2, { ...none, photos: [{ day: 3 } as never] })).toBe("Day 3 still has stops, photos, expenses or docs. Move them first.");
    expect(shrinkBlocker({ days }, 1, none)).toBe("Day 2 still has stops, photos, expenses or docs. Move them first.");
    expect(shrinkBlocker({ days: quiet }, 1, none)).toBe("Days 2–3 still have stops, photos, expenses or docs. Move them first.");
    expect(shrinkBlocker({ days }, 5, none)).toBeNull();
  });
});

describe("new dates that add or take a day at the start", () => {
  const none = { photos: [], expenses: [], docs: [] };
  /** 20 to 22 January, the first and the second day planned */
  const trip = { id: "t", startDate: "2027-01-20", days: [...days, { title: "Day 3 Highlights", stops: [] }] } as unknown as Trip;
  beforeEach(() => {
    saved.trip = [];
    saved.items = [];
    saved.lists = {};
  });

  it("knows a longer or shorter trip from one that moved as a whole", () => {
    expect(daysInFront(trip, "2027-01-19", "2027-01-22")).toBe(1);
    expect(daysInFront(trip, "2027-01-21", "2027-01-22")).toBe(-1);
    expect(daysInFront(trip, "2027-01-18", "2027-01-24")).toBe(2);
    // Only the end changed
    expect(daysInFront(trip, "2027-01-20", "2027-01-25")).toBe(0);
    // The whole trip a day earlier, a day later, or in another month: the plan goes along
    expect(daysInFront(trip, "2027-01-19", "2027-01-21")).toBe(0);
    expect(daysInFront(trip, "2027-01-21", "2027-01-24")).toBe(0);
    expect(daysInFront(trip, "2027-03-01", "2027-03-02")).toBe(0);
    expect(daysInFront({ ...trip, startDate: "2999-01-01" }, "2027-01-19", "2027-01-22")).toBe(0);
  });

  it("puts the empty day where it was added", () => {
    const longer = shiftDays(trip.days, 1, 4);
    expect(longer.map((d) => [d.title, d.stops.length])).toEqual([["Day 1 Highlights", 0], ["One", 2], ["Two", 1], ["Day 4 Highlights", 0]]);
    expect(shiftDays([{ title: "Day 1 Highlights", stops: [] }, ...days], -1, 2).map((d) => d.title)).toEqual(["One", "Two"]);
  });

  it("keeps every stop, photo, bill and paper on its date", async () => {
    saved.lists = { bookings: [{ id: "b1", day: 1 } as Booking, { id: "b2", day: null } as Booking], checklist: [{ id: "c1", day: 2 }] };
    const photo = { id: "p1", day: 1, takenAt: Date.parse("2027-01-20T10:00:00"), takenLocal: "2027-01-20T10:00:00" } as Photo;
    const early = { id: "p0", day: null, takenAt: Date.parse("2027-01-19T10:00:00"), takenLocal: "2027-01-19T10:00:00" } as Photo;
    const more = { ...trip, destinations: [{ id: "d1", name: "Pune", fromDay: 1, toDay: 1 }, { id: "d2", name: "Goa", fromDay: 2, toDay: 3 }], meetingPoints: [{ id: "m", day: 2 }] } as unknown as Trip;
    expect(await setTripDates(more, "2027-01-19", "2027-01-22", { photos: [photo, early], expenses: [{ id: "e1", day: 2 } as Expense], docs: [{ id: "v1", day: 1 } as TripDoc] })).toBeNull();
    expect(saved.trip).toHaveLength(1);
    expect(saved.trip[0]).toMatchObject({
      startDate: "2027-01-19",
      destinations: [{ name: "Pune", fromDay: 1, toDay: 2 }, { name: "Goa", fromDay: 3, toDay: 4 }],
      meetingPoints: [{ id: "m", day: 3 }],
    });
    expect((saved.trip[0] as Trip).days.map((d) => d.stops.map((x) => x.id).join())).toEqual(["", "a,b", "c", ""]);
    expect([...saved.items].sort()).toEqual(['bookings b1 {"day":2}', 'checklist c1 {"day":3}', 'docs v1 {"day":2}', 'expenses e1 {"day":3}', 'photos p0 {"day":1,"stopId":null}', 'photos p1 {"day":2}']);
  });

  it("takes an empty first day off, and refuses a day that holds something", async () => {
    const quiet = { ...trip, days: [{ title: "Day 1 Highlights", stops: [] }, ...days] } as Trip;
    expect(await setTripDates(quiet, "2027-01-21", "2027-01-22", none)).toBeNull();
    expect((saved.trip[0] as Trip).days.map((d) => d.title)).toEqual(["One", "Two"]);
    expect(await setTripDates(trip, "2027-01-21", "2027-01-22", none)).toBe("Day 1 still has stops, photos, expenses or docs. Move them first.");
    expect(frontBlocker(quiet, 1, { ...none, expenses: [{ day: 1 } as Expense] })).toMatch(/^Day 1 still has/);
    expect(saved.trip).toHaveLength(1);
  });

  it("still moves the whole trip with its plan", async () => {
    expect(await setTripDates(trip, "2027-02-01", "2027-02-03", none)).toBeNull();
    expect((saved.trip[0] as Trip).days.map((d) => d.title)).toEqual(["One", "Two", "Day 3 Highlights"]);
    expect(saved.items).toEqual([]);
  });
});
