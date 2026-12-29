import { tripEndISO } from "../dates";
import type { NearbyResult } from "../nearby/types";
import type { AppUser, Trip, TripDoc } from "../types";
import { packAccess } from "./access";
import { covers, locatedStops, mapRequest, type MapRequest } from "./area";
import { packFileUrl } from "./config";
import { contactCount, contactsPart, planPart, routeCount, stableJSON, ticketFiles, type PlanPart } from "./contents";
import { DownloadError, downloadFile } from "./download";
import { initialPack, packReducer, restorePack, type PackEvent, type PackState, type PartProblem, type PartState } from "./machine";
import { forgetSavedMap, mapFileName } from "./mapSource";
import { forgetPack, loadPack, savePack, type PackRecord } from "./records";
import { PIECE, readWhole, savedBytes, writeWhole, type PackFiles } from "./store";
import { PART_IDS, type MapManifest, type MarkedPlace } from "./types";
import { checkMapFile, checkSmallFile, checkTicket, sha256Hex } from "./verify";

/** Everything a pack is made from. The sheet passes what the trip screen already has in memory. */
export interface PackInput {
  trip: Trip;
  /** The documents this person can see (their private ones included) */
  docs: TripDoc[];
  user: Pick<AppUser, "id">;
  /** The places the sheet lists (marked.ts). Saved with the plan */
  marked?: MarkedPlace[];
  /** What this phone has already looked up near the stops (lib/nearby cachedNearbyForTrip). Saved with the plan */
  nearby?: Record<string, NearbyResult>;
}

/** The outside world, so the whole engine runs in a unit test with fakes. */
export interface PackDeps {
  store: PackFiles;
  /** The vault's own reader: it answers from the phone, else downloads once and keeps the file (lib/repo) */
  getBlob(key: string): Promise<Blob | undefined>;
  fetch: typeof fetch;
  /** The pack server's address, or null while the owners have none */
  server: string | null;
  online(): boolean;
  /** True on Wi-Fi (lib/net.ts) */
  freeData(): boolean;
  now(): number;
  /** Free bytes on the phone, or null when the browser won't say */
  room(): Promise<number | null>;
  /** Makes sure the map drawing code itself is on the phone (the web app's cache); true when it is */
  warmMapCode(): Promise<boolean>;
  load(tripId: string): PackRecord | null;
  save(record: PackRecord): void;
  forget(tripId: string): void;
}

const planName = (tripId: string) => `${tripId}/plan.json`;
const contactsName = (tripId: string) => `${tripId}/contacts.json`;
const blobOf = (json: string) => new Blob([json], { type: "application/json" });

/** The places near stops inside a saved pack, or null when there is no sound copy of the plan on the phone. */
export async function nearbyInPack(store: PackFiles, record: Pick<PackRecord, "tripId" | "plan"> | null): Promise<Record<string, NearbyResult> | null> {
  if (!record?.plan) return null;
  const name = planName(record.tripId);
  if (!(await checkSmallFile(store, name, record.plan)).ok) return null;
  const plan = JSON.parse(await (await readWhole(store, name))!.text()) as PlanPart;
  return plan.nearby ?? null;
}

/** One trip's pack: saves it, checks it, resumes it, removes it. One per trip (see tripPack()). */
export class TripPack {
  state: PackState;
  private record: PackRecord | null;
  private input: PackInput | null = null;
  private listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private stop: AbortController | null = null;
  /** Why the download was stopped, when it was not the person's Pause */
  private stopWhy: "offline" | null = null;
  private lastSaved = 0;
  /** The server's answer for this trip's map, kept so "save" doesn't ask twice */
  private offer: MapManifest | null = null;

  constructor(
    readonly tripId: string,
    private deps: PackDeps,
  ) {
    this.record = deps.load(tripId);
    // Whatever was in flight when the app last closed cannot have survived: it comes back paused, bytes kept
    this.state = this.record ? restorePack(this.record.state) : initialPack();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  /** The map file on the phone, if a check has passed it. */
  get savedMap(): MapManifest | null {
    return this.state.parts.map.status === "saved" ? (this.record?.map ?? null) : null;
  }

  get busy(): boolean {
    return !!this.running;
  }

  private dispatch(ev: PackEvent, quiet = false) {
    this.state = packReducer(this.state, ev);
    // Progress ticks many times a second: keep the saved copy at most a second behind
    if (this.record && (!quiet || this.deps.now() - this.lastSaved > 1000)) this.persist();
    this.listeners.forEach((l) => l());
  }

  private persist() {
    if (!this.record) return;
    this.record = { ...this.record, state: this.state };
    this.lastSaved = this.deps.now();
    this.deps.save(this.record);
  }

  private begin(input: PackInput) {
    this.record ??= { tripId: this.tripId, tripName: input.trip.name, endISO: tripEndISO(input.trip), state: this.state };
    this.record = { ...this.record, tripName: input.trip.name, endISO: tripEndISO(input.trip) };
  }

  // ---------- what the sheet calls ----------

  /**
   * Tells the pack what the trip looks like now. Before anything is saved it fills in the sizes to show;
   * afterwards it finds the parts the trip has outgrown (a new ticket, a changed day, a stop outside the
   * saved map) and saves them again, since the person already asked for this trip to be kept.
   */
  async setInput(input: PackInput): Promise<void> {
    this.input = input;
    if (this.running) return;
    if (this.state.phase === "idle") return this.preview(input);
    this.begin(input);
    if (this.state.phase === "paused") {
      // Paused by hand (or the app was closed): the person carries on with the button. Otherwise go on as soon as the reason is gone.
      this.connectionChanged();
      return;
    }
    await this.check();
    if (this.state.phase === "incomplete" && PART_IDS.some((id) => this.state.parts[id].status === "todo")) void this.save();
  }

  /** The phone came online, or moved to Wi-Fi: carry on if that is what the pack was waiting for. */
  connectionChanged(): void {
    if (this.state.phase === "saving" && !this.deps.online()) {
      // The signal went mid-download: stop now instead of waiting for the connection to time out. What arrived stays.
      this.stopWhy = "offline";
      this.stop?.abort();
      return;
    }
    if (this.state.phase !== "paused" || this.state.pause === "stopped" || !this.deps.online()) return;
    if (this.state.pause === "wifi" && this.state.wifiOnly && !this.deps.freeData()) return;
    void this.save();
  }

  /** Sizes before anything is saved: exact for the plan, contacts and tickets; the map's from the server when it answers, else an estimate. */
  private async preview(input: PackInput): Promise<void> {
    const { trip } = input;
    const plan = blobOf(stableJSON(planPart(trip, input.marked, input.nearby))).size;
    this.dispatch({ type: "part", part: { id: "plan", status: "todo", done: 0, total: plan, count: trip.days.length } });
    const c = contactCount(trip);
    this.dispatch({ type: "part", part: this.hasContacts(trip) ? { id: "contacts", status: "todo", done: 0, total: blobOf(stableJSON(contactsPart(trip))).size, count: c.all } : { id: "contacts", status: "none", done: 0, total: null, count: 0 } });
    const files = ticketFiles(input.docs);
    this.dispatch({ type: "part", part: files.length ? { id: "tickets", status: "todo", done: 0, total: files.reduce((n, f) => n + f.bytes, 0), count: files.length } : { id: "tickets", status: "none", done: 0, total: null, count: 0 } });
    const req = mapRequest(trip);
    const map = this.mapBlocked(input, req);
    if (map) return this.dispatch({ type: "part", part: map });
    this.dispatch({ type: "part", part: { id: "map", status: "todo", done: 0, total: req!.estimate, estimated: true } });
    if (!this.deps.online()) return;
    try {
      this.offer = await this.askServer(req!);
      if (this.state.phase === "idle" && this.input === input) this.dispatch({ type: "part", part: { id: "map", status: "todo", done: 0, total: this.offer.bytes } });
    } catch {
      /* the estimate stays; saving will ask again and say what went wrong */
    }
  }

  /** Start, or carry on. Safe to call again while it runs. */
  save(): Promise<void> {
    if (!this.input) return Promise.resolve();
    this.running ??= this.runAll().finally(() => {
      this.running = null;
      this.stop = null;
      this.persist();
    });
    return this.running;
  }

  /** The trip can change while it is being saved (a road between two stops comes in): the copy just written is then out of date, so once more. */
  private async runAll(): Promise<void> {
    for (;;) {
      const input = this.input!;
      await this.run(input);
      if (this.input === input || this.state.phase !== "incomplete" || !PART_IDS.some((id) => this.state.parts[id].status === "todo")) return;
    }
  }

  /** Stops the download. What arrived stays. */
  pause(): void {
    this.stop?.abort();
    if (this.state.phase === "saving") this.dispatch({ type: "interrupted", why: "stopped" });
  }

  setWifiOnly(on: boolean): void {
    this.dispatch({ type: "wifiOnly", on });
    if (!on && this.state.phase === "paused" && this.state.pause === "wifi") void this.save();
  }

  /** Removes the map and the pack's copies from the phone. The vault keeps its own files. */
  async remove(): Promise<void> {
    this.stop?.abort();
    await this.running?.catch(() => undefined);
    await this.deps.store.remove(`${this.tripId}/`).catch(() => undefined);
    forgetSavedMap(this.tripId);
    this.deps.forget(this.tripId);
    this.record = null;
    this.offer = null;
    this.dispatch({ type: "removed" });
    if (this.input) await this.preview(this.input);
  }

  // ---------- saving ----------

  private async run(input: PackInput): Promise<void> {
    this.begin(input);
    this.stop = new AbortController();
    this.stopWhy = null;
    this.dispatch({ type: "start" });
    try {
      await this.savePlan(input);
      await this.saveContacts(input);
      const ticketsWait = await this.saveTickets(input);
      const mapWait = await this.saveMap(input);
      const wait = mapWait ?? ticketsWait;
      if (wait) return this.dispatch({ type: "interrupted", why: wait });
      await this.check();
    } catch (e) {
      // Anything unforeseen: stop cleanly, keep what arrived, and let the next try carry on
      console.warn("[trip pack]", e);
      this.dispatch({ type: "interrupted", why: this.deps.online() ? "stopped" : "offline" });
    }
  }

  private hasContacts(trip: Trip): boolean {
    return contactCount(trip).all > 0 || !!trip.agency || !!trip.stays?.length || !!trip.info?.length;
  }

  private async writeSmall(id: "plan" | "contacts", name: string, json: string, count: number): Promise<void> {
    const blob = blobOf(json);
    const sha256 = await sha256Hex(blob);
    try {
      await writeWhole(this.deps.store, name, blob);
    } catch {
      return this.dispatch({ type: "part", part: { id, status: "failed", done: 0, total: blob.size, count, problem: "storage" } });
    }
    this.record = { ...this.record!, [id]: { bytes: blob.size, sha256 } };
    this.dispatch({ type: "part", part: { id, status: "saved", done: blob.size, total: blob.size, count } });
  }

  private savePlan(input: PackInput) {
    return this.writeSmall("plan", planName(this.tripId), stableJSON(planPart(input.trip, input.marked, input.nearby)), input.trip.days.length);
  }

  private async saveContacts(input: PackInput) {
    if (!this.hasContacts(input.trip)) {
      await this.deps.store.remove(contactsName(this.tripId)).catch(() => undefined);
      this.record = { ...this.record!, contacts: undefined };
      return this.dispatch({ type: "part", part: { id: "contacts", status: "none", done: 0, total: null, count: 0 } });
    }
    return this.writeSmall("contacts", contactsName(this.tripId), stableJSON(contactsPart(input.trip)), contactCount(input.trip).all);
  }

  /** Pulls every vault file onto the phone through the vault's own reader. Returns "offline" when some could not be fetched for lack of a connection. */
  private async saveTickets(input: PackInput): Promise<"offline" | null> {
    const { part, offline } = await this.readTickets(input, true);
    this.dispatch({ type: "part", part: offline && part.status === "failed" ? { ...part, status: "todo" } : part });
    return offline && part.status === "failed" ? "offline" : null;
  }

  private async readTickets(input: PackInput, progress: boolean): Promise<{ part: PartState; offline: boolean }> {
    const files = ticketFiles(input.docs);
    if (!files.length) {
      this.record = { ...this.record!, tickets: {} };
      return { part: { id: "tickets", status: "none", done: 0, total: null, count: 0 }, offline: false };
    }
    const total = files.reduce((n, f) => n + f.bytes, 0);
    const known = this.record?.tickets ?? {};
    const next: NonNullable<PackRecord["tickets"]> = {};
    const missing: string[] = [];
    let damaged = false;
    let done = 0;
    for (const f of files) {
      if (progress) this.dispatch({ type: "progress", id: "tickets", done, total }, true);
      const blob = await this.deps.getBlob(f.blobKey).catch(() => undefined);
      const res = await checkTicket(blob, { bytes: f.bytes, sha256: known[f.blobKey]?.sha256 });
      if (res.ok) {
        next[f.blobKey] = { bytes: f.bytes, sha256: res.sha256! };
        done += f.bytes;
      } else {
        missing.push(f.title);
        if (res.problem !== "missing") damaged = true;
      }
    }
    this.record = { ...this.record!, tickets: next };
    const part: PartState = missing.length ? { id: "tickets", status: "failed", done, total, count: files.length, problem: damaged ? "damaged" : "missing", missing } : { id: "tickets", status: "saved", done: total, total, count: files.length };
    return { part, offline: !this.deps.online() };
  }

  /** A map part that cannot even be tried, or null when it can. */
  private mapBlocked(input: PackInput, req: MapRequest | null): PartState | null {
    const base = { id: "map" as const, done: 0, total: req?.estimate ?? null, estimated: true };
    if (!req) return { ...base, status: "none", estimated: false };
    if (this.savedMapCovers(input)) return null;
    if (!packAccess(input.trip, input.user).allowed) return { ...base, status: "unavailable", problem: "not-allowed" };
    if (!this.deps.server) return { ...base, status: "unavailable", problem: "no-server" };
    if (req.tooBig) return { ...base, status: "failed", problem: "too-big" };
    return null;
  }

  private savedMapCovers(input: PackInput): boolean {
    const m = this.record?.map;
    return !!m && covers(m.boxes, locatedStops(input.trip.days).map((s) => s.coords!));
  }

  private async askServer(req: MapRequest): Promise<MapManifest> {
    const res = await this.deps.fetch(`${this.deps.server}/v1/packs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ boxes: req.boxes, maxZoom: req.maxZoom }), signal: this.stop?.signal });
    if (res.status === 413) throw new DownloadError("changed", "too-big");
    if (!res.ok) throw new DownloadError("server", `the pack server answered ${res.status}`);
    const m = (await res.json()) as MapManifest;
    if (!m?.id || !m.url || !(m.bytes > 0) || !/^[0-9a-f]{64}$/.test(m.sha256 ?? "") || !Array.isArray(m.boxes)) throw new DownloadError("server", "the pack server's answer makes no sense");
    return m;
  }

  /** Returns why it had to stop for now ("wifi", "offline", "stopped"), or null when the map part is settled either way. */
  private async saveMap(input: PackInput): Promise<"wifi" | "offline" | "stopped" | null> {
    const name = mapFileName(this.tripId);
    const req = mapRequest(input.trip);
    const blocked = this.mapBlocked(input, req);
    if (blocked) {
      if (blocked.status === "none" && this.record?.map) {
        await this.deps.store.remove(name).catch(() => undefined);
        forgetSavedMap(this.tripId);
        this.record = { ...this.record, map: undefined };
      }
      this.dispatch({ type: "part", part: blocked });
      return null;
    }
    const fail = (problem: PartProblem, total: number | null = this.record?.map?.bytes ?? req!.estimate) => {
      this.dispatch({ type: "part", part: { id: "map", status: "failed", done: this.state.parts.map.done, total, problem } });
      return null;
    };
    try {
      // The same file as before when it still covers the plan (finish or repair it); otherwise ask for a new cut
      let m = this.savedMapCovers(input) ? this.record!.map! : null;
      if (m && this.state.parts.map.status === "saved" && !this.record?.redo?.length) return null;
      if (!m) {
        if (!this.deps.online()) return "offline";
        m = this.offer && covers(this.offer.boxes, locatedStops(input.trip.days).map((s) => s.coords!)) ? this.offer : await this.askServer(req!);
        if (this.record?.map && this.record.map.id !== m.id) {
          await this.deps.store.remove(name).catch(() => undefined);
          forgetSavedMap(this.tripId);
        }
        this.record = { ...this.record!, map: m, redo: undefined };
      }
      const have = await savedBytes(this.deps.store, name, m.bytes);
      this.dispatch({ type: "progress", id: "map", done: have, total: m.bytes });
      const redo = this.record?.redo ?? [];
      if (have < m.bytes || redo.length) {
        if (!this.deps.online()) return "offline";
        if (this.state.wifiOnly && !this.deps.freeData()) return "wifi";
        const room = await this.deps.room();
        if (room != null && room < m.bytes - have) return fail("storage", m.bytes);
        await downloadFile({ url: packFileUrl(this.deps.server!, m.url), name, bytes: m.bytes, store: this.deps.store, fetch: this.deps.fetch, signal: this.stop?.signal, redo, onProgress: (done) => this.dispatch({ type: "progress", id: "map", done }, true) });
        this.record = { ...this.record!, redo: undefined };
        forgetSavedMap(this.tripId);
      }
      await this.deps.warmMapCode();
      // "saved" is only said by the check that follows; until then the part shows as complete but unchecked
      this.dispatch({ type: "progress", id: "map", done: m.bytes });
      return null;
    } catch (e) {
      const kind = e instanceof DownloadError ? e.kind : "network";
      // Show what is really kept: a piece that was cut off half-way is not
      if (this.record?.map && kind !== "changed") {
        const kept = await savedBytes(this.deps.store, name, this.record.map.bytes).catch(() => 0);
        this.dispatch({ type: "kept", id: "map", done: kept === this.record.map.bytes ? kept : Math.floor(kept / PIECE) * PIECE });
      }
      if (kind === "aborted") return this.stopWhy ?? "stopped";
      if (kind === "network") return this.deps.online() ? fail("server") : "offline";
      if (kind === "storage") return fail("storage");
      if (kind === "changed") {
        // The server no longer has that file (or says the area is too big): forget it, so the next try asks afresh
        this.record = { ...this.record!, map: undefined, redo: undefined };
        this.offer = null;
        this.dispatch({ type: "part", part: { id: "map", status: "failed", done: 0, total: req!.estimate, estimated: true, problem: (e as Error).message === "too-big" ? "too-big" : "server" } });
        return null;
      }
      return fail("server");
    }
  }

  // ---------- the check ----------

  /** Reads every part back from the phone and compares it with the trip as it is now. */
  async check(): Promise<void> {
    const input = this.input;
    if (!input || !this.record) return;
    const { store } = this.deps;
    // A reason the map could not be fetched (server down, no room) outlives the check: the file being short is not news
    const was = this.state.parts.map;
    const stuck = was.status === "failed" && (was.problem === "server" || was.problem === "storage" || was.problem === "too-big") ? was : null;
    this.dispatch({ type: "checking" });
    const parts: PartState[] = [];

    const small = async (id: "plan" | "contacts", name: string, json: string, count: number): Promise<PartState> => {
      const blob = blobOf(json);
      const want = this.record?.[id];
      const base = { id, done: 0, total: blob.size, count };
      if (!want) return { ...base, status: "todo" };
      // The trip has changed since the copy was written: out of date, not damaged
      if (want.sha256 !== (await sha256Hex(blob))) return { ...base, status: "todo" };
      const res = await checkSmallFile(store, name, want);
      return res.ok ? { ...base, status: "saved", done: blob.size } : { ...base, status: "failed", problem: res.problem === "missing" ? "missing" : "damaged" };
    };
    parts.push(await small("plan", planName(this.tripId), stableJSON(planPart(input.trip, input.marked, input.nearby)), input.trip.days.length));
    parts.push(this.hasContacts(input.trip) ? await small("contacts", contactsName(this.tripId), stableJSON(contactsPart(input.trip)), contactCount(input.trip).all) : { id: "contacts", status: "none", done: 0, total: null, count: 0 });

    const tickets = await this.readTickets(input, false);
    // Not on the phone and no connection to fetch them: still to do, rather than failed
    parts.push(tickets.offline && tickets.part.status === "failed" && tickets.part.problem === "missing" ? { ...tickets.part, status: "todo" } : tickets.part);

    const req = mapRequest(input.trip);
    const blocked = this.mapBlocked(input, req);
    const m = this.record.map;
    if (blocked) parts.push(blocked);
    else if (!m || !this.savedMapCovers(input)) parts.push(stuck ?? { id: "map", status: "todo", done: 0, total: req!.estimate, estimated: true });
    else {
      const res = await checkMapFile(store, mapFileName(this.tripId), m);
      this.record = { ...this.record, redo: res.badPieces };
      if (res.ok) parts.push({ id: "map", status: "saved", done: m.bytes, total: m.bytes });
      else if (res.problem === "missing" || res.problem === "short") parts.push(stuck ? { ...stuck, done: res.bytes, total: m.bytes } : { id: "map", status: "todo", done: res.bytes, total: m.bytes });
      else {
        // Wrong bytes. With a list of bad pieces only those are fetched again; without one the whole file goes
        if (!res.badPieces?.length) {
          await store.remove(mapFileName(this.tripId)).catch(() => undefined);
          this.record = { ...this.record, map: undefined };
        }
        forgetSavedMap(this.tripId);
        parts.push({ id: "map", status: "failed", done: res.badPieces?.length ? res.bytes : 0, total: m.bytes, problem: "damaged" });
      }
    }
    this.dispatch({ type: "checked", parts, at: this.deps.now() });
  }

  /** For the sheet's plan row: how many drives have their road saved. */
  routes(): { saved: number; legs: number } {
    return this.input ? routeCount(this.input.trip.days) : { saved: 0, legs: 0 };
  }
}

export { forgetPack, loadPack, savePack };
