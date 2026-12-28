import { describe, expect, it } from "vitest";
import { leaveCard } from "../components/screens/home/leave";
import { dayLateLine, leaveSentence } from "../components/trip/plan/late";
import { sortStops } from "./dates";
import { dayRoute } from "./geo";
import type { MeetingPoint, Stop, Trip } from "./types";

const at = (lat: number, lng = 83) => ({ coords: { lat, lng } });
const stop = (id: string, time: string, o: Partial<Stop> = {}) => ({ id, time, place: id, note: "", done: false, ...o }) as Stop;
const trip = (stops: Stop[], meet?: Partial<MeetingPoint>) =>
  ({ startDate: "2026-12-28", days: [{ title: "", stops }], ...(meet ? { meetingPoints: [{ id: "p", day: 1, name: "Gate 2", coords: { lat: 25.3, lng: 83 }, by: "u", at: 1, ...meet }] } : {}) }) as unknown as Trip;
const now = (h: number, m = 0) => new Date(2026, 11, 28, h, m);
const plain = (s: string | undefined) => s?.replace(/\u00a0/g, " ");
/** The line the Plan has for the same moment */
const planLine = (t: Trip, h: number, m = 0) => {
  const stops = sortStops(t.days[0].stops);
  return dayLateLine(stops, dayRoute(stops).legs, h * 60 + m, false)?.text;
};
const boat = stop("boat", "05:30", { ...at(25.3), done: true });

describe("the leave card in Notifications", () => {
  it("says the same time as the Plan, with and without a closing time", () => {
    for (const s of [stop("temple", "09:00", at(25.4)), stop("temple", "09:00", { ...at(25.4), closesAt: "11:00" })]) {
      const t = trip([boat, s]);
      const card = leaveCard(t, now(8), false)!;
      expect(card.title).toMatch(/^Leave by \d+:\d\d AM$/);
      expect(planLine(t, 8)?.startsWith(`${card.title} for `)).toBe(true);
    }
    expect(plain(leaveCard(trip([boat, stop("temple", "09:00", { ...at(25.4), closesAt: "11:00" })]), now(8), false)!.sub)).toBe("temple, planned for 9:00 AM. It closes at 11:00 AM");
  });
  it("says how late it gets in the Plan's words", () => {
    const t = trip([boat, stop("temple", "09:00", at(25.4))]);
    const card = leaveCard(t, now(8, 58), false)!;
    expect(card.title).toBe("Leave now");
    expect(planLine(t, 8, 58)?.toLowerCase()).toBe(`leave now: ${plain(card.sub)}`.toLowerCase());
  });
  it("gives the stop's own words where they ask for an earlier time", () => {
    const card = leaveCard(trip([boat, stop("Train home", "11:15", { ...at(25.4), note: "Reach the station by 10:45 AM" })]), now(9, 30), false)!;
    expect([plain(card.title), card.sub]).toEqual(["Train home at 11:15 AM", "Reach the station by 10:45 AM"]);
  });
  it("puts the meeting point first when the group meets before the next stop, and never works out a later time", () => {
    const stops = [boat, stop("temple", "09:00", at(25.4))];
    const card = leaveCard(trip(stops, { leavesAt: "08:15" }), now(8), false)!;
    expect([card.title, card.sub, card.to.place]).toEqual(["The group leaves at 8:15 AM", "In 15 min, from Gate 2", "Gate 2"]);
    expect(leaveCard(trip(stops, { leavesAt: "07:15" }), now(8), false)!.title).not.toMatch(/Leave by/);
    // The temple closes at 11:00, but the bus leaves at 9:40: no "Leave by 10:50"
    const shut = leaveCard(trip([boat, stop("temple", "09:00", { ...at(25.4), closesAt: "11:00" })], { leavesAt: "09:40" }), now(8), false)!;
    expect([plain(shut.title), plain(shut.sub)]).toEqual(["Temple at 9:00 AM", "The group leaves Gate 2 at 9:40 AM"]);
    // This evening's bus says nothing about this morning
    expect(leaveCard(trip(stops, { leavesAt: "17:30" }), now(8), false)!.title).toMatch(/^Leave by/);
  });
  it("says nothing without a known way there, before the first stop, or hours ahead", () => {
    expect(leaveCard(trip([boat, stop("temple", "09:00")]), now(8), false)).toBeNull();
    expect(leaveCard(trip([stop("temple", "09:00", at(25.4))]), now(8), false)).toBeNull();
    expect(leaveCard(trip([boat, stop("dinner", "20:00", at(25.4))]), now(8), false)).toBeNull();
  });
});

describe("the same rule in the Plan's Running late", () => {
  const say = (t: Trip, h: number, m = 0) => leaveSentence(t, now(h, m), false);
  it("says when to leave, worked out from the way there and the time people stay", () => {
    const open = trip([boat, stop("temple", "09:00", { ...at(25.4), closesAt: "11:00" })]);
    expect(say(open, 8)).toMatch(/^Leave by 9:\d\d AM for Temple\.$/);
    expect(`${leaveCard(open, now(8), false)!.title} for Temple.`).toBe(say(open, 8));
  });
  it("gives the stop's own words, or that it is booked, instead of a later time", () => {
    const train = stop("Train home", "11:15", { ...at(25.4), note: "Reach the station by 10:45 AM" });
    expect(say(trip([boat, train]), 9, 30)).toBe("Train home at 11:15 AM. Reach the station by 10:45 AM.");
    expect(say(trip([boat, stop("lunch", "13:00", { ...at(25.4), fixedTime: true, closesAt: "16:00" })]), 11)).toBe("Lunch is booked for 1:00 PM.");
  });
  it("puts the meeting point first", () => {
    const stops = [boat, stop("temple", "09:00", { ...at(25.4), closesAt: "11:00" })];
    expect(say(trip(stops, { leavesAt: "08:15" }), 8)).toBe("The group leaves Gate 2 at 8:15 AM.");
    expect(say(trip(stops, { leavesAt: "08:15" }), 8, 20)).toBe("The group left Gate 2 at 8:15 AM.");
    expect(say(trip(stops, { leavesAt: "09:40" }), 8)).toBe("The group leaves Gate 2 at 9:40 AM.");
  });
  it("says nothing once the group is late: the sheet has its own words for that", () => {
    expect(say(trip([boat, stop("temple", "09:00", at(25.4))]), 8, 58)).toBeNull();
  });
});
