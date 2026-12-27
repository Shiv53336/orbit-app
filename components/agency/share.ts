"use client";

/**
 * Sending a message from the agency screens. Buttons say what they do on this device: on a phone they open
 * the share sheet, on a computer they copy, and when the person's number is known they open that person's
 * WhatsApp chat (web WhatsApp on a computer).
 */
import { useMemo, useSyncExternalStore } from "react";
import { copyText, shareOrCopy } from "@/lib/clipboard";
import { isNative } from "@/lib/native";
import { deviceFrom, sendWay, whatsappUrl, type Device, type SendWay } from "@/lib/people";
import { deviceRegion, dialCountries } from "@/lib/phone";
import type { Trip } from "@/lib/types";
import { inviteSent, inviteShare } from "../trip/actions";

function deviceNow(): Device {
  return deviceFrom({ native: isNative(), userAgent: navigator.userAgent || "", finePointer: typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches });
}

const never = () => () => undefined;

/** "phone" until the page is in the browser, so the first paint matches the saved page. */
export function useDevice(): Device {
  return useSyncExternalStore(never, deviceNow, () => "phone");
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
  return { way: sendWay(device, !!url), url };
}

/**
 * Sends it that way. "opened": the WhatsApp chat or the share sheet came up. "copied": the text is on the
 * clipboard to paste. A chat the browser refused to open falls back to a copy.
 */
export async function send(out: Outgoing, data: { title: string; text: string }): Promise<"opened" | "copied" | "failed"> {
  if (out.way === "whatsapp" && out.url) {
    if (isNative()) {
      // The app hands the link to Android, which opens WhatsApp
      window.open(out.url, "_blank", "noopener");
      return "opened";
    }
    const tab = window.open(out.url, "_blank");
    if (tab) {
      try {
        tab.opener = null;
      } catch {
        /* already cut off */
      }
      return "opened";
    }
  }
  if (out.way === "share") {
    const r = await shareOrCopy(data);
    return r === "shared" ? "opened" : r;
  }
  return (await copyText(data.text)) ? "copied" : "failed";
}

/** A message for the group or for anyone: the share sheet on a phone, a copy to paste on a computer. */
export async function shareOut(device: Device, data: { title: string; text: string }): Promise<"shared" | "copied" | "failed"> {
  return device === "computer" ? ((await copyText(data.text)) ? "copied" : "failed") : shareOrCopy(data);
}

/**
 * The trip's invite, to one traveller when `phone` is theirs and its country is known (their WhatsApp chat
 * opens with the invite in it), else the share sheet on a phone or a copy on a computer.
 */
export async function sendInvite(trip: Pick<Trip, "id" | "name" | "code" | "agency" | "ownerId" | "memberUserIds">, device: Device, phone = "", countries: string[] = []) {
  const { title, text, code } = await inviteShare(trip);
  const r = await send(outgoing(phone, text, countries, device), { title, text });
  inviteSent(r === "opened" ? "shared" : r, code);
}
