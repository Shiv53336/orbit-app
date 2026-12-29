/**
 * When the card that offers notifications may be shown again. Android 13 and later give an app no way to
 * notify until the person says yes, and Orbit only asks from this card. "Not now" used to hide it for good,
 * so one tap on a busy day meant that phone never heard about anything. It now comes back after a week,
 * and stops for good after the third "Not now".
 */
export interface PushCardPrefs {
  /** The old, permanent "Not now": counts as the first of the three */
  pushCardDismissed?: boolean;
  pushCardLater?: { until: number; times: number };
}

export const ASK_AGAIN_MS = 7 * 86_400_000;
export const ASK_TIMES = 3;

export function pushCardHidden(prefs: PushCardPrefs, now: number): boolean {
  const later = prefs.pushCardLater;
  if (later) return later.times >= ASK_TIMES || now < later.until;
  // Dismissed in an older version: offered once more straight away
  return false;
}

/** What "Not now" saves. */
export function pushCardNotNow(prefs: PushCardPrefs, now: number): Pick<PushCardPrefs, "pushCardLater"> {
  const times = (prefs.pushCardLater?.times ?? (prefs.pushCardDismissed ? 1 : 0)) + 1;
  return { pushCardLater: { until: now + ASK_AGAIN_MS, times } };
}
