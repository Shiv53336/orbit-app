import type { UserId } from "../types";
import { parseForm } from "./form";
import { parseIncidentItem } from "./incidents";
import { parseRoll } from "./rolls";
import { parseSigned } from "./signed";
import { EMPTY_SAFETY, type Answers, type IncidentItem, type RollEntry, type SafetyData, type SafetyForm, type SignedForm } from "./types";

/**
 * Where a trip's safety file is kept, behind one small interface with two homes:
 * this phone only (LocalSafety, below: the local build and the tests) and Firestore beside the trip
 * (lib/safetyFile/cloud.ts), which keeps every write on the phone first and sends it when there is signal.
 *
 * Both obey the same two rules: a signed form and an incident are written once and never changed,
 * and a traveller sees only the signed forms that are theirs or that they filled in.
 */

/** Who is looking: the people who run the trip see everything, a traveller their own. */
export interface Who {
  uid: UserId;
  runs: boolean;
}

export interface SafetyStore {
  /** Follows the trip's safety file as this person may see it, until the returned function is called. */
  watch(tripId: string, who: Who, cb: (data: SafetyData) => void): () => void;
  saveForm(tripId: string, form: SafetyForm): Promise<void>;
  /** Adds a signed version. Fails if one with that id exists: a signed form is never overwritten. */
  addSigned(signed: SignedForm): Promise<void>;
  /** Adds a roll call, or updates the one being taken. */
  saveRoll(tripId: string, entry: RollEntry): Promise<void>;
  /** Adds an incident or a follow-up note. Fails if one with that id exists. */
  addIncident(tripId: string, item: IncidentItem): Promise<void>;
}

/** The signed forms this person may read: all of them for the people who run the trip, else their own and the ones they filled in. */
export function visibleSigned(all: SignedForm[], who: Who): SignedForm[] {
  return who.runs ? all : all.filter((s) => s.forUid === who.uid || s.filledByUid === who.uid);
}

/** What a traveller's phone is given: the form and their own signed copies. Never the roll calls or the incident log. */
export function visibleTo(all: Omit<SafetyData, "loaded" | "unsent">, who: Who): Omit<SafetyData, "loaded" | "unsent"> {
  return who.runs ? all : { form: all.form, signed: visibleSigned(all.signed, who), rolls: [], incidents: [] };
}

// ---------------------------------------------------------------------------
// This phone only
// ---------------------------------------------------------------------------

interface Kept {
  form?: unknown;
  signed?: unknown[];
  rolls?: unknown[];
  incidents?: unknown[];
}

export interface KeyValue {
  read(): Record<string, Kept>;
  write(all: Record<string, Kept>): void;
}

export class LocalSafety implements SafetyStore {
  private listeners = new Set<() => void>();

  constructor(private kv: KeyValue) {}

  /** Another tab changed the data */
  changed() {
    this.listeners.forEach((l) => l());
  }

  private of(tripId: string): Omit<SafetyData, "loaded" | "unsent"> {
    const k = this.kv.read()[tripId] ?? {};
    return {
      form: parseForm(k.form),
      signed: (k.signed ?? []).flatMap((s) => parseSigned(s) ?? []),
      rolls: (k.rolls ?? []).flatMap((r) => parseRoll(r) ?? []),
      incidents: (k.incidents ?? []).flatMap((i) => parseIncidentItem(i) ?? []),
    };
  }

  private change(tripId: string, fn: (k: Kept) => Kept) {
    const all = this.kv.read();
    this.kv.write({ ...all, [tripId]: fn(all[tripId] ?? {}) });
    this.changed();
  }

  watch(tripId: string, who: Who, cb: (data: SafetyData) => void): () => void {
    const run = () => cb({ ...EMPTY_SAFETY, ...visibleTo(this.of(tripId), who), loaded: true });
    this.listeners.add(run);
    run();
    return () => void this.listeners.delete(run);
  }

  async saveForm(tripId: string, form: SafetyForm): Promise<void> {
    this.change(tripId, (k) => ({ ...k, form }));
  }

  async addSigned(signed: SignedForm): Promise<void> {
    if (this.of(signed.tripId).signed.some((s) => s.id === signed.id)) throw new Error("This form is already signed. Change it by signing a new version.");
    this.change(signed.tripId, (k) => ({ ...k, signed: [...(k.signed ?? []), signed] }));
  }

  async saveRoll(tripId: string, entry: RollEntry): Promise<void> {
    const { legacy: _legacy, ...kept } = entry;
    this.change(tripId, (k) => ({ ...k, rolls: [...(k.rolls ?? []).filter((r) => (r as RollEntry | null)?.id !== entry.id), kept] }));
  }

  async addIncident(tripId: string, item: IncidentItem): Promise<void> {
    if (this.of(tripId).incidents.some((i) => i.id === item.id)) throw new Error("That entry is already saved. Add a follow-up note to it.");
    this.change(tripId, (k) => ({ ...k, incidents: [...(k.incidents ?? []), item] }));
  }

  /** The trip was deleted: its safety file goes with it. */
  forget(tripId: string) {
    const all = this.kv.read();
    if (!(tripId in all)) return;
    const rest = { ...all };
    delete rest[tripId];
    this.kv.write(rest);
    this.changed();
  }
}

// ---------------------------------------------------------------------------
// A half-filled form, kept on the phone until it is signed
// ---------------------------------------------------------------------------

export interface Draft {
  /** formKey() of the form it was started on: a draft for other words is dropped */
  key: string;
  answers: Answers;
  signerName: string;
  at: number;
}

const DRAFT = "orbit.v1.safetyDraft.";
/** Every key here starts with "orbit.", so signing out or deleting the account wipes it with the rest (lib/wipe.ts) */
export const SAFETY_KEY = "orbit.v1.safety";
export const draftKey = (tripId: string, memberId: string) => `${DRAFT}${tripId}.${memberId}`;
export const defaultFormKey = (uid: UserId) => `orbit.v1.safetyForm.${uid}`;

/** The draft keys of one trip, among the keys given */
export function draftKeysOf(tripId: string, keys: string[]): string[] {
  return keys.filter((k) => k.startsWith(`${DRAFT}${tripId}.`));
}
