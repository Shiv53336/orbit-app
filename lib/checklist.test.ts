import { expect, it, vi } from "vitest";
import type { ChecklistItem, Trip } from "./types";

const saved = vi.hoisted(() => [] as unknown[]);
vi.mock("./repo", () => ({ repo: () => ({ setTick: async (...x: unknown[]) => void saved.push(["tick", ...x]), update: async (...x: unknown[]) => void saved.push(["update", ...x]) }) }));
const { doneByWords, linesFor, lineToSave, mayChangeLine, tickLine } = await import("./checklist");

const member = (id: string) => ({ id: `m-${id}`, name: id, userId: id });
const friends = { id: "t", ownerId: "asha", members: [member("asha"), member("ravi")] } as unknown as Trip;
const bus = { id: "t", ownerId: "boss", agency: { ownerId: "boss", name: "Shree", leaders: ["lead"] }, members: ["boss", "lead", "priya", "omar"].map(member) } as unknown as Trip;
const item = (id: string, createdBy: string, extra: Partial<ChecklistItem> = {}): ChecklistItem => ({ id, tripId: "t", group: "Packing", text: id, done: false, createdAt: 1, createdBy, ...extra });

it("shares one tick on a trip with friends", async () => {
  const items = [item("shoes", "asha", { done: true })];
  expect(linesFor(friends, items, "ravi", false)).toBe(items);
  expect(mayChangeLine(friends, items[0], "ravi", false)).toBe(true);
  await tickLine(friends, items[0], "ravi", false);
  expect(saved.pop()).toEqual(["update", "t", "checklist", "shoes", { done: false }]);
});

it("gives each traveller on an agency trip their own tick, and keeps the agency's jobs to the agency (TOD-3)", async () => {
  const items = [item("passport", "boss", { doneBy: ["priya"] }), item("rooming list", "lead", { staff: true }), item("my pills", "priya", { done: true }), item("old one", "boss", { done: true })];
  const seen = (uid: string, runs: boolean) => linesFor(bus, items, uid, runs).map((x) => `${x.id}:${x.done}`);
  expect(seen("priya", false)).toEqual(["passport:true", "my pills:true", "old one:false"]);
  expect(seen("omar", false)).toEqual(["passport:false", "old one:false"]);
  expect(seen("boss", true)).toEqual(["passport:false", "rooming list:false", "old one:true"]);
  expect(doneByWords(bus, items[0])).toBe("Done by 1 of 2");
  await tickLine(bus, items[0], "omar", true);
  expect(saved.pop()).toEqual(["tick", "t", "passport", "omar", true]);
  expect([mayChangeLine(bus, items[0], "omar", false), mayChangeLine(bus, items[2], "priya", false), mayChangeLine(bus, items[0], "lead", true)]).toEqual([false, true, true]);
});

it("keeps the agency's tick from before when a traveller ticks the same line, and lets the agency take it off", async () => {
  const old = item("old one", "boss", { done: true, doneBy: ["priya"] });
  const seen = (uid: string, runs: boolean) => linesFor(bus, [old], uid, runs)[0].done;
  expect([seen("boss", true), seen("lead", true), seen("priya", false), seen("omar", false)]).toEqual([true, true, true, false]);
  saved.length = 0;
  await tickLine(bus, old, "boss", false);
  expect(saved).toEqual([["tick", "t", "old one", "boss", false], ["update", "t", "checklist", "old one", { done: false }]]);
  // A traveller takes off only their own
  saved.length = 0;
  await tickLine(bus, old, "priya", false);
  expect(saved).toEqual([["tick", "t", "old one", "priya", false]]);
  // Removed and put back with Undo: the agency's tick is still the agency's, a person's own is not everyone's
  expect(lineToSave(bus, linesFor(bus, [old], "boss", true)[0], "boss").done).toBe(true);
  expect(lineToSave(bus, linesFor(bus, [item("new", "boss", { doneBy: ["boss"] })], "boss", true)[0], "boss").done).toBe(false);
});
