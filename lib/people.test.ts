import { describe, expect, it } from "vitest";
import { withPrivate } from "./agencyPrivate";
import { doToday, idsMissing, parsePeople, whatsappUrl } from "./people";
import type { Member, Trip } from "./types";

const m = (id: string, userId: string | null = null): Member => ({ id, name: id, color: "indigo", userId, role: "member" });
const trip = (x: Partial<Trip> = {}): Trip =>
  ({ id: "t", name: "Kashi", startDate: "2027-01-05", days: [{ title: "", stops: [] }], ownerId: "agent", agency: { ownerId: "agent", name: "SH" }, members: [m("a", "agent"), m("b", "ub"), m("c")], ...x }) as unknown as Trip;

describe("parsePeople", () => {
  it("keeps the phone number with its name", () => {
    expect(parsePeople("1. Sunita Kale\n2) Vikram Nair, +91 98220 11111\n98220-22222; Meera  Joshi\nRavi 9822033333")).toEqual([
      { name: "Sunita Kale", phone: "" },
      { name: "Vikram Nair", phone: "+919822011111" },
      { name: "Meera Joshi", phone: "9822022222" },
      { name: "Ravi", phone: "9822033333" },
    ]);
  });
  it("takes several names on a line, and skips repeats, bare numbers and names already there", () => {
    expect(parsePeople("Asha, Ravi; ravi\n9822011111\n--\nMeera", ["MEERA"])).toEqual([
      { name: "Asha", phone: "" },
      { name: "Ravi", phone: "" },
    ]);
  });
});

it("makes a WhatsApp link, Indian by default", () => {
  expect([whatsappUrl("98220 11111"), whatsappUrl("+44 7700 900123"), whatsappUrl("123")]).toEqual(["https://wa.me/919822011111", "https://wa.me/447700900123", null]);
});

describe("traveller records", () => {
  const people = { b: { phone: "9822011111", food: "", emergency: "", idReceived: true } };
  it("are seen by the agency and not by the travellers", () => {
    const priv = { pay: null, feedback: {}, people };
    expect(withPrivate(trip(), priv, "agent").people).toEqual(people);
    expect(withPrivate(trip(), priv, "ub").people).toBeUndefined();
  });
  it("count the IDs still to come, and put the live trip's missing people first", () => {
    expect(idsMissing(trip({ people })).map((x) => x.id)).toEqual(["c"]);
    const now = new Date(2026, 11, 25, 12);
    const live = trip({ id: "l", startDate: "2026-12-25", rollCall: { label: "Bus", here: ["b"], at: now.getTime() - 60_000, by: "agent" } });
    expect(doToday([trip({ people }), live], now, String).map((d) => [d.kind, d.title])).toEqual([
      ["roll", "1 not here yet"],
      ["ids", "1 ID missing"],
    ]);
  });
});
