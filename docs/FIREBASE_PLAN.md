# Firebase phase plan

> **Update (Dec 2026):** the project is on the Blaze plan, so server code runs as Cloud Functions in `asia-south1` (`functions/`) instead of Vercel routes. Itinerary import is `importItinerary`, joining is `invite`; upload URLs will follow the same way. Where this plan says "Vercel route handler", read "callable Cloud Function". Files use Cloud Storage for Firebase (`firebase/storage.rules`, `lib/repo/cloudBlobs.ts`) rather than R2; R2 stays an option if download costs grow.

v0 already talks to storage only through two interfaces. The Firebase phase means writing two new implementations and switching them on. No screen code changes.

| Swap point | v0 (now) | Firebase phase |
| --- | --- | --- |
| `lib/auth.ts` → `AuthService` | `LocalAuth` (name/email on device) | `FirebaseAuth`: Google sign-in + email link; `AppUser.id` = Firebase `uid` |
| `lib/repo/index.ts` → `Repository` | `LocalRepository` (localStorage + IndexedDB) | `FirebaseRepository`: Firestore `onSnapshot` listeners for `listen*`, writes for `add/update/remove` |
| `Repository.putBlob/getBlob/deleteBlob` | IndexedDB (`lib/repo/blobs.ts`) | Cloudflare R2 via presigned URLs (recommended) or Cloud Storage for Firebase; keep IndexedDB as the offline cache |

## 1. Data model (already in `lib/types.ts`)

```
users/{uid}
trips/{tripId}                  Trip  — memberUserIds[] is the isolation key
trips/{tripId}/photos/{id}      Photo — bytes at blobKey / thumbKey
trips/{tripId}/expenses/{id}    Expense (integer paise)
trips/{tripId}/payments/{id}    Payment (settle-ups)
trips/{tripId}/docs/{id}        TripDoc — optional file at file.blobKey (visibility "shared")
trips/{tripId}/bookings/{id}    Booking — Prep advance bookings (docId links the ticket)
trips/{tripId}/checklist/{id}   ChecklistItem
users/{uid}/tripDocs/{id}       TripDoc with visibility "private" — never readable by other members
inviteCodes/{code}              { tripId } — uniqueness + lookup
```

Blobs: photos + thumbnails, vault files, expense receipts (`Expense.receipt`) and trip badge photos (`Trip.badge.blobKey`, 256×256) all go through `putBlob/getBlob`.

Private vault docs: v0 keeps them in the trip and filters them in `TripScreen` before any screen sees them. In Firestore that isn't enough (members could read them), so `FirebaseRepository.listen(tripId, "docs")` merges `trips/{tripId}/docs` with the caller's `users/{uid}/tripDocs` where `tripId == …`, and writes go to one or the other by `visibility`.

`listenMyTrips(uid)` becomes `query(collection(db,"trips"), where("memberUserIds","array-contains",uid))`.

## 2. Security rules

Draft in [`firebase/firestore.rules`](../firebase/firestore.rules): only members can read or write a trip and its sub-collections; only the owner can delete it or change ownership. This is the server-side version of the "strictly isolated circles" promise.

## 3. Joining with an invite code

A non-member can't be allowed to edit a trip directly, so joining goes through the server:

- `app/api/join/route.ts` (Vercel route handler, `firebase-admin`): verify the caller's ID token → look up `inviteCodes/{code}` → in a transaction add `uid` to `memberUserIds` and claim the traveler slot (`members[i].userId = uid`) or append a new member.
- The Join sheet already collects the code and the slot choice; `FirebaseRepository.joinTrip` just POSTs them.
- Create the `inviteCodes/{code}` doc in the same transaction as the trip.

A Vercel route handler avoids Cloud Functions, which need the Blaze plan.

### Approval-only trips (Screen 1 "locked invite")

- `trips/{tripId}/joinRequests/{uid}`: the requester creates only their own doc (rule: `request.auth.uid == uid`); members can't read it, the owner can.
- Approve = `app/api/join` with `approve: uid` (owner-only, admin SDK) — same transaction as an open join, then delete the request doc.
- The waiting screen listens to its own request doc + the trip's `memberUserIds` membership (a `get` on the trip succeeds once approved).

### Google sign-in

- Web/PWA: `signInWithPopup(GoogleAuthProvider)`; Android app: `@capacitor-firebase/authentication` (native account picker) — register the SHA-1/SHA-256 of `android/keystore` (and the Play upload key later) in the Firebase Android app.
- `FirebaseAuth` sets `provider = "google"`, `requiresNetwork = true` — the login screen then shows the offline banner and "Retry when online", and skips the device account sheet.
- First sign-in → `users/{uid}` without `profileCompletedAt` → the existing profile step runs unchanged.

## 4. Photos and vault files (the ₹0 question)

Since **Feb 3, 2026, Cloud Storage for Firebase requires the pay-as-you-go Blaze plan** (no-cost usage still applies on Blaze; Spark projects get 402/403 errors). Two options:

- **Recommended: Cloudflare R2.** `app/api/upload-url/route.ts` checks trip membership with `firebase-admin`, then returns a short-lived presigned PUT URL for `trips/{tripId}/photos/{id}.jpg`. Reads use presigned GETs the same way. 10 GB free and no egress fees, so Firestore + Auth can stay on the free Spark plan.
- **Alternative: Cloud Storage for Firebase on Blaze**, with storage rules mirroring the Firestore membership check. Add a budget alert.

Either way, keep compressing on-device before upload (already done) and keep a copy in IndexedDB so the vault still opens offline.

## 5. Offline

- Firestore: `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`. Trips, expenses and docs then work offline and sync later.
- Files: `FirebaseRepository.getBlob` checks IndexedDB first, downloads and caches on miss. Vault files are pre-fetched when a trip is opened.

## 6. Environment variables

See `.env.example`. `NEXT_PUBLIC_FIREBASE_*` go to the client; `FIREBASE_ADMIN_*` and `R2_*` are server-only (Vercel → Project → Settings → Environment Variables).

## 7. Order of work

1. Create the Firebase project (Spark is fine with R2), enable Auth (Google + email link) and Firestore.
2. `npm i firebase firebase-admin @aws-sdk/client-s3 @aws-sdk/s3-request-presigner`.
3. `lib/firebase.ts` (client init + offline cache) and `FirebaseAuth`.
4. `FirebaseRepository`: trips + collections first, blobs second.
5. Deploy rules; add `api/join` and `api/upload-url` route handlers.
6. One-time "Move my v0 data to the cloud" button: read `LocalRepository`, write through `FirebaseRepository`.
7. Remove the "(with sync)" disabled options in Settings → Storage and the v0 copy on the login and join screens.
