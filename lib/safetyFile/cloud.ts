import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, where, type DocumentData, type Query, type QuerySnapshot } from "firebase/firestore";
import { firebaseDb } from "../firebase";
import { saved } from "../repo/saved";
import { readJSON, removeKey, writeJSON } from "../storage";
import type { UserId } from "../types";
import { parseForm } from "./form";
import { parseIncidentItem } from "./incidents";
import { parseRoll } from "./rolls";
import { parseSigned } from "./signed";
import { LocalSafety, SAFETY_KEY, defaultFormKey, draftKey, draftKeysOf, type Draft, type SafetyStore, type Who } from "./store";
import { EMPTY_SAFETY, type IncidentItem, type RollEntry, type SafetyData, type SafetyForm, type SignedForm } from "./types";

/**
 * The safety file in Firestore, beside the trip (see lib/safetyFile/types.ts for the paths, and
 * firebase/firestore.rules for who may read and write each).
 *
 * Firestore keeps every write on the phone at once and sends it when there is signal, and keeps what it
 * has read for the next time there is none. So a traveller can sign on a hill, and a leader can open
 * the file there, as long as their phone has shown it once with signal.
 */

const codeOf = (e: unknown) => String((e as { code?: string })?.code ?? "").replace(/^firestore\//, "");

/** A listener that comes back after a passing error. Being refused is final: the part is then empty. */
function follow(open: (onError: (e: unknown) => void) => () => void, refused: () => void): () => void {
  let stop = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ended = false;
  let wait = 2000;
  const start = () => {
    stop = open((e) => {
      if (ended) return;
      if (codeOf(e) === "permission-denied") return refused();
      timer = setTimeout(start, wait);
      wait = Math.min(60_000, wait * 2);
    });
  };
  start();
  return () => {
    ended = true;
    clearTimeout(timer);
    stop();
  };
}

/** When the server received it: null while the write still waits on this phone */
function received(d: DocumentData): number | null {
  const t = d.receivedAt as { toMillis?: () => number } | number | null | undefined;
  return typeof t === "number" ? t : typeof t?.toMillis === "function" ? t.toMillis() : null;
}

export class CloudSafety implements SafetyStore {
  watch(tripId: string, who: Who, cb: (data: SafetyData) => void): () => void {
    const db = firebaseDb();
    const at = doc(db, "trips", tripId);
    let form: SafetyForm | null = null;
    const parts: Record<string, { signed?: SignedForm[]; rolls?: RollEntry[]; incidents?: IncidentItem[]; unsent: string[] }> = {};
    const ready = new Set<string>();
    const want = who.runs ? ["form", "signed", "rolls", "incidents"] : ["form", "mine", "filled"];

    const emit = () => {
      const signed = new Map<string, SignedForm>();
      for (const p of Object.values(parts)) for (const s of p.signed ?? []) signed.set(s.id, s);
      cb({
        form,
        signed: [...signed.values()],
        rolls: parts.rolls?.rolls ?? [],
        incidents: parts.incidents?.incidents ?? [],
        unsent: [...new Set(Object.values(parts).flatMap((p) => p.unsent))],
        loaded: want.every((w) => ready.has(w)),
      });
    };
    const done = (name: string) => {
      ready.add(name);
      emit();
    };
    const list = <K extends "signed" | "rolls" | "incidents">(name: string, kind: K, q: Query, read: (d: DocumentData) => NonNullable<(typeof parts)[string][K]>[number] | null) =>
      follow(
        (onError) =>
          onSnapshot(
            q,
            { includeMetadataChanges: true },
            (snap: QuerySnapshot) => {
              const rows = snap.docs.flatMap((d) => read(d.data({ serverTimestamps: "none" })) ?? []);
              parts[name] = { [kind]: rows, unsent: snap.docs.filter((d) => d.metadata.hasPendingWrites).map((d) => d.id) };
              done(name);
            },
            onError,
          ),
        () => {
          parts[name] = { unsent: [] };
          done(name);
        },
      );
    const signedOf = (d: DocumentData) => parseSigned({ ...d, receivedAt: received(d) });

    const stops = [
      follow(
        (onError) =>
          onSnapshot(
            doc(at, "safety", "form"),
            (s) => {
              form = s.exists() ? parseForm(s.data()) : null;
              done("form");
            },
            onError,
          ),
        () => {
          form = null;
          done("form");
        },
      ),
      ...(who.runs
        ? [list("signed", "signed", collection(at, "signed"), signedOf), list("rolls", "rolls", collection(at, "rollCalls"), parseRoll), list("incidents", "incidents", collection(at, "incidents"), parseIncidentItem)]
        : // A traveller may only ask for their own, and for the ones they filled in for someone with no phone
          [list("mine", "signed", query(collection(at, "signed"), where("forUid", "==", who.uid)), signedOf), list("filled", "signed", query(collection(at, "signed"), where("filledByUid", "==", who.uid)), signedOf)]),
    ];
    cb(EMPTY_SAFETY);
    return () => stops.forEach((s) => s());
  }

  async saveForm(tripId: string, form: SafetyForm): Promise<void> {
    await saved(setDoc(doc(firebaseDb(), "trips", tripId, "safety", "form"), form));
  }

  async addSigned(signed: SignedForm): Promise<void> {
    const { receivedAt: _receivedAt, ...rest } = signed;
    // A new record every time: the rules refuse a change to one that exists
    await saved(setDoc(doc(firebaseDb(), "trips", signed.tripId, "signed", signed.id), { ...rest, receivedAt: serverTimestamp() }));
  }

  async saveRoll(tripId: string, entry: RollEntry): Promise<void> {
    const { legacy: _legacy, ...kept } = entry;
    await saved(setDoc(doc(firebaseDb(), "trips", tripId, "rollCalls", entry.id), kept));
  }

  async addIncident(tripId: string, item: IncidentItem): Promise<void> {
    await saved(setDoc(doc(firebaseDb(), "trips", tripId, "incidents", item.id), item));
  }
}

// ---------------------------------------------------------------------------
// The one store the screens use, and what is kept on the phone alongside it
// ---------------------------------------------------------------------------

const isLocal = () => process.env.NEXT_PUBLIC_REPO_PROVIDER === "local";

let local: LocalSafety | null = null;
function localStore(): LocalSafety {
  if (!local) {
    const made = new LocalSafety({ read: () => readJSON(SAFETY_KEY, {}), write: (all) => void writeJSON(SAFETY_KEY, all) });
    local = made;
    if (typeof window !== "undefined") window.addEventListener("storage", (e) => e.key === SAFETY_KEY && made.changed());
  }
  return local;
}

let cloud: CloudSafety | null = null;

export function safetyStore(): SafetyStore {
  return isLocal() ? localStore() : (cloud ??= new CloudSafety());
}

/** True when a write is kept on the phone and sent later; false when this phone is the only home. */
export function safetySyncs(): boolean {
  return !isLocal();
}

/** A trip was deleted on this phone: what the phone kept for its safety file goes too (the server removes the rest with the trip). */
export function forgetSafety(tripId: string): void {
  if (isLocal()) localStore().forget(tripId);
  try {
    for (const k of draftKeysOf(tripId, Object.keys(window.localStorage))) removeKey(k);
  } catch {
    /* localStorage blocked: nothing was kept */
  }
}

export function readDraft(tripId: string, memberId: string): Draft | null {
  const d = readJSON<Draft | null>(draftKey(tripId, memberId), null);
  return d && typeof d === "object" && typeof d.key === "string" && d.answers && typeof d.answers === "object" ? d : null;
}

export function saveDraft(tripId: string, memberId: string, draft: Draft): void {
  writeJSON(draftKey(tripId, memberId), draft);
}

export function clearDraft(tripId: string, memberId: string): void {
  removeKey(draftKey(tripId, memberId));
}

/** The agency's own form, used to start every new trip's form. Kept like the agency's details: on this phone and on the owner's account. */
export function readDefaultForm(uid: UserId): SafetyForm | null {
  return parseForm(readJSON<unknown>(defaultFormKey(uid), null));
}

export async function saveDefaultForm(uid: UserId, form: SafetyForm): Promise<void> {
  writeJSON(defaultFormKey(uid), form);
  if (isLocal()) return;
  await saved(setDoc(doc(firebaseDb(), "users", uid), { safetyForm: form, updatedAt: Date.now() }, { merge: true }));
}

/** A new phone: bring the agency's form back from the account. */
export async function restoreDefaultForm(uid: UserId): Promise<SafetyForm | null> {
  const here = readDefaultForm(uid);
  if (here || isLocal()) return here;
  try {
    const { getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(firebaseDb(), "users", uid));
    const form = parseForm(snap.exists() ? (snap.data() as { safetyForm?: unknown }).safetyForm : null);
    if (form) writeJSON(defaultFormKey(uid), form);
    return form;
  } catch {
    return null;
  }
}
