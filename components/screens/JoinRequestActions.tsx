"use client";

import { useState } from "react";
import { repo } from "@/lib/repo";
import type { Trip } from "@/lib/types";
import { toast, toastError } from "../ui/Toast";

/** Decline / Approve for one join request; used on Home and in Notifications. */
export function JoinRequestActions({ trip, userId, name, onDone }: { trip: Pick<Trip, "id" | "name">; userId: string; name: string; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const act = async (approve: boolean) => {
    setBusy(true);
    try {
      if (approve) await repo().approveJoinRequest(trip.id, userId);
      else await repo().removeJoinRequest(trip.id, userId);
      toast(approve ? `${name} approved for ${trip.name}` : `Declined ${name}'s request`);
      onDone?.();
    } catch (e) {
      toastError(`Couldn't ${approve ? "approve" : "decline"}: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center justify-end gap-2">
      <button type="button" disabled={busy} onClick={() => act(false)} className="min-h-11 px-4 rounded-xl border border-line bg-card t-label font-semibold text-ink disabled:opacity-45">
        Decline
      </button>
      <button type="button" disabled={busy} onClick={() => act(true)} className="min-h-11 px-5 rounded-xl bg-orbit-600 text-white t-label font-semibold disabled:opacity-45">
        Approve
      </button>
    </div>
  );
}
