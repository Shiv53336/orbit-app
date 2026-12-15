/** Errors from AI reading, as the import screen shows them. */
export class AiError extends Error {
  constructor(
    message: string,
    /** off: AI isn't available (stop asking this session if `sticky`); busy: rate limited; failed: anything else */
    readonly code: "off" | "busy" | "failed" | "network" | "pro",
    /** true: don't try AI again until the app restarts */
    readonly sticky = false,
  ) {
    super(message);
  }
}

/**
 * Maps an error from the importItinerary callable (FirebaseError with code
 * "functions/<status>" and details.code from lib/import/server.ts).
 */
export function aiErrorFrom(e: unknown, online = true): AiError {
  const err = e as { code?: string; message?: string; details?: { code?: string } } | null;
  const status = (err?.code ?? "").replace(/^functions\//, "");
  const detail = err?.details?.code;
  const message = err?.message && !/^(internal|INTERNAL)$/.test(err.message) ? err.message : "";
  if (detail === "pro_required") return new AiError(message || "This trip has used its free AI imports", "pro");
  if (status === "not-found" || detail === "not_configured" || status === "failed-precondition") return new AiError("AI reading isn't set up on the server yet", "off", true);
  if (detail === "paused") return new AiError("AI reading is paused for now", "off", true);
  if (status === "unauthenticated") return new AiError("Sign in again to use AI reading", "off");
  if (status === "resource-exhausted") return new AiError(message || "The AI is busy — try again in a minute", "busy");
  if (status === "deadline-exceeded") return new AiError("The AI took too long — try a shorter file", "failed");
  if (!online || status === "unavailable") return new AiError("Couldn't reach the AI — check your connection", "network");
  return new AiError(message || "The AI couldn't read this file", "failed");
}
