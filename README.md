# Orbit — v0

[![CI](https://github.com/Shiv53336/orbit/actions/workflows/ci.yml/badge.svg)](https://github.com/Shiv53336/orbit/actions/workflows/ci.yml)

**Every trip, its own private world.** A mobile-first multi-trip companion: each trip is an isolated private circle with a live itinerary, auto-sorted photos, split expenses and an offline document vault.

This is the **v0 build** of the HTML prototype: real Next.js + TypeScript + Tailwind, fully working on one device (local-first), structured so Firebase drops in behind two interfaces without touching the screens.

## What works in v0

| Area | What it does |
| --- | --- |
| **Sign in** (Screen 1) | "Continue with Google" → account picker (v0: profiles on this device) → first-time **Confirm your trip profile** (display name, optional UPI ID) → welcome. Invite links (`#join-ORB-XXXX`) show the trip on the login screen; approval-only trips go to **Access Requested** and update live when the admin decides. |
| **My Orbits** | Trips sorted Live → Upcoming → Completed, with photo / spend / doc counts. Create (name, start date, days, travelers, colour) or join by invite code (claim your traveler slot). Demo loader for the two prototype trips. |
| **Dashboard** | Day pills with real dates; "Happening now / Up next" is computed from the clock, not stored. Add, edit and delete stops; link stops to vault tickets; Google Maps links; jump to that day's photos or expenses. |
| **Photos** | Real uploads: EXIF capture date → trip day, otherwise **Needs Tagging**. On-device resize to 2048px JPEG plus a 480px thumbnail. Filter by day or uploader, lightbox with prev/next, move to another day, save, delete. "Simulate Bulk" demo button. |
| **Expenses** | Integer-paise ledger, equal split among chosen members, minimal "who owes whom", Mark Settled records a payment (with Undo), category breakdown, filters by category and day, edit and delete. |
| **Vault** | Tickets, hotels and permits with PNR copy, optional PDF or image attachment stored on the device, open or download offline. |
| **Settings** | Invite code copy and share (with link), **Require admin approval** switch, **Join requests** approve/decline, members (add, remove unjoined), edit trip details, compression toggle, leave or delete the orbit, sign out. |
| **UPI** | Members' UPI IDs come from their profiles; "Pay via UPI" in Who Owes Whom opens GPay/PhonePe/Paytm with the payee and amount filled in. |
| **PWA** | Installable (manifest + icons); a service worker caches the app shell so it opens without signal. |

**Isolation:** every read goes through `listenMyTrips(userId)` / membership checks. A profile only ever sees orbits whose `memberUserIds` include it (the same boundary the Firestore rules enforce later).

**v0 limits:** data lives in this browser only (localStorage + IndexedDB). No cross-device sync, so invite codes only work between profiles on the same device. That is what the Firebase phase adds.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # ledger + date/EXIF-day unit tests
npm run build        # production build
npm run build:static # static export to ./out (any static host / Capacitor)
```

Node 20+ recommended.

## Android app (APK)

The same app ships as a native Android app via [Capacitor 8](https://capacitorjs.com) (`android/`, app id `com.shiv53336.orbit`, Android 7.0+).

**Install on your phone:** open the repo's **Releases** on GitHub → newest release → download `orbit-vX.Y.Z.apk` → open it and allow "install unknown apps" for your browser. Newer APKs install over older ones and keep your data (all builds share one signing key, see `android/keystore/README.md`).

Native differences from the web build: Save photo and vault files open Android's share sheet (Save to Files/Drive, open in a PDF viewer, WhatsApp); invite Share uses the native sheet; the back button closes sheets first, then steps back through screens.

Build locally (needs Android Studio / SDK and JDK 21):

```bash
npm run build:android            # static export + cap sync
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk
# or: npx cap open android
```

Regenerate the launcher icons and splash after a brand change: `node scripts/make-android-assets.mjs`.

## CI/CD (GitHub Actions)

| Workflow | Runs on | What it does |
| --- | --- | --- |
| `ci.yml` | every PR, every push to `main`, manual | **Web:** `npm ci` → typecheck → unit tests → Next.js build → static export → single-file preview. **Android:** Gradle wrapper check → `build:android` → signed `assembleRelease`. Uploads the static build, preview page and APK as run artifacts (14 days). |
| `release.yml` | pushing a `v*` tag, or manual with a tag | Same checks, then publishes a GitHub Release with **`orbit-<tag>.apk`** (install on Android), `orbit-<tag>-static.zip` (deploy anywhere) and `orbit-<tag>-preview.html`. Tags with a suffix (`v0.2.0-beta.1`) are marked pre-release. |
| `dependabot.yml` | weekly (npm), monthly (actions) | Grouped minor/patch dependency PRs, which CI then verifies. |

Cut a release (either way):

- On GitHub: **Releases → Draft a new release** → type a new tag such as `v0.1.0` → pick the branch → **Publish release**. About 5 minutes later the APK and web builds appear on that release.
- From a terminal: `git tag v0.1.0 && git push origin v0.1.0`

Hosting is not wired in yet: when Vercel is connected through its GitHub integration, it deploys `main` and gives every PR a preview URL with no workflow changes.

## Deploy to Vercel

1. Push this folder to a GitHub repo.
2. In Vercel: **Add New → Project → Import** the repo. Framework preset: Next.js. No env vars are needed for v0.
3. Deploy. Open the URL on your phone → Share → **Add to Home Screen** to install it.

(Or `npx vercel` from this folder.)

Set `NEXT_PUBLIC_DEMO_TOOLS=0` to hide the "Simulate Bulk" demo button.

## Project map

```
app/                 layout, single page, web manifest
components/
  OrbitApp.tsx       auth gate + hash router (#orbits, #trip-<id>-<tab>)
  AppShell.tsx       phone frame on desktop, full-screen on phones
  screens/           Login, My Orbits hub, New/Join sheet
  trip/              TripScreen (top bar + nav), Dashboard, Photos, Expenses, Vault, Settings
  ui/                Sheet/drawer, toast, confirm, avatar, icons
lib/
  types.ts           domain model (Firestore-shaped)
  repo/              Repository interface + LocalRepository (swap point for Firebase)
  auth.ts            AuthService interface + local auth (swap point for Firebase Auth)
  money.ts           paise maths, splits, debt simplification (+ tests)
  dates.ts           trip phase, live stop status, EXIF→day (+ tests)
  image.ts photos.ts EXIF read, on-device compression, upload pipeline
  seed.ts            demo trips
public/sw.js         offline app-shell service worker
docs/FIREBASE_PLAN.md   the next phase, step by step
firebase/firestore.rules draft isolation rules
```

## Next: Firebase

See **[docs/FIREBASE_PLAN.md](docs/FIREBASE_PLAN.md)**. In short: implement `FirebaseRepository` and `FirebaseAuth` against the existing interfaces, flip `lib/repo/index.ts` and `lib/auth.ts`, and the screens stay as they are.
