import { hasAgreed, markOff, markOn, savedExpired, savedOn, type ShareWindow } from "./consent";
import { cleanFix, MAX_FIX_AGE_MS, pickFix, shouldSend, SEND_EVERY_MS, type Arrival } from "./fixes";
import type { LocationStore, Outgoing, ShareKey } from "./store";
import type { Fix, LocationAccess, LocationError, LocationProvider, RawFix } from "./types";

/**
 * Sharing a position while Orbit is open (uses b and c). One Sharer per person, trip and audience.
 *
 * What it promises, and the tests hold it to:
 *  - it starts only from start(), which a tap calls after the consent screen
 *  - it never shows the phone's permission question by itself
 *  - it reads the position and sends only while the app is on screen AND a marker that says
 *    "Sharing your location" is on screen (hold()); hidden, it stops reading at once
 *  - at most one send a minute, or sooner after moving about 50 m
 *  - it stops by itself when the day ends, when the leader ends the day, and when the server refuses
 *  - stopping deletes the stored position
 */

/** Why sharing is on but nothing is being sent right now. */
export type SharePause = "hidden" | "permission" | "location-off" | "no-position" | "no-signal";
/** Why sharing went off without the person turning it off. */
export type ShareEnd = "day-over" | "ended-by-leader" | "refused";

export interface ShareState {
  on: boolean;
  /** start() is working */
  busy?: boolean;
  paused?: SharePause;
  /** With paused "permission": the phone won't ask again, so only its own settings can allow it */
  blocked?: boolean;
  ended?: ShareEnd;
  /** The phone gives only an approximate place: the leader sees an area, not a point */
  rough?: boolean;
  /** This phone's clock (ms) */
  lastSentAt?: number;
}

/** on, or why not: the person said no, the phone's location is switched off, no location on this device, no reading, no signal, or no trip day to share on. */
export type StartResult = "on" | "denied" | "off" | "none" | "no-position" | "no-signal" | "closed";

export interface SharerDeps {
  provider: LocationProvider;
  store: LocationStore | Promise<LocationStore>;
  now?: () => number;
  /** Whether the app is on screen, and a way to hear when that changes */
  visible?: () => boolean;
  onVisibility?: (cb: () => void) => () => void;
}

const TICK_MS = 20_000;
const usable = (a: LocationAccess) => a === "granted" || a === "rough";

export class Sharer {
  state: ShareState = { on: false };
  private listeners = new Set<(s: ShareState) => void>();
  private holders = 0;
  private window: ShareWindow | null = null;
  private kind: "leader" | "bus" | undefined;
  private stopWatch: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private offVisibility: (() => void) | null = null;
  private best: Fix | null = null;
  private arrival: Arrival | null = null;
  private last: { fix: Fix; sentAt: number } | null = null;
  private sending = false;
  private asking = false;
  private now: () => number;
  private visible: () => boolean;

  constructor(
    readonly key: ShareKey,
    private deps: SharerDeps,
  ) {
    this.now = deps.now ?? Date.now;
    this.visible = deps.visible ?? onScreen;
  }

  subscribe(cb: (s: ShareState) => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  private set(next: ShareState) {
    this.state = next;
    for (const l of [...this.listeners]) l(next);
  }

  /**
   * A marker for this sharing is on screen. Sharing that was left on earlier today picks up again
   * (a marker is showing, so the person can see it and stop it); with no marker nothing is read or sent.
   */
  hold(window: ShareWindow | null): () => void {
    this.window = window;
    this.holders++;
    if (this.holders === 1) {
      const onVisibility = this.deps.onVisibility ?? defaultVisibility;
      this.offVisibility = onVisibility(() => (this.visible() ? void this.run() : this.pause("hidden")));
      void this.resume();
    }
    return () => {
      this.holders--;
      if (this.holders > 0) return;
      this.offVisibility?.();
      this.offVisibility = null;
      this.pause("hidden");
    };
  }

  private async resume() {
    const { tripId, uid, audience } = this.key;
    const now = this.now();
    if (savedExpired(uid, tripId, audience, now)) {
      // Left on when its day ended: take the stored position away now
      markOff(uid, tripId, audience);
      void (await this.deps.store).stop(this.key);
      return this.set({ on: false, ended: "day-over" });
    }
    const on = savedOn(uid, tripId, audience, now);
    if (!on || this.state.on) return;
    this.window = this.window ?? { day: 0, date: on.date, until: on.until };
    this.kind = on.kind;
    this.set({ on: true, paused: "hidden" });
    await this.run();
  }

  /** From a tap, after the consent screen. May show the phone's permission question, once. */
  async start(window: ShareWindow | null, kind?: "leader" | "bus"): Promise<StartResult> {
    if (!window || this.now() >= window.until) return "closed";
    // Never without the person's yes on this trip (the consent screen records it)
    if (!hasAgreed(this.key.uid, this.key.tripId, this.key.audience)) return "closed";
    if (this.state.busy) return "closed";
    this.set({ on: false, busy: true });
    const fail = (r: StartResult): StartResult => (this.set({ on: false }), r);
    try {
      let access = await this.deps.provider.access();
      if (access === "ask") access = await this.deps.provider.ask();
      if (!usable(access)) return fail(access === "off" ? "off" : access === "none" ? "none" : "denied");
      let fix: Fix | null = null;
      try {
        fix = cleanFix(await this.deps.provider.current(), this.now());
      } catch (e) {
        const kind = (e as LocationError).kind;
        if (kind === "denied" || kind === "off") return fail(kind);
      }
      if (!fix) return fail("no-position");
      this.window = window;
      this.kind = kind;
      const sent = await (await this.deps.store).start(this.key, this.outgoing(fix));
      if (sent !== "ok") return fail(sent === "offline" ? "no-signal" : "closed");
      const now = this.now();
      this.best = fix;
      this.last = { fix, sentAt: now };
      markOn(this.key.uid, this.key.tripId, this.key.audience, { date: window.date, until: window.until, ...(kind ? { kind } : {}) });
      this.set({ on: true, rough: access === "rough", lastSentAt: now });
      await this.run();
      return "on";
    } catch {
      return fail("no-position");
    }
  }

  /** The person turns it off: stops reading and deletes the stored position. */
  async stop(): Promise<void> {
    this.pause("hidden");
    markOff(this.key.uid, this.key.tripId, this.key.audience);
    this.best = this.last = null;
    this.set({ on: false });
    await (await this.deps.store).stop(this.key);
  }

  /**
   * The person tapped "Allow" on a paused marker: the only other place the phone's question may show. When the answer
   * is no, or the phone won't ask any more, the state says `blocked` and the marker says where to change it.
   */
  async allow(): Promise<void> {
    if (!this.state.on || this.asking) return;
    this.asking = true;
    let answer: LocationAccess | null = null;
    try {
      answer = await this.deps.provider.access();
      if (answer === "ask") answer = await this.deps.provider.ask();
    } finally {
      this.asking = false;
    }
    await this.run();
    // Some browsers go on saying "ask" after a no, and never show the question again
    if (answer === "denied" && this.state.paused === "permission" && !this.state.blocked) this.set({ ...this.state, blocked: true });
  }

  private watching(): boolean {
    return this.stopWatch !== null;
  }

  private outgoing(fix: Fix): Outgoing {
    const w = this.window!;
    return { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, fixAge: Math.max(0, this.now() - fix.at), until: w.until, day: w.date, ...(this.kind ? { kind: this.kind } : {}) };
  }

  private pause(why: SharePause) {
    this.stopWatch?.();
    this.stopWatch = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.state.on && this.state.paused !== why) this.set({ ...this.state, paused: why });
  }

  private async end(reason: ShareEnd) {
    this.pause("hidden");
    markOff(this.key.uid, this.key.tripId, this.key.audience);
    this.best = this.last = null;
    this.set({ on: false, ended: reason });
    // Ended by the leader: it is gone already. Otherwise take it away (the server refuses reads after the day anyway).
    if (reason !== "ended-by-leader") await (await this.deps.store).stop(this.key);
  }

  /** Reads and sends, while sharing is on, a marker is showing and the app is on screen. */
  private async run() {
    if (!this.state.on || this.holders === 0 || !this.visible()) return;
    if (!this.window || this.now() >= this.window.until) return this.end("day-over");
    if (this.stopWatch) return;
    const access = await this.deps.provider.access();
    if (!this.state.on || this.holders === 0 || !this.visible() || this.stopWatch) return;
    // Permission went away ("only this time", or changed in settings): wait for the person, never ask unprompted
    // "denied": the phone will not ask again, only its settings can change it (`blocked`)
    if (!usable(access)) return this.set({ ...this.state, paused: access === "off" ? "location-off" : "permission", blocked: access === "denied" || undefined });
    this.set({ on: true, rough: access === "rough", lastSentAt: this.state.lastSentAt });
    this.stopWatch = this.deps.provider.watch(
      "share",
      (raw) => this.onRaw(raw),
      (e) => this.onProblem(e),
    );
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    void this.tick();
  }

  private onProblem(e: LocationError) {
    if (e.kind === "denied") this.pause("permission");
    else if (e.kind === "off") this.pause("location-off");
    // One missed reading is nothing; say so only once the last good one is too old to stand for now
    else if (this.state.on && !this.state.paused && (!this.best || this.now() - this.best.at > MAX_FIX_AGE_MS)) this.set({ ...this.state, paused: "no-position" });
  }

  private onRaw(raw: RawFix) {
    if (!this.stopWatch) return; // a reading that arrives after the watch was ended is not used
    const now = this.now();
    const fix = cleanFix(raw, now, this.arrival);
    this.arrival = { timestamp: raw.timestamp, receivedAt: now };
    if (!fix) return;
    this.best = pickFix(this.best, fix);
    if (shouldSend(this.last, this.best, now)) void this.send(this.best);
  }

  private async tick() {
    if (!this.state.on || !this.stopWatch) return;
    const now = this.now();
    if (!this.window || now >= this.window.until) return this.end("day-over");
    // A newer reading that came too soon after the last send (the phone moved, then stood still): it goes now if it is due
    if (this.best && (!this.last || this.best.at > this.last.fix.at) && shouldSend(this.last, this.best, now)) return void this.send(this.best);
    // Standing still, a phone may give no new readings: ask for one so the leader sees a current time
    if (this.last && now - this.last.sentAt < SEND_EVERY_MS) return;
    try {
      this.onRaw(await this.deps.provider.current());
    } catch (e) {
      this.onProblem(e as LocationError);
    }
  }

  private async send(fix: Fix) {
    if (this.sending || !this.state.on || !this.stopWatch) return;
    this.sending = true;
    try {
      const result = await (await this.deps.store).send(this.key, this.outgoing(fix));
      if (!this.state.on) return;
      if (result === "ok") {
        const now = this.now();
        this.last = { fix, sentAt: now };
        this.set({ on: true, rough: this.state.rough, lastSentAt: now, ...(this.watching() ? {} : { paused: this.state.paused }) });
      } else if (result === "gone") await this.end("ended-by-leader");
      else if (result === "refused") await this.end(this.window && this.now() >= this.window.until ? "day-over" : "refused");
      else if (this.state.paused !== "no-signal") this.set({ ...this.state, paused: "no-signal" });
    } finally {
      this.sending = false;
    }
  }
}

/** In the Android app: false once the app has gone to the background, whatever the page says. */
let appActive = true;

function onScreen(): boolean {
  return appActive && (typeof document === "undefined" || document.visibilityState === "visible");
}

/** The page being hidden or shown, and in the Android app the app going to the background or coming back. */
function defaultVisibility(cb: () => void): () => void {
  if (typeof document === "undefined") return () => undefined;
  document.addEventListener("visibilitychange", cb);
  window.addEventListener("pagehide", cb);
  let offApp: (() => void) | null = null;
  let ended = false;
  void import("../native").then(async ({ isNative }) => {
    if (!isNative()) return;
    const { App } = await import("@capacitor/app");
    const handle = await App.addListener("appStateChange", ({ isActive }) => {
      appActive = isActive;
      cb();
    });
    if (ended) void handle.remove();
    else offApp = () => void handle.remove();
  });
  return () => {
    ended = true;
    document.removeEventListener("visibilitychange", cb);
    window.removeEventListener("pagehide", cb);
    offApp?.();
  };
}

export const screen = { visible: onScreen, onChange: defaultVisibility };

const sharers = new Map<string, Sharer>();

/** The one Sharer for this person, trip and audience, so every screen sees the same state. */
export function sharerFor(key: ShareKey, deps: SharerDeps): Sharer {
  const id = `${key.tripId}|${key.uid}|${key.audience}`;
  let s = sharers.get(id);
  if (!s) sharers.set(id, (s = new Sharer(key, deps)));
  return s;
}
