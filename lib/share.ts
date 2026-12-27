import { isNative } from "./native";

/**
 * Can this device hand text to another app? The Orbit app always can (Android's share
 * sheet), and so can a browser that has a share sheet of its own (phones, Safari, Chrome
 * on Windows). A laptop browser without one can only copy, and `shareOrCopy`
 * (lib/clipboard.ts) does exactly that there: a button must not promise more.
 */
export function canShare(device: { native: boolean; webShare: boolean }): boolean {
  return device.native || device.webShare;
}

/** `canShare` for the device the app is running on. False while there is no browser (pre-render). */
export function canShareText(): boolean {
  if (typeof navigator === "undefined") return false;
  return canShare({ native: isNative(), webShare: typeof navigator.share === "function" });
}

/**
 * The words for a button that shares where it can and copies where it can't:
 *   shareLabel("Share invite link", "Copy invite link")
 * Pass `can` to decide for another device (tests, previews).
 */
export function shareLabel(share: string, copy: string, can: boolean = canShareText()): string {
  return can ? share : copy;
}
