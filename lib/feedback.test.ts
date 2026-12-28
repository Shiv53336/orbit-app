import { describe, expect, it } from "vitest";
import { FEEDBACK_QUESTIONS, feedbackOpen, feedbackSummary } from "./agency";
import { answersOf, askText, bestReview, callNames, feedbackCsv, hasLow, lastAnswerDay, leadersOf, lowOn, mayWeText, publicName, replyText, reviewText, spread } from "./feedback";
import { replied } from "./feedbackReplies";
import type { Member, Trip, TripFeedback } from "./types";

const m = (id: string, name: string, userId: string | null): Member => ({ id, name, color: "indigo", userId, role: "member" });
const f = (overall: number, stay = 5, food = 5, leader = 5, text = "", at = 1): TripFeedback => ({ overall, stay, food, leader, text, at });
const trip = (over: Partial<Trip> = {}) =>
  ({
    name: "Konkan coast",
    startDate: "2026-12-18",
    days: [1, 2, 3, 4].map(() => ({ title: "", stops: [] })),
    ownerId: "agent",
    agency: { ownerId: "agent", name: "Shree Yatra Travels", phone: "+91 98220 00000", leaders: ["u9"] },
    members: [m("m0", "Agency", "agent"), m("m1", "Rekha Bhosale", "u1"), m("m2", "Vandana Shah", "u2"), m("m3", "Asha Kulkarni", "u3"), m("m4", "Asha Rao", "u4"), m("m5", "Meera Joshi", null), m("m9", "Mahesh Gokhale", "u9")],
    ...over,
  }) as Trip;

describe("who answered", () => {
  const t = trip({ feedback: { m1: f(5, 5, 4, 5, "The sunset boat!", 30), m2: f(3, 4, 2, 0, "The bus was late.", 20), m9: f(5, 5, 5, 5, "I led this", 99), m3: f(0) } });

  it("lists the clients who did, newest first, and who can still be asked", () => {
    const a = answersOf(t);
    expect(a.list.map((x) => x.member.id)).toEqual(["m1", "m2"]);
    expect(a.waiting.map((x) => x.id)).toEqual(["m3", "m4"]);
    // No account: the form is in the app, so asking them would lead nowhere
    expect(a.noApp.map((x) => x.id)).toEqual(["m5"]);
  });

  it("counts the same people as the summary on the Manage tab", () => {
    const a = answersOf(t);
    const s = feedbackSummary(t);
    expect(a.list).toHaveLength(s.answered);
    expect(a.list.length + a.waiting.length).toBe(s.total);
  });

  it("uses first names, with a letter where two people share one, and the whole name where that is not enough", () => {
    const names = (...all: string[]) => [...callNames(all.map((n, i) => m(`x${i}`, n, null))).values()];
    expect(names("Asha Kulkarni", "Asha Rao", "Dr. Ravi Shah")).toEqual(["Asha K.", "Asha R.", "Ravi"]);
    expect(names("Asha Kulkarni", "Asha  Kale", "Asha Rao", "Asha")).toEqual(["Asha Kulkarni", "Asha Kale", "Asha R.", "Asha"]);
  });

  it("tells two people apart even when only one of them answered", () => {
    expect(answersOf(trip({ feedback: { m3: f(2) } })).list[0].who).toBe("Asha K.");
  });

  it("knows the tour leaders who are in the app", () => {
    expect(leadersOf(t).map((x) => x.name)).toEqual(["Mahesh Gokhale"]);
    expect(leadersOf(trip({ agency: null }))).toEqual([]);
  });
});

describe("the last day to answer", () => {
  it("is the last day the form is open", () => {
    const last = lastAnswerDay(trip());
    expect(last).toBe("2027-01-04");
    expect(feedbackOpen(trip(), new Date(`${last}T20:00:00`))).toBe(true);
    expect(feedbackOpen(trip(), new Date("2027-01-05T08:00:00"))).toBe(false);
  });
});

describe("one question", () => {
  const { list } = answersOf(trip({ feedback: { m1: f(5, 5, 4), m2: f(3, 5, 2, 0), m3: f(4, 0, 4, 5) } }));

  it("shows how the stars fell, without the people who left it empty", () => {
    expect(spread(list, "food").map((s) => s.count)).toEqual([0, 2, 0, 1, 0]);
    expect(spread(list, "stay").map((s) => s.count)).toEqual([2, 0, 0, 0, 0]);
  });

  it("finds who gave three or fewer; an empty answer is not a low one", () => {
    expect(lowOn(list, "food").map((a) => a.member.id)).toEqual(["m2"]);
    expect(lowOn(list, "leader")).toEqual([]);
    expect(hasLow(f(5, 5, 5, 0))).toBe(false);
    expect(hasLow(f(5, 5, 3, 5))).toBe(true);
  });
});

describe("words that leave the app", () => {
  it("picks the best ones, and none from someone who was let down", () => {
    const { list } = answersOf(trip({ feedback: { m1: f(4, 5, 5, 5, "Good", 50), m2: f(5, 5, 2, 5, "Food was cold", 60), m3: f(5, 5, 5, 5, "Loved it", 10), m4: f(5, 5, 5, 5, " ", 90) } }));
    expect(bestReview(list)?.member.id).toBe("m3");
    expect(bestReview(list.filter((a) => a.member.id === "m2"))).toBeNull();
    expect(bestReview([])).toBeNull();
  });

  it("are not a complaint that came with five stars: the other ratings break the tie", () => {
    const { list } = answersOf(trip({ feedback: { m1: f(5, 5, 4, 5, "Rohini knew every story.", 10), m2: f(5, 4, 4, 5, "Food could be hotter.", 90) } }));
    expect(bestReview(list)?.member.id).toBe("m1");
  });

  it("carry a first name, never a last name", () => {
    expect(publicName("Rekha Bhosale")).toBe("Rekha");
    expect(publicName("Mrs. Rekha  Bhosale")).toBe("Rekha");
    expect(publicName("Rekha")).toBe("Rekha");
    expect(publicName("Muhammad Faiz bin Ahmad")).toBe("Muhammad Faiz");
    // Nothing safe to cut here: no name at all
    for (const n of ["S. Kumar", "Dr. Whitfield", ""]) expect(publicName(n)).toBe("A traveller");
    const a = { member: m("m1", "Rekha Bhosale", "u1"), f: f(5, 5, 4, 5, " The sunset boat! ") };
    expect(reviewText(trip(), a)).toBe("“The sunset boat!”\nRekha, Konkan coast, 5 of 5 stars\nShree Yatra Travels");
    expect(mayWeText(trip(), a)).toContain("with your first name only?");
  });

  it("ask, and answer, in the agency's name", () => {
    expect(askText(trip(), "Asha Rao")).toMatch(/^Hi Asha, how was Konkan coast\? .*“Rate the trip”/);
    expect(askText(trip())).toMatch(/^How was Konkan coast\?/);
    const say = (x: TripFeedback) => replyText(trip(), { member: m("m2", "Vandana Shah", "u2"), f: x });
    expect(say(f(3))).toContain("We are sorry");
    expect(say(f(5))).not.toContain("sorry");
    expect(say(f(5))).toMatch(/Shree Yatra Travels, \+91 98220 00000$/);
  });
});

describe("someone who was written back to", () => {
  it("counts again as unanswered once they change their answer", () => {
    expect(replied({ m1: 50 }, "m1", { at: 40 })).toBe(true);
    expect(replied({ m1: 50 }, "m1", { at: 60 })).toBe(false);
    expect(replied({}, "m1", { at: 40 })).toBe(false);
  });
});

describe("all the answers as a file", () => {
  it("has one line for each person, and nothing a spreadsheet would run", () => {
    const csv = feedbackCsv(trip({ feedback: { m1: f(5, 5, 4, 0, '=1+1, "nice"', Date.parse("2026-12-24T10:00:00")) } }));
    const lines = csv.replace("\uFEFF", "").trim().split("\r\n");
    expect(lines[0]).toBe(["Traveller", ...FEEDBACK_QUESTIONS.map((q) => q.label), "In their words", "Date"].join(","));
    expect(lines[1]).toBe(`Rekha Bhosale,5,5,4,,"'=1+1, ""nice""",2026-12-24`);
    expect(lines).toHaveLength(2);
  });
});
