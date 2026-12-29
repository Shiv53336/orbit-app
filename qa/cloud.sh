#!/bin/bash
# The real Firebase sign-in code against Google's local emulators (demo project: nothing leaves this machine). qa/cloud.sh <before|after>
set -e
sed -i 's/"orbit-7ae96"/"demo-orbit"/; s/cachedAuth = getAuth(firebaseApp());/cachedAuth = getAuth(firebaseApp()); connectAuthEmulator(cachedAuth, "http:\/\/localhost:9099", { disableWarnings: true });/; s/import { getAuth, /import { connectAuthEmulator, getAuth, /; s/import { getFirestore, /import { connectFirestoreEmulator, getFirestore, /; s/^  return cachedDb;/  if (!(globalThis as any).qaDb) { (globalThis as any).qaDb = 1; connectFirestoreEmulator(cachedDb, "localhost", 8080); }\n  return cachedDb;/' lib/firebase.ts
sed -i 's/^  return emailLinkOn(.*/  return true;/' lib/authEmail.ts
git diff --stat; npm run preview:bundle > /dev/null; cp .preview/index.html .preview/local.html
jq '. + {emulators:{auth:{port:9099},firestore:{port:8080},ui:{enabled:false}}} | del(.functions)' firebase.json > fb.tmp && mv fb.tmp firebase.json
export JAVA_HOME=$JAVA_HOME_21_X64 PATH=$JAVA_HOME_21_X64/bin:$PATH
npx -y firebase-tools@15 emulators:exec --only auth,firestore --project demo-orbit "node qa/cloud.mjs $1" 2>&1 | grep -v "^i " 
