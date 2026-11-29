import { slugUserId } from "./ids";
import { readJSON, removeKey, writeJSON } from "./storage";
import type { AppUser } from "./types";

const SESSION_KEY = "orbit.v1.session";
const USERS_KEY = "orbit.v1.users";

/**
 * v0 identity: a name or email on this device — no password.
 * Firebase phase: swap for Firebase Auth (Google / email link); AppUser.id becomes the uid.
 */
export interface AuthService {
  /** "device" in v0; "google" once Firebase Auth is connected */
  readonly provider: "device" | "google";
  /** Whether signing in needs internet (Google does; device profiles don't) */
  readonly requiresNetwork: boolean;
  current(): AppUser | null;
  signIn(identifier: string): Promise<AppUser>;
  /** Save the first-time profile (or later edits): display name, UPI ID. */
  updateProfile(patch: { name?: string; upiId?: string | null }): Promise<AppUser>;
  signOut(): Promise<void>;
  onChange(cb: (user: AppUser | null) => void): () => void;
  knownUsers(): AppUser[];
}

export function displayNameFrom(identifier: string): string {
  const trimmed = identifier.trim();
  if (!trimmed.includes("@")) return trimmed.replace(/\s+/g, " ");
  const local = trimmed.split("@")[0].replace(/[._-]+/g, " ").trim();
  return local.replace(/\b\w/g, (c) => c.toUpperCase()) || trimmed;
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

  async signIn(identifier: string): Promise<AppUser> {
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

  onChange(cb: (u: AppUser | null) => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }
}

let instance: AuthService | null = null;
export function auth(): AuthService {
  if (!instance) instance = new LocalAuth();
  return instance;
}
