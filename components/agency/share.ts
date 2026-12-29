"use client";

/**
 * Sending a message from the agency screens. Buttons say what they do on this device: they open the share
 * sheet where the device shares and copy where it doesn't (lib/share.ts decides, for the whole app), and when
 * the person's number is known they open that person's WhatsApp chat (web WhatsApp on a computer).
 */
import { useMemo, useSyncExternalStore } from "react";
import { copyText, shareOrCopy } from "@/lib/clipboard";
import { isNative } from "@/lib/native";
import { sendWay, whatsappUrl, type Device, type SendWay } from "@/lib/people";
import { deviceRegion, dialCountries } from "@/lib/phone";
import { canShareText, thisDevice } from "@/lib/share";
import type { Trip } from "@/lib/types";
import { shareSheet, type Went } from "@/lib/went";
import { inviteSent, inviteShare } from "../trip/actions";

const never = () => () => undefined;

/** "phone" until the page is in the browser, so the first paint matches the saved page. */
export function useDevice(): Device {
  return useSyncExternalStore(never, thisDevice, () => "phone");
}

/** Whether a message with no chat to open goes to the share sheet here. False: it is copied, and the button says "Copy". */
export function useShares(): boolean {
  return useSyncExternalStore(never, canShareText, () => true);
}

/** Where a number on this trip may be from when it has no country code. */
export function useDialCountries(trip: Pick<Trip, "agency" | "pay">): string[] {
  const agencyPhone = trip.agency?.phone;
  const currency = trip.pay?.currency;
  return useMemo(() => dialCountries({ agencyPhone, currency, region: deviceRegion() }), [agencyPhone, currency]);
}

export interface Outgoing {
  way: SendWay;
  /** The person's WhatsApp chat with the message in it, when their number's country is known */
  url: string | null;
}

/** How a message to this number would go out from this device. */
export function outgoing(phone: string, text: string, countries: string[], device: Device): Outgoing {
  const url = phone ? whatsappUrl(phone, text, countries, device === "computer") : null;
  const way = sendWay(device, !!url);
  // A phone browser with no share sheet can only copy: say so, as lib/share.ts does everywhere else
  return { way: way === "share" && !canShareText() ? "copy" : way, url };
}

/** Opens the person's WhatsApp chat. False: the browser refused to. */
function openChat(url: string): boolean {
  if (isNative()) {
    // The app hands the link to Android, which opens WhatsApp
    window.open(url, "_blank", "noopener");
    return true;
  }
  const tab = window.open(url, "_blank");
  if (!tab) return false;
  try {
    tab.opener = null;
  } catch {
    /* already cut off */
  }
  return true;
}

/**
 * Sends it that way. "opened": the WhatsApp chat or the share sheet came up. "copied": the text is on the
 * clipboard to paste. A chat the browser refused to open falls back to a copy. It does not say whether the
 * message went out: a screen that says "Sent" uses `deliver`. "closed": the share sheet was closed without choosing anyone.
 */
export async function send(out: Outgoing, data: { title: string; text: string }): Promise<"opened" | "copied" | "failed" | "closed"> {
  const r = await deliver(out, data);
  return r === "sent" ? "opened" : r;
}

/** Sends it that way and says how much is known: "sent" only when the share sheet reports it, "closed" when nothing was chosen. */
export async function deliver(out: Outgoing, data: { title: string; text: string }): Promise<Went> {
  if (out.way === "whatsapp" && out.url && openChat(out.url)) return "opened";
  if (out.way === "share") {
    const r = await shareSheet(data);
    if (r !== "failed") return r;
  }
  return (await copyText(data.text)) ? "copied" : "failed";
}

/**
 * A message for the group or for anyone: the share sheet where this device shares, else a copy to paste.
 * A computer copies without asking; anywhere else `shareOrCopy` follows the same rule (lib/share.ts).
 */
export async function shareOut(device: Device, data: { title: string; text: string }): Promise<"shared" | "copied" | "failed"> {
  return device === "computer" ? ((await copyText(data.text)) ? "copied" : "failed") : shareOrCopy(data);
}

/**
 * The trip's invite, to one traveller when `phone` is theirs and its country is known (their WhatsApp chat
 * opens with the invite in it), else the share sheet, or a copy where this device does not share.
 */
export async function sendInvite(trip: Pick<Trip, "id" | "name" | "code" | "agency" | "ownerId" | "memberUserIds">, device: Device, phone = "", countries: string[] = []): Promise<Went> {
  const { title, text, code } = await inviteShare(trip);
  const r = await deliver(outgoing(phone, text, countries, device), { title, text });
  // Closed without choosing anyone: there is nothing to say or to count
  if (r !== "closed") inviteSent(r === "opened" || r === "sent" ? "shared" : r, code);
  return r;
}
