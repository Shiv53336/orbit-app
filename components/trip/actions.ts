"use client";

import { copyText, shareOrCopy } from "@/lib/clipboard";
import { inviteLink } from "@/lib/router";
import type { Trip } from "@/lib/types";
import { toast } from "../ui/Toast";

export async function copyInvite(code: string) {
  toast((await copyText(code)) ? `Invite code ${code} copied!` : `Invite code: ${code}`);
}

/** Share sheet (WhatsApp…) with the invite message, or copy it. */
export async function shareInvite(trip: Pick<Trip, "name" | "code">) {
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
