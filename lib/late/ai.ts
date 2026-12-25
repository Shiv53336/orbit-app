import { getFunctions, httpsCallable } from "firebase/functions";
import type { LateSuggestion } from "../cutoff";
import { FUNCTIONS_REGION } from "../cloud";
import { firebaseApp, firebaseAuth } from "../firebase";
import { aiConfigured } from "../import/ai";
import { normalizeAdvice, type LateAdviceInput } from "./advice";

/**
 * Asks the lateAdvice Cloud Function (Gemini) what to change when the group is late.
 * Returns null when AI isn't available here (not signed in with Google, offline, function
 * not deployed, slow): the app then shows Orbit's own suggestions instead.
 */
export async function aiLateAdvice(input: LateAdviceInput & { tripId?: string }): Promise<LateSuggestion[] | null> {
  if (!aiConfigured() || (typeof navigator !== "undefined" && !navigator.onLine)) return null;
  try {
    const fbAuth = firebaseAuth();
    await fbAuth.authStateReady();
    if (!fbAuth.currentUser) return null;
    const call = httpsCallable<LateAdviceInput & { tripId?: string }, { suggestions?: unknown }>(getFunctions(firebaseApp(), FUNCTIONS_REGION), "lateAdvice", { timeout: 30_000 });
    const { data } = await call(input);
    return normalizeAdvice({ suggestions: data?.suggestions }, input);
  } catch {
    return null;
  }
}
