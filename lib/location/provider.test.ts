import { describe, expect, it, vi } from "vitest";
import { browserProblem, nativeProvider, pluginAccess, pluginProblem, webProvider } from "./provider";
import { LocationError, type RawFix } from "./types";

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
