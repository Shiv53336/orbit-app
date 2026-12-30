// Test build only: sign-in and database on this machine's emulators (demo project), and a way to sign in without Google's page.
import fs from "node:fs";
const edit = (f, ...pairs) => { let s = fs.readFileSync(f, "utf8"); for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(`${f}: ${a}`); s = s.replace(a, b); } fs.writeFileSync(f, s); };
edit("lib/firebase.ts",
  ['|| "orbit-7ae96",', '|| "demo-orbit",'],
  ["import { getAuth,", "import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth,"],
  ["import { getFirestore,", "import { connectFirestoreEmulator, doc, getFirestore, setDoc,"],
  ["cachedAuth = getAuth(firebaseApp());", `cachedAuth = getAuth(firebaseApp()); connectAuthEmulator(cachedAuth, "http://127.0.0.1:9099", { disableWarnings: true });
    (globalThis as any).qaIn = async () => { const a = firebaseAuth(); const c = await createUserWithEmailAndPassword(a, "asha" + Date.now() + "@example.com", "made-up-1"); await setDoc(doc(firebaseDb(), "users", c.user.uid), { id: c.user.uid, name: "Asha", profileCompletedAt: Date.now() }, { merge: true }); return c.user.uid; };`],
  ["  return cachedDb;", '  if (!(globalThis as any).qaDb) { (globalThis as any).qaDb = 1; connectFirestoreEmulator(cachedDb, "127.0.0.1", 8080); }\n  return cachedDb;']);
edit("android/app/src/main/AndroidManifest.xml", ['android:allowBackup="false"', 'android:usesCleartextTraffic="true"\n        android:allowBackup="false"']);
const j = JSON.parse(fs.readFileSync("firebase.json", "utf8")); delete j.functions; j.emulators = { auth: { port: 9099 }, firestore: { port: 8080 }, ui: { enabled: false } }; fs.writeFileSync("firebase.json", JSON.stringify(j));
