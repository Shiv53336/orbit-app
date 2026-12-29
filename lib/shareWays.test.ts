import { describe, expect, it } from "vitest";
import { dayRoute } from "./geo";
import { roadKey } from "./roads";
import { waysTo } from "./shareWays";
import type { Stop } from "./types";

const at = (id: string, time: string, lat: number, lng: number, over: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", coords: { lat, lng }, ...over });
/** What the Plan shows on the way from each stop to the next */
const plan = (stops: Stop[]) => dayRoute(stops).legs.map((l) => (l && !l.suspect ? l.km : undefined));
const shared = (stops: Stop[]) => waysTo(stops).slice(1).map((w) => w.km);

describe("the km between stops on a view-only link", () => {
  const day = [at("Hotel", "08:00", 25.3109, 83.0107), at("Sarnath", "10:00", 25.3811, 83.0227), at("Ramnagar", "14:00", 25.2694, 83.0283)];

  it("are the Plan's own, and say when they are a guess", () => {
    expect(shared(day)).toEqual(plan(day));
    expect(waysTo(day)[1]).toMatchObject({ about: true });
    const road = { key: roadKey(day[0], day[1]), km: 11, minutes: 25, line: "x" };
    const known = [{ ...day[0], road }, ...day.slice(1)];
    expect(shared(known)).toEqual(plan(known));
    expect(waysTo(known)[1]).toEqual({ km: 11 });
    // The stop was moved since the road was worked out
    const moved = [known[0], at("Sarnath", "10:00", 25.39, 83.03), day[2]];
    expect(shared(moved)).toEqual(plan(moved));
  });

  it("follow the way the group travels, and what the organiser typed", () => {
    const walk = [day[0], { ...at("Ghat", "09:00", 25.3076, 83.0103), chips: [{ text: "🥾 Walk", tone: "amber" as const }] }];
    expect(shared(walk)).toEqual(plan(walk));
    const typed = [{ ...day[0], legOverride: { km: 40, minutes: 60, toStopId: "Sarnath" } }, day[1]];
    expect(waysTo(typed)[1]).toEqual({ km: 40 });
  });

  it("leave out what can't be right or isn't known", () => {
    const far = [day[0], at("Paris", "09:00", 48.8566, 2.3522)];
    expect(waysTo(far)[1]).toEqual({});
    expect(waysTo([day[0], { id: "x", time: "", place: "Lunch", note: "" }])[1]).toEqual({});
    expect(waysTo([])).toEqual([]);
  });

  it("say a drive with stops on the way once, with where it ends", () => {
    const drive = [{ ...day[0], drive: { km: 210, minutes: 300, to: "Chandrapur", toStopId: "Ramnagar" } }, day[1], day[2]];
    expect(waysTo(drive)).toEqual([{}, { km: 210, to: "Chandrapur" }, {}]);
  });
});
