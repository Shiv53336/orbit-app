import { getStorage } from "firebase-admin/storage";
import { onSchedule } from "firebase-functions/scheduler";
import { db } from "./db";
import { runExpiry } from "./expiryOps";
import { pushTo } from "./push";

/**
 * Every morning: reminders for photos about to leave the cloud, then their removal (expiryOps.ts).
 * Off by default: it only writes to the log what it would do. PHOTO_EXPIRY=on in functions/.env turns it on.
 */
export const photoExpiry = onSchedule({ schedule: "30 10 * * *", timeZone: "Asia/Kolkata", region: "asia-south1", memory: "256MiB", timeoutSeconds: 540, maxInstances: 1 }, async () => {
  const mode = process.env.PHOTO_EXPIRY === "on" ? "on" : "list";
  const bucket = getStorage().bucket();
  const steps = await runExpiry(mode, {
    db: db(),
    deleteFiles: (prefix) => bucket.deleteFiles({ prefix, force: true }).then(() => undefined),
    push: async (uids, { title, body, tripId }) => void (await pushTo(uids, { title, body, data: { tripId, tab: "photos" }, tag: `${tripId}-photos` })),
  });
  console.log(`photo expiry (${mode === "on" ? "on" : "list only, nothing changed"}): ${steps.length} trips`, JSON.stringify(steps.slice(0, 200)));
});
