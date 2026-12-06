import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { DELETE_CONFIRMATION } from "./account";
import { callFunction } from "./cloud";
import { firebaseAuth, firebaseDb } from "./firebase";
import { slugUserId } from "./ids";
import { isNative } from "./native";
import { readJSON, removeKey, writeJSON } from "./storage";
import type { AppUser } from "./types";
import { DELETED_FLAG, wipeLocalData } from "./wipe";

const SESSION_KEY = "orbit.v1.session";
const USERS_KEY = "orbit.v1.users";
const PROFILES_KEY = "orbit.v1.profiles";

type SavedProfile = {
  name: string;
  upiId?: string | null;
  profileCompletedAt?: number | null;
};

/**
 * Identity service:
 * - LocalAuth ("device"): v0 local-only fallback when NEXT_PUBLIC_AUTH_PROVIDER=device
 * - FirebaseAuth ("google"): Google Sign-In via native Android picker or web popup
 */
export interface AuthService {
  /** "device" in v0; "google" once Firebase Auth is connected */
  readonly provider: "device" | "google";
  /** Whether signing in needs internet (Google does; device profiles don't) */
  readonly requiresNetwork: boolean;
  current(): AppUser | null;
  signIn(identifier?: string): Promise<AppUser>;
  /** Save the first-time profile (or later edits): display name, UPI ID. */
  updateProfile(patch: { name?: string; upiId?: string | null }): Promise<AppUser>;
  signOut(): Promise<void>;
  /**
   * Deletes the account and its data for good (Google Play requirement), then
   * clears this phone and reloads the app to the sign-in screen.
   */
  deleteAccount(): Promise<void>;
  onChange(cb: (user: AppUser | null) => void): () => void;
  knownUsers(): AppUser[];
}

export function displayNameFrom(identifier: string): string {
  const trimmed = identifier.trim();
  if (!trimmed.includes("@")) return trimmed.replace(/\s+/g, " ");
  const local = trimmed.split("@")[0].replace(/[._-]+/g, " ").trim();
  return local.replace(/\b\w/g, (c) => c.toUpperCase()) || trimmed;
}

function isCancelledError(err: unknown): boolean {
  const code = (err as { code?: string })?.code ?? "";
  const msg = String((err as Error)?.message ?? err);
  return code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || /cancel|dismissed/i.test(msg);
}

class LocalAuth implements AuthService {
  readonly provider = "device" as const;
  readonly requiresNetwork = false;
  private listeners = new Set<(u: AppUser | null) => void>();
  private user: AppUser | null = readJSON<AppUser | null>(SESSION_KEY, null);

  current() {
    return this.user;
  }

  knownUsers(): AppUser[] {
    return readJSON<AppUser[]>(USERS_KEY, []);
  }

  async signIn(identifier = ""): Promise<AppUser> {
    const trimmed = identifier.trim();
    if (!trimmed) throw new Error("Enter your name or email");
    const id = slugUserId(trimmed);
    const known = this.knownUsers();
    const existing = known.find((u) => u.id === id);
    const user: AppUser = existing ?? {
      id,
      name: displayNameFrom(trimmed),
      email: trimmed.includes("@") ? trimmed.toLowerCase() : null,
      createdAt: Date.now(),
    };
    writeJSON(USERS_KEY, [user, ...known.filter((u) => u.id !== id)].slice(0, 8));
    writeJSON(SESSION_KEY, user);
    this.user = user;
    this.listeners.forEach((l) => l(user));
    return user;
  }

  async updateProfile(patch: { name?: string; upiId?: string | null }): Promise<AppUser> {
    if (!this.user) throw new Error("Not signed in");
    const name = patch.name?.trim();
    const user: AppUser = {
      ...this.user,
      ...(name ? { name } : {}),
      ...(patch.upiId !== undefined ? { upiId: patch.upiId?.trim() || null } : {}),
      profileCompletedAt: this.user.profileCompletedAt ?? Date.now(),
    };
    writeJSON(USERS_KEY, [user, ...this.knownUsers().filter((u) => u.id !== user.id)].slice(0, 8));
    writeJSON(SESSION_KEY, user);
    this.user = user;
    this.listeners.forEach((l) => l(user));
    return user;
  }

  async signOut() {
    removeKey(SESSION_KEY);
    this.user = null;
    this.listeners.forEach((l) => l(null));
  }

  async deleteAccount() {
    if (!this.user) throw new Error("Not signed in");
    await wipeLocalData({ firestore: false });
    finishDeletion();
  }

  onChange(cb: (u: AppUser | null) => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }
}

class FirebaseAuth implements AuthService {
  readonly provider = "google" as const;
  readonly requiresNetwork = true;
  private listeners = new Set<(u: AppUser | null) => void>();
  private user: AppUser | null = readJSON<AppUser | null>(SESSION_KEY, null);
  private started = false;

  constructor() {
    if (typeof window !== "undefined") this.init();
  }

  private init() {
    if (this.started) return;
    this.started = true;
    const fbAuth = firebaseAuth();
    getRedirectResult(fbAuth).catch(() => null);
    onAuthStateChanged(fbAuth, (fbUser) => {
      if (!fbUser) {
        this.setUser(null);
        return;
      }
      if (this.user?.id !== fbUser.uid) {
        this.setUser(this.hydrateUser(fbUser));
      }
      void this.syncFromRemote(fbUser);
    });
  }

  private async syncFromRemote(fbUser: FirebaseUser) {
    try {
      const snap = await getDoc(doc(firebaseDb(), "users", fbUser.uid));
      if (!snap.exists()) return;
      const remote = snap.data() as Partial<SavedProfile>;
      const local = this.profiles()[fbUser.uid];
      const profileCompletedAt = remote.profileCompletedAt ?? local?.profileCompletedAt ?? null;
      if (!profileCompletedAt) return;
      const name = remote.name?.trim() || local?.name?.trim() || this.user?.name || "Traveler";
      const upiId = remote.upiId !== undefined ? remote.upiId : (local?.upiId ?? null);
      if (local && local.name === name && (local.upiId ?? null) === (upiId ?? null) && local.profileCompletedAt === profileCompletedAt) return;
      this.saveLocalProfile(fbUser.uid, { name, upiId, profileCompletedAt });
      if (this.user?.id === fbUser.uid) {
        this.setUser({ ...this.user, name, upiId, profileCompletedAt });
      }
    } catch {
      /* Ignore offline / locked rules errors. */
    }
  }

  private profiles(): Record<string, SavedProfile> {
    return readJSON<Record<string, SavedProfile>>(PROFILES_KEY, {});
  }

  private saveLocalProfile(uid: string, profile: SavedProfile) {
    const all = this.profiles();
    all[uid] = profile;
    writeJSON(PROFILES_KEY, all);
  }

  private hydrateUser(fbUser: FirebaseUser): AppUser {
    const local = this.profiles()[fbUser.uid];
    const fallbackName = fbUser.displayName?.trim() || (fbUser.email ? displayNameFrom(fbUser.email) : "Traveler");
    const name = local?.name?.trim() || fallbackName;
    const upiId = local?.upiId ?? null;
    const profileCompletedAt = local?.profileCompletedAt ?? null;
    const createdMs = fbUser.metadata.creationTime ? Date.parse(fbUser.metadata.creationTime) : Date.now();
    return {
      id: fbUser.uid,
      name,
      email: fbUser.email ?? null,
      createdAt: Number.isFinite(createdMs) ? createdMs : Date.now(),
      upiId,
      profileCompletedAt,
    };
  }

  private setUser(next: AppUser | null) {
    this.user = next;
    if (next) writeJSON(SESSION_KEY, next);
    else removeKey(SESSION_KEY);
    this.listeners.forEach((l) => l(next));
  }

  current() {
    return this.user;
  }

  knownUsers(): AppUser[] {
    return this.user ? [this.user] : [];
  }

  async signIn(): Promise<AppUser> {
    const fbAuth = firebaseAuth();
    try {
      if (isNative()) {
        const { FirebaseAuthentication } = await import("@capacitor-firebase/authentication");
        const res = await FirebaseAuthentication.signInWithGoogle();
        const idToken = res.credential?.idToken;
        if (!idToken) throw new Error("Google sign-in didn't return an ID token — check SHA-1 in Firebase");
        const cred = GoogleAuthProvider.credential(idToken);
        const signed = await signInWithCredential(fbAuth, cred);
        const user = this.hydrateUser(signed.user);
        this.setUser(user);
        return user;
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      try {
        const signed = await signInWithPopup(fbAuth, provider);
        const user = this.hydrateUser(signed.user);
        this.setUser(user);
        return user;
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === "auth/popup-blocked") {
          await signInWithRedirect(fbAuth, provider);
          throw new Error("Redirecting to Google sign-in…");
        }
        throw err;
      }
    } catch (err) {
      if (isCancelledError(err)) throw new Error("Sign-in cancelled");
      throw err;
    }
  }

  async updateProfile(patch: { name?: string; upiId?: string | null }): Promise<AppUser> {
    if (!this.user) throw new Error("Not signed in");
    const name = patch.name?.trim() || this.user.name;
    const upiId = patch.upiId !== undefined ? patch.upiId?.trim() || null : (this.user.upiId ?? null);
    const profileCompletedAt = this.user.profileCompletedAt ?? Date.now();
    const user: AppUser = {
      ...this.user,
      name,
      upiId,
      profileCompletedAt,
    };
    this.saveLocalProfile(user.id, { name, upiId, profileCompletedAt });
    this.setUser(user);
    void setDoc(
      doc(firebaseDb(), "users", user.id),
      {
        id: user.id,
        name: user.name,
        email: user.email,
        upiId: user.upiId ?? null,
        profileCompletedAt,
        updatedAt: Date.now(),
      },
      { merge: true },
    ).catch(() => undefined);
    return user;
  }

  async signOut() {
    this.setUser(null);
    await firebaseSignOut(firebaseAuth()).catch(() => undefined);
    if (isNative()) {
      const { FirebaseAuthentication } = await import("@capacitor-firebase/authentication");
      await FirebaseAuthentication.signOut().catch(() => undefined);
    }
  }

  async deleteAccount() {
    if (!this.user) throw new Error("Not signed in");
    await callFunction("deleteAccount", { confirm: DELETE_CONFIRMATION }, 300_000);
    await this.signOut();
    await wipeLocalData({ firestore: true });
    finishDeletion();
  }

  onChange(cb: (u: AppUser | null) => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }
}

/** After a deletion: reload so every cache and listener starts clean; the app then says it's done. */
function finishDeletion() {
  try {
    window.sessionStorage.setItem(DELETED_FLAG, "1");
  } catch {
    /* sessionStorage blocked: no message, still deleted. */
  }
  window.location.reload();
}

let instance: AuthService | null = null;
export function auth(): AuthService {
  if (!instance) {
    instance = process.env.NEXT_PUBLIC_AUTH_PROVIDER === "device" ? new LocalAuth() : new FirebaseAuth();
  }
  return instance;
}
