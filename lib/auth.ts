import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithCredential,
  signInWithEmailLink,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { wantsFreshSignIn, DELETE_CONFIRMATION } from "./account";
import { checkTestLink, cleanEmail, EmailLinkError, looksLikeEmail, parseEmailLink, problemFromCode, returnUrl, TEST_API_KEY, TEST_LINK_MS, type TestLink } from "./authEmail";
import { callFunction } from "./cloud";
import { firebaseAuth, firebaseDb } from "./firebase";
import { newId, slugUserId } from "./ids";
import { SITE_URL } from "./legal";
import { isNative } from "./native";
import { readJSON, removeKey, writeJSON } from "./storage";
import type { AppUser } from "./types";
import { DELETED_FLAG, wipeLocalData } from "./wipe";

const SESSION_KEY = "orbit.v1.session";
const USERS_KEY = "orbit.v1.users";
const PROFILES_KEY = "orbit.v1.profiles";
const TEST_LINKS_KEY = "orbit.v1.testEmailLinks";

/** Where a sign-in link is asked from: the invite being joined, and the page to come back to ("/" or "/delete-account"). */
export type EmailLinkAsk = { inviteCode?: string | null; path?: string };

type SavedProfile = {
  name: string;
  upiId?: string | null;
  profileCompletedAt?: number | null;
};

/**
 * Identity service:
 * - LocalAuth ("device"): v0 local-only fallback when NEXT_PUBLIC_AUTH_PROVIDER=device
 * - FirebaseAuth ("google"): Google Sign-In via native Android picker or web popup,
 *   and "Email me a sign-in link" (Firebase email-link sign-in) for people without a Google account.
 *   Both end in the same Firebase account when the email address is the same (docs/EMAIL_SIGN_IN.md).
 */
export interface AuthService {
  /** "device" in v0; "google" once Firebase Auth is connected */
  readonly provider: "device" | "google";
  /** Whether signing in needs internet (Google does; device profiles don't) */
  readonly requiresNetwork: boolean;
  current(): AppUser | null;
  signIn(identifier?: string): Promise<AppUser>;
  /**
   * "Email me a sign-in link": sends the link to `email`. The device provider sends nothing and
   * hands back a `testLink` to open instead. Throws EmailLinkError.
   */
  sendEmailLink(email: string, ask?: EmailLinkAsk): Promise<{ testLink: string | null }>;
  /** Finishes sign-in with an opened link and the address it was sent to. Throws EmailLinkError. */
  finishEmailLink(link: string, email: string): Promise<AppUser>;
  /** Save the first-time profile (or later edits): display name, UPI ID. */
  updateProfile(patch: { name?: string; upiId?: string | null }): Promise<AppUser>;
  /** Asks again for the saved profile after `profileCheck: "failed"`. */
  retryProfileCheck(): Promise<void>;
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

/** No signal, or too slow to wait for: the saved profile may well be there. Anything else is an answer. */
function isUnreachable(err: unknown): boolean {
  return /unavailable|deadline-exceeded|offline/i.test(`${(err as { code?: string })?.code ?? ""} ${(err as Error)?.message ?? ""}`);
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

  /** No email is sent: the link is kept on this phone, with Firebase's rules (one use, a time limit, one address). */
  async sendEmailLink(email: string, ask: EmailLinkAsk = {}): Promise<{ testLink: string | null }> {
    if (!looksLikeEmail(email)) throw new EmailLinkError("bad-email");
    const now = Date.now();
    const code = `test-${newId()}`;
    const links = readJSON<TestLink[]>(TEST_LINKS_KEY, []).filter((l) => now < l.expiresAt + TEST_LINK_MS);
    writeJSON(TEST_LINKS_KEY, [{ code, email: cleanEmail(email), expiresAt: now + TEST_LINK_MS, used: false }, ...links].slice(0, 20));
    const back = returnUrl({ origin: window.location.origin, path: ask.path, inviteCode: ask.inviteCode });
    return { testLink: `${back}${back.includes("?") ? "&" : "?"}apiKey=${TEST_API_KEY}&mode=signIn&oobCode=${code}` };
  }

  async finishEmailLink(link: string, email: string): Promise<AppUser> {
    const parsed = parseEmailLink(link);
    if (!parsed) throw new EmailLinkError("used");
    const links = readJSON<TestLink[]>(TEST_LINKS_KEY, []);
    const problem = checkTestLink(links, parsed.code, email, Date.now());
    if (problem) throw new EmailLinkError(problem);
    writeJSON(
      TEST_LINKS_KEY,
      links.map((l) => (l.code === parsed.code ? { ...l, used: true } : l)),
    );
    return this.signIn(cleanEmail(email));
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

  /** Profiles are on this phone: there is nothing to wait for */
  async retryProfileCheck() {}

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
  /** The look-up of the saved profile under way, so signing in and Firebase's own notice of it share one */
  private looking: { uid: string; done: Promise<void> } | null = null;

  constructor() {
    // Closed before the first-time profile was confirmed: whether the account has one is asked again
    if (this.user && !this.user.profileCompletedAt) this.user = { ...this.user, profileCheck: "checking" };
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
      void this.admit(fbUser);
    });
  }

  /**
   * Lets a Firebase account in. Someone new on this phone gets their saved profile first (`profileCheck` is on
   * the user until then): "Confirm your trip profile" used to open with the Google name before the saved one had
   * arrived, and a quick "Continue" wrote that over the person's own name and erased their UPI ID.
   */
  private async admit(fbUser: FirebaseUser): Promise<AppUser> {
    if (this.user?.id !== fbUser.uid) this.setUser(this.hydrateUser(fbUser));
    const user = this.user!;
    const look = this.look(fbUser);
    if (!user.profileCheck) return user;
    await look;
    // Signed out, or someone else signed in, while waiting
    return this.user?.id === fbUser.uid ? this.user : user;
  }

  private look(fbUser: FirebaseUser): Promise<void> {
    if (this.looking?.uid === fbUser.uid) return this.looking.done;
    const done = this.syncFromRemote(fbUser).finally(() => {
      if (this.looking?.done === done) this.looking = null;
    });
    this.looking = { uid: fbUser.uid, done };
    return done;
  }

  async retryProfileCheck() {
    const fbUser = firebaseAuth().currentUser;
    if (!fbUser || this.user?.id !== fbUser.uid || !this.user.profileCheck) return;
    this.setUser({ ...this.user, profileCheck: "checking" });
    await this.look(fbUser);
  }

  /** The look-up is over: the first-time profile step may open, or, when nobody could be asked, "Try again" */
  private checked(uid: string, result?: "failed") {
    if (this.user?.id !== uid || !this.user.profileCheck) return;
    const { profileCheck: _, ...user } = this.user;
    this.setUser(result ? { ...user, profileCheck: result } : user);
  }

  private async syncFromRemote(fbUser: FirebaseUser) {
    try {
      const snap = await getDoc(doc(firebaseDb(), "users", fbUser.uid));
      if (!snap.exists()) return this.checked(fbUser.uid);
      const remote = snap.data() as Partial<SavedProfile>;
      const local = this.profiles()[fbUser.uid];
      const profileCompletedAt = remote.profileCompletedAt ?? local?.profileCompletedAt ?? null;
      if (!profileCompletedAt) return this.checked(fbUser.uid);
      const name = remote.name?.trim() || local?.name?.trim() || this.user?.name || "Traveler";
      const upiId = remote.upiId !== undefined ? remote.upiId : (local?.upiId ?? null);
      if (local && local.name === name && (local.upiId ?? null) === (upiId ?? null) && local.profileCompletedAt === profileCompletedAt) return this.checked(fbUser.uid);
      this.saveLocalProfile(fbUser.uid, { name, upiId, profileCompletedAt });
      if (this.user?.id === fbUser.uid) {
        const { profileCheck: _, ...user } = this.user;
        this.setUser({ ...user, name, upiId, profileCompletedAt });
      }
    } catch (err) {
      // Someone with a profile on this phone carries on with it. Someone new here has to wait for an answer.
      this.checked(fbUser.uid, isUnreachable(err) ? "failed" : undefined);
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
      ...(profileCompletedAt ? {} : { profileCheck: "checking" as const }),
    };
  }

  private setUser(next: AppUser | null) {
    this.user = next;
    if (next) writeJSON(SESSION_KEY, { ...next, profileCheck: undefined });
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
        return await this.admit(signed.user);
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      try {
        const signed = await signInWithPopup(fbAuth, provider);
        return await this.admit(signed.user);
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

  /**
   * The link comes back to this site, or to the public site when asked from the Android app
   * (the app's own address, https://localhost, means nothing in an email). Android opens the app
   * for it once App Links are verified; if not, our page offers "Open in the Orbit app".
   */
  async sendEmailLink(email: string, ask: EmailLinkAsk = {}): Promise<{ testLink: string | null }> {
    if (!looksLikeEmail(email)) throw new EmailLinkError("bad-email");
    const native = isNative();
    const url = returnUrl({ origin: native ? SITE_URL : window.location.origin, path: ask.path, inviteCode: ask.inviteCode, fromApp: native });
    try {
      await sendSignInLinkToEmail(firebaseAuth(), cleanEmail(email), { url, handleCodeInApp: true });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      throw new EmailLinkError(problemFromCode(code, "send"), code);
    }
    return { testLink: null };
  }

  /**
   * Signs in with the Firebase web SDK, in a browser and inside the Android app alike (the app's
   * data layer runs on the web SDK; see skipNativeAuth in capacitor.config.ts). An address that
   * already signs in with Google lands in that same account: Firebase keeps one account per email.
   */
  async finishEmailLink(link: string, email: string): Promise<AppUser> {
    try {
      const signed = await signInWithEmailLink(firebaseAuth(), cleanEmail(email), link);
      return await this.admit(signed.user);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      throw new EmailLinkError(problemFromCode(code, "finish"), code);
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
        // Only when it was edited: saving a name never erases a payment ID this phone hasn't heard of
        ...(patch.upiId !== undefined ? { upiId } : {}),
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
    try {
      await callFunction("deleteAccount", { confirm: DELETE_CONFIRMATION }, 300_000);
    } catch (e) {
      if (!wantsFreshSignIn(e)) throw e;
      // The server wants a sign-in made just now: the same account signs in again, then it is asked once more
      const uid = this.user.id;
      const withGoogle = firebaseAuth().currentUser?.providerData.some((p) => p.providerId === "google.com");
      if (!withGoogle) throw new Error("For your safety, sign out, sign in again, and then delete your account within 15 minutes.");
      await this.signIn();
      if (firebaseAuth().currentUser?.uid !== uid) throw new Error("That is a different account. Sign in with the account you want to delete.");
      await firebaseAuth().currentUser?.getIdToken(true);
      await callFunction("deleteAccount", { confirm: DELETE_CONFIRMATION }, 300_000);
    }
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
