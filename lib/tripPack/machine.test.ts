import { describe, expect, it } from "vitest";
import { initialPack, packLine, packProgress, packReducer, packSummary, partTrouble, restorePack, type PackEvent, type PackState, type PartState } from "./machine";
import { PART_IDS, type PartId } from "./types";

const run = (events: PackEvent[], from: PackState = initialPack()) => events.reduce(packReducer, from);
const part = (id: PartId, status: PartState["status"], extra: Partial<PartState> = {}): PartState => ({ id, status, done: status === "saved" ? (extra.total ?? 100) : 0, total: 100, ...extra });
const allSaved = (over: Partial<Record<PartId, PartState>> = {}) => PART_IDS.map((id) => over[id] ?? part(id, "saved"));
const READY = run([{ type: "start" }, { type: "checking" }, { type: "checked", parts: allSaved(), at: 5 }]);

describe("trip pack state machine", () => {
  it("starts with nothing saved and says so", () => {
    const s = initialPack();
    expect(s.phase).toBe("idle");
    expect(packSummary(s)).toMatchObject({ title: "Not saved yet", tone: "idle" });
  });

  it("says Ready for no signal only after a check found every part", () => {
    let s = run([{ type: "start" }]);
    expect(s.phase).toBe("saving");
    for (const id of PART_IDS) s = packReducer(s, { type: "part", part: part(id, "saved") });
    // Every part reports saved, but nothing has been read back yet
    expect(s.phase).toBe("saving");
    expect(packSummary(s).title).not.toBe("Ready for no signal");
    s = packReducer(s, { type: "checking" });
    expect(packSummary(s).title).toBe("Checking every part");
    s = packReducer(s, { type: "checked", parts: allSaved(), at: 1234 });
    expect(s).toMatchObject({ phase: "ready", readyAt: 1234 });
    expect(packSummary(s)).toMatchObject({ title: "Ready for no signal", tone: "ready", missing: [] });
  });

  it("is ready when the trip simply has no tickets and no places on the map", () => {
    const s = run([{ type: "start" }, { type: "checking" }, { type: "checked", parts: allSaved({ tickets: part("tickets", "none"), map: part("map", "none") }), at: 1 }]);
    expect(s.phase).toBe("ready");
  });

  it("names exactly what is missing when the check fails", () => {
    const s = run([
      { type: "start" },
      { type: "checking" },
      { type: "checked", parts: allSaved({ tickets: part("tickets", "failed", { problem: "missing", missing: ["Flight to Lukla", "Park permit"] }), map: part("map", "failed", { problem: "damaged" }) }), at: 1 },
    ]);
    expect(s.phase).toBe("incomplete");
    const sum = packSummary(s);
    expect(sum.title).toBe("Not ready for no signal");
    expect(sum.missing).toEqual(["2 files are not on this phone: Flight to Lukla, Park permit.", "The map didn't arrive whole. It needs downloading again."]);
    expect(sum.body).toContain("2 things are missing.");
    expect(sum.body).toContain("Saved so far: plan, contacts.");
  });

  it("with no server for maps it is saved all the same, and says once that the map needs a signal", () => {
    const parts = allSaved({ map: part("map", "unavailable", { problem: "no-server", total: null }) });
    const s = run([{ type: "start" }, { type: "checking" }, { type: "checked", parts, at: 1 }]);
    expect(s.phase).toBe("ready");
    // Not "Ready": the headline names what is on the phone, and only the map's own row says what is not
    expect(packSummary(s)).toEqual({ title: "Saved for no signal", body: "Everything below but the map is on this phone and checked.", tone: "ready", missing: [] });
    expect(partTrouble(s.parts.map)).toBe("Can't be saved yet. The map needs a signal.");
    expect(packLine(s)).toBe("Saved for no signal");
    // A pack that older versions called not ready for this reason alone
    expect(restorePack({ ...s, phase: "incomplete" }).phase).toBe("ready");
  });

  it("with no server for maps, something else that is missing is still said, and the map is not counted", () => {
    const parts = allSaved({ map: part("map", "unavailable", { problem: "no-server", total: null }), tickets: part("tickets", "failed", { problem: "missing", missing: ["Flight to Lukla"] }) });
    const s = run([{ type: "start" }, { type: "checking" }, { type: "checked", parts, at: 1 }]);
    expect(s.phase).toBe("incomplete");
    expect(packSummary(s).missing).toEqual(["1 file is not on this phone: Flight to Lukla."]);
    expect(packSummary(s).body).toContain("One thing is missing.");
    expect(packLine(s)).toBe("Not ready: 1 part missing");
  });

  it("keeps the bytes of an interrupted download and goes on from there", () => {
    let s = run([
      { type: "start" },
      { type: "part", part: part("plan", "saved") },
      { type: "progress", id: "map", done: 0, total: 38_000_000 },
      { type: "progress", id: "map", done: 12_000_000 },
      { type: "interrupted", why: "offline" },
    ]);
    expect(s).toMatchObject({ phase: "paused", pause: "offline" });
    expect(s.parts.map).toMatchObject({ status: "todo", done: 12_000_000, total: 38_000_000 });
    expect(s.parts.plan.status).toBe("saved");
    expect(packSummary(s)).toMatchObject({ title: "Waiting for a connection", tone: "warn" });
    expect(packSummary(s).missing).toContain("The map is only partly downloaded.");

    s = packReducer(s, { type: "resume" });
    expect(s.phase).toBe("saving");
    expect(s.parts.map.done).toBe(12_000_000);
    s = packReducer(s, { type: "progress", id: "map", done: 13_000_000 });
    expect(s.parts.map).toMatchObject({ status: "saving", done: 13_000_000 });
  });

  it("comes back paused, not saving and not lost, when the app was closed half-way", () => {
    const midway = run([{ type: "start" }, { type: "part", part: part("plan", "saved") }, { type: "progress", id: "map", done: 5_000_000, total: 38_000_000 }]);
    const back = restorePack(JSON.parse(JSON.stringify(midway)));
    expect(back).toMatchObject({ phase: "paused", pause: "stopped" });
    expect(back.parts.map).toMatchObject({ status: "todo", done: 5_000_000 });
    expect(back.parts.plan.status).toBe("saved");
    expect(packReducer(back, { type: "start" }).parts.map.done).toBe(5_000_000);
    // A pack that was ready stays as it was; nothing saved gives a clean start
    expect(restorePack(READY).phase).toBe("ready");
    expect(restorePack(null).phase).toBe("idle");
    expect(restorePack({ wifiOnly: false } as PackState)).toMatchObject({ phase: "idle", wifiOnly: false });
  });

  it("waits for Wi-Fi by choice, with a plain reason", () => {
    const s = run([{ type: "start" }, { type: "interrupted", why: "wifi" }]);
    expect(packSummary(s)).toMatchObject({ title: "Waiting for Wi-Fi" });
    expect(packReducer(s, { type: "wifiOnly", on: false }).wifiOnly).toBe(false);
  });

  it("stops being ready the moment the trip changes", () => {
    const s = packReducer(READY, { type: "stale", id: "tickets", count: 3 });
    expect(s.phase).toBe("incomplete");
    expect(s.parts.tickets).toMatchObject({ status: "todo", count: 3 });
    expect(packSummary(s).missing).toEqual(["Tickets and documents are not saved yet."]);
    // Trying again leaves the saved parts alone
    const again = packReducer(s, { type: "start" });
    expect(again.phase).toBe("saving");
    expect(again.parts.plan.status).toBe("saved");
    expect(again.parts.tickets.status).toBe("todo");
  });

  it("never shows progress running backwards or past the end", () => {
    const s = run([{ type: "start" }, { type: "progress", id: "map", done: 500, total: 1000 }, { type: "progress", id: "map", done: 300 }, { type: "progress", id: "map", done: 5000 }]);
    expect(s.parts.map.done).toBe(1000);
  });

  it("adds up progress over the parts with a known size", () => {
    const s = run([
      { type: "start" },
      { type: "part", part: part("plan", "saved", { total: 1000 }) },
      { type: "part", part: part("contacts", "none", { total: null }) },
      { type: "part", part: part("tickets", "saved", { total: 3000 }) },
      { type: "progress", id: "map", done: 2000, total: 6000 },
    ]);
    expect(packProgress(s)).toEqual({ done: 6000, total: 10000, share: 0.6 });
  });

  it("ignores events that make no sense in the phase it is in", () => {
    expect(packReducer(initialPack(), { type: "resume" }).phase).toBe("idle");
    expect(packReducer(initialPack(), { type: "interrupted", why: "offline" }).phase).toBe("idle");
    const saving = run([{ type: "start" }]);
    expect(packReducer(saving, { type: "start" })).toBe(saving);
  });

  it("goes back to nothing when the pack is removed, keeping the Wi-Fi choice", () => {
    const s = packReducer(packReducer(READY, { type: "wifiOnly", on: false }), { type: "removed" });
    expect(s).toEqual(initialPack(false));
  });

  it("after a break shows what was really kept, even when that is less than the progress shown", () => {
    const s = run([{ type: "start" }, { type: "progress", id: "map", done: 1_500_000, total: 7_000_000 }, { type: "kept", id: "map", done: 1_048_576 }, { type: "interrupted", why: "offline" }]);
    expect(s.parts.map).toMatchObject({ status: "todo", done: 1_048_576, total: 7_000_000 });
    expect(s).toMatchObject({ phase: "paused", pause: "offline" });
  });

  it("has one line for the trip menu in every phase", () => {
    expect(packLine(initialPack())).toBe("Map, plan, tickets and contacts with no signal");
    expect(packLine(READY)).toBe("Ready for no signal");
    expect(packLine(run([{ type: "start" }]))).toBe("Saving");
    expect(packLine(run([{ type: "start" }, { type: "interrupted", why: "offline" }]))).toBe("Paused: open to carry on");
    expect(packLine(packReducer(READY, { type: "stale", id: "map" }))).toBe("Not ready: 1 part missing");
  });

  it("has a sentence for every way a part can be in trouble", () => {
    expect(partTrouble(part("map", "saved"))).toBeNull();
    expect(partTrouble(part("map", "failed", { problem: "server" }))).toMatch(/didn't answer/);
    expect(partTrouble(part("map", "failed", { problem: "too-big" }))).toMatch(/too much ground/);
    expect(partTrouble(part("map", "failed", { problem: "storage" }))).toMatch(/no room/);
    expect(partTrouble(part("map", "todo", { done: 0 }))).toBe("The map is not saved yet.");
    expect(partTrouble(part("tickets", "failed", { problem: "missing", missing: ["A", "B", "C", "D", "E"] }))).toBe("5 files are not on this phone: A, B, C and 2 more.");
    expect(partTrouble(part("tickets", "failed", { problem: "damaged", missing: ["Visa"] }))).toBe("A file didn't arrive whole: Visa.");
    expect(partTrouble(part("plan", "failed", { problem: "storage" }))).toMatch(/wouldn't keep/);
    expect(partTrouble(part("contacts", "todo"))).toBe("The contacts are not saved yet.");
  });
});
