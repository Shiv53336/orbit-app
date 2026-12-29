"use client";

import { useSyncExternalStore } from "react";
import { newId } from "./ids";
import { repo } from "./repo";
import type { Member, UserId } from "./types";

/**
 * Reporting and blocking (Google Play's rules for apps with user content).
 *
 *   reports/{id}                 one report; anyone signed in can create, nobody can read
 *                                (firebase/firestore.rules). Read them in the Firebase console.
 *   users/{uid}.blockedUserIds   people whose photos and files this user doesn't want to see
 *
 * Blocking hides the other person's photos and shared files on this account.
 * Expenses stay: they are the group's money record.
 */

export type ReportKind = "photo" | "document" | "member" | "trip" | "ai-import";

export const REPORT_REASONS: Record<"content" | "ai", { key: string; label: string }[]> = {
  content: [
    { key: "sexual", label: "Nudity or sexual content" },
    { key: "hate", label: "Hate or harassment" },
    { key: "violence", label: "Violence or threats" },
    { key: "private", label: "Someone's private information" },
    { key: "spam", label: "Spam or a scam" },
    { key: "other", label: "Something else" },
  ],
  ai: [
    { key: "wrong", label: "Wrong or made-up details" },
    { key: "offensive", label: "Offensive or harmful text" },
    { key: "other", label: "Something else" },
  ],
};

export interface Report {
  id: string;
  reporterId: UserId;
  kind: ReportKind;
  tripId: string;
  /** Photo id, document id, member's user id, or empty for a trip / an AI result */
  targetId: string;
  /** Who added the reported content, when known */
  targetUserId: UserId | null;
  /** Shown to the reviewer: file name, document title, member name… */
  summary: string;
  reason: string;
  note: string;
  createdAt: number;
  status: "new";
}

export function buildReport(reporterId: UserId, input: Omit<Report, "id" | "reporterId" | "createdAt" | "status" | "note" | "summary"> & { note?: string; summary?: string }, now = Date.now()): Report {
  return {
    id: newId(),
    reporterId,
    kind: input.kind,
    tripId: input.tripId,
    targetId: input.targetId,
    targetUserId: input.targetUserId,
    summary: (input.summary ?? "").trim().slice(0, 200),
    reason: input.reason,
    note: (input.note ?? "").trim().slice(0, 500),
    createdAt: now,
    status: "new",
  };
}

const LOCAL_REPORTS = "orbit.v1.reports";

/** Sends a report. With cloud sync it goes to Firestore; the local-only build keeps it on the device. */
/** Throws when it can't be sent now: with no signal the write would wait, and the button with it, until there is some. */
export async function sendReport(report: Report, ms = 15_000): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("No connection");
  if (repo().kind === "firebase") {
    const [{ doc, setDoc }, { firebaseDb }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    await Promise.race([setDoc(doc(firebaseDb(), "reports", report.id), report), new Promise((_, no) => setTimeout(() => no(new Error("No answer")), ms))]);
    return;
  }
  const all = readList<Report>(LOCAL_REPORTS);
  writeList(LOCAL_REPORTS, [...all, report].slice(-50));
}

// ---------------- blocking ----------------

const blockKey = (uid: UserId) => `orbit.v1.blocked.${uid}`;
const listeners = new Set<() => void>();
const cache = new Map<UserId, string[]>();

function readList<T>(key: string): T[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

function writeList(key: string, value: unknown[]) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the list still lives in memory for this session */
  }
}

function blockedOf(uid: UserId): string[] {
  let list = cache.get(uid);
  if (!list) {
    list = typeof localStorage === "undefined" ? [] : readList<string>(blockKey(uid));
    cache.set(uid, list);
  }
  return list;
}

function setBlocked(uid: UserId, list: string[]) {
  const next = [...new Set(list)];
  cache.set(uid, next);
  writeList(blockKey(uid), next);
  listeners.forEach((l) => l());
}

/** Pulls the blocked list saved in the cloud (another phone, or after a reinstall) and merges it in. */
export async function syncBlocked(uid: UserId): Promise<void> {
  if (repo().kind !== "firebase") return;
  try {
    const [{ doc, getDoc }, { firebaseDb }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    const snap = await getDoc(doc(firebaseDb(), "users", uid));
    const remote = snap.data()?.blockedUserIds;
    if (Array.isArray(remote) && remote.some((id) => !blockedOf(uid).includes(id))) setBlocked(uid, [...blockedOf(uid), ...remote.filter((x): x is string => typeof x === "string")]);
  } catch {
    /* offline: the copy on this phone still applies */
  }
}

async function saveBlocked(uid: UserId) {
  if (repo().kind !== "firebase") return;
  try {
    const [{ doc, setDoc }, { firebaseDb }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    await setDoc(doc(firebaseDb(), "users", uid), { blockedUserIds: blockedOf(uid) }, { merge: true });
  } catch {
    /* saved on this phone; the cloud copy catches up on the next change */
  }
}

export function blockUser(me: UserId, other: UserId): void {
  if (me === other) return;
  setBlocked(me, [...blockedOf(me), other]);
  void saveBlocked(me);
}

export function unblockUser(me: UserId, other: UserId): void {
  setBlocked(
    me,
    blockedOf(me).filter((id) => id !== other),
  );
  void saveBlocked(me);
}

/** The people `uid` has blocked. Stable array identity until the list changes. */
export function useBlocked(uid: UserId): string[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => blockedOf(uid),
    () => EMPTY,
  );
}
const EMPTY: string[] = [];

/** Member ids (photos are tagged by member) of the blocked people in this trip. */
export function blockedMemberIds(members: Member[], blocked: string[]): Set<string> {
  return new Set(members.filter((m) => m.userId && blocked.includes(m.userId)).map((m) => m.id));
}
