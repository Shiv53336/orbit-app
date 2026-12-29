/**
 * Reads something that may not have reached the server yet, a few times with a growing pause.
 *
 * The app tells the others about a new expense or file about a second after saving it on the phone
 * (lib/repo/saved.ts carries on after a second without the server's answer). On a slow connection the
 * notify call got here before the record did, found nothing, and sent nothing: no notification, no error.
 */
export const READ_AGAIN_MS = [400, 800, 1500, 2500] as const;

export async function readWhenThere<T>(read: () => Promise<T | null | undefined>, pauses: readonly number[] = READ_AGAIN_MS, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<T | null> {
  for (let i = 0; ; i++) {
    const got = await read();
    if (got != null) return got;
    if (i >= pauses.length) return null;
    await sleep(pauses[i]);
  }
}
