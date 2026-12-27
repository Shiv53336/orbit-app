"use client";

import { copyText, shareOrCopy } from "@/lib/clipboard";
import { track } from "@/lib/analytics";
import { repo } from "@/lib/repo";
import { registerInviteCode } from "@/lib/repo/firebase";
import { inviteLink, inviteMessage } from "@/lib/router";
import { shareLink } from "@/lib/shareLink";
import type { Trip } from "@/lib/types";
import { confirmAction } from "../ui/Confirm";
import { toast, toastError } from "../ui/Toast";

/**
 * The code to hand out. With cloud sync, the server checks it's registered and
 * unique first (older trips get registered the first time someone shares them).
 */
export async function sharedCode(trip: Pick<Trip, "id" | "code">): Promise<string> {
  if (repo().kind !== "firebase") return trip.code;
  // Don't hold the share sheet for a slow server: unregistered codes still resolve.
  const late = new Promise<null>((r) => setTimeout(() => r(null), 1500));
  return (await Promise.race([registerInviteCode(trip.id), late])) ?? trip.code;
}

export async function copyInvite(trip: Pick<Trip, "id" | "code">) {
  const code = await sharedCode(trip);
  toast((await copyText(code)) ? `Invite code ${code} copied!` : `Invite code: ${code}`);
}

/**
 * Share sheet (WhatsApp…) with the invite message, or copy it.
 * `planLinkId`: the trip's view-only link is on (lib/shareLink.ts), so the message also carries it, for a
 * look at the plan before signing in. That link remembers the invite, and its page offers "Join this trip".
 */
export async function shareInvite(trip: Pick<Trip, "id" | "name" | "code">, opts: { planLinkId?: string | null } = {}) {
  trip = { ...trip, code: await sharedCode(trip) };
  const link = inviteLink(trip.code);
  const plan = opts.planLinkId ? `\n\nSee the plan first, no sign-in:\n${shareLink(opts.planLinkId, trip.code)}` : "";
  const result = await shareOrCopy({
    title: `Join ${trip.name} on Orbit`,
    text: inviteMessage(trip.name, trip.code, link) + plan,
  });
  if (result !== "failed") track("invite_sent", { via: result });
  if (result === "copied") toast("Invite link copied");
  if (result === "failed") toast(`Invite code: ${trip.code}`);
}

export async function copyWithToast(text: string, label = text) {
  toast((await copyText(text)) ? `Copied ${label}` : text);
}

/** The admin takes the invite link out of use (it was shared too widely, or someone was removed). */
export async function resetInvite(trip: Pick<Trip, "id">, ask: { title?: string; message?: string } = {}) {
  const ok = await confirmAction({
    title: ask.title ?? "Reset the invite link?",
    message: ask.message ?? "The old link and code stop working. People already on the trip stay.",
    confirmLabel: "Reset link",
  });
  if (!ok) return;
  try {
    toast(`New invite code: ${await repo().resetInviteCode(trip.id)}`);
  } catch (e) {
    toastError(`Couldn't reset the link: ${(e as Error).message}`);
  }
}
