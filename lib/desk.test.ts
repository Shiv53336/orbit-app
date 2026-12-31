import { describe, expect, it } from "vitest";
import { departureRows, deskShortcut, filterRows, joinedText, nextRowIndex, paidText, sectionOf, shellLayout, shortRange, type DeparturePay, type ShellFacts } from "./desk";
import { formatMoney } from "./money";
import { doToday } from "./people";
import type { Member, Trip } from "./types";

const m = (id: string, name: string, userId: string | null = null, role: Member["role"] = "member"): Member => ({ id, name, color: "indigo", userId, role });
const AGENCY = { ownerId: "agent", name: "Sample Savanna Safaris" };
const days = (n: number) => Array.from({ length: n }, () => ({ title: "", stops: [] }));
const trip = (x: Partial<Trip> = {}): Trip =>
  ({
    id: "t1",
    name: "Serengeti and Ngorongoro",
    startDate: "2027-02-03",
    days: days(7),
    ownerId: "agent",
    agency: AGENCY,
    members: [m("m0", "Office", "agent", "owner"), m("m1", "Megan Harris", "u1"), m("m2", "Daniel Harris"), m("m3", "Joseph Mollel", "u3")],
    ...x,
  }) as unknown as Trip;

const NOW = new Date(2027, 0, 25, 10);

describe("which layout the shell uses", () => {
  const base: ShellFacts = { wide: true, deskWide: true, inApp: true, route: "hub", agencyHome: true, agencyTrip: null };
  it("keeps the phone app below 768 px, whatever else is true", () => {
    expect(shellLayout({ ...base, wide: false, deskWide: false })).toBe("column");
    expect(shellLayout({ ...base, wide: false, deskWide: false, route: "trip", agencyTrip: true })).toBe("column");
  });
  it("puts sign-in, the welcome screens and invites in the centred column", () => {
    expect(shellLayout({ ...base, inApp: false })).toBe("column");
    expect(shellLayout({ ...base, inApp: false, route: "trip" })).toBe("column");
    expect(shellLayout({ ...base, route: "join" })).toBe("column");
  });
  it("gives an agency the desk from 1024 px, and the picked trip beside it", () => {
    expect(shellLayout(base)).toBe("desk");
    expect(shellLayout({ ...base, route: "trip", agencyTrip: true })).toBe("desk-trip");
    // Still loading: taken to be the agency's, so the layout doesn't flash
    expect(shellLayout({ ...base, route: "trip", agencyTrip: null })).toBe("desk-trip");
  });
  it("shows someone else's trip, and every trip on a narrower window, in the trip frame", () => {
    expect(shellLayout({ ...base, route: "trip", agencyTrip: false })).toBe("trip");
    expect(shellLayout({ ...base, deskWide: false, route: "trip", agencyTrip: true })).toBe("trip");
    expect(shellLayout({ ...base, agencyHome: false, route: "trip", agencyTrip: true })).toBe("trip");
  });
  it("keeps the agency's home a column between 768 and 1024 px, and a person's own home at any width", () => {
    expect(shellLayout({ ...base, deskWide: false })).toBe("column");
    expect(shellLayout({ ...base, agencyHome: false })).toBe("column");
  });
});

describe("the departures table", () => {
  it("says where each trip stands and who has joined", () => {
    const rows = departureRows([trip(), trip({ id: "t2", name: "Tarangire weekend", startDate: "2027-01-24", days: days(3) }), trip({ id: "t3", startDate: "2027-01-26", days: days(1) }), trip({ id: "t4", startDate: "2027-01-10", days: days(2) })], NOW);
    expect(rows.map((r) => [r.phase, r.status])).toEqual([
      ["upcoming", "In 9 days"],
      ["live", "Day 2 of 3"],
      ["upcoming", "Tomorrow"],
      ["done", "Finished"],
    ]);
    expect(rows[0]).toMatchObject({ id: "t1", startISO: "2027-02-03", endISO: "2027-02-09", days: 7, joined: 2, total: 3, pay: null, leader: null });
    expect(joinedText(rows[0])).toBe("2 of 3 joined");
  });

  it("counts clients only: a tour leader, and one still to be confirmed, are the agency's own people", () => {
    const [row] = departureRows([trip({ agency: { ...AGENCY, leaders: ["u3"], toLead: [{ id: "c1", member: "m2" }] } })], NOW);
    expect(row).toMatchObject({ joined: 1, total: 1, leader: "Joseph Mollel" });
    // Still found by name in the search box
    expect(row.haystack).toContain("daniel harris");
  });

  it("adds up what was paid from the trip's own records, and counts who is late", () => {
    const pay = { price: 420000, currency: "USD" as const, due: "2027-01-20", paid: { m1: 420000, m2: 100000 } };
    const [row] = departureRows([trip({ pay })], NOW);
    expect(row.pay).toEqual({ received: 520000, due: 740000, over: 0, total: 1260000, people: 3, currency: "USD", overdue: 2 });
    expect(paidText(row.pay, formatMoney)).toBe("$5,200 of $12,600");
    // Not yet due: nobody is late
    expect(departureRows([trip({ pay: { ...pay, due: "2027-02-01" } })], NOW)[0].pay?.overdue).toBe(0);
  });

  it("words the paid column without inventing a figure", () => {
    const fmt = (n: number) => `$${n / 100}`;
    const pay = (over: Partial<DeparturePay>): DeparturePay => ({ received: 0, due: 0, over: 0, total: 0, people: 0, currency: "USD", overdue: 0, ...over });
    expect(paidText(null, fmt)).toBe("No price set");
    expect(paidText(pay({}), fmt)).toBe("No one to pay yet");
    expect(paidText(pay({ people: 3 }), fmt)).toBe("Nothing to pay");
    expect(paidText(pay({ due: 900, total: 900, people: 2 }), fmt)).toBe("Nothing of $9");
    expect(paidText(pay({ received: 400, due: 500, total: 900, people: 2 }), fmt)).toBe("$4 of $9");
    expect(paidText(pay({ received: 900, total: 900, people: 2 }), fmt)).toBe("Paid in full");
    expect(paidText(pay({ received: 1000, over: 100, total: 900, people: 2 }), fmt)).toBe("Paid in full, $1 to give back");
  });

  it("one traveller who paid twice never makes up for another who paid nothing", () => {
    const [row] = departureRows([trip({ pay: { price: 420000, currency: "USD", due: null, paid: { m1: 840000, m2: 420000 } } })], NOW);
    expect(row.pay).toMatchObject({ received: 1260000, total: 1260000, due: 420000, over: 420000 });
    expect(paidText(row.pay, formatMoney)).toBe("$8,400 of $12,600, $4,200 to give back");
    expect(paidText(departureRows([trip({ pay: { price: 0, currency: "USD", due: null, paid: {} } })], NOW)[0].pay, formatMoney)).toBe("Nothing to pay");
  });

  it("lists what needs attention from the same list as Do today, on the right trip only", () => {
    const a = trip({ pay: { price: 420000, currency: "USD", due: "2027-01-20", paid: {} } });
    const b = trip({ id: "t2", name: "Tarangire weekend", people: { m1: { phone: "", food: "", emergency: "", idReceived: true }, m2: { phone: "", food: "", emergency: "", idReceived: true }, m3: { phone: "", food: "", emergency: "", idReceived: true } } });
    const todo = doToday([a, b], NOW, (n, t) => formatMoney(n, t.pay?.currency ?? "INR"));
    const rows = departureRows([a, b], NOW, todo);
    expect(rows[0].attention.map((x) => [x.kind, x.text])).toEqual([
      ["pay", "$12,600 overdue"],
      ["ids", "3 photo IDs missing"],
    ]);
    expect(rows[1].attention).toEqual([]);
  });

  it("flags a trip nobody is on yet, until it is over", () => {
    const empty = { members: [m("m0", "Office", "agent", "owner")] };
    const [soon, over] = departureRows([trip(empty), trip({ ...empty, id: "t2", startDate: "2027-01-01" })], NOW);
    expect(soon.attention).toEqual([{ key: "t1:empty", kind: "empty", text: "No travellers yet", urgent: false }]);
    expect(joinedText(soon)).toBe("None yet");
    expect(over.attention).toEqual([]);
  });

  it("names the tour leader once they have joined", () => {
    const [row] = departureRows([trip({ agency: { ...AGENCY, leaders: ["u3"] } })], NOW);
    expect(row.leader).toBe("Joseph Mollel");
  });

  it("names every tour leader, and shortens a long list without losing anyone", () => {
    const lead = (uids: string[]) => departureRows([trip({ members: [m("m0", "Office", "agent", "owner"), m("m1", "Asha", "u1"), m("m2", "Baraka", "u2"), m("m3", "Joseph Mollel", "u3")], agency: { ...AGENCY, leaders: uids } })], NOW)[0];
    expect(lead(["u1", "u3"])).toMatchObject({ leader: "Asha and Joseph Mollel", leaders: ["Asha", "Joseph Mollel"] });
    expect(lead(["u1", "u2", "u3"])).toMatchObject({ leader: "Asha +2", leaders: ["Asha", "Baraka", "Joseph Mollel"] });
    expect(lead([])).toMatchObject({ leader: null, leaders: [] });
  });

  it("sorts trips into the desk's two sections", () => {
    expect([sectionOf("live"), sectionOf("upcoming"), sectionOf("done")]).toEqual(["departures", "departures", "finished"]);
  });
});

describe("searching the table", () => {
  const rows = departureRows(
    [trip({ destinations: [{ id: "d1", name: "Arusha", fromDay: 1, toDay: 7 }] }), trip({ id: "t2", name: "Tarangire weekend", members: [m("m0", "Office", "agent", "owner"), m("m5", "Asha Rao")] })],
    NOW,
  );
  it("finds a trip by its name, a place or a traveller, whatever the capitals", () => {
    expect(filterRows(rows, "TARANGIRE").map((r) => r.id)).toEqual(["t2"]);
    expect(filterRows(rows, "arusha").map((r) => r.id)).toEqual(["t1"]);
    expect(filterRows(rows, "megan").map((r) => r.id)).toEqual(["t1"]);
    expect(filterRows(rows, "asha weekend").map((r) => r.id)).toEqual(["t2"]);
  });
  it("shows everything for an empty box and nothing for no match", () => {
    expect(filterRows(rows, "   ")).toHaveLength(2);
    expect(filterRows(rows, "zanzibar")).toEqual([]);
  });
  it("never matches the agency's own name on the member list", () => {
    expect(filterRows(rows, "office")).toEqual([]);
  });
});

it("writes a short date range in the reader's language, and one date for a day trip", () => {
  // The spaces round the dash differ between versions of the language data; the parts and their order don't
  const tight = (s: string) => s.replace(/\s/g, "");
  expect(tight(shortRange("2027-02-03", "2027-02-09", "en-GB"))).toBe("3–9Feb");
  expect(tight(shortRange("2027-02-27", "2027-03-02", "en-US"))).toBe("Feb27–Mar2");
  expect(shortRange("2027-02-03", "2027-02-03", "en-GB")).toBe("3 Feb");
  // The stand-in date of a trip without dates is never shown
  expect(shortRange("2999-01-01", "2999-01-03", "en-US")).toBe("Not picked yet");
});

describe("keys on the desk", () => {
  it("moves the highlighted row with the arrow keys and stops at the ends", () => {
    expect(nextRowIndex("ArrowDown", 0, 5)).toBe(1);
    expect(nextRowIndex("ArrowDown", 4, 5)).toBe(4);
    expect(nextRowIndex("ArrowUp", 0, 5)).toBe(0);
    expect(nextRowIndex("ArrowUp", 3, 5)).toBe(2);
    expect(nextRowIndex("Home", 3, 5)).toBe(0);
    expect(nextRowIndex("End", 1, 5)).toBe(4);
    expect(nextRowIndex("PageDown", 1, 20)).toBe(9);
    expect(nextRowIndex("PageUp", 3, 20)).toBe(0);
  });
  it("leaves other keys alone, and an empty table", () => {
    expect(nextRowIndex("Enter", 0, 5)).toBeNull();
    expect(nextRowIndex("a", 0, 5)).toBeNull();
    expect(nextRowIndex("ArrowDown", 0, 0)).toBeNull();
  });
  it("starts from the nearest real row when the old one is gone", () => {
    expect(nextRowIndex("ArrowDown", 9, 3)).toBe(2);
    expect(nextRowIndex("ArrowUp", -1, 3)).toBe(0);
  });
  it("takes / and N as shortcuts only when nobody is typing and no dialog is open", () => {
    const idle = { typing: false, dialogOpen: false };
    expect(deskShortcut({ key: "/" }, idle)).toBe("search");
    expect(deskShortcut({ key: "n" }, idle)).toBe("new");
    expect(deskShortcut({ key: "N" }, idle)).toBe("new");
    expect(deskShortcut({ key: "n" }, { typing: true, dialogOpen: false })).toBeNull();
    expect(deskShortcut({ key: "/" }, { typing: false, dialogOpen: true })).toBeNull();
    expect(deskShortcut({ key: "n", ctrlKey: true }, idle)).toBeNull();
    expect(deskShortcut({ key: "n", metaKey: true }, idle)).toBeNull();
    expect(deskShortcut({ key: "x" }, idle)).toBeNull();
  });
});
