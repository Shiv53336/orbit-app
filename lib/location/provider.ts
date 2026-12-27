import { isNative } from "../native";
import { LocationError, type LocationAccess, type LocationProblem, type LocationProvider, type RawFix, type WatchMode } from "./types";

/**
 * One reading of the phone's position, over the browser's geolocation on the web and the Capacitor
 * Geolocation plugin in the Android app. Foreground only: there is no background mode here, and callers
 * stop every watch when the app is hidden (lib/location/sharing.ts, useMyPosition).
 *
 * The plugin asks for permission by itself when a reading is requested without it. Orbit must not ask
 * out of the blue, so `current` and `watch` check first and fail with "denied" instead.
 */

/** How often a watch asks for a reading (ms). Android only: a browser decides for itself. */
const INTERVAL: Record<WatchMode, { interval: number; fastest: number }> = {
  map: { interval: 5_000, fastest: 3_000 },
  share: { interval: 20_000, fastest: 10_000 },
};

interface BrowserPosition {
  coords: { latitude: number; longitude: number; accuracy: number | null | undefined };
  timestamp: number;
}

const toRaw = (p: BrowserPosition): RawFix => ({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, timestamp: p.timestamp });

/** The browser's error codes: 1 denied, 2 unavailable, 3 timeout. */
export function browserProblem(err: { code?: number } | null | undefined): LocationProblem {
  return err?.code === 1 ? "denied" : err?.code === 3 ? "timeout" : "unavailable";
}

/** The plugin's error codes (GeolocationErrors.kt): OS-PLUG-GLOC-0003 denied, 0007 location switched off, 0010 timeout… */
export function pluginProblem(err: { code?: string; message?: string } | null | undefined): LocationProblem {
  const n = Number(/(\d{4})\s*$/.exec(String(err?.code ?? ""))?.[1] ?? NaN);
  if (n === 3) return "denied";
  if (n === 7 || n === 9 || n === 17) return "off";
  if (n === 10) return "timeout";
  if (/denied/i.test(err?.message ?? "")) return "denied";
  return "unavailable";
}

/** What the plugin's permission answer means for Orbit. Precise wins; approximate alone is "rough". */
export function pluginAccess(status: { location?: string; coarseLocation?: string }): LocationAccess {
  if (status.location === "granted") return "granted";
  if (status.coarseLocation === "granted") return "rough";
  return status.location === "denied" ? "denied" : "ask";
}

interface Geo {
  getCurrentPosition(ok: (p: BrowserPosition) => void, fail: (e: { code?: number }) => void, opts?: object): void;
  watchPosition(ok: (p: BrowserPosition) => void, fail: (e: { code?: number }) => void, opts?: object): number;
  clearWatch(id: number): void;
}

/** The browser. `nav` is passed in by tests. */
export function webProvider(nav: { geolocation?: Geo; permissions?: { query(d: { name: "geolocation" }): Promise<{ state: string }> } } | undefined = typeof navigator === "undefined" ? undefined : (navigator as never)): LocationProvider {
  const geo = nav?.geolocation;
  const access = async (): Promise<LocationAccess> => {
    if (!geo) return "none";
    try {
      const state = (await nav!.permissions!.query({ name: "geolocation" })).state;
      return state === "granted" ? "granted" : state === "denied" ? "denied" : "ask";
    } catch {
      return "ask"; // a browser that can't say: it asks when a reading is requested
    }
  };
  const read = (timeoutMs: number) =>
    new Promise<RawFix>((resolve, reject) => {
      if (!geo) return reject(new LocationError("unavailable"));
      geo.getCurrentPosition(
        (p) => resolve(toRaw(p)),
        (e) => reject(new LocationError(browserProblem(e))),
        { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs },
      );
    });
  return {
    access,
    // A browser has no separate question: it asks at the first reading
    ask: async () => {
      if (!geo) return "none";
      try {
        await read(20_000);
        return "granted";
      } catch (e) {
        return (e as LocationError).kind === "denied" ? "denied" : access();
      }
    },
    current: async (timeoutMs = 20_000) => {
      if ((await access()) === "denied") throw new LocationError("denied");
      return read(timeoutMs);
    },
    watch: (_mode, onFix, onError) => {
      if (!geo) {
        onError(new LocationError("unavailable"));
        return () => undefined;
      }
      const id = geo.watchPosition(
        (p) => onFix(toRaw(p)),
        (e) => onError(new LocationError(browserProblem(e))),
        { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
      );
      return () => geo.clearWatch(id);
    },
  };
}

/** The Android app. The plugin is loaded only when location is first used. */
export function nativeProvider(load: () => Promise<typeof import("@capacitor/geolocation")> = () => import("@capacitor/geolocation")): LocationProvider {
  const access = async (): Promise<LocationAccess> => {
    try {
      const { Geolocation } = await load();
      return pluginAccess(await Geolocation.checkPermissions());
    } catch (e) {
      return pluginProblem(e as { code?: string }) === "off" ? "off" : "none";
    }
  };
  const allowed = async () => {
    const a = await access();
    if (a === "granted" || a === "rough") return a;
    throw new LocationError(a === "off" ? "off" : a === "none" ? "unavailable" : "denied");
  };
  return {
    access,
    ask: async () => {
      try {
        const { Geolocation } = await load();
        return pluginAccess(await Geolocation.requestPermissions({ permissions: ["location"] }));
      } catch (e) {
        return pluginProblem(e as { code?: string }) === "off" ? "off" : "none";
      }
    },
    current: async (timeoutMs = 20_000) => {
      const a = await allowed();
      const { Geolocation } = await load();
      try {
        const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: a === "granted", maximumAge: 0, timeout: timeoutMs });
        return toRaw(p);
      } catch (e) {
        throw new LocationError(pluginProblem(e as { code?: string }));
      }
    },
    watch: (mode, onFix, onError) => {
      let stopped = false;
      let id: string | null = null;
      const clear = (watchId: string) => void load().then(({ Geolocation }) => Geolocation.clearWatch({ id: watchId })).catch(() => undefined);
      void (async () => {
        try {
          const a = await allowed();
          const { Geolocation } = await load();
          const { interval, fastest } = INTERVAL[mode];
          const watchId = await Geolocation.watchPosition({ enableHighAccuracy: a === "granted", maximumAge: 0, timeout: 30_000, interval, minimumUpdateInterval: fastest }, (p, err) => {
            if (stopped) return;
            if (p) onFix(toRaw(p));
            else if (err) onError(new LocationError(pluginProblem(err)));
          });
          // Stopped while the watch was still starting: end it now, or it would run unseen
          if (stopped) clear(watchId);
          else id = watchId;
        } catch (e) {
          if (!stopped) onError(e instanceof LocationError ? e : new LocationError(pluginProblem(e as { code?: string })));
        }
      })();
      return () => {
        stopped = true;
        if (id) clear(id);
        id = null;
      };
    },
  };
}

/** How long to ask for a fresh reading when the running watch already has one (a phone standing still may not answer). */
const WAIT_WITH_READING_MS = 4_000;

/**
 * One watch on the phone however many parts of Orbit want readings (my dot on the map and sharing at the
 * same time): a second watch costs battery, and some phones give a new watch nothing until the position
 * changes. A newcomer gets the latest reading at once, with its own time, so it is never passed off as newer
 * than it is. The watch runs at the faster pace only while a map wants it, and ends with its last listener.
 */
export function oneWatch(inner: LocationProvider, now: () => number = Date.now): LocationProvider {
  type Listener = { mode: WatchMode; onFix: (raw: RawFix) => void; onError: (e: LocationError) => void };
  const listeners = new Set<Listener>();
  let stop: (() => void) | null = null;
  let running: WatchMode | null = null;
  let latest: { raw: RawFix; receivedAt: number } | null = null;
  const sync = () => {
    const want: WatchMode | null = !listeners.size ? null : [...listeners].some((l) => l.mode === "map") ? "map" : "share";
    if (want === running) return;
    stop?.();
    stop = null;
    running = want;
    if (!want) return void (latest = null);
    stop = inner.watch(
      want,
      (raw) => {
        latest = { raw, receivedAt: now() };
        for (const l of [...listeners]) l.onFix(raw);
      },
      (e) => {
        for (const l of [...listeners]) l.onError(e);
      },
    );
  };
  return {
    access: () => inner.access(),
    ask: () => inner.ask(),
    current: async (timeoutMs) => {
      if (latest && now() - latest.receivedAt < 5_000) return latest.raw;
      try {
        // With a reading in hand, don't keep someone waiting for a better one: the watch passes it on when it comes
        return await inner.current(latest ? Math.min(timeoutMs ?? WAIT_WITH_READING_MS, WAIT_WITH_READING_MS) : timeoutMs);
      } catch (e) {
        // A phone standing still may not answer a second question while it is being watched: the watch's
        // last reading stands in, with its own time, so whoever uses it sees how old it is
        const have = latest;
        if (have && e instanceof LocationError && (e.kind === "timeout" || e.kind === "unavailable")) return have.raw;
        throw e;
      }
    },
    watch: (mode, onFix, onError) => {
      const l: Listener = { mode, onFix, onError };
      listeners.add(l);
      const have = latest;
      if (have) void Promise.resolve().then(() => listeners.has(l) && onFix(have.raw));
      sync();
      return () => {
        listeners.delete(l);
        sync();
      };
    },
  };
}

let instance: LocationProvider | null = null;

/** The phone's location for this build. */
export function locationProvider(): LocationProvider {
  if (!instance) instance = oneWatch(isNative() ? nativeProvider() : webProvider());
  return instance;
}

/** Tests and the browser check: put another provider in its place (null puts the real one back). */
export function setLocationProvider(p: LocationProvider | null): void {
  instance = p;
}
