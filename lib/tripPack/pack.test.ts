import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Trip, TripDoc } from "../types";
import { packSummary } from "./machine";
import { mapFileName, readMapInfo } from "./mapSource";
import { nearbyInPack, TripPack, type PackDeps, type PackInput } from "./pack";
import type { PackRecord } from "./records";
import { MemoryPackFiles, PIECE, readWhole, savedBytes } from "./store";
import type { MapManifest } from "./types";
import { sha256Hex } from "./verify";

/** A real (tiny) map archive, padded so it spans three pieces: the header and directories stay valid. */
const TINY = new Uint8Array(readFileSync(join(__dirname, "fixtures", "khumbu-tiny.pmtiles")));
const MAP = new Uint8Array(PIECE * 2 + 4000);
MAP.set(TINY);

const LUKLA = { lat: 27.6869, lng: 86.7314 };
const NAMCHE = { lat: 27.8069, lng: 86.714 };

const trip = (over: Partial<Trip> = {}): Trip => ({
  id: "t1",
  name: "Everest Base Camp trek",
  code: "ORB-EBC01",
  startDate: "2026-12-20",
  days: [
    { title: "Fly to Lukla", stops: [{ id: "s1", time: "08:00", place: "Lukla", note: "", coords: LUKLA }] },
    { title: "To Namche", stops: [{ id: "s2", time: "09:00", place: "Trek to Namche Bazaar", note: "", coords: NAMCHE }] },
  ],
  theme: "orbit",
  ownerId: "u1",
  memberUserIds: ["u1"],
  members: [{ id: "m1", name: "Asha", color: "indigo", userId: "u1", role: "owner" }],
  contacts: [{ id: "c1", name: "Himalayan Rescue", note: "Pheriche clinic", phone: "+977 1 4440292", urgent: true }],
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

const doc = (id: string, bytes: number): TripDoc => ({ id, tripId: "t1", title: `Ticket ${id}`, category: "Tickets & Darshan", stopId: null, day: null, code: "", details: "", file: { blobKey: `blob-${id}`, name: `${id}.pdf`, mime: "application/pdf", bytes }, visibility: "shared", createdAt: 1, createdBy: "u1" });

async function world(opts: { server?: boolean } = {}) {
  const manifest: MapManifest = {
    id: "cut-1",
    url: "files/cut-1.pmtiles",
    bytes: MAP.length,
    sha256: await sha256Hex(MAP.buffer as ArrayBuffer),
    pieces: await Promise.all([0, 1, 2].map((i) => sha256Hex(MAP.slice(i * PIECE, (i + 1) * PIECE).buffer as ArrayBuffer))),
    pieceBytes: PIECE,
    minZoom: 0,
    maxZoom: 9,
    boxes: [[86.3, 27.4, 87.3, 28.3]],
  };
  const w = {
    store: new MemoryPackFiles(),
    vault: new Map<string, Blob>([["blob-a", new Blob([new Uint8Array(3000) as BlobPart])], ["blob-b", new Blob([new Uint8Array(7000) as BlobPart])]]),
    records: new Map<string, PackRecord>(),
    online: true,
    wifi: true,
    room: null as number | null,
    /** Requests fail from this byte on, as if the signal went */
    dropAt: null as number | null,
    serverStatus: 200,
    manifest,
    asked: [] as unknown[],
    ranges: [] as string[],
    warmed: 0,
    clock: 1000,
  };
  const fake = (async (url: string, init?: RequestInit) => {
    if (!w.online) throw new TypeError("Failed to fetch");
    if (url.endsWith("/v1/packs")) {
      w.asked.push(JSON.parse(String(init?.body)));
      return w.serverStatus === 200 ? new Response(JSON.stringify(w.manifest), { status: 200 }) : new Response("no", { status: w.serverStatus });
    }
    expect(url).toBe("https://maps.test/files/cut-1.pmtiles");
    const range = (init?.headers as Record<string, string>).Range;
    w.ranges.push(range);
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(range)!.map(Number);
    if (w.dropAt != null && a >= w.dropAt) {
      w.online = false;
      throw new TypeError("Failed to fetch");
    }
    return new Response(MAP.slice(a, b + 1) as BodyInit, { status: 206, headers: { "Content-Range": `bytes ${a}-${b}/${MAP.length}` } });
  }) as unknown as typeof fetch;
  const deps: PackDeps = {
    store: w.store,
    getBlob: async (key) => w.vault.get(key),
    fetch: fake,
    server: opts.server === false ? null : "https://maps.test",
    online: () => w.online,
    freeData: () => w.wifi,
    now: () => (w.clock += 5000),
    room: async () => w.room,
    warmMapCode: async () => (w.warmed++, true),
    load: (id) => w.records.get(id) ?? null,
    save: (r) => void w.records.set(r.tripId, JSON.parse(JSON.stringify(r))),
    forget: (id) => void w.records.delete(id),
  };
  return { w, deps, pack: new TripPack("t1", deps) };
}

const input = (over: Partial<PackInput> = {}): PackInput => ({ trip: trip(), docs: [doc("a", 3000), doc("b", 7000)], user: { id: "u1" }, ...over });

describe("a trip pack, end to end with a stand-in server and vault", () => {
  it("shows every size before anything is downloaded, the map's from the server", async () => {
    const { pack, w } = await world();
    await pack.setInput(input());
    expect(pack.state.phase).toBe("idle");
    expect(pack.state.parts.tickets).toMatchObject({ status: "todo", total: 10000, count: 2 });
    expect(pack.state.parts.plan.total).toBeGreaterThan(100);
    expect(pack.state.parts.contacts).toMatchObject({ status: "todo", count: 1 });
    expect(pack.state.parts.map).toMatchObject({ status: "todo", total: MAP.length });
    expect(pack.state.parts.map.estimated).toBeFalsy();
    expect(w.ranges).toEqual([]);
    expect(w.records.size).toBe(0);
    expect(await w.store.names()).toEqual([]);
  });

  it("keeps the places near stops with the plan and gives them back, but not from a damaged copy", async () => {
    const { pack, w } = await world({ server: false });
    const nearby = { s2: { at: NAMCHE, fetchedAt: 7, places: [{ id: "node/9", kind: "cash" as const, name: "Namche Bank", lat: 27.807, lng: 86.714, metres: 40 }] } };
    expect(await nearbyInPack(w.store, null)).toBeNull();
    await pack.setInput(input({ nearby }));
    await pack.save();
    expect(pack.state.parts.plan.status).toBe("saved");
    expect(await nearbyInPack(w.store, w.records.get("t1")!)).toEqual(nearby);
    // A stop looked up later puts the saved plan out of date, and it is saved again
    const more = { ...nearby, s1: { ...nearby.s2, at: LUKLA } };
    await pack.setInput(input({ nearby: more }));
    await pack.save();
    expect(await nearbyInPack(w.store, w.records.get("t1")!)).toEqual(more);
    await w.store.put("t1/plan.json", 0, new Blob(["{}"]));
    expect(await nearbyInPack(w.store, w.records.get("t1")!)).toBeNull();
  });

  it("saves map, plan, tickets and contacts, checks them, and only then says ready", async () => {
    const { pack, w } = await world();
    const seen: string[] = [];
    pack.subscribe(() => seen.push(packSummary(pack.state).title));
    await pack.setInput(input());
    await pack.save();
    expect(pack.state.phase).toBe("ready");
    expect(packSummary(pack.state).title).toBe("Ready for no signal");
    expect(seen.indexOf("Ready for no signal")).toBeGreaterThan(seen.indexOf("Checking every part"));
    expect(seen.filter((t) => t === "Ready for no signal").length).toBe(1);
    // The files are really there, and the map opens
    expect(await savedBytes(w.store, mapFileName("t1"))).toBe(MAP.length);
    expect((await readMapInfo(w.store, mapFileName("t1"))).maxZoom).toBe(9);
    expect(JSON.parse(await (await readWhole(w.store, "t1/plan.json"))!.text()).days).toHaveLength(2);
    expect(JSON.parse(await (await readWhole(w.store, "t1/contacts.json"))!.text()).contacts[0].phone).toBe("+977 1 4440292");
    expect(w.warmed).toBe(1);
    expect(w.asked).toHaveLength(1); // the answer from the preview is used again
    expect((w.asked[0] as { boxes: number[][]; maxZoom: number }).boxes.length).toBeGreaterThan(1);
    expect(pack.savedMap?.id).toBe("cut-1");
    expect(w.records.get("t1")).toMatchObject({ tripName: "Everest Base Camp trek", endISO: "2026-12-21" });
  });

  it("without a map server it saves the rest, and says that the map needs a signal", async () => {
    const { pack, w } = await world({ server: false });
    await pack.setInput(input());
    expect(pack.state.parts.map).toMatchObject({ status: "unavailable", problem: "no-server" });
    await pack.save();
    expect(pack.state.phase).toBe("ready");
    expect(packSummary(pack.state)).toMatchObject({ title: "Saved for no signal", missing: [] });
    expect(pack.state.parts.plan.status).toBe("saved");
    expect(pack.state.parts.tickets.status).toBe("saved");
    expect(pack.state.parts.contacts.status).toBe("saved");
    expect(w.asked).toEqual([]);
  });

  it("when the signal goes half-way it pauses, keeps the bytes, and finishes after it is back", async () => {
    const { pack, w, deps } = await world();
    await pack.setInput(input());
    w.dropAt = PIECE;
    await pack.save();
    expect(pack.state).toMatchObject({ phase: "paused", pause: "offline" });
    expect(pack.state.parts.map).toMatchObject({ status: "todo", done: PIECE, total: MAP.length });
    expect(pack.state.parts.plan.status).toBe("saved");

    // The app is closed and opened again with no signal: the pack is still there, still paused
    const later = new TripPack("t1", deps);
    expect(later.state).toMatchObject({ phase: "paused", pause: "offline" });
    await later.setInput(input());
    expect(later.state.phase).toBe("paused");

    w.dropAt = null;
    w.online = true;
    w.ranges.length = 0;
    later.connectionChanged();
    await later.save();
    expect(later.state.phase).toBe("ready");
    expect(w.ranges).toEqual([`bytes=${PIECE}-${PIECE * 2 - 1}`, `bytes=${PIECE * 2}-${MAP.length - 1}`]);
  });

  it("when the phone says it is offline mid-download it stops at once and waits, then carries on by itself", async () => {
    const { pack, w, deps } = await world();
    await pack.setInput(input());
    // The second piece hangs, as a request does when the signal dies without an error
    const real = deps.fetch;
    let hung = false;
    deps.fetch = ((url: string, init?: RequestInit) => {
      const range = (init?.headers as Record<string, string> | undefined)?.Range;
      if (!hung && range?.startsWith(`bytes=${PIECE}-`)) {
        hung = true;
        w.online = false;
        queueMicrotask(() => pack.connectionChanged()); // the browser's "offline" event
        return new Promise((_, no) => init!.signal!.addEventListener("abort", () => no(Object.assign(new Error("aborted"), { name: "AbortError" }))));
      }
      return real(url, init);
    }) as unknown as typeof fetch;
    await pack.save();
    expect(pack.state).toMatchObject({ phase: "paused", pause: "offline" });
    expect(pack.state.parts.map).toMatchObject({ status: "todo", done: PIECE });

    w.online = true;
    pack.connectionChanged(); // the "online" event
    await pack.save();
    expect(pack.state.phase).toBe("ready");
  });

  it("a pack that was being saved when the app closed comes back paused and carries on by hand", async () => {
    const { pack, w, deps } = await world();
    await pack.setInput(input());
    w.dropAt = PIECE * 2;
    const saving = pack.save();
    await saving;
    // Pretend the record was written mid-flight
    const rec = w.records.get("t1")!;
    w.records.set("t1", { ...rec, state: { ...rec.state, phase: "saving", pause: undefined } });
    w.online = true;
    w.dropAt = null;
    const reopened = new TripPack("t1", deps);
    expect(reopened.state).toMatchObject({ phase: "paused", pause: "stopped" });
    await reopened.setInput(input());
    expect(reopened.state.phase).toBe("paused"); // it waits for "Carry on"
    await reopened.save();
    expect(reopened.state.phase).toBe("ready");
  });

  it("waits for Wi-Fi when asked to, and goes when the person says mobile data is fine", async () => {
    const { pack, w } = await world();
    w.wifi = false;
    await pack.setInput(input());
    await pack.save();
    expect(pack.state).toMatchObject({ phase: "paused", pause: "wifi" });
    expect(packSummary(pack.state).title).toBe("Waiting for Wi-Fi");
    expect(w.ranges).toEqual([]);
    expect(pack.state.parts.tickets.status).toBe("saved"); // small things did not wait
    pack.setWifiOnly(false);
    await pack.save();
    expect(pack.state.phase).toBe("ready");
  });

  it("names the ticket that is not on the phone", async () => {
    const { pack, w } = await world();
    w.vault.delete("blob-b");
    await pack.setInput(input());
    await pack.save();
    expect(pack.state.phase).toBe("incomplete");
    expect(packSummary(pack.state).missing).toEqual(["1 file is not on this phone: Ticket b."]);
    // It turns up (the upload finished on the other phone): trying again completes the pack
    w.vault.set("blob-b", new Blob([new Uint8Array(7000) as BlobPart]));
    await pack.save();
    expect(pack.state.phase).toBe("ready");
  });

  it("catches a map that arrived damaged and fetches only the bad piece again", async () => {
    const { pack, w } = await world();
    await pack.setInput(input());
    await pack.save();
    await w.store.put(mapFileName("t1"), 1, new Blob([new Uint8Array(PIECE).fill(7) as BlobPart]));
    await pack.check();
    expect(pack.state.phase).toBe("incomplete");
    expect(packSummary(pack.state).missing).toEqual(["The map didn't arrive whole. It needs downloading again."]);
    w.ranges.length = 0;
    await pack.save();
    expect(pack.state.phase).toBe("ready");
    expect(w.ranges).toEqual([`bytes=${PIECE}-${PIECE * 2 - 1}`]);
  });

  it("stops being ready when the trip changes, and catches up by itself", async () => {
    const { pack, w } = await world();
    await pack.setInput(input());
    await pack.save();
    w.ranges.length = 0;
    w.vault.set("blob-c", new Blob([new Uint8Array(500) as BlobPart]));
    const changed = input({ trip: trip({ days: [...trip().days, { title: "Rest day", stops: [] }] }), docs: [doc("a", 3000), doc("b", 7000), doc("c", 500)] });
    await pack.setInput(changed);
    await pack.save();
    expect(pack.state.phase).toBe("ready");
    expect(pack.state.parts.plan.count).toBe(3);
    expect(pack.state.parts.tickets.count).toBe(3);
    expect(w.ranges).toEqual([]); // the stops did not move: the map was not fetched again
    expect(JSON.parse(await (await readWhole(w.store, "t1/plan.json"))!.text()).days).toHaveLength(3);
  });

  it("saves the plan again when it changed while it was being saved", async () => {
    const { pack } = await world({ server: false });
    await pack.setInput(input());
    const saving = pack.save();
    // The road between two stops comes in while the first copy is being written
    await pack.setInput(input({ trip: trip({ days: trip().days.map((d) => ({ ...d, stops: d.stops.map((x) => ({ ...x, note: "By road" })) })) }) }));
    await saving;
    expect(pack.state.phase).toBe("ready");
    expect(pack.state.parts.plan.status).toBe("saved");
  });

  it("asks for a new map when a stop moves outside the saved one", async () => {
    const { pack, w } = await world();
    await pack.setInput(input());
    await pack.save();
    const far = trip();
    far.days[1].stops[0] = { ...far.days[1].stops[0], coords: { lat: 26.0, lng: 85.0 } };
    w.manifest = { ...w.manifest, boxes: [[84, 25, 88, 29]] };
    await pack.setInput(input({ trip: far }));
    await pack.save();
    expect(w.asked).toHaveLength(2);
    expect(pack.state.phase).toBe("ready");
  });

  it("says plainly when the server is down, the area is too big, or the phone is full", async () => {
    const a = await world();
    a.w.serverStatus = 503;
    await a.pack.setInput(input());
    await a.pack.save();
    expect(packSummary(a.pack.state).missing).toEqual(["The map server didn't answer. Try again in a while."]);
    a.w.serverStatus = 200;
    await a.pack.save();
    expect(a.pack.state.phase).toBe("ready");

    const b = await world();
    b.w.serverStatus = 413;
    await b.pack.setInput(input());
    await b.pack.save();
    expect(packSummary(b.pack.state).missing).toEqual(["This trip covers too much ground for one saved map."]);

    const c = await world();
    c.w.room = 1000;
    await c.pack.setInput(input());
    await c.pack.save();
    expect(packSummary(c.pack.state).missing).toEqual(["This phone has no room for the map."]);
    expect(c.w.ranges).toEqual([]);
  });

  it("a trip with no places and no tickets is ready with just its plan", async () => {
    const { pack } = await world();
    await pack.setInput({ trip: trip({ days: [{ title: "Day 1", stops: [] }], contacts: [] }), docs: [], user: { id: "u1" } });
    expect(pack.state.parts.map.status).toBe("none");
    await pack.save();
    expect(pack.state.phase).toBe("ready");
    expect(pack.state.parts).toMatchObject({ map: { status: "none" }, tickets: { status: "none" }, contacts: { status: "none" }, plan: { status: "saved" } });
  });

  it("pausing by hand keeps what arrived", async () => {
    const { pack, w } = await world();
    await pack.setInput(input());
    const un = pack.subscribe(() => pack.state.parts.map.done >= PIECE && pack.state.phase === "saving" && pack.pause());
    await pack.save();
    un();
    expect(pack.state).toMatchObject({ phase: "paused", pause: "stopped" });
    expect(await savedBytes(w.store, mapFileName("t1"))).toBeGreaterThanOrEqual(PIECE);
    await pack.save();
    expect(pack.state.phase).toBe("ready");
  });

  it("removing a pack deletes its files and its record, and leaves the vault alone", async () => {
    const { pack, w } = await world();
    await pack.setInput(input());
    await pack.save();
    await pack.remove();
    expect(await w.store.names()).toEqual([]);
    expect(w.records.size).toBe(0);
    expect(w.vault.size).toBe(2);
    expect(pack.state.phase).toBe("idle");
    expect(pack.savedMap).toBeNull();
    expect(pack.state.parts.map.total).toBe(MAP.length); // the sizes are offered again
  });
});
