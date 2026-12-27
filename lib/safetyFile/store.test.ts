import { describe, expect, it } from "vitest";
import { sharedView } from "../shareLink";
import { withPrivate } from "../agencyPrivate";
import { ANSWERS, FORM, sign, trek } from "./fixtures";
import { newIncident, newNote } from "./incidents";
import { keepRoll } from "./rolls";
import { LocalSafety, draftKey, draftKeysOf, visibleSigned, type KeyValue, defaultFormKey, SAFETY_KEY } from "./store";
import type { SafetyData } from "./types";

function memory(): KeyValue & { raw: () => string } {
  let all = {};
  return { read: () => JSON.parse(JSON.stringify(all)), write: (next) => void (all = next), raw: () => JSON.stringify(all) };
}
const RUNS = { uid: "u-ravi", runs: true };
const seen = (store: LocalSafety, who: { uid: string; runs: boolean }, tripId = "t1"): SafetyData => {
  let out!: SafetyData;
  store.watch(tripId, who, (d) => (out = d))();
  return out;
};

describe("the safety file kept on the phone", () => {
  it("a signed form is never overwritten: signing again is a new version", async () => {
    const store = new LocalSafety(memory());
    await store.addSigned(sign("m-james", "u-james", { id: "v1", now: 1 }));
    await expect(store.addSigned({ ...sign("m-james", "u-james", { id: "v1", now: 2 }), answers: { ...ANSWERS, heart: { yes: true, text: "changed quietly" } } })).rejects.toThrow(/already signed/);
    await store.addSigned(sign("m-james", "u-james", { id: "v2", now: 3, replaces: "v1" }));
    const signed = seen(store, RUNS).signed;
    expect(signed.map((s) => s.id)).toEqual(["v1", "v2"]);
    expect(signed[0].answers.heart).toEqual({ yes: false });
  });

  it("an incident is never overwritten: more is added as a note", async () => {
    const store = new LocalSafety(memory());
    const first = newIncident({ id: "i1", trip: trek(), by: "u-ravi", at: 5, place: "Ladder", what: "A slip on wet rock.", people: [], others: "", done: "", now: 10 });
    const note = newNote({ id: "n1", trip: trek(), by: "u-ravi", incidentId: "i1", text: "No fracture.", now: 20 });
    if (!first.ok || !note.ok) throw new Error("not made");
    await store.addIncident("t1", first.item);
    await expect(store.addIncident("t1", { ...first.item, what: "Nothing happened." })).rejects.toThrow(/already saved/);
    await store.addIncident("t1", note.item);
    expect(seen(store, RUNS).incidents).toEqual([first.item, note.item]);
  });

  it("a roll call being taken is updated in place, and the earlier ones stay", async () => {
    const store = new LocalSafety(memory());
    const a = keepRoll([], { label: "Base", here: ["m-asha"], at: 1, by: "u-ravi" }, trek(), () => "r1")!;
    await store.saveRoll("t1", a);
    const b = keepRoll([a], { label: "Base", here: ["m-asha", "m-james"], at: 2, by: "u-ravi" }, trek(), () => "x")!;
    await store.saveRoll("t1", b);
    await store.saveRoll("t1", keepRoll([b], { label: "Summit", here: [], at: 9_000_000, by: "u-ravi" }, trek(), () => "r2")!);
    expect(seen(store, RUNS).rolls.map((r) => [r.id, r.here.length])).toEqual([["r1", 2], ["r2", 0]]);
  });

  it("tells every screen that is watching, and stops when asked", async () => {
    const store = new LocalSafety(memory());
    const got: number[] = [];
    const stop = store.watch("t1", RUNS, (d) => got.push(d.signed.length));
    await store.addSigned(sign("m-asha", "u-asha"));
    stop();
    await store.addSigned(sign("m-james", "u-james"));
    expect(got).toEqual([0, 1]);
  });

  it("goes with the trip when the trip is deleted", async () => {
    const kv = memory();
    const store = new LocalSafety(kv);
    await store.saveForm("t1", FORM);
    await store.addSigned(sign("m-asha", "u-asha"));
    await store.saveForm("t2", FORM);
    store.forget("t1");
    expect(seen(store, RUNS)).toMatchObject({ form: null, signed: [] });
    expect(seen(store, RUNS, "t2").form).toEqual(FORM);
    expect(kv.raw()).not.toContain("Asha");
  });
});

describe("who can read health answers", () => {
  const all = [sign("m-james", "u-james"), sign("m-asha", "u-asha", { answers: { ...ANSWERS, heart: { yes: true, text: "Asthma" } } }), sign("m-kid", "u-ravi"), sign("m-meera", "u-ravi")];

  it("the people who run the trip read every form; a traveller only their own", () => {
    expect(visibleSigned(all, RUNS)).toHaveLength(4);
    expect(visibleSigned(all, { uid: "u-asha", runs: false }).map((s) => s.memberId)).toEqual(["m-asha"]);
    // A tour leader who no longer is one does not keep the answers they typed in
    expect(visibleSigned(all, { uid: "u-ravi", runs: false })).toEqual([]);
    expect(visibleSigned(all, { uid: "u-james", runs: false }).map((s) => s.memberId)).toEqual(["m-james"]);
    expect(visibleSigned(all, { uid: "stranger", runs: false })).toEqual([]);
  });

  it("a traveller's phone is never given the roll calls, the incident log or anyone else's answers", async () => {
    const store = new LocalSafety(memory());
    await store.saveForm("t1", FORM);
    for (const s of all) await store.addSigned(s);
    await store.saveRoll("t1", keepRoll([], { label: "Base", here: ["m-asha"], at: 1, by: "u-ravi" }, trek(), () => "r1")!);
    const inc = newIncident({ id: "i1", trip: trek(), by: "u-ravi", at: 5, place: "", what: "Asha slipped.", people: ["m-asha"], others: "", done: "", now: 10 });
    if (inc.ok) await store.addIncident("t1", inc.item);
    const james = seen(store, { uid: "u-james", runs: false });
    expect(james.form).toEqual(FORM);
    expect(james.rolls).toEqual([]);
    expect(james.incidents).toEqual([]);
    expect(JSON.stringify(james)).not.toContain("Asthma");
  });

  it("nothing of the safety file is on the trip record, so it cannot reach the view-only link or another traveller's copy of the trip", () => {
    const trip = trek();
    const marks = ["Asthma", "Sarah Whitfield", "+44 7700 900123", "M10 100", "No refund"];
    for (const copy of [JSON.stringify(sharedView(trip)), JSON.stringify(withPrivate(trip, null, "u-james")), JSON.stringify(trip)]) for (const mark of marks) expect(copy).not.toContain(mark);
    // The trip type has no place for any of it
    for (const key of ["safety", "signed", "forms", "rollCalls", "incidents", "health"]) expect(Object.keys(trip)).not.toContain(key);
  });
});

describe("what the phone keeps beside it", () => {
  it("a half-filled form has its own key per trip and traveller, found again when the trip is deleted", () => {
    const keys = [draftKey("t1", "m-asha"), draftKey("t1", "m-kid"), draftKey("t10", "m-asha"), SAFETY_KEY, defaultFormKey("agent")];
    expect(draftKeysOf("t1", keys)).toEqual([draftKey("t1", "m-asha"), draftKey("t1", "m-kid")]);
  });

  it("every key starts with orbit., so signing out or deleting the account wipes it from the phone", () => {
    for (const k of [draftKey("t1", "m1"), SAFETY_KEY, defaultFormKey("agent")]) expect(k.startsWith("orbit.")).toBe(true);
  });
});
