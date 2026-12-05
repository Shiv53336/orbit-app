"use client";

import { copyText, shareOrCopy } from "@/lib/clipboard";
import { repo } from "@/lib/repo";
import { registerInviteCode } from "@/lib/repo/firebase";
import { inviteLink } from "@/lib/router";
import type { Trip } from "@/lib/types";
import { toast } from "../ui/Toast";

/**
 * The code to hand out. With cloud sync, the server checks it's registered and
 * unique first (older trips get registered the first time someone shares them).
 */
async function sharedCode(trip: Pick<Trip, "id" | "code">): Promise<string> {
  if (repo().kind !== "firebase") return trip.code;
  // Don't hold the share sheet for a slow server: unregistered codes still resolve.
  const late = new Promise<null>((r) => setTimeout(() => r(null), 1500));
  return (await Promise.race([registerInviteCode(trip.id), late])) ?? trip.code;
}

export async function copyInvite(trip: Pick<Trip, "id" | "code">) {
  const code = await sharedCode(trip);
  toast((await copyText(code)) ? `Invite code ${code} copied!` : `Invite code: ${code}`);
}

/** Share sheet (WhatsApp…) with the invite message, or copy it. */
export async function shareInvite(trip: Pick<Trip, "id" | "name" | "code">) {
  trip = { ...trip, code: await sharedCode(trip) };
  const link = inviteLink(trip.code);
  const result = await shareOrCopy({
    title: `Join ${trip.name} on Orbit`,
    text: `Join our private trip circle “${trip.name}” on Orbit — invite code ${trip.code}${link ? `\n${link}` : ""}`,
  });
  if (result === "copied") toast(link ? "Invite link copied" : `Invite message copied • code ${trip.code}`);
  if (result === "failed") toast(`Invite code: ${trip.code}`);
}

export async function copyWithToast(text: string, label = text) {
  toast((await copyText(text)) ? `Copied ${label}` : text);
}
