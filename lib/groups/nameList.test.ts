import { expect, it } from "vitest";
import type { Trip } from "../types";
import { namesCsv } from "./nameList";

it("is names only, in order, with the tour leader marked", () => {
  const m = (id: string, name: string, userId: string | null = null) => ({ id, name, color: "indigo", userId, role: "member" });
  const trip = {
    name: "Kashi",
    ownerId: "agent",
    agency: { ownerId: "agent", name: "SH", leaders: ["lead"] },
    members: [m("o", "Shiv", "agent"), m("l", "Mahesh", "lead"), m("b", "Ravi, Jr."), m("a", "=Asha")],
    people: { a: { phone: "+919822010037", food: "Jain", emergency: "Son 98", idReceived: true } },
  } as unknown as Trip;
  const text = namesCsv(trip);
  expect(text.replace("\ufeff", "").trimEnd().split("\r\n")).toEqual(["No.,Name,", "1,'=Asha,", "2,Mahesh,Tour leader", '3,"Ravi, Jr.",']);
  expect(text).not.toMatch(/9822|Jain|Son/);
});
