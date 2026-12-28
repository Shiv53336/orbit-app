import { describe, expect, it, vi } from "vitest";
import { browserProblem, nativeProvider, oneWatch, pluginAccess, pluginProblem, webProvider } from "./provider";
import { LocationError, type LocationProvider, type RawFix, type WatchMode } from "./types";

const pos = { coords: { latitude: 26.92, longitude: 75.82, accuracy: 12 }, timestamp: 1_000 };

describe("the browser's location", () => {
  it("says where permission stands without asking", async () => {
    const getCurrentPosition = vi.fn();
    const p = webProvider({ geolocation: { getCurrentPosition, watchPosition: vi.fn(), clearWatch: vi.fn() }, permissions: { query: async () => ({ state: "prompt" }) } });
    expect(await p.access()).toBe("ask");
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(await webProvider({}).access()).toBe("none");
  });
  it("never requests a reading once the person has said no", async () => {
    const getCurrentPosition = vi.fn();
    const p = webProvider({ geolocation: { getCurrentPosition, watchPosition: vi.fn(), clearWatch: vi.fn() }, permissions: { query: async () => ({ state: "denied" }) } });
    await expect(p.current()).rejects.toMatchObject({ kind: "denied" });
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });
  it("hands over accuracy and time with the place, and ends a watch", async () => {
    const clearWatch = vi.fn();
    const geo = {
      getCurrentPosition: (ok: (p: typeof pos) => void) => ok(pos),
      watchPosition: (ok: (p: typeof pos) => void) => (ok(pos), 7),
      clearWatch,
    };
    const p = webProvider({ geolocation: geo, permissions: { query: async () => ({ state: "granted" }) } });
    expect(await p.current()).toEqual({ lat: 26.92, lng: 75.82, accuracy: 12, timestamp: 1_000 });
    const got: RawFix[] = [];
    const stop = p.watch("share", (f) => got.push(f), () => undefined);
    expect(got).toHaveLength(1);
    stop();
    expect(clearWatch).toHaveBeenCalledWith(7);
  });
  it("reads a refusal at the browser's own question as denied", async () => {
    const geo = { getCurrentPosition: (_ok: unknown, fail: (e: { code: number }) => void) => fail({ code: 1 }), watchPosition: vi.fn(), clearWatch: vi.fn() };
    expect(await webProvider({ geolocation: geo as never, permissions: { query: async () => ({ state: "prompt" }) } }).ask()).toBe("denied");
    expect(browserProblem({ code: 3 })).toBe("timeout");
    expect(browserProblem({ code: 2 })).toBe("unavailable");
  });
});

describe("the Android plugin", () => {
  const plugin = (over: object = {}) => {
    const Geolocation = {
      checkPermissions: vi.fn(async () => ({ location: "granted", coarseLocation: "granted" })),
      requestPermissions: vi.fn(async () => ({ location: "denied", coarseLocation: "granted" })),
      getCurrentPosition: vi.fn(async () => pos),
      watchPosition: vi.fn(async (_o: object, cb: (p: typeof pos | null, e?: object) => void) => (cb(pos), "w1")),
      clearWatch: vi.fn(async () => undefined),
      ...over,
    };
    return { Geolocation, provider: nativeProvider(async () => ({ Geolocation }) as never) };
  };
  it("precise, approximate only, asked before, never asked", () => {
    expect(pluginAccess({ location: "granted", coarseLocation: "granted" })).toBe("granted");
    expect(pluginAccess({ location: "denied", coarseLocation: "granted" })).toBe("rough");
    expect(pluginAccess({ location: "denied", coarseLocation: "denied" })).toBe("denied");
    expect(pluginAccess({ location: "prompt", coarseLocation: "prompt" })).toBe("ask");
    expect(pluginAccess({ location: "prompt-with-rationale", coarseLocation: "prompt-with-rationale" })).toBe("ask");
  });
  it("its error codes", () => {
    expect(pluginProblem({ code: "OS-PLUG-GLOC-0003" })).toBe("denied");
    expect(pluginProblem({ code: "OS-PLUG-GLOC-0007" })).toBe("off");
    expect(pluginProblem({ code: "OS-PLUG-GLOC-0010" })).toBe("timeout");
    expect(pluginProblem({ code: "OS-PLUG-GLOC-0002" })).toBe("unavailable");
  });
  it("never lets the plugin ask by itself: no permission, no reading requested", async () => {
    for (const state of ["prompt", "denied"]) {
      const { Geolocation, provider } = plugin({ checkPermissions: async () => ({ location: state, coarseLocation: state }) });
      await expect(provider.current()).rejects.toBeInstanceOf(LocationError);
      const errors: LocationError[] = [];
      provider.watch("share", () => undefined, (e) => errors.push(e));
      await new Promise((r) => setTimeout(r, 0));
      expect(errors[0]?.kind).toBe("denied");
      expect(Geolocation.getCurrentPosition).not.toHaveBeenCalled();
      expect(Geolocation.watchPosition).not.toHaveBeenCalled();
    }
  });
  it("the phone's location switch is off", async () => {
    const { provider } = plugin({ checkPermissions: async () => Promise.reject({ code: "OS-PLUG-GLOC-0007" }) });
    expect(await provider.access()).toBe("off");
    await expect(provider.current()).rejects.toMatchObject({ kind: "off" });
  });
  it("approximate only: reads without asking for precise", async () => {
    const { Geolocation, provider } = plugin({ checkPermissions: async () => ({ location: "denied", coarseLocation: "granted" }) });
    await provider.current();
    expect(Geolocation.getCurrentPosition).toHaveBeenCalledWith(expect.objectContaining({ enableHighAccuracy: false }));
    expect(await provider.ask()).toBe("rough");
  });
  it("a watch asks slowly when sharing, and is ended even when stopped before it started", async () => {
    const { Geolocation, provider } = plugin();
    const got: RawFix[] = [];
    const stop = provider.watch("share", (f) => got.push(f), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(Geolocation.watchPosition).toHaveBeenCalledWith(expect.objectContaining({ interval: 20_000, enableHighAccuracy: true }), expect.any(Function));
    expect(got).toHaveLength(1);
    stop();
    await new Promise((r) => setTimeout(r, 0));
    expect(Geolocation.clearWatch).toHaveBeenCalledWith({ id: "w1" });

    const early = plugin();
    early.provider.watch("map", () => undefined, () => undefined)();
    await new Promise((r) => setTimeout(r, 0));
    expect(early.Geolocation.clearWatch).toHaveBeenCalledWith({ id: "w1" });
  });
});

describe("one watch for everything that wants readings", () => {
  function inner() {
    const p = { started: [] as WatchMode[], running: 0, reads: 0, emit: null as ((raw: RawFix) => void) | null };
    const provider: LocationProvider = {
      access: async () => "granted",
      ask: async () => "granted",
      current: async () => (p.reads++, { lat: 1, lng: 1, accuracy: 5, timestamp: 0 }),
      watch: (mode, onFix) => {
        p.started.push(mode);
        p.running++;
        p.emit = onFix;
        return () => void p.running--;
      },
    };
    return { p, provider };
  }
  const raw = (timestamp: number): RawFix => ({ lat: 26.92, lng: 75.82, accuracy: 10, timestamp });

  it("the map and sharing together use one watch, and it ends with the last of them", async () => {
    const { p, provider } = inner();
    const one = oneWatch(provider);
    const share: RawFix[] = [];
    const map: RawFix[] = [];
    const stopShare = one.watch("share", (f) => share.push(f), () => undefined);
    expect(p.started).toEqual(["share"]);
    p.emit!(raw(1));
    const stopMap = one.watch("map", (f) => map.push(f), () => undefined);
    expect(p.started).toEqual(["share", "map"]); // faster while a map is on screen
    expect(p.running).toBe(1);
    await Promise.resolve();
    expect(map).toEqual([raw(1)]); // the newcomer gets the latest reading, with its own time
    p.emit!(raw(2));
    expect([share.length, map.length]).toEqual([2, 2]);
    stopMap();
    expect(p.started).toEqual(["share", "map", "share"]); // back to the slow pace
    stopShare();
    expect(p.running).toBe(0);
  });
  it("waits only seconds for a fresh reading when the watch already has one, and the full time when it has none", async () => {
    const { p, provider } = inner();
    let t = 1_000;
    const waits: (number | undefined)[] = [];
    provider.current = async (ms) => {
      waits.push(ms);
      throw new LocationError("timeout");
    };
    const one = oneWatch(provider, () => t);
    await expect(one.current()).rejects.toMatchObject({ kind: "timeout" });
    one.watch("map", () => undefined, () => undefined);
    p.emit!(raw(900));
    t += 60_000;
    expect(await one.current()).toEqual(raw(900)); // its own time, so it is never shown as new
    await one.current(1_000);
    expect(waits).toEqual([undefined, 4_000, 1_000]);
  });
  it("a reading asked for while watching reuses a moment-old one, and nothing is remembered after the watch ends", async () => {
    const { p, provider } = inner();
    let t = 1_000;
    const one = oneWatch(provider, () => t);
    const stop = one.watch("share", () => undefined, () => undefined);
    p.emit!(raw(900));
    expect(await one.current()).toEqual(raw(900));
    t += 6_000;
    await one.current();
    expect(p.reads).toBe(1);
    // The phone doesn't answer a second question while it is watched: the watch's reading stands in, time and all
    provider.current = async () => {
      throw new LocationError("timeout");
    };
    expect(await one.current()).toEqual(raw(900));
    provider.current = async () => {
      throw new LocationError("denied");
    };
    await expect(one.current()).rejects.toMatchObject({ kind: "denied" });
    stop();
    const later: RawFix[] = [];
    one.watch("share", (f) => later.push(f), () => undefined);
    await Promise.resolve();
    expect(later).toEqual([]);
  });
});
