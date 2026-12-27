"use client";

import { useEffect, useState } from "react";
import { shareOrCopy } from "@/lib/clipboard";
import { useAuthUser } from "@/lib/hooks";
import { canShareLink, shareLink, shareMessage, type ShareState } from "@/lib/shareLink";
import { listenShare, setShare } from "@/lib/shareStore";
import type { Trip } from "@/lib/types";
import { Button } from "../ui/Button";
import { confirmAction } from "../ui/Confirm";
import { toast, toastError } from "../ui/Toast";
import { SwitchRow } from "../ui/Toggle";
import { copyWithToast } from "./actions";

/**
 * The trip's view-only link, for whoever may share it (lib/shareLink.ts canShareLink).
 * `state`: the link that is on, null when it is off, undefined while that isn't known or for anyone else.
 */
export function useShareLink(trip: Pick<Trip, "id" | "ownerId" | "agency" | "memberUserIds">): { allowed: boolean; uid: string | null; state: ShareState | null | undefined; set: (s: ShareState | null) => void } {
  const user = useAuthUser();
  const allowed = canShareLink(trip, user?.id);
  const [state, setState] = useState<ShareState | null | undefined>(undefined);
  useEffect(() => {
    if (!allowed) return setState(undefined);
    return listenShare(trip.id, setState);
  }, [trip.id, allowed]);
  return { allowed, uid: user?.id ?? null, state: allowed ? state : undefined, set: setState };
}

/**
 * "Share a view-only link": off by default. On, it shows the link with Copy and Share, and says
 * what people with it see. Off again, the link stops at once and the next one is new.
 * Shown beside the invite, and only to the people who run the trip.
 */
export function ShareLinkCard({ trip, id }: { trip: Trip; id: string }) {
  const { allowed, uid, state, set } = useShareLink(trip);
  const [busy, setBusy] = useState(false);
  if (!allowed || !uid) return null;
  const link = state ? shareLink(state.id) : "";

  async function toggle(on: boolean) {
    if (!on) {
      const ok = await confirmAction({
        title: "Turn off the view-only link?",
        message: "It stops working at once for everyone who has it. If you turn it on again, you get a new link to send.",
        confirmLabel: "Turn off",
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const linkId = await setShare(trip.id, uid!, on);
      set(on && linkId ? { id: linkId, byUid: uid!, at: Date.now() } : null);
      toast(on ? "View-only link is on" : "View-only link is off. The old link no longer works");
    } catch (e) {
      toastError(`Couldn't turn the link ${on ? "on" : "off"}: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const result = await shareOrCopy({ title: `${trip.name}: the plan`, text: shareMessage(trip.name, link) });
    if (result === "copied") toast("View-only link copied");
    if (result === "failed") toast(link);
  }

  return (
    <div className="rounded-2xl border border-line bg-warmbg p-3.5 space-y-3">
      <SwitchRow
        id={id}
        title="Share a view-only link"
        description={state ? "On. Anyone with the link sees the plan, no sign-in." : "See the plan, no sign-in. They can't join or change anything."}
        checked={!!state}
        onChange={(on) => void toggle(on)}
        disabled={busy}
      />
      {state && (
        <>
          <p className="rounded-xl bg-card border border-line px-3 py-2.5 t-label text-ink break-all select-all" aria-label="View-only link">
            {link}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="lg" icon="copy" onClick={() => void copyWithToast(link, "the view-only link")} className="flex-1">
              Copy link
            </Button>
            <Button variant="primary" size="lg" icon="share" onClick={() => void share()} className="flex-1">
              Share link
            </Button>
          </div>
          <p className="t-label text-muted">
            People with this link see the trip&apos;s name and dates, who shared it, and each day&apos;s stops, times and night stays. They don&apos;t see who is going, phone numbers, notes,
            payments, photos or tickets.
          </p>
        </>
      )}
    </div>
  );
}
