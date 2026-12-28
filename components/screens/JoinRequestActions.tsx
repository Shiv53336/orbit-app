"use client";

import { useState } from "react";
import { repo } from "@/lib/repo";
import type { Trip } from "@/lib/types";
import { PaperButton } from "../paper";
import { toast, toastError } from "../ui/Toast";

/** "Let them in" / "No" for one join request; used on Home, in Notifications, in Trip info and in Trip settings. */
export function JoinRequestActions({ trip, userId, name, onDone }: { trip: Pick<Trip, "id" | "name">; userId: string; name: string; onDone?: () => void }) {
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const act = async (approve: boolean) => {
    setBusy(approve ? "yes" : "no");
    try {
      if (approve) await repo().approveJoinRequest(trip.id, userId);
      else await repo().removeJoinRequest(trip.id, userId);
      toast(approve ? `${name} joined ${trip.name}` : `${name} was not let in`);
      onDone?.();
    } catch (e) {
      toastError(`Couldn't ${approve ? "let them in" : "say no"}: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="pp-acts">
      <PaperButton tone="gold" loading={busy === "yes"} disabled={!!busy} onClick={() => void act(true)} aria-label={`Let ${name} in`}>
        Let them in
      </PaperButton>
      <PaperButton loading={busy === "no"} disabled={!!busy} onClick={() => void act(false)} aria-label={`No, don't let ${name} in`}>
        No
      </PaperButton>
    </div>
  );
}
