"use client";

import { useSyncExternalStore } from "react";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import { Icon } from "../ui/Icon";
import { copyInvite, shareInvite } from "./actions";
import { useTripData } from "./TripContext";

/**
 * Top of the Plan while nobody else has joined the trip: inviting the group in one tap,
 * instead of a toast that points at the ⋯ menu. Hidden once someone joins, or when closed.
 */
export function InviteGroupCard() {
  const { trip } = useTripData();
  const dismissed = useSyncExternalStore(
    subscribePrefs,
    () => !!getPrefs().inviteCardDismissed?.[trip.id],
    () => true,
  );
  if (dismissed || trip.memberUserIds.length > 1) return null;

  function dismiss() {
    setPrefs({ inviteCardDismissed: { ...getPrefs().inviteCardDismissed, [trip.id]: true } });
  }

  return (
    <section aria-labelledby={`invite-${trip.id}`} className="relative bg-card rounded-2xl border border-line shadow-xs p-4 pr-12 space-y-3">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-gold-50 text-gold-800 flex items-center justify-center shrink-0" aria-hidden>
          <Icon name="users" className="w-5 h-5" strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <h2 id={`invite-${trip.id}`} className="t-title text-ink">
            Invite your group
          </h2>
          <p className="t-label font-medium text-muted mt-0.5">Everyone sees the same plan, photos and expenses.</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void shareInvite(trip)}
          className="flex-1 min-h-11 px-4 rounded-xl bg-orbit-600 hover:bg-orbit-700 active:scale-[0.98] text-white t-label font-bold inline-flex items-center justify-center gap-2 transition"
        >
          <Icon name="share" className="w-4 h-4" strokeWidth={2.2} />
          Share invite
        </button>
        <button
          type="button"
          onClick={() => void copyInvite(trip)}
          aria-label={`Copy invite code ${trip.code}`}
          className="min-h-11 px-3 rounded-xl bg-gold-50 hover:bg-gold-400 text-gold-800 hover:text-ongold t-caption font-extrabold tracking-wide inline-flex items-center gap-1.5 shrink-0 transition"
        >
          {trip.code}
          <Icon name="copy" className="w-3.5 h-3.5" strokeWidth={2.3} />
        </button>
      </div>
      <button type="button" onClick={dismiss} aria-label="Hide the invite card" className="absolute top-2 right-2 w-11 h-11 rounded-full text-muted hover:text-ink hover:bg-well flex items-center justify-center transition">
        <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
      </button>
    </section>
  );
}
