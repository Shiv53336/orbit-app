import { FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { db } from "./db";

/** Addresses the messaging service says no longer exist: the app was removed or the token replaced */
const GONE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

/** Sends one notification to every phone of these people. Returns how many got it. */
export async function pushTo(uids: string[], msg: { title: string; body: string; data: Record<string, string>; tag: string }): Promise<number> {
  if (!uids.length) return 0;
  const store = db();
  const users = await store.getAll(...uids.map((u) => store.collection("users").doc(u)));
  const owners = new Map<string, string>();
  for (const u of users) for (const t of ((u.data()?.pushTokens as string[] | undefined) ?? []).slice(-5)) if (typeof t === "string" && t) owners.set(t, u.id);
  const tokens = [...owners.keys()];
  let sent = 0;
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
    // Forget addresses that no longer exist, so the list doesn't grow for ever
    await Promise.all(
      res.responses.map((r, i) => (!r.success && r.error && GONE.has(r.error.code) ? store.collection("users").doc(owners.get(part[i])!).update({ pushTokens: FieldValue.arrayRemove(part[i]) }).catch(() => undefined) : undefined)),
    );
  }
  return sent;
}
