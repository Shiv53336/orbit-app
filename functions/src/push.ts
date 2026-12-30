import { FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { db } from "./db";

/** Addresses the messaging service says no longer exist: the app was removed or the token replaced */
const GONE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token"]);

export interface PushResult {
  /** Phones the messaging service took it for */
  sent: number;
  /** Phones these people have registered */
  phones: number;
  /** Why it refused the others, each reason with how often: "messaging/mismatched-credential x2" */
  refused: string[];
}

/** In the log, why nothing arrived: nobody registered a phone, or the messaging service refused every one of them. */
export const whyNone = (r: PushResult, people: number): string =>
  r.phones ? `the messaging service refused all ${r.phones} phones: ${r.refused.join(", ")}` : `none of ${people} people has a phone registered (notifications not allowed there, or not signed in since)`;

/** Sends one notification to every phone of these people. A phone that is refused doesn't throw: it is counted, with the reason. */
export async function pushTo(uids: string[], msg: { title: string; body: string; data: Record<string, string>; tag: string }): Promise<PushResult> {
  if (!uids.length) return { sent: 0, phones: 0, refused: [] };
  const store = db();
  const users = await store.getAll(...uids.map((u) => store.collection("users").doc(u)));
  const owners = new Map<string, string>();
  for (const u of users) for (const t of ((u.data()?.pushTokens as string[] | undefined) ?? []).slice(-5)) if (typeof t === "string" && t) owners.set(t, u.id);
  const tokens = [...owners.keys()];
  let sent = 0;
  const why = new Map<string, number>();
  // The messaging service takes 500 addresses at a time
  for (let from = 0; from < tokens.length; from += 500) {
    const part = tokens.slice(from, from + 500);
    const res = await getMessaging().sendEachForMulticast({
      tokens: part,
      notification: { title: msg.title, body: msg.body },
      data: msg.data,
      android: { priority: "high", notification: { tag: msg.tag } },
    });
    sent += res.successCount;
    for (const r of res.responses) if (!r.success) why.set(r.error?.code ?? "unknown", (why.get(r.error?.code ?? "unknown") ?? 0) + 1);
    // Forget addresses that no longer exist, so the list doesn't grow for ever
    await Promise.all(
      res.responses.map((r, i) => (!r.success && r.error && GONE.has(r.error.code) ? store.collection("users").doc(owners.get(part[i])!).update({ pushTokens: FieldValue.arrayRemove(part[i]) }).catch(() => undefined) : undefined)),
    );
  }
  const refused = [...why].map(([code, n]) => `${code} x${n}`);
  if (sent && refused.length) console.warn(`push: ${sent} of ${tokens.length} phones reached, refused: ${refused.join(", ")}`);
  return { sent, phones: tokens.length, refused };
}
