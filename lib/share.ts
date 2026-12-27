import { isNative } from "./native";
import { deviceFrom, type Device } from "./people";

/**
 * Share or copy? The one answer for every screen, so a button and what it does always agree:
 *   - the Orbit app shares (Android's share sheet);
 *   - a phone or tablet browser shares when it has a share sheet, and copies when it has none;
 *   - a computer copies, whatever its browser offers: the message is pasted into WhatsApp there.
 * `shareOrCopy` (lib/clipboard.ts) acts on the same answer: a button must not promise more.
 */
export function canShare(device: { native: boolean; webShare: boolean; computer?: boolean }): boolean {
  return device.native || (device.webShare && !device.computer);
}

/** Phone or computer, for the device the app is running on. "phone" while there is no browser (pre-render). */
export function thisDevice(): Device {
  if (typeof navigator === "undefined") return "phone";
  return deviceFrom({ native: isNative(), userAgent: navigator.userAgent || "", finePointer: typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches });
}

/** `canShare` for the device the app is running on. False while there is no browser (pre-render). */
export function canShareText(): boolean {
  if (typeof navigator === "undefined") return false;
  return canShare({ native: isNative(), webShare: typeof navigator.share === "function", computer: thisDevice() === "computer" });
}
/**
 * The words for a button that shares where it can and copies where it can't:
 *   shareLabel("Share invite link", "Copy invite link")
 * Pass `can` to decide for another device (tests, previews).
 */
export function shareLabel(share: string, copy: string, can: boolean = canShareText()): string {
  return can ? share : copy;
}
