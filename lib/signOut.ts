import type { Photo } from "./types";

/** What on this phone isn't on the server yet, when someone asks to sign out */
export interface Unsent {
  /** Photos that are only on this phone, and why */
  photos: Pick<Photo, "waiting">[];
  /** Edits, files or photos still being sent */
  rest: boolean;
}

/**
 * What to say before signing out. Signing out clears Orbit from the phone only when everything is on the server
 * (lib/wipe.ts signOutClears); otherwise it all stays here until the same person signs in again.
 */
export function signOutWords(cloud: boolean, unsent: Unsent | null): { title: string; message: string; go: string } {
  if (!cloud) return { title: "Sign out?", message: "Your trips stay on this phone, for when you sign in here again.", go: "Sign out" };
  if (!unsent || (!unsent.photos.length && !unsent.rest)) return { title: "Sign out?", message: "Saved plans, photos and tickets leave this phone. They come back when you sign in again.", go: "Sign out" };
  const n = unsent.photos.length;
  const full = unsent.photos.filter((p) => p.waiting === "photos" || p.waiting === "people").length;
  const what = n ? `${n} ${n === 1 ? "photo is" : "photos are"} only on this phone${full ? `: ${full === n ? "" : `for ${full} of them `}the trip has no room for more` : ", waiting for a signal"}.${unsent.rest ? " Other changes haven't uploaded yet." : ""}` : "Photos, files or edits made on this phone are still on their way up.";
  return {
    title: n ? "Some photos are only on this phone" : "Some changes haven't uploaded yet",
    message: `${what} If you sign out now, they stay here with your trips until you sign in on this phone again. Nobody else can see them until then.`,
    go: "Sign out anyway",
  };
}
