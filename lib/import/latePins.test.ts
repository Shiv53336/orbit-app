import { describe, expect, it } from "vitest";
import { withStop } from "../ops";
import type { Day, Stop } from "../types";
import { PINS_PER_RUN, pendingPins, withPins } from "./latePins";

const stop = (id: string, extra: Partial<Stop> = {}): Stop => ({ id, time: "09:00", place: id, note: "", ...extra });
const PUNE = { lat: 18.52, lng: 73.85 };
const days: Day[] = [
  { title: "One", stops: [stop("fort", { coords: PUNE }), stop("lake", { pinQuery: "Pashan Lake, Pune" })] },
  { title: "Two", stops: [stop("temple", { pinQuery: "Dagdusheth Temple, Pune", placeEn: "Dagdusheth Temple" }), stop("lunch")] },
];

describe("pins the import could not place", () => {
  it("are found a day at a time: only stops saved with their map search and still without a pin", () => {
    expect(pendingPins(days)).toEqual({ dayIdx: 0, stops: [{ id: "lake", query: "Pashan Lake, Pune", place: "lake" }] });
    // Tried a moment ago: the next day's turn
    expect(pendingPins(days, (id) => id !== "lake")).toEqual({ dayIdx: 1, stops: [{ id: "temple", query: "Dagdusheth Temple, Pune", place: "Dagdusheth Temple" }] });
    expect(pendingPins([{ title: "", stops: [stop("a"), stop("b", { coords: PUNE, pinQuery: "x" })] }])).toBeNull();
    const many = [{ title: "", stops: Array.from({ length: 30 }, (_, i) => stop(`s${i}`, { pinQuery: `Place ${i}` })) }];
    expect(pendingPins(many)?.stops).toHaveLength(PINS_PER_RUN);
  });

  it("a found pin is saved and the stop stops waiting; so does one the search ran for and did not find", () => {
    const out = withPins(days, new Map([["lake", { lat: 18.53, lng: 73.78 }], ["temple", null]]));
    expect(out[0].stops[1]).toEqual(stop("lake", { coords: { lat: 18.53, lng: 73.78 } }));
    expect(out[1].stops[0]).toEqual(stop("temple", { placeEn: "Dagdusheth Temple" }));
    expect(pendingPins(out)).toBeNull();
  });

  it("a stop that could not be searched keeps waiting, and one pinned by hand meanwhile keeps its own pin", () => {
    expect(withPins(days, new Map())).toBe(days);
    const byHand = [{ title: "One", stops: [stop("lake", { pinQuery: "Pashan Lake, Pune", coords: PUNE })] }];
    expect(withPins(byHand, new Map([["lake", { lat: 1, lng: 1 }]]))[0].stops[0]).toEqual(stop("lake", { coords: PUNE }));
    // Removed meanwhile: nothing is added back
    expect(withPins([{ title: "One", stops: [] }], new Map([["lake", PUNE]]))[0].stops).toEqual([]);
  });

  it("editing the stop keeps it waiting, unless it is renamed or given a pin", () => {
    const edited = withStop(days, 1, { id: "lake", time: "10:30", place: "lake", note: "Boating" });
    expect(edited[0].stops.find((s) => s.id === "lake")?.pinQuery).toBe("Pashan Lake, Pune");
    const renamed = withStop(days, 1, { id: "lake", time: "09:00", place: "Khadakwasla Dam", note: "" });
    expect(renamed[0].stops.find((s) => s.id === "lake")?.pinQuery).toBeUndefined();
    const pinned = withStop(days, 1, { id: "lake", time: "09:00", place: "lake", note: "", coords: PUNE });
    expect(pinned[0].stops.find((s) => s.id === "lake")?.pinQuery).toBeUndefined();
  });
});
