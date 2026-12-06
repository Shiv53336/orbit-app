import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall } from "firebase-functions/https";
import { DELETE_CONFIRMATION } from "../../lib/account";
import { deleteAccountData } from "./accountOps";
import { db } from "./db";

/**
 * deleteAccount: the signed-in user deletes their Orbit account and data
 * (Google Play's account-deletion requirement). The app calls it from
 * Profile → Delete account, and the web page /delete-account does the same.
 */
export const deleteAccount = onCall({ region: "asia-south1", memory: "256MiB", timeoutSeconds: 300, maxInstances: 3 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to delete your account");
  if ((req.data as { confirm?: unknown } | null)?.confirm !== DELETE_CONFIRMATION) {
    throw new HttpsError("invalid-argument", `Type ${DELETE_CONFIRMATION} to confirm`);
  }

  const bucket = getStorage().bucket();
  return deleteAccountData(uid, {
    db: db(),
    deleteFiles: (prefix) => bucket.deleteFiles({ prefix, force: true }).then(() => undefined),
    deleteFile: (path) =>
      bucket
        .file(path)
        .delete({ ignoreNotFound: true })
        .then(() => undefined),
    deleteUser: (id) =>
      getAuth()
        .deleteUser(id)
        .catch((e: { code?: string }) => {
          if (e.code !== "auth/user-not-found") throw e;
        }),
  });
});
