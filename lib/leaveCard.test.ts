import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Ticket } from "../components/paper/Ticket";
import { leaveCard } from "../components/screens/home/leave";
import { dayLateLine, hasStub, leaveSentence, nextUp, nextWords, ticketWay } from "../components/trip/plan/late";
import { sortStops } from "./dates";
import { dayRoute } from "./geo";
import { roadKey } from "./roads";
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

describe("what comes next, on the ticket of Home and of the Plan", () => {
  const tea = stop("Tea stop", "10:15", at(26.4));
  const lake = stop("Lake", "11:30", at(26.5));
  const t = trip([boat, tea, lake]);
  it("leads to the very stop the card in Notifications leads to, and says the same time", () => {
    const next = nextUp(t, now(10, 30), false)!;
    const card = leaveCard(t, now(10, 30), false)!;
    expect(next.to).toBe(card.to);
    expect(plain(next.text)).toBe(`Next: Lake, ${card.title.replace("Leave", "leave")}`);
    // Its road isn't saved yet: neither tells a distance that the map would then change
    expect([next.leg, card.leg]).toEqual([null, null]);
    const drive = { ...tea, road: { key: roadKey(tea, lake), km: 14, minutes: 20, line: "" } };
    const known = trip([boat, drive, lake]);
    expect([nextUp(known, now(10, 30), false)!.leg?.km, leaveCard(known, now(10, 30), false)!.leg?.km]).toEqual([14, 14]);
  });
  it("never breaks inside the time, and in large text may break between the words before it", () => {
    const next = nextUp(t, now(10, 30), false)!;
    const by = plain(next.text)!.split("leave by ")[1];
    const time = by.replace(" ", "\u00a0");
    expect(nextWords(next, false)).toBe(`Next: Lake, leave\u00a0by\u00a0${time}`);
    expect(nextWords(next, true)).toBe(`Next: Lake, leave by ${time}`);
  });
  it("goes where the group meets, when that comes first", () => {
    const next = nextUp(trip([boat, tea, lake], { leavesAt: "10:45" }), now(10, 30), false)!;
    expect([next.name, plain(next.text), next.leg]).toEqual(["Gate 2", "Next: Gate 2, the group leaves at 10:45 AM", null]);
  });
  it("still names the next stop when nobody knows the way or the time to leave", () => {
    expect(plain(nextUp(trip([tea, stop("Dinner", "20:00")]), now(10, 30), false)?.text)).toBe("Next: Dinner at 8:00 PM");
    expect(nextUp(t, now(11, 29), false)?.text).toBe("Next: Lake, leave now");
    expect(nextUp(trip([boat, tea]), now(10, 30), false)).toBeNull();
  });
  it("makes Navigate the main button only while it leads somewhere new", () => {
    const next = nextUp(t, now(10, 30), false);
    expect(ticketWay(tea, false, false, null)).toMatchObject({ main: true, to: undefined });
    expect(ticketWay(tea, true, false, next)).toMatchObject({ main: true, to: "Lake" });
    expect(decodeURIComponent(ticketWay(tea, true, false, next).url!)).toContain("26.5");
    // Over: "Yes, done" is the main button
    expect(ticketWay(tea, true, true, next).main).toBe(false);
    // The day's last stop: still a way to it, but not in gold
    const last = ticketWay(tea, true, false, null);
    expect([!!last.url, last.main]).toEqual([true, false]);
    // Next has no place on the map: no button to a wrong one
    const rest = nextUp(trip([tea, stop("Dinner, rest", "20:00")]), now(10, 30), false);
    expect(ticketWay(tea, true, false, rest)).toMatchObject({ url: null, main: false });
  });

  it("ends the ticket after its words when there is no button to put on it", () => {
    const nowhere = ticketWay(tea, true, false, nextUp(trip([tea, stop("Dinner, rest", "20:00")]), now(10, 30), false));
    expect(hasStub(nowhere, false)).toBe(false);
    // Whoever runs the plan ticks it, a ticket to show stays in reach, and a way there is a button
    expect(hasStub(nowhere, true)).toBe(true);
    expect(hasStub(nowhere, false, true)).toBe(true);
    expect(hasStub(ticketWay(tea, false, false, null), false)).toBe(true);
    const draw = (stub: ReactNode) => renderToStaticMarkup(createElement(Ticket, { stub, children: "Tea" }));
    expect(draw(hasStub(nowhere, false) && "Navigate")).not.toContain("pp-tk-stub");
    expect(draw(hasStub(nowhere, false) && "Navigate")).toContain("pp-tk-whole");
    expect(draw(hasStub(nowhere, true) && "Mark done")).toContain("pp-tk-stub");
  });
});
