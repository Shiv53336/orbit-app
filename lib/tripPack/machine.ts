import { PART_IDS, type PartId } from "./types";

/**
 * The trip pack's state, as a plain reducer: no network, no storage, no clock. The sheet draws this,
 * and lib/tripPack/pack.ts feeds it events while it works. Kept pure so every path can be tested,
 * most of all the ones that hurt on a trip: a download cut off half-way, the app closed while saving,
 * a part that never arrived.
 *
 * One rule above all: the phase is "ready" only when a check has read every part back from the phone
 * and found it whole. Anything less is "incomplete", with the parts that are missing named.
 */

/**
 * todo         not saved yet (or out of date)
 * saving       bytes are arriving
 * saved        on the phone and checked
 * failed       tried, and something is missing or wrong: `problem` and `missing` say what
 * unavailable  cannot be had at all right now (no pack server yet): `problem` says why
 * none         the trip has nothing of this kind (no tickets, no places on the map): nothing to save
 */
export type PartStatus = "todo" | "saving" | "saved" | "failed" | "unavailable" | "none";

export type PartProblem =
  | "no-server" // the owners have not set up the map server yet
  | "not-allowed" // lib/tripPack/access.ts said no
  | "server" // the map server did not answer, or refused
  | "missing" // some or all of it is not on the phone
  | "damaged" // it is there but its size or checksum is wrong
  | "storage" // the phone would not keep it (full, or storage blocked)
  | "too-big"; // the trip covers too much ground for one map

export interface PartState {
  id: PartId;
  status: PartStatus;
  /** Bytes on the phone so far */
  done: number;
  /** Bytes when complete; null while not known */
  total: number | null;
  /** `total` is the app's own estimate, not the real size */
  estimated?: boolean;
  /** Things in the part: days, contacts, files */
  count?: number;
  problem?: PartProblem;
  /** Names of the things that are missing, e.g. ticket titles */
  missing?: string[];
}

/**
 * idle        nothing saved, nothing asked for
 * saving      working through the parts
 * paused      stopped part-way; `pause` says why. Everything that arrived is kept
 * checking    reading every part back before saying anything
 * ready       every part that can be saved is saved and checked (a map nobody can save yet is said, and holds nothing up)
 * incomplete  finished, but something is missing: the parts say what
 */
export type PackPhase = "idle" | "saving" | "paused" | "checking" | "ready" | "incomplete";

/** offline: no connection. wifi: waiting for Wi-Fi by the person's choice. stopped: they pressed pause, or the app was closed. */
export type PauseReason = "offline" | "wifi" | "stopped";

export interface PackState {
  phase: PackPhase;
  pause?: PauseReason;
  parts: Record<PartId, PartState>;
  /** The map waits for Wi-Fi (the other parts are small and always go) */
  wifiOnly: boolean;
  /** When a check last passed (ms) */
  readyAt?: number;
}

export type PackEvent =
  | { type: "start" }
  | { type: "part"; part: PartState }
  | { type: "progress"; id: PartId; done: number; total?: number | null }
  /** After a break: what is really on the phone, which can be less than the progress shown (a cut-off piece is not kept) */
  | { type: "kept"; id: PartId; done: number }
  | { type: "interrupted"; why: PauseReason }
  | { type: "resume" }
  | { type: "checking" }
  /** The result of reading everything back: one entry per part */
  | { type: "checked"; parts: PartState[]; at: number }
  /** The trip changed after the pack was saved: this part is out of date */
  | { type: "stale"; id: PartId; total?: number | null; count?: number }
  | { type: "wifiOnly"; on: boolean }
  | { type: "removed" };

const blank = (id: PartId): PartState => ({ id, status: "todo", done: 0, total: null });

export function initialPack(wifiOnly = true): PackState {
  return { phase: "idle", wifiOnly, parts: Object.fromEntries(PART_IDS.map((id) => [id, blank(id)])) as Record<PartId, PartState> };
}

/** A part that needs nothing more: saved, or the trip has none of it. */
export const partFine = (p: PartState) => p.status === "saved" || p.status === "none";

/** The map while Orbit has no server that cuts maps (config.ts): nobody can save it, so the rest is all there is to save. */
export const partCantBe = (p: PartState) => p.status === "unavailable" && p.problem === "no-server";

const allFine = (parts: Record<PartId, PartState>) => PART_IDS.every((id) => partFine(parts[id]) || partCantBe(parts[id])) && PART_IDS.some((id) => parts[id].status === "saved");

export function packReducer(state: PackState, ev: PackEvent): PackState {
  switch (ev.type) {
    case "start": {
      if (state.phase === "saving" || state.phase === "checking") return state;
      // Parts already saved stay saved; the rest are tried again. Bytes that arrived are kept.
      const parts = { ...state.parts };
      for (const id of PART_IDS) if (!partFine(parts[id])) parts[id] = { ...parts[id], status: "todo", problem: undefined, missing: undefined };
      return { ...state, phase: "saving", pause: undefined, parts };
    }
    case "part":
      return { ...state, parts: { ...state.parts, [ev.part.id]: ev.part } };
    case "progress": {
      const p = state.parts[ev.id];
      const total = ev.total === undefined ? p.total : ev.total;
      // Progress never runs backwards on screen, and never past the end
      const done = Math.max(p.done, total == null ? ev.done : Math.min(ev.done, total));
      return { ...state, parts: { ...state.parts, [ev.id]: { ...p, status: "saving", done, total, estimated: ev.total === undefined ? p.estimated : false } } };
    }
    case "kept":
      return { ...state, parts: { ...state.parts, [ev.id]: { ...state.parts[ev.id], done: Math.max(0, ev.done) } } };
    case "interrupted": {
      if (state.phase !== "saving" && state.phase !== "checking") return state;
      const parts = { ...state.parts };
      for (const id of PART_IDS) if (parts[id].status === "saving") parts[id] = { ...parts[id], status: "todo" };
      return { ...state, phase: "paused", pause: ev.why, parts };
    }
    case "resume":
      return state.phase === "paused" ? { ...state, phase: "saving", pause: undefined } : state;
    case "checking":
      return state.phase === "saving" || state.phase === "ready" || state.phase === "incomplete" ? { ...state, phase: "checking" } : state;
    case "checked": {
      const parts = { ...state.parts };
      for (const p of ev.parts) parts[p.id] = p;
      const ready = allFine(parts);
      return { ...state, phase: ready ? "ready" : "incomplete", pause: undefined, parts, readyAt: ready ? ev.at : state.readyAt };
    }
    case "stale": {
      const p = state.parts[ev.id];
      const parts = { ...state.parts, [ev.id]: { ...p, status: "todo" as const, problem: undefined, missing: undefined, ...(ev.total !== undefined ? { total: ev.total } : {}), ...(ev.count !== undefined ? { count: ev.count } : {}) } };
      return { ...state, parts, phase: state.phase === "ready" ? "incomplete" : state.phase };
    }
    case "wifiOnly":
      return { ...state, wifiOnly: ev.on };
    case "removed":
      return initialPack(state.wifiOnly);
  }
}

/**
 * What a saved state means after the app was closed and opened again. Work in flight cannot have
 * survived, so "saving" and "checking" come back as paused: the bytes are still on the phone and the
 * download goes on from there. "ready" stays ready only until the next check says otherwise.
 */
export function restorePack(saved: PackState | null | undefined): PackState {
  if (!saved?.parts) return initialPack(saved?.wifiOnly ?? true);
  const parts = { ...initialPack().parts, ...saved.parts };
  for (const id of PART_IDS) if (parts[id].status === "saving") parts[id] = { ...parts[id], status: "todo" };
  const midway = saved.phase === "saving" || saved.phase === "checking";
  // Called not ready when all that was missing was a map nobody could save
  if (saved.phase === "incomplete" && allFine(parts)) return { ...saved, parts, phase: "ready", pause: undefined };
  return { ...saved, parts, phase: midway ? "paused" : saved.phase, pause: midway ? "stopped" : saved.pause };
}

/** Bytes saved and bytes in all, over the parts whose size is known. */
export function packProgress(state: PackState): { done: number; total: number; share: number } {
  let done = 0;
  let total = 0;
  for (const id of PART_IDS) {
    const p = state.parts[id];
    if (p.status === "none" || p.status === "unavailable" || p.total == null) continue;
    total += p.total;
    done += p.status === "saved" ? p.total : Math.min(p.done, p.total);
  }
  return { done, total, share: total ? done / total : 0 };
}

// ---------- the words on screen ----------

export const PART_NAME: Record<PartId, string> = { map: "Map", plan: "Plan", tickets: "Tickets and documents", contacts: "Contacts" };

/** One plain sentence for a part that is not fine. */
export function partTrouble(p: PartState): string | null {
  if (partFine(p)) return null;
  const n = p.missing?.length ?? 0;
  const named = n ? `: ${p.missing!.slice(0, 3).join(", ")}${n > 3 ? ` and ${n - 3} more` : ""}` : "";
  switch (p.id) {
    case "map":
      if (p.problem === "no-server") return "Can't be saved yet. The map needs a signal.";
      if (p.problem === "not-allowed") return "The map is not part of this trip's plan.";
      if (p.problem === "server") return "The map server didn't answer. Try again in a while.";
      if (p.problem === "too-big") return "This trip covers too much ground for one saved map.";
      if (p.problem === "damaged") return "The map didn't arrive whole. It needs downloading again.";
      if (p.problem === "storage") return "This phone has no room for the map.";
      return p.done > 0 && p.total ? "The map is only partly downloaded." : "The map is not saved yet.";
    case "tickets":
      if (p.problem === "damaged") return `${n === 1 ? "A file" : `${n || "Some"} files`} didn't arrive whole${named}.`;
      return n ? `${n === 1 ? "1 file is" : `${n} files are`} not on this phone${named}.` : "Tickets and documents are not saved yet.";
    case "plan":
      return p.problem === "storage" ? "This phone wouldn't keep a copy of the plan." : "The plan is not saved yet.";
    case "contacts":
      return p.problem === "storage" ? "This phone wouldn't keep a copy of the contacts." : "The contacts are not saved yet.";
  }
}

export interface PackSummary {
  /** The line in the dark band at the top */
  title: string;
  body: string;
  tone: "ready" | "working" | "warn" | "idle";
  /** Exactly what is missing, one sentence each. Empty when ready. */
  missing: string[];
}

/** The headline. "Ready for no signal" appears for one phase only. */
export function packSummary(state: PackState): PackSummary {
  const missing = PART_IDS.filter((id) => !partCantBe(state.parts[id]))
    .map((id) => partTrouble(state.parts[id]))
    .filter((s): s is string => !!s);
  const noMap = partCantBe(state.parts.map);
  const saved = PART_IDS.filter((id) => state.parts[id].status === "saved").map((id) => PART_NAME[id].toLowerCase());
  const kept = saved.length ? `Saved so far: ${saved.join(", ")}.` : "";
  switch (state.phase) {
    case "ready":
      return { title: noMap ? "Saved for no signal" : "Ready for no signal", body: noMap ? "Everything below but the map is on this phone and checked." : "Everything below is saved on this phone and checked.", tone: "ready", missing: [] };
    case "saving":
      return { title: "Saving for no signal", body: "Keep Orbit open until it says ready.", tone: "working", missing: [] };
    case "checking":
      return { title: "Checking every part", body: "Making sure all of it arrived.", tone: "working", missing: [] };
    case "paused":
      return {
        title: state.pause === "wifi" ? "Waiting for Wi-Fi" : state.pause === "offline" ? "Waiting for a connection" : "Paused",
        body: [state.pause === "wifi" ? "The map downloads when this phone is on Wi-Fi." : state.pause === "offline" ? "It carries on from where it stopped when you are back online." : "Nothing is lost. It carries on from where it stopped.", kept].filter(Boolean).join(" "),
        tone: "warn",
        missing,
      };
    case "incomplete":
      return { title: "Not ready for no signal", body: [missing.length === 1 ? "One thing is missing." : `${missing.length} things are missing.`, kept].filter(Boolean).join(" "), tone: "warn", missing };
    case "idle":
      return { title: "Not saved yet", body: `Save this trip's ${noMap ? "" : "map, "}plan, tickets and contacts on this phone, so they work with no signal.`, tone: "idle", missing: [] };
  }
}

/** For the trip menu's row: one line that says where the pack stands. */
export function packLine(state: PackState): string {
  if (state.phase === "ready") return partCantBe(state.parts.map) ? "Saved for no signal" : "Ready for no signal";
  if (state.phase === "idle") return "Map, plan, tickets and contacts with no signal";
  if (state.phase === "saving" || state.phase === "checking") return "Saving";
  if (state.phase === "paused") return "Paused: open to carry on";
  const missing = PART_IDS.filter((id) => !partFine(state.parts[id]) && !partCantBe(state.parts[id])).length;
  return `Not ready: ${missing} ${missing === 1 ? "part" : "parts"} missing`;
}
