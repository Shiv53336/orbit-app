# Orbit Cloud Functions

Server code for Orbit, on Cloud Functions for Firebase (project `orbit-7ae96`, region `asia-south1`).
The source is `src/index.ts`. It reuses the app's own code from `lib/` (for example `lib/import/server.ts`),
and `npm run build:functions` at the repo root bundles everything into `lib/index.js`, which is what gets deployed.

| Function | What it does |
|---|---|
| `importItinerary` | Callable. Reads an itinerary (text or JPEG pages) with Gemini and returns a draft plan. Needs a signed-in user; 12 calls per 10 minutes and 25 per day per user. |
| `billing` | Callable. Paid plans (`lib/plans.ts`): `claimTrip` reserves a new trip's id with its plan (free, Pro, or a Big Group Pass for agencies), `unlockTrip` gives a free trip the Pro features, `verify` checks a Google Play purchase with the Play Developer API and adds a pass or turns on Pro. Logic in `billingOps.ts`, tested against fakes. Setup: `store/BILLING.md`. |
| `playNotifications` | Pub/Sub (topic `play-billing`). Google Play's real-time notifications: renewals, cancellations and refunds keep Pro and passes up to date. |
| `invite` | Callable. Joining across phones: register a trip's invite code (unique, in `inviteCodes/{code}`), look up a code (preview only: no stops, UPI IDs or user ids), join an open trip, request / approve / decline / withdraw for approval-only trips (`users/{uid}/joinRequests/{tripId}` holds the requester's view). Logic in `inviteOps.ts`, tested against an in-memory Firestore. |
| `share`, `shareSync` | Callable and Firestore trigger. View-only links (`lib/shareLink.ts`): `share` turns a trip's link on or off for the people who run it; `shareSync` remakes the cleaned copy (`sharedTrips/{linkId}`) when the plan changes and removes it with the trip. The page at `/t` reads that copy straight from Firestore, with no sign-in. Logic in `shareOps.ts`, tested against an in-memory Firestore. |
| `countPhotos`, `tripDeleted` | Firestore triggers. Keep each trip's photo count (`trips/{id}/meta/photos`) for the limits in the rules, and clear what a deleted trip leaves behind. |
| `photoExpiry` | Every morning. Reminds groups before their online photos are removed, then removes them. List-only (changes nothing) until `PHOTO_EXPIRY=on`. Logic in `expiryOps.ts`. |

## One-time setup

1. The Firebase project is on the **Blaze** plan.
2. A Gemini API key from [AI Studio](https://aistudio.google.com/apikey), created in the Orbit project.
3. That key saved in **Secret Manager** as `GEMINI_API_KEY`
   ([console](https://console.cloud.google.com/security/secret-manager?project=orbit-7ae96)).
4. On the computer you deploy from: Node.js 22 or newer.

## Deploy

From the repo root:

```bash
npm ci                     # once, or after package.json changes
npm run deploy:firebase    # installs functions deps, bundles, deploys functions + Firestore rules
```

`npm run deploy:functions` deploys only the functions.

The first run opens a browser to sign in to Firebase (use the account that owns the project).
If it asks how long to keep container images, answer `1` (day).
It may also ask to enable a few Google Cloud APIs: say yes.

## Optional settings

Create `functions/.env` (not secret, can be committed) to change defaults:

```
GEMINI_MODEL=gemini-3.5-flash-lite
IMPORT_DAILY_LIMIT=25
PHOTO_EXPIRY=on            # photos are really removed; leave out for list-only
```

## Logs

Firebase console → Functions → `importItinerary` → Logs, or `npx firebase-tools@15 functions:log`.
