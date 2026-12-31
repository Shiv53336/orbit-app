/** What the phone's connection is, as far as the browser says. */
interface Conn extends EventTarget {
  type?: string;
  saveData?: boolean;
}

const conn = (): Conn | undefined => (typeof navigator === "undefined" ? undefined : (navigator as Navigator & { connection?: Conn }).connection);

/**
 * False on mobile data, and on a phone that can't say (iPhone browsers): big files wait there until
 * someone taps "Send now". Computers count as Wi-Fi.
 */
export function freeData(c: Conn | undefined = conn(), ua = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  if (c?.saveData) return false;
  if (c?.type && c.type !== "unknown") return c.type !== "cellular" && c.type !== "none";
  return !/iPhone|iPad|Android/i.test(ua);
}

/** Asked for less data: nothing is fetched that only might be wanted */
export const savesData = (): boolean => !!conn()?.saveData;

export function onConnectionChange(cb: () => void): void {
  conn()?.addEventListener?.("change", cb);
}
