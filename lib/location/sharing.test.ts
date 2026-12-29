import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agree, consentText, hasAgreed, savedOn, seesPositions, shareWindow, viewerNames, withdraw, CONSENT_VERSION } from "./consent";
import { Sharer, type ShareState } from "./sharing";
import { LocalLocationStore, type LocationStore, type Outgoing, type SendResult, type ShareKey } from "./store";
import { LocationError, type LocationAccess, type LocationProvider, type RawFix } from "./types";
import type { Trip } from "../types";

const HAWA = { lat: 26.9239, lng: 75.8267 };
const north = (m: number) => ({ lat: HAWA.lat + m / 111_320, lng: HAWA.lng });
/** 12 January 2027, 4 pm, on day 2 of a 3-day trip */
const START = new Date(2027, 0, 12, 16, 0, 0).getTime();
const trip = {
  id: "t",
  startDate: "2027-01-11",
  days: [{ title: "", stops: [] }, { title: "", stops: [] }, { title: "", stops: [] }],
  ownerId: "agency",
  agency: { ownerId: "agency", name: "Sahyadri Tours", leaders: ["ravi"] },
  members: [
    { id: "m0", name: "Sahyadri Desk", color: "sky", userId: "agency", role: "owner" },
    { id: "m1", name: "Ravi Kulkarni", color: "sky", userId: "ravi", role: "member" },
    { id: "m2", name: "Asha Rao", color: "sky", userId: "asha", role: "member" },
  ],
} as unknown as Trip;
const KEY: ShareKey = { tripId: "t", uid: "asha", audience: "leader" };

/** A phone whose position and permission the test sets. */
function phone(access: LocationAccess = "granted") {
  const p = {
    access,
    afterAsk: "granted" as LocationAccess,
    place: HAWA as { lat: number; lng: number } | null,
    accuracy: 10,
    asks: 0,
    readings: 0,
    watching: 0,
    emit: null as ((raw: RawFix) => void) | null,
    raw: (): RawFix => ({ ...(p.place ?? HAWA), accuracy: p.accuracy, timestamp: Date.now() }),
    /** The phone delivers a reading, as a watch does */
    tell: () => p.emit?.(p.raw()),
  };
  const provider: LocationProvider = {
    access: async () => p.access,
    ask: async () => (p.asks++, (p.access = p.afterAsk)),
    current: async () => {
      p.readings++;
      if (!p.place) throw new LocationError("timeout");
      return p.raw();
    },
    watch: (_mode, onFix) => {
      p.watching++;
      p.emit = onFix;
      return () => {
        p.watching--;
        p.emit = null;
      };
    },
  };
  return { p, provider };
}

/** A store that records what was asked of it. */
function server() {
  const s = { starts: [] as Outgoing[], sends: [] as Outgoing[], stops: 0, answer: "ok" as SendResult };
  const store: LocationStore = {
    start: async (_k, pos) => (s.answer === "ok" && s.starts.push(pos), s.answer),
    send: async (_k, pos) => (s.answer === "ok" && s.sends.push(pos), s.answer),
    stop: async () => void s.stops++,
    listenPositions: () => () => undefined,
    listenBeacons: () => () => undefined,
    clearPositions: async () => undefined,
  };
  return { s, store };
}

function setup(access: LocationAccess = "granted", uid = "asha", agreed = true) {
  if (agreed) agree(uid, "t", "leader", START);
  const { p, provider } = phone(access);
  const { s, store } = server();
  const screen = { visible: true, listeners: new Set<() => void>() };
  const show = (visible: boolean) => {
    screen.visible = visible;
    for (const l of [...screen.listeners]) l();
  };
  const make = () => new Sharer({ ...KEY, uid }, { provider, store, visible: () => screen.visible, onVisibility: (cb) => (screen.listeners.add(cb), () => void screen.listeners.delete(cb)) });
  const sharer = make();
  const states: ShareState[] = [];
  sharer.subscribe((st) => states.push(st));
  return { p, s, sharer, show, make, states, window: shareWindow(trip, new Date())! };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
let n = 0;
/** Each test is its own person, so what one "phone" remembered doesn't reach the next */
const someone = () => `asha${++n}`;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});
afterEach(() => vi.useRealTimers());

describe("saying yes", () => {
  it("is per person and per trip, and off until given", () => {
    const uid = someone();
    expect(hasAgreed(uid, "t", "leader")).toBe(false);
    agree(uid, "t", "leader", START);
    expect(hasAgreed(uid, "t", "leader")).toBe(true);
    expect(hasAgreed(uid, "other-trip", "leader")).toBe(false);
    expect(hasAgreed(uid, "t", "group")).toBe(false);
    expect(hasAgreed(someone(), "t", "leader")).toBe(false);
    withdraw(uid, "t", "leader");
    expect(hasAgreed(uid, "t", "leader")).toBe(false);
    expect(CONSENT_VERSION).toBeGreaterThan(0);
  });
  it("the screen says what is shared, who sees it, when it stops and that it can be turned off", () => {
    const t = consentText("leader", trip);
    const all = [t.title, t.lead, ...t.points.map((x) => `${x.title}: ${x.text}`), t.next].join("\n");
    expect(all).toContain("while Orbit is open on your screen");
    expect(all).toContain("Only Sahyadri Tours and Ravi, who run this trip. Other travellers never see it.");
    expect(all).toContain("When you turn it off, when your leader ends the day's tour, at midnight at the latest, and for good when the trip ends.");
    expect(all).toContain("Only your latest position");
    expect(all).toContain("turn sharing off at any time with one tap");
    expect(all).toContain("Your phone will ask for permission next");
    expect(consentText("group", trip).points[1].text).toBe("Everyone on this trip, and nobody else.");
  });
  it("only the people who run the trip see positions", () => {
    expect(seesPositions(trip, "agency")).toBe(true);
    expect(seesPositions(trip, "ravi")).toBe(true);
    expect(seesPositions(trip, "asha")).toBe(false);
    expect(viewerNames({ ...trip, agency: null, ownerId: "asha" })).toBe("Asha");
  });
  it("sharing is only for today, while the trip is running", () => {
    expect(shareWindow(trip, new Date(START))).toEqual({ day: 2, date: "2027-01-12", until: new Date(2027, 0, 13).getTime() });
    expect(shareWindow(trip, new Date(2027, 0, 10, 12))).toBeNull();
    expect(shareWindow(trip, new Date(2027, 0, 14, 0, 1))).toBeNull();
  });
});

describe("sharing with the leader", () => {
  it("is never on by default: showing the marker reads nothing, asks nothing and sends nothing", async () => {
    const { p, s, sharer, window } = setup("ask", someone());
    sharer.hold(window);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(sharer.state.on).toBe(false);
    expect([p.asks, p.readings, p.watching, s.starts.length, s.sends.length]).toEqual([0, 0, 0, 0, 0]);
  });
  it("does not start without the person's yes on this trip", async () => {
    const { p, s, sharer, window } = setup("granted", someone(), false);
    sharer.hold(window);
    expect(await sharer.start(window)).toBe("closed");
    expect([p.asks, p.readings, s.starts.length]).toEqual([0, 0, 0]);
  });
  it("turning it on asks the phone once, then sends the position with its accuracy, its age and the day's end", async () => {
    const { p, s, sharer, window } = setup("ask", someone());
    sharer.hold(window);
    expect(await sharer.start(window)).toBe("on");
    expect(p.asks).toBe(1);
    expect(s.starts).toEqual([{ ...HAWA, accuracy: 10, fixAge: 0, until: window.until, day: "2027-01-12" }]);
    expect(sharer.state).toMatchObject({ on: true, lastSentAt: START });
    expect(savedOn(sharer.key.uid, "t", "leader", Date.now())).toMatchObject({ date: "2027-01-12" });
  });
  it("a no at the phone's question leaves it off, and Orbit does not ask again by itself", async () => {
    const { p, s, sharer, window, make } = setup("ask", someone());
    p.afterAsk = "denied";
    sharer.hold(window);
    expect(await sharer.start(window)).toBe("denied");
    expect(sharer.state.on).toBe(false);
    expect(s.starts).toHaveLength(0);
    // Opening the trip again, as often as you like: no question, no reading
    for (let i = 0; i < 3; i++) make().hold(window);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(p.asks).toBe(1);
    expect(p.readings).toBe(0);
  });
  it("says why it could not start: location switched off, no reading, no signal, no trip today", async () => {
    const off = setup("off", someone());
    expect(await off.sharer.start(off.window)).toBe("off");
    const lost = setup("granted", someone());
    lost.p.place = null;
    expect(await lost.sharer.start(lost.window)).toBe("no-position");
    const signal = setup("granted", someone());
    signal.s.answer = "offline";
    expect(await signal.sharer.start(signal.window)).toBe("no-signal");
    expect(signal.sharer.state.on).toBe(false);
    expect(await setup("granted", someone()).sharer.start(null)).toBe("closed");
  });
  it("a place the phone only remembers is not sent as where you are", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    p.raw = () => ({ ...HAWA, accuracy: 10, timestamp: Date.now() - 3_600_000 });
    expect(await sharer.start(window)).toBe("no-position");
    expect(s.starts).toHaveLength(0);
  });
  it("standing still sends once a minute, not more", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    for (let i = 0; i < 60; i++) {
      await vi.advanceTimersByTimeAsync(10_000);
      p.tell();
    }
    await settle();
    expect(s.sends.length).toBeGreaterThanOrEqual(9);
    expect(s.sends.length).toBeLessThanOrEqual(10); // ten minutes
  });
  it("moving about 50 m sends sooner, but not more than every 15 seconds", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    await vi.advanceTimersByTimeAsync(10_000);
    p.place = north(70);
    p.tell();
    await settle();
    expect(s.sends).toHaveLength(0); // 10 s after the first
    await vi.advanceTimersByTimeAsync(8_000);
    p.tell();
    await settle();
    expect(s.sends).toHaveLength(1);
    expect(s.sends[0].lat).toBeCloseTo(north(70).lat, 6);
  });
  it("a move seen too soon after the last send still goes out, even if no new reading follows", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    await vi.advanceTimersByTimeAsync(5_000);
    p.place = north(400);
    p.tell(); // 5 s after the first send: held back
    await settle();
    expect(s.sends).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(16_000); // the phone gives nothing more
    expect(s.sends).toHaveLength(1);
    expect(s.sends[0].lat).toBeCloseTo(north(400).lat, 6);
    expect(s.sends[0].fixAge).toBe(15_000); // and it says how old the reading is
  });
  it("a phone that can't give a reading for a while says so, without ending sharing", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    p.place = null;
    await vi.advanceTimersByTimeAsync(70_000);
    expect(sharer.state.paused).toBeUndefined(); // one missed reading
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sharer.state).toMatchObject({ on: true, paused: "no-position" });
    expect(s.sends).toHaveLength(0);
    p.place = HAWA;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.sends).toHaveLength(1);
    expect(sharer.state.paused).toBeUndefined();
  });
  it("stops reading the position the moment the app is hidden, and picks up when it is back", async () => {
    const { p, s, sharer, window, show } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    expect(p.watching).toBe(1);
    show(false);
    expect(p.watching).toBe(0);
    expect(sharer.state).toMatchObject({ on: true, paused: "hidden" });
    const before = [p.readings, s.sends.length];
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect([p.readings, s.sends.length]).toEqual(before);
    show(true);
    await settle();
    expect(p.watching).toBe(1);
    expect(s.sends.length).toBe(before[1] + 1);
    expect(sharer.state.paused).toBeUndefined();
  });
  it("reads nothing when no marker is on screen", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    const release = sharer.hold(window);
    await sharer.start(window);
    release();
    expect(p.watching).toBe(0);
    const sent = s.sends.length;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(s.sends.length).toBe(sent);
  });
  it("turning it off stops reading and deletes the stored position", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    await sharer.stop();
    expect(p.watching).toBe(0);
    expect(s.stops).toBe(1);
    expect(sharer.state).toEqual({ on: false });
    expect(savedOn(sharer.key.uid, "t", "leader", Date.now())).toBeNull();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(s.sends).toHaveLength(0);
  });
  it("stops by itself at midnight and deletes the stored position", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    await vi.advanceTimersByTimeAsync(window.until - START + 30_000);
    expect(sharer.state).toEqual({ on: false, ended: "day-over" });
    expect(p.watching).toBe(0);
    expect(s.stops).toBe(1);
    // It does not come back on the next day by itself
    const sent = s.sends.length;
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(s.sends.length).toBe(sent);
  });
  it("stops when the leader ends the day (the stored position is gone)", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    s.answer = "gone";
    await vi.advanceTimersByTimeAsync(61_000);
    p.tell();
    await settle();
    expect(sharer.state).toEqual({ on: false, ended: "ended-by-leader" });
    expect(p.watching).toBe(0);
    expect(savedOn(sharer.key.uid, "t", "leader", Date.now())).toBeNull();
  });
  it("with no signal nothing is kept to send later", async () => {
    const { p, s, sharer, window } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    s.answer = "offline";
    await vi.advanceTimersByTimeAsync(61_000);
    p.tell();
    await settle();
    expect(sharer.state).toMatchObject({ on: true, paused: "no-signal" });
    await vi.advanceTimersByTimeAsync(5_000);
    p.place = north(150);
    p.tell();
    await vi.advanceTimersByTimeAsync(5_000);
    s.answer = "ok";
    p.place = north(300);
    p.tell();
    await settle();
    // What goes once the signal is back is the position now, not the ones that were missed
    expect(s.sends).toHaveLength(1);
    expect(s.sends[0].lat).toBeCloseTo(north(300).lat, 6);
    expect(sharer.state.paused).toBeUndefined();
  });
  it("'only this time': when the phone takes permission back, it waits for a tap and never asks by itself", async () => {
    const { p, s, sharer, window, show } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    show(false);
    p.access = "ask";
    show(true);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(sharer.state).toMatchObject({ on: true, paused: "permission" });
    expect([p.asks, p.watching, s.sends.length]).toEqual([0, 0, 0]);
    await sharer.allow(); // the person tapped Allow on the marker
    await settle();
    expect(p.asks).toBe(1);
    expect(p.watching).toBe(1);
    expect(sharer.state.paused).toBeUndefined();
  });
  it("refused for good: says so, so the marker can point to the phone's settings, and goes on once it is allowed there", async () => {
    const { p, sharer, window, show } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    show(false);
    p.access = "denied";
    show(true);
    await settle();
    expect(sharer.state).toMatchObject({ on: true, paused: "permission", blocked: true });
    await sharer.allow(); // a tap changes nothing, and it still says where to go
    await settle();
    expect(p.asks).toBe(0);
    expect(sharer.state).toMatchObject({ paused: "permission", blocked: true });
    show(false);
    p.access = "granted";
    show(true);
    await settle();
    expect(sharer.state.paused).toBeUndefined();
    expect(sharer.state.blocked).toBeUndefined();
    expect(p.watching).toBe(1);
  });
  it("still able to ask: not called refused for good", async () => {
    const { p, sharer, window, show } = setup("granted", someone());
    sharer.hold(window);
    await sharer.start(window);
    show(false);
    p.access = "ask";
    show(true);
    await settle();
    expect(sharer.state.paused).toBe("permission");
    expect(sharer.state.blocked).toBeUndefined();
  });
  it("approximate location only: it still works, and says the leader sees an area", async () => {
    const { p, sharer, window } = setup("rough", someone());
    p.accuracy = 1800;
    sharer.hold(window);
    expect(await sharer.start(window)).toBe("on");
    expect(sharer.state.rough).toBe(true);
  });
  it("opened again the same day: still on, with its marker, and it only updates the record", async () => {
    const uid = someone();
    const first = setup("granted", uid);
    first.sharer.hold(first.window);
    await first.sharer.start(first.window);
    vi.setSystemTime(START + 2 * 3_600_000);
    const again = setup("granted", uid);
    again.sharer.hold(again.window);
    await settle();
    expect(again.sharer.state.on).toBe(true);
    expect(again.s.starts).toHaveLength(0);
    expect(again.s.sends).toHaveLength(1);
    expect(again.p.asks).toBe(0);
  });
  it("opened again the next day: off, and yesterday's stored position is taken away", async () => {
    const uid = someone();
    const first = setup("granted", uid);
    first.sharer.hold(first.window);
    await first.sharer.start(first.window);
    vi.setSystemTime(START + 20 * 3_600_000);
    const again = setup("granted", uid);
    again.sharer.hold(shareWindow(trip, new Date()));
    await settle();
    expect(again.sharer.state).toEqual({ on: false, ended: "day-over" });
    expect(again.s.stops).toBe(1);
    expect([again.p.readings, again.p.watching]).toEqual([0, 0]);
  });
});

describe("without the cloud", () => {
  it("keeps one position per person, replaces it, and forgets it on stop", async () => {
    const store = new LocalLocationStore();
    const pos: Outgoing = { ...HAWA, accuracy: 10, fixAge: 0, until: START + 3_600_000, day: "2027-01-12" };
    const seen: number[] = [];
    const off = store.listenPositions("t", (l) => seen.push(l.length));
    expect(await store.send(KEY, pos)).toBe("gone"); // nothing to update yet
    expect(await store.start(KEY, pos)).toBe("ok");
    expect(await store.send(KEY, { ...pos, ...north(100) })).toBe("ok");
    let latest: { lat: number }[] = [];
    store.listenPositions("t", (l) => (latest = l))();
    expect(latest).toHaveLength(1);
    expect(latest[0].lat).toBeCloseTo(north(100).lat, 6);
    await store.clearPositions("t");
    expect(await store.send(KEY, pos)).toBe("gone");
    await store.start(KEY, pos);
    await store.stop(KEY);
    off();
    expect(seen[seen.length - 1]).toBe(0);
    // A position past its day is not handed out
    await store.start(KEY, { ...pos, until: START - 1 });
    store.listenPositions("t", (l) => (latest = l))();
    expect(latest).toHaveLength(0);
  });
});
