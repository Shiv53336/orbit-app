import { describe, expect, it } from "vitest";
import { trek } from "./fixtures";
import { incidentLog, involved, newIncident, newNote, parseIncidentItem } from "./incidents";

const T0 = 1_800_000_000_000;
const input = { id: "i1", trip: trek(), by: "u-ravi", at: T0 - 600_000, place: "  Second ladder,  below the summit ", what: "Asha slipped on wet rock and twisted her left ankle.", people: ["m-asha", "m-asha", "gone"], others: "A porter", done: "Strapped the ankle. Walked down slowly with two helpers.", now: T0 };

describe("the incident log", () => {
  it("keeps the time, the typed place, what happened, who was involved, what was done and who wrote it", () => {
    expect(newIncident(input)).toEqual({
      ok: true,
      item: { id: "i1", kind: "incident", at: T0 - 600_000, place: "Second ladder, below the summit", what: input.what, people: [{ id: "m-asha", name: "Asha Kulkarni" }], others: "A porter", done: input.done, by: "u-ravi", byName: "Ravi Deshmukh", savedAt: T0 },
    });
  });

  it("is written by the people who run the trip, not by a traveller", () => {
    expect(newIncident({ ...input, by: "u-asha" })).toMatchObject({ ok: false });
    expect(newNote({ id: "n", trip: trek(), by: "u-asha", incidentId: "i1", text: "Not mine to add", now: T0 })).toMatchObject({ ok: false });
    expect(newIncident({ ...input, by: "agent" })).toMatchObject({ ok: true });
  });

  it("needs to say what happened, at a time that has passed", () => {
    expect(newIncident({ ...input, what: " " })).toEqual({ ok: false, why: "Say what happened." });
    expect(newIncident({ ...input, at: T0 + 3_600_000 })).toMatchObject({ ok: false });
  });

  it("has no place for a location from the phone: the place is words only", () => {
    const r = newIncident(input);
    expect(r.ok && Object.keys(r.item).sort()).toEqual(["at", "by", "byName", "done", "id", "kind", "others", "people", "place", "savedAt", "what"]);
  });

  it("a follow-up note is added under the entry, and the entry stays as it was written", () => {
    const first = newIncident(input);
    const note = newNote({ id: "n1", trip: trek(), by: "agent", incidentId: "i1", text: "X-ray at Rajur: no fracture.", now: T0 + 86_400_000 });
    const second = newNote({ id: "n2", trip: trek(), by: "u-ravi", incidentId: "i1", text: "Asha is home.", now: T0 + 2 * 86_400_000 });
    if (!first.ok || !note.ok || !second.ok) throw new Error("not made");
    const log = incidentLog([second.item, first.item, note.item]);
    expect(log).toHaveLength(1);
    expect(log[0].incident).toEqual(first.item);
    expect(log[0].notes.map((n) => n.text)).toEqual(["X-ray at Rajur: no fracture.", "Asha is home."]);
  });

  it("lists the newest incident first and says who was involved", () => {
    const a = newIncident(input);
    const b = newIncident({ ...input, id: "i2", at: T0 - 60_000, people: [], others: "", what: "Bus tyre burst near Otur." });
    if (!a.ok || !b.ok) throw new Error("not made");
    expect(incidentLog([a.item, b.item]).map((l) => l.incident.id)).toEqual(["i2", "i1"]);
    expect(involved(a.item)).toBe("Asha Kulkarni, A porter");
    expect(involved(b.item)).toBe("");
  });

  it("reads a kept record back and refuses junk", () => {
    const a = newIncident(input);
    if (!a.ok) throw new Error("not made");
    expect(parseIncidentItem(JSON.parse(JSON.stringify(a.item)))).toEqual(a.item);
    expect(parseIncidentItem({ id: "x", kind: "incident", savedAt: 1 })).toBeNull();
    expect(parseIncidentItem({ id: "x", kind: "note", savedAt: 1, text: "orphan" })).toBeNull();
  });
});
