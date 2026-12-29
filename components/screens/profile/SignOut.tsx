"use client";

import { useState } from "react";
import { auth } from "@/lib/auth";
import { stopPush } from "@/lib/push";
import { repo } from "@/lib/repo";
import { signOutWords, type Unsent } from "@/lib/signOut";
import type { AppUser } from "@/lib/types";
import { hasWaitingPhotos, waitingPhotos } from "@/lib/waitingPhotos";
import { hasWaitingPlans } from "@/lib/waitingPlan";
import { signOutClears, wipeLocalData } from "@/lib/wipe";
import { PaperButton } from "../../paper";
import { SheetTitle } from "../../trip/info/rows";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";

/** What would be lost if this phone's copy were cleared now, or null when everything is on the server. */
async function unsent(user: AppUser): Promise<Unsent | null> {
  const photos = waitingPhotos();
  const rest = hasWaitingPlans(user.id) || (hasWaitingPhotos() && !photos.length) || !(await repo().allSaved().catch(() => false));
  return photos.length || rest ? { photos, rest } : null;
}

export function SignOut({ user }: { user: AppUser }) {
  const cloud = auth().provider === "google";
  const [asked, setAsked] = useState<{ unsent: Unsent | null } | null>(null);
  const [busy, setBusy] = useState<"look" | "out" | null>(null);
  const words = signOutWords(cloud, asked?.unsent ?? null);

  async function ask() {
    setBusy("look");
    // Signing out clears this phone's copy of the trips, photos and vault files, so the next person to use
    // it doesn't find them. Not while something is still waiting to upload: that would lose it.
    setAsked({ unsent: cloud ? await unsent(user) : null });
    setBusy(null);
  }

  async function go() {
    setBusy("out");
    // Looked at again: a photo may have been added, or sent, while the question stood there
    const saved = !cloud || !(await unsent(user));
    const clears = signOutClears(cloud, saved && !asked?.unsent);
    await stopPush(user.id);
    await auth().signOut();
    if (clears) {
      await wipeLocalData({ firestore: true });
      // The local database was closed to clear it: start afresh at the sign-in screen
      window.location.reload();
      return;
    }
    toast("Signed out");
  }

  return (
    <>
      <button type="button" onClick={() => void ask()} disabled={!!busy} aria-busy={busy === "look" || undefined} className="pf-out pp-card">
        {busy === "look" && <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden />}
        Sign out
      </button>
      <Sheet open={!!asked} onClose={() => busy !== "out" && setAsked(null)} title={<SheetTitle>{words.title}</SheetTitle>}>
        <p className="in-ask-p">{words.message}</p>
        <div className="pp-acts">
          <PaperButton disabled={busy === "out"} onClick={() => setAsked(null)}>
            Stay
          </PaperButton>
          <PaperButton tone="navy" loading={busy === "out"} onClick={() => void go()}>
            {busy === "out" ? "Signing out" : words.go}
          </PaperButton>
        </div>
      </Sheet>
    </>
  );
}
