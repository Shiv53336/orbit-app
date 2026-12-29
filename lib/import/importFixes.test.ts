import { describe, expect, it } from "vitest";
import { applyImport, bookingsOf, planImport, withDriveEnds, withoutImport, type PickedStop } from "./apply";
import { fitFacts, addFacts } from "./facts";
import { pageLines, type Item } from "./layout";
import { matchLines } from "./review";
import { readText } from "./read";
import { dayRoute } from "../geo";
import type { ImportDraft } from "./draft";

const REF = "2026-12-29";
const read = (...lines: string[]) => readText(lines.join("\n"), REF);
const brief = (d: ImportDraft) => d.days.map((x) => [x.day, ...x.stops.map((s) => `${s.noTime ? "-" : s.time} ${s.place}`)]);

describe("times (IMP-9, 9, 10, 19, 20, 41, 42)", () => {
  it("PM said once goes for both ends", () => {
    const d = read("Day 1", "2:00 - 4:00 PM Museum", "7 PM Dinner");
    expect(d.days[0].stops[0]).toMatchObject({ time: "14:00", until: "16:00", place: "Museum" });
    expect(brief(read("Day 1", "1 - 3 PM Lunch at port", "9-11 am Colosseum tour", "9am-11am Walk"))).toEqual([[1, "09:00 Colosseum tour", "09:00 Walk", "13:00 Lunch at port"]]);
  });
  it("after the place, on a line of its own, and in words", () => {
    expect(brief(read("Day 1", "Louvre 9 am", "Lunch at 1 pm", "Eiffel Tower, 6:30 PM"))).toEqual([[1, "09:00 Louvre", "13:00 Lunch", "18:30 Eiffel Tower"]]);
    expect(brief(read("Day 1", "9:00 AM", "Louvre", "1:00 PM", "Lunch at Marly", "4:00 PM", "Seine cruise"))).toEqual([[1, "09:00 Louvre", "13:00 Lunch at Marly", "16:00 Seine cruise"]]);
    expect(brief(read("Day 1", "From 9 am Louvre", "10 o'clock Orsay", "2 pm Lunch at Marly"))).toEqual([[1, "09:00 Louvre", "10:00 Orsay", "14:00 Lunch at Marly"]]);
  });
  it("a closing time is not a stop's time", () => {
    expect(brief(read("Day 1", "9 am Fort", "Gates close at 5 pm", "Leave the car by 2 pm"))).toEqual([[1, "09:00 Fort"]]);
  });
  it("prices and distances are no times", () => {
    const d = read("Day 1", "9 am Louvre", "12.50 euro each", "4.50 km walk to the hotel");
    expect(brief(d)).toEqual([[1, "09:00 Louvre"]]);
    expect(d.days[0].stops[0].note).toBe("12.50 euro each • 4.50 km walk to the hotel");
  });
  it("10h Louvre", () => {
    expect(brief(read("Jour 1", "10h Musée d'Orsay", "15h Louvre", "19h Dîner", "Jour 2", "9h Versailles", "14h30 Train"))).toEqual([[1, "10:00 Musée d'Orsay", "15:00 Louvre", "19:00 Dîner"], [2, "09:00 Versailles", "14:30 Train"]]);
  });
});

describe("days (IMP-8, 11 to 14, 16, 17, 21, 33, 45, 63 to 65)", () => {
  it("messages copied from WhatsApp", () => {
    expect(brief(read("[18/12/26, 7:16:10 PM] Jo: Day 1", "[18/12/26, 7:16:20 PM] Jo: 10 am Amber Fort", "18/12/2026, 19:17 - Jo added Mei", "18/12/2026, 19:18 - Mei: 1 pm Lunch"))).toEqual([[1, "10:00 Amber Fort", "13:00 Lunch"]]);
  });
  it("a paragraph for a day is kept whole", () => {
    const long = "Arrive in Jaipur and check in. " + "In the afternoon walk through the old bazaars with a local guide who knows the best block printers, then drive up to the fort for the view over the lake. ".repeat(2);
    const d = read(`Day 1: ${long}`, `Day 2: ${long}`, "Day 3: Fly home");
    expect(d.days.map((x) => x.day)).toEqual([1, 2, 3]);
    expect(JSON.stringify(d.days[0])).toContain("block printers");
  });
  it("weekday names, ranges, and the first of several dates", () => {
    expect(brief(read("Monday", "9 am Louvre", "Tuesday", "10 am Orsay", "Wednesday", "11 am Versailles"))).toEqual([[1, "09:00 Louvre"], [2, "10:00 Orsay"], [3, "11:00 Versailles"]]);
    expect(read("14 to 16 June 2027", "Day 1", "9 am Colosseum", "Day 2", "10 am Vatican").days[0].date).toBe("2027-06-14");
    const d = read("Day 1: Paris", "9 am Louvre", "Day 4 & 5 Florence", "10 am Uffizi", "Days 6 and 7: Venice", "9 am Boat");
    expect(d.days.map((x) => [x.day, x.title])).toEqual([[1, "Paris"], [4, "Florence"], [6, "Venice"]]);
  });
  it("around New Year the plan is this winter's", () => {
    const d = read("30 Dec", "9 am Louvre", "31 Dec", "10 am Orsay", "1 Jan", "11 am Versailles");
    expect(d.days.map((x) => [x.day, x.date])).toEqual([[1, "2026-12-30"], [2, "2026-12-31"], [3, "2027-01-01"]]);
    expect(readText("30 Dec\n9 am Louvre", "2027-01-05").days[0].date).toBe("2026-12-30");
  });
  it("every place of a day without times, and every stall of a long one", () => {
    expect(read("Day 1: Rome", ...Array.from({ length: 12 }, (_, i) => `Sight ${String.fromCharCode(65 + i)}`)).days[0].stops).toHaveLength(12);
    expect(read("Day 1", ...Array.from({ length: 30 }, (_, i) => `9:${10 + i} am Stall ${i + 1}`)).days[0].stops).toHaveLength(30);
  });
  it("the app's own example", () => {
    const d = read("Tue 29 Dec", "9 am Old Fort", "Market in the evening");
    expect(brief(d)).toEqual([[1, "09:00 Old Fort", "18:00 Market"]]);
    expect(d.days[0].stops[1]).toMatchObject({ estimated: true, said: "in the evening" });
  });
  it("Giorno, Day One, 第1天, 1日目", () => {
    expect(brief(read("Giorno 1: Roma", "9:00 Colosseo", "Giorno 2: Firenze", "10:00 Uffizi"))).toEqual([[1, "09:00 Colosseo"], [2, "10:00 Uffizi"]]);
    expect(read("Day One", "9 am Louvre", "Day Two", "10 am Orsay").days.map((x) => x.day)).toEqual([1, 2]);
    expect(read("第1天 北京", "9:00 故宫", "第2天 上海", "10:00 外滩").days.map((x) => x.day)).toEqual([1, 2]);
    expect(read("1日目 京都", "9:00 金閣寺", "2日目 大阪", "10:00 大阪城").days.map((x) => x.day)).toEqual([1, 2]);
  });
  it("the stay under its heading, a long hotel name, a greeting", () => {
    expect(read("Day 1", "9 am Darshan", "Night stay", "Mahanandi").days[0]).toMatchObject({ stay: "Mahanandi", stops: [{ note: "" }] });
    expect(read("Day 1", "9 am Darshan", "Hotel: AP Tourism's Haritha Hotel (near the bus stand; parking and meals available)").days[0]).toMatchObject({ stay: "AP Tourism's Haritha Hotel", stayNote: "Near the bus stand; parking and meals available" });
    expect(read("Hi all, here is the final plan for our trip", "Day 1", "9 am Louvre").title).toBe("");
  });
});

describe("what a line is about (IMP-29, 43, 44, 46, 49)", () => {
  it("links and phone numbers belong to the stop above", () => {
    const d = read("Day 1", "Louvre", "https://maps.app.goo.gl/x1Y2z3", "Orsay", "https://maps.app.goo.gl/a9B8c7");
    expect(d.days[0].stops.map((s) => [s.place, s.note])).toEqual([["Louvre", "https://maps.app.goo.gl/x1Y2z3"], ["Orsay", "https://maps.app.goo.gl/a9B8c7"]]);
    const p = read("Day 1", "9 am Louvre", "Payment 200 euro due at the hotel", "Phone: +33 1 40 20 50 50", "2 pm Lunch");
    expect(p.days[0].stops[0].note).toBe("Phone: +33 1 40 20 50 50");
    expect(p.unused).toEqual(["Payment 200 euro due at the hotel"]);
  });
  it("a hotel is no train", () => {
    expect(read("Day 1", "9 am Check-in Holiday Inn Express", "10 am Emirates Stadium tour", "1 pm Volvo Museum", "5 pm Vande Bharat Express to Agra").days[0].stops.map((s) => s.mode)).toEqual(["stop", "stop", "stop", "train"]);
  });
  it("short Chinese names are found in the text", () => {
    expect(matchLines(["Day 1", "9:00 故宫", "14:00 天坛"], [{ key: "a", time: "09:00", place: "故宫" }, { key: "b", time: "14:00", place: "天坛" }])).toEqual([null, "a", "b"]);
  });
});

const TABLED = [
  "Hill Temples by Car",
  "Day 1",
  "4 March 2027, Thursday",
  "Aravi → Belur Hills → Corva",
  "Distance\tDriving (excluding stops)\tNight stay",
  "180 km\t4 h 20 min\tCorva",
  "Driving legs",
  "From\tTo\tkm\tDriving",
  "Aravi\tBelur Hills\t120\t2 h 50 min",
  "Belur Hills\tCorva\t60\t1 h 30 min",
  "Detailed schedule",
  "5:00 AM\tLeave Aravi",
  "7:00 AM\tForest checkpost — the road opens at 6 AM; keep to 30 km/h. Have tea before this",
  "9:30 AM – 12:00 PM\tBelur Swamy darshan; 1–2 hours on weekends",
  "1:00 PM\tLeave for Corva",
  "Evening\tCorva — check-in",
  "Temple information",
  "Temple\tHours\tTickets and notes",
  "Belur Swamy\t4:30 AM – 3:30 PM; 6 PM – 9 PM\tQuick line ₹150",
  "Night stay",
  "Hill View Lodge near the bus stand; book ahead.",
  "If you leave late",
  "Leaving by 7 is fine.",
  "Remember",
  "The forest road is closed from 9 PM to 6 AM.",
  "",
  "Book in advance",
  "Corva room — first of all.",
  "Belur quick line ticket.",
  "Carry with you",
  "Original IDs.",
];

describe("a plan with tables (IMP-5 to 6, 15, 26, 34 to 40, 62)", () => {
  const d = read(...TABLED);
  const [day] = d.days;
  it("is its days and its schedule, not its headings", () => {
    expect(d.title).toBe("Hill Temples by Car");
    expect(brief(d)).toEqual([[1, "05:00 Leave Aravi", "07:00 Forest checkpost", "09:30 Belur Swamy darshan", "13:00 Leave for Corva", "18:00 Corva — check-in"]]);
    expect(day).toMatchObject({ date: "2027-03-04", title: "Aravi → Belur Hills → Corva", stay: "Corva" });
  });
  it("keeps the km, hours, prices, warnings and lists", () => {
    expect(day.stops[0]).toMatchObject({ mode: "car", drive: { km: 120, minutes: 170, to: "Belur Hills", over: 2 } });
    expect(day.stops[3].drive).toMatchObject({ km: 60, minutes: 90, over: 1 });
    expect(day.stops[1].note).toBe("The road opens at 6 AM; keep to 30 km/h. Have tea before this");
    expect(day.stops[2]).toMatchObject({ until: "12:00", closesAt: "15:30" });
    expect(day.stops[2].note).toContain("Quick line ₹150");
    expect(day.stops[4]).toMatchObject({ estimated: true, said: "Evening" });
    expect(day).toMatchObject({ stayNote: "Hill View Lodge near the bus stand; book ahead.", late: "Leaving by 7 is fine.", notes: ["The forest road is closed from 9 PM to 6 AM."] });
    expect(d.bookings).toEqual(["Corva room — first of all.", "Belur quick line ticket."]);
    expect(d.carry).toEqual(["Original IDs."]);
  });
  it("tables whose cells ran together", () => {
    const f = read("Day 1", "Distance Driving Night stay", "325 km 8 h 45 min Mahanandi", "From To km Driving", "Hyderabad Srisailam 210 4 h 50 min", "Srisailam Mahanandi 115 3 h 50 min", "4:00 AM Leave Hyderabad", "9:15 AM Srisailam");
    expect(brief(f)).toEqual([[1, "04:00 Leave Hyderabad", "09:15 Srisailam"]]);
    expect(f.days[0].stay).toBe("Mahanandi");
    expect(f.days[0].stops[0].drive).toMatchObject({ km: 210, over: 1 });
  });
  it("goes into the trip, counts the km once, and comes out again", () => {
    const trip = { startDate: "2027-03-04", name: "A", days: [{ title: "", stops: [] }] };
    const list = day.stops.map((s, i) => ({ ...s, key: String(i) }));
    const ends = withDriveEnds(list, list);
    const picked: PickedStop[] = list.map((s, i) => ({ ...s, day: 1, coords: null, planDrive: ends[i] }));
    const r = applyImport(trip, d, planImport(trip, d), picked);
    const [out] = r.days;
    expect(dayRoute(out.stops)).toMatchObject({ km: 180, minutes: 260, estimated: false });
    expect(out.stops[2]).toMatchObject({ stayMin: 150, closesAt: "15:30" });
    expect(out.stops[4].chips).toEqual([{ text: "⏱️ Evening", tone: "amber" }]);
    expect(out).toMatchObject({ late: "Leaving by 7 is fine.", stayNote: expect.stringContaining("Hill View") });
    const after = { name: "Hill Temples by Car", days: r.days, startDate: r.startDate };
    expect(withoutImport(after, trip, after)).toEqual(trip);
    // A drive whose far end is left out says nothing
    expect(withDriveEnds(list, list.filter((_, i) => i !== 2))[0]).toBeUndefined();
    expect(bookingsOf(d.bookings!, { tripId: "t", by: "u", at: 1 }).map((b) => [b.title, b.tag, b.category])).toEqual([["Corva room — first of all", "Urgent", "Hotels & Stays"], ["Belur quick line ticket", "Book Early", "Tickets & Darshan"]]);
  });
  it("what the AI left out is put on its stops", () => {
    const ai: ImportDraft = { title: "Hill", days: [{ day: 1, date: "2027-03-04", title: "Aravi to Corva", stay: "Corva", stops: day.stops.map((s) => ({ time: s.time, estimated: s.estimated, place: s.place, note: s.time === "07:00" ? "Have tea before this" : "", mode: s.mode, mapQuery: `${s.place}, India` })) }] };
    const out = addFacts(fitFacts(ai), d);
    expect(out.days[0].stops[0].drive).toMatchObject({ km: 120, over: 2 });
    expect(out.days[0].stops[1].note).toContain("30 km/h");
    expect(out.days[0].stops[2]).toMatchObject({ until: "12:00", closesAt: "15:30", mapQuery: "Belur Swamy darshan, India" });
    expect(out.days[0].notes).toEqual(day.notes);
    expect(out.bookings).toEqual(d.bookings);
  });
});

describe("a table of leaving times (IMP-3)", () => {
  const d = read("Day 1 (4 March 2027)", "7:00 AM Leave Aravi", "9:00 AM Belur darshan", "Day 2 (5 March 2027)", "9:00 AM Lake", "What if we leave late?", "Day 1 (4 March)", "Leaving early does not help.", "Aravi departure times", "Reach", "Leave at\tTemple\tEvening\tEffect", "Belur", "7:00 AM\t~9:00\tBefore the crowd;\tFree\tNone", "(planned)\t\tdone by 11", "After 9 AM\tAfter 11 AM\t–\tNot today\tStay at Belur");
  it("keeps every column under its own name, a line for each time", () => {
    expect(d.days[0].late?.split("\n")).toEqual(["Leaving early does not help.", "Leaving at 7:00 AM (planned). Reach Belur: ~9:00. Temple: Before the crowd; done by 11. Evening: Free. None.", "Leaving after 9 AM. Reach Belur: After 11 AM. Evening: Not today. Stay at Belur."]);
    expect(d.unused ?? []).toEqual([]);
  });
});

describe("an old plan (IMP-4)", () => {
  const old = read("Day 1 (5 Jan 2024)", "9 am Louvre", "Day 2 (6 Jan 2024)", "10 am Orsay");
  it("moves nothing into the past by itself", () => {
    const trip = { startDate: "2027-01-05", days: [{ title: "", stops: [] }] };
    expect(planImport(trip, old, false, REF)).toMatchObject({ past: true, canMoveStart: true, startDate: "2027-01-05", targets: [1, 2] });
    expect(planImport(trip, old, true, REF).startDate).toBe("2024-01-05");
  });
});

describe("a page's layout (IMP-47)", () => {
  const at = (x: number, y: number, str: string): Item => ({ str, x, y, h: 10, w: str.length * 5 });
  it("reads two boxes one after the other", () => {
    const left = ["Night stay", "Hill View Lodge near the bus stand has", "parking and meals for the whole group.", "Book ahead, as it is a Saturday and the", "long weekend fills every room in town."];
    const right = ["If you leave late", "Leaving as late as six does not change the", "plan. If you leave at seven, see the temple", "early tomorrow morning before the queue.", "After nine, stay the night by the river."];
    const items = left.flatMap((l, i) => [at(40, 700 - i * 14 - (i ? 6 : 0), l), at(320, 700 - i * 14 - (i ? 6 : 0), right[i])]);
    expect(pageLines(items)).toEqual(["Night stay", "Hill View Lodge near the bus stand has parking and meals for the whole group.", "Book ahead, as it is a Saturday and the long weekend fills every room in town.", "If you leave late", "Leaving as late as six does not change the plan. If you leave at seven, see the temple early tomorrow morning before the queue.", "After nine, stay the night by the river."]);
  });
});
