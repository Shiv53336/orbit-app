import { expect, it } from "vitest";
import type { ChecklistItem, Trip } from "../types";
import { lineHome, mergeLines, staffLineId } from "./staffLines";

const line = (id: string, extra: Partial<ChecklistItem> = {}): ChecklistItem => ({ id, tripId: "t", group: "Packing", text: id, done: false, createdAt: 1, createdBy: "boss", ...extra });

it("keeps the agency's own lines apart from the list every traveller can read", () => {
  const bus = { agency: { name: "Asha Tours" } } as Pick<Trip, "agency">;
  expect([lineHome({ staff: true }, bus), lineHome({ staff: false }, bus), lineHome({}, bus), lineHome({ staff: true }, {})]).toEqual(["staff", "shared", "shared", "shared"]);
  // A trip this phone doesn't know yet: kept apart rather than shown to everyone
  expect(lineHome({ staff: true }, null)).toBe("staff");
  // Never the record of the payments or of the travellers, which lie in the same place
  expect(["pay", "people"].includes(staffLineId("pay"))).toBe(false);
});

it("shows a line once while it moves from one place to the other", () => {
  const both = mergeLines([line("a"), line("b")], [line("b", { staff: true }), line("c", { staff: true })]);
  expect(both.map((x) => `${x.id}:${!!x.staff}`)).toEqual(["a:false", "b:true", "c:true"]);
});
