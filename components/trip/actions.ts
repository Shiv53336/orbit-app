"use client";

import { useState } from "react";
import { copyText, shareOrCopy } from "@/lib/clipboard";
import { track } from "@/lib/analytics";
import { auth } from "@/lib/auth";
import { repo } from "@/lib/repo";
import { registerInviteCode } from "@/lib/repo/firebase";
import { inviteLink, inviteMessage } from "@/lib/router";
import { shareLabel } from "@/lib/share";
import { withPlanLink } from "@/lib/shareLink";
import { shareNow } from "@/lib/shareStore";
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

/** Copy code, and whether it is still asking the server for the code: the button says so at once. */
export function useCopyCode(trip: Pick<Trip, "id" | "code">): [boolean, () => void] {
  const [busy, setBusy] = useState(false);
  return [busy, () => (setBusy(true), void copyInvite(trip).finally(() => setBusy(false)))];
}

/** What a "share the invite" row says: where the device can't share, the tap copies the invite. */
export function inviteLabel(): string {
  return shareLabel("Share invite", "Copy invite");
}

type Invitable = Pick<Trip, "id" | "name" | "code"> & { agency?: Trip["agency"] | { name: string } | null } & Partial<Pick<Trip, "ownerId" | "memberUserIds">>;

/** The trip's view-only link, when it is on and the person sending the invite runs the trip. */
async function planLinkOf(trip: Invitable): Promise<string | null> {
  const { ownerId, memberUserIds } = trip;
  if (!ownerId || !memberUserIds) return null;
  const agency = trip.agency && "ownerId" in trip.agency ? trip.agency : null;
  return (await shareNow({ id: trip.id, ownerId, memberUserIds, agency }, auth().current()?.id))?.id ?? null;
}

/**
 * The invite as a message: the title for a share sheet and the text. A client trip's invite names its agency.
 * When the trip's view-only link is on (lib/shareLink.ts) the message also carries it, for a look at the plan
 * before signing in, wherever the invite is sent from. `planLinkId`: the caller already knows the link
 * (a string) or that it is off (null); left out, it is looked up.
 */
export async function inviteShare(trip: Invitable, planLinkId?: string | null): Promise<{ title: string; text: string; code: string }> {
  const [code, linkId] = await Promise.all([sharedCode(trip), planLinkId === undefined ? planLinkOf(trip) : planLinkId]);
  return { title: `Join ${trip.name} on Orbit`, text: withPlanLink(inviteMessage(trip.name, code, inviteLink(code), trip.agency?.name), linkId, code), code };
}

/** Says how sending the invite went, and counts it. `saved`: what the same tap has just saved, said along with it so its Undo stays. */
export function inviteSent(result: "shared" | "copied" | "failed", code: string, saved?: { say: string; undo?: { label: string; run: () => void } }) {
  if (result !== "failed") track("invite_sent", { via: result });
  const first = saved ? `${saved.say}. ` : "";
  if (result === "copied") toast(`${first}Invite copied: paste it in your chat`, saved?.undo);
  if (result === "failed") toast(`${first}Invite code: ${code}`, saved?.undo);
}

/**
 * Share sheet (WhatsApp…) with the invite message, or copy it.
 * `how: "copy"` skips the share sheet: for a computer, where the button says "Copy".
 */
export async function shareInvite(
  trip: Invitable,
  opt: "share" | "copy" | { how?: "share" | "copy"; planLinkId?: string | null } = "share",
) {
  const how = typeof opt === "string" ? opt : (opt.how ?? "share");
  const { title, text, code } = await inviteShare(trip, typeof opt === "string" ? undefined : opt.planLinkId);
  inviteSent(how === "copy" ? ((await copyText(text)) ? "copied" : "failed") : await shareOrCopy({ title, text }), code);
}

export async function copyWithToast(text: string, label = text) {
  toast((await copyText(text)) ? `Copied ${label}` : text);
}

/** The admin takes the invite link out of use (it was shared too widely, or someone was removed). */
export async function resetInvite(trip: Pick<Trip, "id">, ask: { title?: string; message?: string } = {}) {
  const ok = await confirmAction({
    title: ask.title ?? "Get a new code?",
    message: ask.message ?? "The old code and link stop working. People already on the trip stay.",
    confirmLabel: "Get a new code",
  });
  if (!ok) return;
  try {
    toast(`New invite code: ${await repo().resetInviteCode(trip.id)}`);
  } catch (e) {
    toastError(`Couldn't get a new code: ${(e as Error).message}`);
  }
}
