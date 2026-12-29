/**
 * What to tell someone when "Continue with Google" fails. The errors come from Firebase, from Google's own
 * picker in the Android app or from the network, and none of their words are meant for people.
 */
export function googleProblemText(err: unknown, { emailLink = false }: { emailLink?: boolean } = {}): string {
  const code = String((err as { code?: unknown } | null)?.code ?? "").replace(/^auth\//, "");
  const text = `${code} ${(err as Error | null)?.message ?? ""}`;
  const otherWay = emailLink ? " or use “Email me a sign-in link”" : "";
  // Firebase says "internal-error" when Google's own sign-in page could not be fetched
  if (/internal-error/.test(code)) return `Orbit couldn't reach Google. Check your connection and try again${otherWay.replace(" or", ", or")}.`;
  if (/network|offline|timed? ?-?out|unreachable|failed to fetch/i.test(text)) return "No internet, or it's too slow right now. Check your connection and try again.";
  if (/too-many-requests|quota/i.test(text)) return "Too many tries. Wait a few minutes, then try again.";
  if (code === "user-disabled") return "This account has been turned off.";
  if (code === "account-exists-with-different-credential") return `You've signed in with this email another way before. ${emailLink ? "Use “Email me a sign-in link”." : "Try the way you used then."}`;
  if (/no ?-?credential/i.test(text)) return `There's no Google account on this phone yet. Add one in the phone's settings${otherWay}.`;
  if (/web-storage-unsupported|operation-not-supported/.test(code)) return "This browser blocks what sign-in needs. Allow cookies, or open Orbit in another browser.";
  return `Google couldn't sign you in. Try again${otherWay}.`;
}
