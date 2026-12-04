import { describe, expect, it } from "vitest";
import { applyPin, castVote, closesLabel, leaders, nudgeText, parseTimeText, pinPlan, pollState, tally, undoPin, voterIds } from "./polls";
import type { Day, Member, Poll } from "./types";

const members: Member[] = ["shiv", "aarav", "rohan", "priya"].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), color: "indigo", userId: null, role: "member" }));

const days: Day[] = [
  {
    title: "Day 1",
    stay: "Mahanandi",
    stops: [
      { id: "hyd", time: "04:00", place: "Depart Hyderabad", note: "" },
      { id: "man", time: "06:45", place: "Mannanur Checkpost", note: "" },
    ],
  },
  { title: "Day 2", stay: "Tirupati", stops: [{ id: "tir", time: "17:00", place: "Tirupati Check-in", note: "" }] },
];

function poll(p: Partial<Poll> = {}): Poll {
  return {
    id: "p1",
    tripId: "t",
    question: "Where?",
    category: "Stay",
    stopId: "tir",
    day: 2,
    multi: false,
    options: [
      { id: "a", text: "Marasa Sarovar", note: "₹3,800/room" },
      { id: "b", text: "Fortune Grand Ridge" },
      { id: "c", text: "TTD Cottages" },
    ],
    votes: {},
    closesAt: null,
    decision: null,
    createdAt: 0,
    createdBy: "u_shiv",
    ...p,
  };
}

describe("voting", () => {
  it("single choice: tap moves your vote, tap again clears it", () => {
    let p = poll();
    p = { ...p, votes: castVote(p, "shiv", "a") };
    expect(p.votes).toEqual({ shiv: ["a"] });
    p = { ...p, votes: castVote(p, "shiv", "b") };
    expect(p.votes).toEqual({ shiv: ["b"] });
    p = { ...p, votes: castVote(p, "shiv", "b") };
    expect(p.votes).toEqual({});
  });

  it("multi choice toggles each option", () => {
    let p = poll({ multi: true });
    p = { ...p, votes: castVote(p, "shiv", "a") };
    p = { ...p, votes: castVote(p, "shiv", "c") };
    expect(p.votes.shiv).toEqual(["a", "c"]);
    p = { ...p, votes: castVote(p, "shiv", "a") };
    expect(p.votes.shiv).toEqual(["c"]);
  });

  it("tallies against all votes (single) or all voters (multi)", () => {
    const single = poll({ votes: { shiv: ["a"], aarav: ["a"], rohan: ["b"], priya: ["a"] } });
    expect(tally(single).map((t) => t.pct)).toEqual([75, 25, 0]);
    const multi = poll({ multi: true, votes: { shiv: ["a", "b"], rohan: ["a"] } });
    expect(tally(multi).map((t) => t.pct)).toEqual([100, 50, 0]);
  });

  it("ignores ex-members and deleted options", () => {
    const p = poll({ votes: { shiv: ["a"], ghost: ["a"], rohan: ["gone"] } });
    expect(voterIds(p, members)).toEqual(["shiv"]);
    expect(tally(p, members)[0].count).toBe(1);
  });

  it("finds the leader, all leaders on a tie, none with no votes", () => {
    expect(leaders(poll({ votes: { shiv: ["b"], aarav: ["b"], rohan: ["a"] } }))).toEqual(["b"]);
    expect(leaders(poll({ votes: { shiv: ["a"], aarav: ["b"] } }))).toEqual(["a", "b"]);
    expect(leaders(poll())).toEqual([]);
  });
});

describe("deadline", () => {
  const now = 1_000_000_000_000;
  it("closes voting at the deadline; a decision wins", () => {
    expect(pollState(poll({ closesAt: now + 1 }), now)).toBe("open");
    expect(pollState(poll({ closesAt: now }), now)).toBe("closed");
    expect(pollState(poll({ closesAt: now - 1, decision: { optionId: "a", at: now, by: "u", pin: null } }), now)).toBe("decided");
  });
  it("labels the time left", () => {
    expect(closesLabel(poll({ closesAt: now + 25 * 60_000 }), now)).toBe("Closes in 25m");
    expect(closesLabel(poll({ closesAt: now + 2 * 3_600_000 }), now)).toBe("Closes in 2h");
    expect(closesLabel(poll({ closesAt: now - 5 }), now)).toBe("Voting closed");
    expect(closesLabel(poll(), now)).toBeNull();
  });
});

describe("reading times from options", () => {
  it.each([
    ["4:00 AM — Beat city traffic", "04:00"],
    ["5:30 am extra sleep", "05:30"],
    ["Leave at 5 pm", "17:00"],
    ["12 AM", "00:00"],
    ["12:15 PM lunch", "12:15"],
    ["16:30 sharp", "16:30"],
    ["Option 2 — 6.45 a.m.", "06:45"],
  ])("%s → %s", (text, want) => expect(parseTimeText(text)).toBe(want));

  it.each(["Covered parking for 2 cars", "₹4,200/room", "Day 3 plan", "25:00"])("no time in %s", (text) => expect(parseTimeText(text)).toBeNull());
});

describe("Lock Decision → schedule", () => {
  it("Stay sets the day's stay, and Reopen restores it", () => {
    const plan = pinPlan({ days }, poll(), "a")!;
    expect(plan).toEqual({ kind: "stay", day: 2, from: "Tirupati", to: "Marasa Sarovar" });
    const { days: after, pin } = applyPin(days, plan);
    expect(after[1].stay).toBe("Marasa Sarovar");
    expect(undoPin(after, pin)![1].stay).toBe("Tirupati");
  });

  it("Timing moves the linked stop to the time in the option", () => {
    const p = poll({ category: "Timing", stopId: "hyd", day: 1, options: [{ id: "a", text: "5:30 AM — extra sleep" }] });
    const plan = pinPlan({ days }, p, "a")!;
    expect(plan).toMatchObject({ kind: "time", stopId: "hyd", from: "04:00", to: "05:30" });
    const { days: after, pin } = applyPin(days, plan);
    expect(after[0].stops.find((s) => s.id === "hyd")!.time).toBe("05:30");
    expect(undoPin(after, pin)![0].stops.find((s) => s.id === "hyd")!.time).toBe("04:00");
  });

  it("Timing without a time in the option (or no linked stop) changes nothing", () => {
    expect(pinPlan({ days }, poll({ category: "Timing", stopId: "hyd", day: 1, options: [{ id: "a", text: "Early-ish" }] }), "a")).toBeNull();
    expect(pinPlan({ days }, poll({ category: "Timing", stopId: null, day: 1, options: [{ id: "a", text: "5 AM" }] }), "a")).toBeNull();
  });

  it("Food adds a stop an hour after the linked one (time can be changed), Reopen removes it", () => {
    const p = poll({ category: "Food", stopId: "man", day: 1, options: [{ id: "a", text: "Highway Thali", note: "30 min halt" }] });
    const plan = pinPlan({ days }, p, "a")!;
    expect(plan).toEqual({ kind: "stop", day: 1, place: "Highway Thali", note: "30 min halt", time: "07:45" });
    const { days: after, pin } = applyPin(days, plan, "07:15");
    const added = after[0].stops.find((s) => s.place === "Highway Thali")!;
    expect(added.time).toBe("07:15");
    expect(after[0].stops.map((s) => s.id).indexOf(added.id)).toBe(2);
    expect(undoPin(after, pin)![0].stops).toHaveLength(2);
  });

  it("no day, or Other, pins nothing", () => {
    expect(pinPlan({ days }, poll({ day: null, stopId: null }), "a")).toBeNull();
    expect(pinPlan({ days }, poll({ category: "Other" }), "a")).toBeNull();
  });

  it("Reopen leaves the schedule alone if someone changed it since", () => {
    const { days: after, pin } = applyPin(days, pinPlan({ days }, poll(), "a")!);
    const edited = after.map((d, i) => (i === 1 ? { ...d, stay: "Hotel Bliss" } : d));
    expect(undoPin(edited, pin)).toBeNull();
  });
});

describe("WhatsApp nudge", () => {
  it("lists options with votes and who hasn't voted", () => {
    const p = poll({ votes: { shiv: ["a"], aarav: ["a"] } });
    const text = nudgeText({ name: "South India Circuit", members }, p, "Day 2 • Tirupati Check-in", null);
    expect(text).toContain("1. Marasa Sarovar (₹3,800/room) — 2 votes");
    expect(text).toContain("2. Fortune Grand Ridge — 0 votes");
    expect(text).toContain("⏳ Waiting on: *Rohan, Priya*");
    expect(text).toContain("📍 Day 2 • Tirupati Check-in");
  });
});
