import { describe, expect, it } from "vitest";
import { fitWords, trainWords } from "../components/trip/plan/late";
import { firstChoice, firstRisk, lateChoices as planChoices, latestSafeExit, ruleSuggestions, shiftPlan, ticketSays, timePassed, wayTo } from "./cutoff";
import { clock } from "./dayTimes";
import { dueAt, keepsTime } from "./fixedTime";
import { laterPoints, latePlan, lateChoices, trainNext } from "./lateDay";
import type { MeetingPoint, Stop } from "./types";

const S = (id: string, time: string, more: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...more });
const at = (h: number, m = 0) => h * 60 + m;
const times = (stops: Stop[], delay: number, nowMin: number | null = null) => shiftPlan(stops, delay, [], null, nowMin).kept.map((k) => `${clock(k.eta)} ${k.stop.id}`);
const train = S("train", "11:15", { place: "Train to Agra" });
const day = [S("tea", "08:00"), S("ghat", "09:00", { stayMin: 45 }), train, S("fort", "15:00"), S("hotel", "19:00")];

describe("which stops keep their time", () => {
  it("the ride itself, by its name, its booking, or a station with that way of travelling on it", () => {
    const held = ["Train home", "Train to Agra", "Morning flight to Leh", "Ferry to Ramnagar", "Night train"];
    expect(held.map((place) => keepsTime(S("x", "10:00", { place })))).toEqual(held.map(() => true));
    expect(keepsTime(S("x", "10:00", { place: "IndiGo 6E-412", leg: { mode: "flight", at: "from" } }))).toBe(true);
    expect(keepsTime(S("x", "10:00", { place: "Pune Junction", chips: [{ text: "Train", tone: "indigo" }] }))).toBe(true);
  });
  it("not the stop before a train, a bus of the group's own, a metro or a place with train in its name", () => {
    const free: Partial<Stop>[] = [{ place: "Lunch", chips: [{ text: "Train", tone: "indigo" }] }, { place: "Bus up to Tirumala" }, { place: "Dadar station", chips: [{ text: "Metro", tone: "indigo" }] }, { place: "Train museum" }, { place: "Sunrise boat ride" }];
    expect(free.map((x) => keepsTime(S("x", "10:00", x)))).toEqual(free.map(() => false));
  });
  it("what the organiser said comes first, both ways", () => {
    expect(keepsTime(S("x", "10:00", { place: "Lunch", fixedTime: true }))).toBe(true);
    expect(keepsTime({ ...train, fixedTime: false })).toBe(false);
  });
});

describe("running late with a train on the day", () => {
  it("in the middle: what comes before it moves, the train and the day after it don't", () => {
    expect(times(day, 30)).toEqual(["08:30 tea", "09:30 ghat", "11:15 train", "15:00 fort", "19:00 hotel"]);
    const plan = shiftPlan(day, 30, [], null);
    expect([plan.hold?.id, plan.missed, plan.kept.filter((k) => k.fixed).map((k) => k.stop.id)]).toEqual(["train", null, ["train"]]);
    // The hotel is reached as planned
    expect(plan.outcome.last?.eta).toBe(at(19));
  });
  it("as the last stop", () => {
    const last = [S("breakfast", "08:30"), S("train", "11:15", { place: "Train home" })];
    expect(times(last, 60)).toEqual(["09:30 breakfast", "11:15 train"]);
    expect(shiftPlan(last, 60, [], null).missed).toBeNull();
  });
  it("a stop marked Fixed time holds the day too, and a train someone un-fixed moves", () => {
    const lunch = [S("temple", "09:00"), S("lunch", "13:00", { fixedTime: true }), S("fort", "15:00")];
    expect(times(lunch, 30)).toEqual(["09:30 temple", "13:00 lunch", "15:00 fort"]);
    expect(times(day.map((s) => (s === train ? { ...train, fixedTime: false } : s)), 30)).toEqual(["08:30 tea", "09:30 ghat", "11:45 train", "15:30 fort", "19:30 hotel"]);
  });
  it("with two, the first one ends the delay", () => {
    const two = [S("temple", "09:00"), S("lunch", "13:00", { fixedTime: true }), S("fort", "15:00"), S("home", "18:00", { place: "Flight home" })];
    const plan = shiftPlan(two, 45, [], null);
    expect(times(two, 45)).toEqual(["09:45 temple", "13:00 lunch", "15:00 fort", "18:00 home"]);
    expect([plan.hold?.id, plan.kept.filter((k) => k.fixed).map((k) => k.stop.id)]).toEqual(["lunch", ["lunch", "home"]]);
  });
  it("with none, every stop moves as before, and stops pushed past midnight are pulled back in order", () => {
    const free = day.filter((s) => s !== train);
    expect(times(free, 30)).toEqual(["08:30 tea", "09:30 ghat", "15:30 fort", "19:30 hotel"]);
    expect(shiftPlan(free, 30, [], null)).toMatchObject({ hold: null, missed: null });
    expect(times([S("a", "22:30"), S("b", "23:00"), S("c", "23:30")], 90)).toEqual(["23:45 a", "23:50 b", "23:55 c"]);
  });
  it("never saves a stop at the train's time or past it, in the same order, and none earlier than planned", () => {
    expect(times(day, 180)).toEqual(["11:00 tea", "11:10 ghat", "11:15 train", "15:00 fort", "19:00 hotel"]);
    expect(times([S("a", "11:00"), S("b", "11:12"), train], 60)).toEqual(["11:07 a", "11:12 b", "11:15 train"]);
  });
  it("a train nobody ticked is behind the group once its time has come, and the rest of the day moves again", () => {
    expect(times(day, 30, at(11, 40))).toEqual(["11:15 train", "15:30 fort", "19:30 hotel"]);
    expect(shiftPlan(day, 30, [], null, at(11, 40)).hold).toBeNull();
  });
});

describe("by the clock: no time that has passed", () => {
  const near = (lat: number) => ({ coords: { lat, lng: 83 } });
  const last = [S("breakfast", "08:30", near(25.3)), S("train", "11:15", { place: "Train home", note: "Reach the station by 10:45 AM", ...near(25.33) })];

  it("a stop whose time has come is where the group is, and the train is nearly gone", () => {
    const plan = shiftPlan(last, 30, [], null, at(10, 50));
    expect([plan.at?.id, plan.kept.map((k) => `${clock(k.eta)} ${k.stop.id}`)]).toEqual(["breakfast", ["08:30 breakfast", "11:15 train"]]);
    expect(plan.missed).toMatchObject({ stop: { id: "train" }, before: null });
    expect(trainWords(plan, (s) => s.place)).toEqual({ bad: true, text: "You may miss Train home at 11:15\u00a0AM. Leave now." });
    // Skipping the stop they are at would not help, and there is no delay to choose
    expect([ruleSuggestions(last, 30, 3, at(10, 50)), planChoices(last, 0, at(10, 50))]).toEqual([[], []]);
    expect(shiftPlan(last, 30, [], null, at(9, 30)).missed).toBeNull();
  });
  it("without a train: lunch keeps its time, the next stop is no earlier than now and the way there", () => {
    const free = [S("lunch", "13:00", near(25.3)), S("sarnath", "15:30", near(25.4)), S("lassi", "19:30", near(25.3))];
    expect(times(free, 30, at(14, 40))).toEqual(["13:00 lunch", "16:00 sarnath", "20:00 lassi"]);
    const way = wayTo(free[0], free[1])!;
    expect(way).toBeGreaterThan(10);
    const late = shiftPlan(free, 15, [], null, at(15, 28));
    expect(late.raised).toBe(true);
    // Everything after it moves with it
    expect(late.kept.map((k) => k.eta)).toEqual([at(13), at(15, 28) + way, at(19, 30) + way - 2]);
    // What is offered starts at how late it really is
    const behind = Math.ceil((way - 2) / 5) * 5;
    const offered = planChoices(free, behind, at(15, 28));
    expect([offered[0], firstChoice(offered, behind)]).toEqual([behind, behind]);
  });
  it("one that starts late moves only into the future, with the way to it", () => {
    const bus = [S("hotel", "09:00", { ...near(25.3), done: true }), S("bus", "10:00", near(25.4)), S("darshan", "12:00")];
    expect(times(bus, 60, at(10, 20))[0]).toBe("11:00 bus");
    // 10:30 has not passed at 10:20, but nobody can be there by then
    expect(times(bus, 30, at(10, 20))).toEqual(["10:00 bus", "12:30 darshan"]);
  });
  it("sees that a new time went by while the sheet was open", () => {
    const plan = shiftPlan([S("bus", "10:00"), S("darshan", "12:00")], 30, [], null, at(9, 50));
    expect([timePassed(plan, at(10, 29)), timePassed(plan, at(10, 31))]).toEqual([false, true]);
  });
});

describe("the way to the station", () => {
  const lunch = S("lunch", "13:30", { coords: { lat: 25.31, lng: 83.004 } });
  const agra = S("agra", "14:30", { place: "Train to Agra", coords: { lat: 25.327, lng: 82.986 } });
  it("counts for a train as it does for a flight at the same place and time", () => {
    const flight = { ...agra, place: "IndiGo 6E-412", leg: { mode: "flight" as const, at: "from" as const } };
    expect(wayTo(lunch, agra)).toBeGreaterThan(0);
    expect(wayTo(lunch, agra)).toBe(wayTo(lunch, flight));
    expect([agra, flight].map((s) => !!shiftPlan([S("temple", "09:00"), lunch, s], 30, [], null).missed)).toEqual([true, true]);
  });
  it("is not known when the pin is where the train goes, or missing, and then nothing is said to fit", () => {
    expect(wayTo(lunch, { ...agra, coords: { lat: 27.18, lng: 78.01 } })).toBeNull();
    const plan = shiftPlan([S("lunch", "13:00"), S("agra", "14:30", { place: "Train to Agra" })], 15, [], null);
    expect([plan.missed, plan.unsure?.left]).toEqual([null, 15]);
    expect(trainWords(plan, (s) => s.place)).toEqual({ bad: false, text: "Train to Agra is at 2:30\u00a0PM. You have about 15\u00a0min to get there. Leave in good time." });
  });
});

describe("what a ticket says about the stop, on Home and on the Plan", () => {
  const temple = { time: "09:00", closesAt: "11:00" };
  const say = (h: number, m: number, canEdit = true) => ticketSays(temple, at(h, m) >= at(9), at(h, m), canEdit);
  it("asks once it has closed, and names the closing time in the last hour", () => {
    expect(say(8, 20)).toEqual({ over: false, closes: false, kick: "Next stop" });
    expect(say(9, 10)).toEqual({ over: false, closes: false, kick: "Planned for now" });
    expect(say(10, 5)).toEqual({ over: false, closes: true, kick: "Planned for now" });
    expect(say(11, 5)).toEqual({ over: true, closes: false, kick: "Done with this stop?" });
    // Someone who can't tick it off is not asked
    expect(say(11, 5, false).kick).toBe("Planned for now");
  });
  it("asks about an earlier stop that is still open", () => {
    expect(ticketSays({ time: "17:00" }, false, at(18), true, true)).toMatchObject({ over: true, kick: "Done with this stop?" });
  });
  it("asks three hours on where nothing closes", () => {
    expect([ticketSays({ time: "19:30" }, true, at(21), true).over, ticketSays({ time: "19:30" }, true, at(23, 30), true).over]).toEqual([false, true]);
  });
});

describe("when the train may be missed", () => {
  it("counts the time there and the way to it, and offers to skip the stop before", () => {
    // 45 minutes at the ghat: at 10:30 it is just in time, a minute more is not
    expect([90, 91].map((d) => !!shiftPlan(day, d, [], null).missed)).toEqual([false, true]);
    const [skip] = ruleSuggestions(day, 95, 3);
    expect(skip).toMatchObject({ id: "skip-ghat", kind: "skip", stopId: "ghat", why: "Wins back about 2 h 15 min before Train to Agra at 11:15 AM." });
    const helped = shiftPlan(day, 95, [skip], 3);
    expect([helped.missed, helped.skipped.map((s) => s.id), firstRisk(helped)]).toEqual([null, ["ghat"], null]);
    // The way to a stop with a pin counts as well: about 40 km
    const far = [S("ghat", "09:00", { stayMin: 45, coords: { lat: 25.3, lng: 83 } }), S("train", "11:15", { place: "Train home", coords: { lat: 25.6, lng: 83 } })];
    expect(shiftPlan(far, 60, [], null).missed).toMatchObject({ stop: { id: "train" }, before: { id: "ghat" } });
  });
  it("goes by the earlier time the stop's own words ask for", () => {
    const due = (note: string) => clock(dueAt({ ...train, note }));
    expect([due("Reach the station by 10:45 AM"), due("Be there 30 min early"), due("Report before 10.30"), due("Coach B2, seats 11 to 14"), due("Check out by 7 AM")]).toEqual(["10:45", "10:45", "10:30", "11:15", "11:15"]);
    const home = [S("breakfast", "08:30"), S("train", "11:15", { place: "Train home", note: "Reach the station by 10:45 AM" })];
    expect([75, 90].map((d) => !!shiftPlan(home, d, [], null).missed)).toEqual([false, true]);
  });
  it("skips one more when the last one is not enough", () => {
    expect(ruleSuggestions(day, 170, 3).map((x) => x.id)).toEqual(["skip-ghat", "skip-tea"]);
  });
  it("a day planned tight is the organiser's to judge until it runs late", () => {
    expect(shiftPlan([S("checkout", "10:45"), train], 0, [], null).missed).toBeNull();
  });
  it("names the closing time when it comes first, else the train, and always offers the skip", () => {
    const shut = [S("temple", "08:00", { closesAt: "09:30" }), S("ghat", "10:00"), train, S("museum", "15:00", { closesAt: "17:00" })];
    const plan = shiftPlan(shut, 60, [], 3);
    expect([firstRisk(plan), !!plan.missed]).toMatchObject([{ kind: "closing", check: { stop: { id: "temple" } } }, true]);
    expect(ruleSuggestions(shut, 60, 3).map((x) => x.id)).toEqual(["move-temple", "skip-ghat"]);
    // The museum comes after the train: its time is as planned, so nothing is said about it
    const later = shut.slice(1);
    expect(firstRisk(shiftPlan(later, 60, [], 3))).toMatchObject({ kind: "fixed", stop: { id: "train" } });
    expect(ruleSuggestions(later, 60, 3).map((x) => x.id)).toEqual(["skip-ghat"]);
  });
  it("the latest safe time leaves room for the train", () => {
    expect(latestSafeExit(day)).toMatchObject({ minutes: at(9, 30), fixed: true, bottleneck: { id: "train" } });
    expect(latestSafeExit([train, S("fort", "15:00", { closesAt: "16:00" })])).toBeNull();
  });
});

describe("the same on Manage", () => {
  it("lists the whole day and moves only what comes before the train", () => {
    const plan = latePlan(day, 30, at(8, 10))!;
    expect(plan.moved.map((x) => `${x.time} ${x.stop.id}`)).toEqual(["08:30 tea", "09:30 ghat"]);
    expect(plan.rows.map((x) => [x.stop.id, x.time, x.fixed])).toEqual([["tea", "08:30", false], ["ghat", "09:30", false], ["train", "11:15", true], ["fort", "15:00", false], ["hotel", "19:00", false]]);
    expect(latePlan(day, 120, at(8, 10))!.missed?.stop.id).toBe("train");
  });
  it("offers nothing when the train is next, and the afternoon once the group is on it", () => {
    expect([latePlan(day, 15, at(10, 30)), trainNext(day, at(10, 30))?.id]).toEqual([null, "train"]);
    expect(lateChoices([train, S("fort", "15:00")], 0, at(10, 30))).toEqual([]);
    expect(latePlan(day, 30, at(11, 40))!.moved.map((x) => `${x.time} ${x.stop.id}`)).toEqual(["15:30 fort", "19:30 hotel"]);
    expect(trainNext(day, at(11, 40))).toBeNull();
  });
  it("moves the meeting points before the train, never to its time, and leaves the later ones", () => {
    const P = (id: string, leavesAt: string) => ({ id, day: 2, name: id, coords: { lat: 1, lng: 1 }, by: "o", at: 1, leavesAt }) as MeetingPoint;
    expect(laterPoints([P("lobby", "08:45"), P("gate", "10:50"), P("fort", "16:30")], 2, 30, at(8), train)).toEqual({ lobby: "09:15", gate: "11:10" });
  });
});

describe("when nothing is in the way of a delay", () => {
  const say = (stops: Stop[], fixed = false) => fitWords(shiftPlan(stops, 30, [], null), fixed).text;
  it("says so only when there was something to check it against", () => {
    expect(say([S("tea", "08:00"), S("fort", "15:00", { closesAt: "18:00" })])).toBe("Everything still fits.");
    expect(say(day)).toBe("Everything still fits.");
    expect(say([S("tea", "08:00"), S("fort", "15:00")])).toBe("No closing times to check.");
    // The one closing time was behind the group already
    expect(say([S("tea", "08:00", { closesAt: "09:00", done: true }), S("fort", "15:00")])).toBe("No closing times to check.");
    expect(say([S("tea", "08:00")], true)).toBe("Everything still fits.");
  });
});
