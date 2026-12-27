import { describe, expect, it } from "vitest";
import { encodePolyline, roadKey, routerFrom } from "../roads";
import type { RoadLeg, Stop } from "../types";
import { backToOrder, canReorder, dayFit, fitInput, fitWithOrder, inNewOrder } from "./fit";
import type { PoliteHttp } from "./http";

const stop = (id: string, time: string, lat: number, lng: number, more: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", coords: { lat, lng }, ...more });
const drive = (a: Stop, b: Stop, minutes: number, more: Partial<RoadLeg> = {}): Stop => ({ ...a, road: { key: roadKey(a, b), km: 8, minutes, line: encodePolyline([a.coords!, b.coords!]), ...more } });

/** Fort (2 h), palace, lake, then lunch at a fixed time. Drives of 35, 30 and 25 minutes, as in the timing tests. */
function jaipur() {
  const lunch = stop("lunch", "13:30", 26.9239, 75.8267, { fixedTime: true });
  const lake = drive(stop("lake", "12:45", 26.9535, 75.8462, { stayMin: 20 }), lunch, 25);
  const palace = drive(stop("palace", "11:10", 26.9258, 75.8237, { stayMin: 90 }), lake, 30);
  return [drive(stop("fort", "09:00", 26.9855, 75.8513, { stayMin: 120 }), palace, 35), palace, lake, lunch];
}
const bare = (s: Stop): Stop => ({ ...s, road: null });

describe("a day that does not fit", () => {
  it("is said when the drives are known", () => {
    const t = dayFit(jaipur());
    expect(t.headline).toBe("This day runs 50 minutes over");
    expect(t.legs[0].text).toBe("35 min by road. You allowed 10 min.");
    expect(t.stops[1].lateText).toBe("25 min late");
  });

  it("is not said while a drive is only a straight-line guess", () => {
    const far = [stop("a", "09:00", 28.6129, 77.2295), stop("b", "10:00", 26.9124, 75.7873)];
    expect(fitInput(far).legs[0].minutes).toBeNull();
    const t = dayFit(far);
    expect(t.headline).toBeNull();
    expect(t.legs[0]).toMatchObject({ travelMin: null, tooLong: false, text: null });
  });

  it("is said again when the organiser typed the time themselves", () => {
    const t = dayFit([stop("a", "09:00", 28.6129, 77.2295, { legTime: { minutes: 300, toStopId: "b" } }), stop("b", "10:00", 26.9124, 75.7873)]);
    expect(t.headline).toBe("This day runs 4 hours over");
    expect(t.legs[0].text).toBe("5 h by road. You allowed 1 h.");
  });

  it("only blames the legs it knows when some are guesses", () => {
    const day = jaipur();
    const t = dayFit([bare(day[0]), ...day.slice(1)]);
    // The 35 minutes are not known now, so only the drive to the lake is too long
    expect(t.legs.map((l) => l.tooLong)).toEqual([false, true, false]);
    expect(t.overMin).toBeLessThan(50);
  });

  it("words a trek's hours as about, and never counts a guessed walk or a flight", () => {
    const end = stop("Trek to Tengboche", "10:00", 27.8362, 86.7644);
    const start = stop("Namche", "08:00", 27.8069, 86.714);
    const walked = dayFit([drive(start, end, 300, { kind: "hike", by: "valhalla" }), end]);
    expect(walked.legs[0].text).toBe("About 5 h on foot. You allowed 2 h.");
    expect(dayFit([start, end]).headline).toBeNull();
    expect(dayFit([stop("Delhi", "08:00", 28.6, 77.2, { chips: [{ text: "Flight", tone: "slate" }] }), stop("Kochi", "08:30", 9.9, 76.2)]).headline).toBeNull();
  });
});

describe("the better order", () => {
  const router = routerFrom("valhalla+https://routes.example.com");
  const minutes = [
    [0, 35, 15, 40],
    [35, 0, 30, 15],
    [15, 20, 0, 25],
    [40, 15, 25, 0],
  ];
  const asked: string[] = [];
  const send = async (ask: { url: string }) => {
    asked.push(ask.url);
    return { ok: true, status: 200, json: { sources_to_targets: minutes.map((row, i) => row.map((m, j) => ({ from_index: i, to_index: j, time: m * 60, distance: 1 }))) } };
  };
  const http = { send } as unknown as PoliteHttp;

  it("comes from one matrix, and undo puts times and typed drives back", async () => {
    const day = jaipur();
    const t = await fitWithOrder(day, { router, http });
    expect(t.suggestion?.order).toEqual(["fort", "lake", "palace", "lunch"]);
    expect(asked).toHaveLength(1);
    const before = day.map((s) => (s.id === "palace" ? { ...s, legOverride: { km: 9, minutes: 30, toStopId: "lake" } } : s));
    const days = [{ title: "", stops: before }];
    const times = t.suggestion!.times;
    const after = inNewOrder(days, 1, times);
    expect(after[0].stops.find((s) => s.id === "lake")!.time).toBe(times.lake);
    expect(backToOrder(after, 1, before, times)).toEqual([{ title: "", stops: before.map((s) => (times[s.id] ? { ...s, legOverride: s.legOverride ?? null } : s)) }]);
    // A time changed by someone else since is left alone
    const moved = after.map((d) => ({ ...d, stops: d.stops.map((s) => (s.id === "lake" ? { ...s, time: "17:00" } : s)) }));
    expect(backToOrder(moved, 1, before, times)[0].stops.find((s) => s.id === "lake")!.time).toBe("17:00");
  });

  it("is not asked for when the day fits, or when a drive is a guess", async () => {
    asked.length = 0;
    const day = jaipur();
    expect(canReorder(fitInput([bare(day[0]), ...day.slice(1)]), router)).toBe(false);
    expect((await fitWithOrder([bare(day[0]), ...day.slice(1)], { router, http })).suggestion).toBeNull();
    expect((await fitWithOrder(day.map((s) => ({ ...s, stayMin: null })), { router, http })).headline).toBeNull();
    expect(asked).toEqual([]);
  });
});
