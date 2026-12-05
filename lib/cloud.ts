import { getFunctions, httpsCallable, type Functions } from "firebase/functions";
import { firebaseApp } from "./firebase";

/** Region of Orbit's Cloud Functions (functions/src). */
export const FUNCTIONS_REGION = "asia-south1";

let cached: Functions | null = null;

function functions(): Functions {
  if (!cached) cached = getFunctions(firebaseApp(), FUNCTIONS_REGION);
  return cached;
}

/**
 * Calls a callable Cloud Function. Errors come back as FirebaseError with the
 * server's message; a dropped connection reads as a plain "check your connection".
 */
export async function callFunction<Res>(name: string, data: object, timeout = 30_000): Promise<Res> {
  try {
    const res = await httpsCallable<object, Res>(functions(), name, { timeout })(data);
    return res.data;
  } catch (e) {
    const err = e as { code?: string; message?: string };
    const status = (err.code ?? "").replace(/^functions\//, "");
    if (status === "internal" && (!err.message || /^internal$/i.test(err.message))) {
      throw Object.assign(new Error("Couldn't reach Orbit — check your connection"), { code: err.code });
    }
    throw e;
  }
}
