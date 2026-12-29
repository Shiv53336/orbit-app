import type { Firestore } from "firebase-admin/firestore";
import { durableLimiter, overLimit } from "./limits";

/**
 * Ceilings on the two calls that cost money per use (Gemini): reading a plan and Running-late advice.
 *
 *  - Advice had no daily cap at all, and no Pro check when the app named no trip (older versions don't).
 *    With a trip it is a Pro feature and gets a daily cap per person; with none it gets a few a day.
 *  - Both had only per-person caps, so the bill had no upper bound: any number of accounts could each use
 *    their share. One count for everyone, per day, now stops the day's spend at a known figure.
 *
 * All of it is kept in rateLimits (server-only), so it holds across instances and restarts. If that store
 * can't be reached the call goes ahead: a database hiccup must not switch the feature off.
 */
const DAY = 86_400_000;
const never = { hit: () => false };

export interface AiCapSettings {
  /** Running-late advice per person per day, on a trip that has it */
  advicePerUser: number;
  /** The same with no trip named (app versions from before paid plans) */
  adviceNoTrip: number;
  /** Plan reads and advice together, everyone, per day */
  everyone: number;
}

export const AI_CAP_DEFAULTS: AiCapSettings = { advicePerUser: 40, adviceNoTrip: 3, everyone: 3000 };

export function capsFromEnv(env: Record<string, string | undefined>): AiCapSettings {
  const n = (v: string | undefined, d: number) => (Number(v) >= 1 ? Math.floor(Number(v)) : d);
  return {
    advicePerUser: n(env.ADVICE_DAILY_LIMIT, AI_CAP_DEFAULTS.advicePerUser),
    adviceNoTrip: n(env.ADVICE_NO_TRIP_DAILY_LIMIT, AI_CAP_DEFAULTS.adviceNoTrip),
    everyone: n(env.AI_GLOBAL_DAILY_LIMIT, AI_CAP_DEFAULTS.everyone),
  };
}

export function aiCaps(db: () => Firestore, caps: AiCapSettings = AI_CAP_DEFAULTS) {
  const perUser = durableLimiter(db, "advice", caps.advicePerUser, DAY);
  const noTrip = durableLimiter(db, "adviceNoTrip", caps.adviceNoTrip, DAY);
  const everyone = durableLimiter(db, "aiAll", caps.everyone, DAY);
  return {
    /** True when today's AI budget for the whole app is used up. Counts this call when it isn't. */
    async budgetSpent(now = Date.now()): Promise<boolean> {
      const over = await overLimit(never, everyone, "all", now);
      // The one line an alert can be set on (Cloud Logging: severity ERROR, "AI daily budget reached")
      if (over) console.error(`AI daily budget reached (${caps.everyone} calls)`);
      return over;
    },
    /** True when this person has had today's Running-late advice. Counts this call when they haven't. */
    adviceSpent(uid: string, hasTrip: boolean, now = Date.now()): Promise<boolean> {
      return overLimit(never, hasTrip ? perUser : noTrip, uid, now);
    },
  };
}
