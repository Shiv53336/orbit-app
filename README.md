# Orbit — v0

[![CI](https://github.com/ngandewa01/Orbit/actions/workflows/ci.yml/badge.svg)](https://github.com/ngandewa01/Orbit/actions/workflows/ci.yml)

**Every trip, its own private world.** A mobile-first multi-trip companion: each trip is an isolated private circle with a live itinerary, auto-sorted photos, split expenses and an offline document vault.

This is the **v0 build** of the HTML prototype: real Next.js + TypeScript + Tailwind, fully working on one device (local-first), structured so Firebase drops in behind two interfaces without touching the screens.

## What works in v0

| Area | What it does |
| --- | --- |
| **Sign in** (Screen 1) | "Continue with Google" → account picker (v0: profiles on this device) → first-time **Confirm your trip profile** (display name, optional UPI ID) → welcome. Invite links (`#join-ORB-XXXX`) show the trip on the login screen; approval-only trips go to **Access Requested** and update live when the admin decides. |
| **My Orbits** (Screen 2) | Each trip is a card with its **badge** (vector icon + colour, or a 256×256 photo compressed on the device), dates, stop and member counts, and a Live / Offline Ready tag. **New Orbit** (name, start → end dates, travelers, badge) and **Join Orbit** (invite code or a pasted WhatsApp invite link). Owners approve or decline join requests right on the card. |
| **Itinerary** (Screen 3) | **Route:** MapLibre map on free OpenFreeMap tiles (no API key) with per-day coloured routes and numbered pins; day pills focus a day; fullscreen. With no signal it draws the route from the saved coordinates instead. Trip stats (days, km, drive time, stops) and day cards with drive and night stay. **Schedule:** day strip, route and night stay, live "Now / Next", rule chips (tickets, dress code, timings), tick-off, drive connectors that open Google Maps directions, linked tickets. **Running Late?** shifts the rest of the day by +30/60/90 min (or how late you are right now) and checks every stop's closing time — green / tight / cutoff risk. Stops get a map location by place search (Photon/OpenStreetMap) or pasted coordinates. **Prep:** readiness %, advance bookings (booked / to book, attach the ticket to the Vault) and checklists. |
| **Road routes** | When the trip is open and online, each day's pinned stops are sent to a router (OSRM, `NEXT_PUBLIC_ROUTER_URL`, default the public demo server — fair use, ≈1 request/s) one day at a time. The drive is split per leg, simplified and saved on the stop, so the map follows real roads and legs show real km and drive time (no "≈") — offline too. Moving or adding a stop makes that leg refetch; a typed leg still wins. |
| **Trip video** | 🎬 **Make a trip video** in the Route view: whole trip or one day → live preview → a 1080×1920 MP4 made on the phone (WebCodecs + Mediabunny, nothing uploaded). Title card, the 🚗 driving each leg along the road with a km counter and clock, pins popping on arrival, up to 3 photos per stop (favourites first), a recap card with km, hours, stops and photos. Share to WhatsApp / Reels or save. |
| **Import itinerary** | 📄 in the Itinerary header (and **Import PDF Itinerary** while the itinerary is empty, or **✨ Import to Itinerary** on a PDF in the Vault). Upload a travel-agent PDF, a screenshot, or paste a WhatsApp plan → **Gemini** reads days, times, stays and transport legs (✈️ 🚆 🚌 🚗 🚤); with no AI (offline, or not set up) the **offline reader** handles day-wise plans with times from text PDFs and pasted text. **Review Extracted Plan**: untick stops, fix estimated times, rename, add notes, tap to change the mode, map pins found automatically (Photon). Dated plans land on the matching trip days, undated ones by day number; an empty orbit can move to the PDF's dates, longer plans add days, re-importing skips stops already there. The original PDF can be saved to the Vault (**Itinerary & Plans**); a scanned PDF that can't be read offline can be saved and imported later. |
| **Photos** (Screen 4) | Real uploads go through a pausable queue: EXIF time → day, EXIF GPS or time → **stop**, on-device 2048px JPEG + thumbnail. By Day & Stop / By Person / Favorites (per person), day filter, **Needs Tagging** strip, batch select → tag / download (.zip on web, share sheet in the app) / share, lightbox with captions, favourite, re-tag, download, share, delete. |
| **Polls** | Group polls tab (Stay, Food, Timing, Activity, Other): single or multi choice, optional deadline, link to a day or stop, 1-tap voting with live bars and voter avatars, Who voted / Waiting on, a notes thread per poll, **Nudge on WhatsApp** (copy or share). The admin's **Lock Decision** picks the winner (asks on a tie) and can pin it to the schedule: a Stay poll sets that day's stay, a Timing poll moves the linked stop to the time in the winning option, Food/Activity adds the winner as a stop at a time you choose. Notes and votes freeze; **Reopen** puts the schedule back unless someone edited it since. |
| **Ideas** | Shared wishlist inside the Polls tab (**Polls | Ideas**). Paste a Google Maps link, Instagram reel, YouTube short or any link — it's tagged 📍 Maps / 🎬 IG Reel / ▶️ YouTube, a full Maps link fills in the place name and pin, and pasting the same place twice upvotes it instead. Stay / Food / Sightseeing / Stop filters, 1-tap upvotes, sorted by votes. **Promote to Day** adds it as a stop at the time you pick (with a preview of the day) or makes a Stay idea that night's stay; promoting again moves it, and Remove puts the schedule back. **Make Poll** drafts a poll from the idea plus its most-upvoted rivals in the same category. |
| **Expenses** (Screen 5) | Balance hero (your net, total spend, your share), Expenses / Balances / Breakdown. Equal split among chosen members, **exact amounts** (must add up) or **shares** (a couple = 2 shares), a **currency dropdown** next to the amount (balances are kept per currency — no conversion; UPI only for ₹), category and day & stop (stop picker), **receipt photo** compressed on the device. Minimal transfers with **Pay via UPI** (opens GPay/PhonePe/Paytm) or **Show my UPI QR** (a real, scannable UPI QR for the person paying you), Mark Paid with undo, category and per-day charts, **WhatsApp summary** (copy or share). |
| **Vault** (Screen 6) | Offline-readiness card (checks every file is really on the device), **Needs Ticket Linked** from Prep bookings, All / Shared / 🔒 Private (private docs are only ever shown to the person who added them), category filters, search by title / PNR / stop, PNR copy, masked IDs with Reveal, two-way **stop linking** (the stop shows its tickets in the Schedule). **Gate-ready viewer**: full-screen ticket, Boost = white max-contrast page that keeps the screen awake, share (warns for private docs), open the PDF. |
| **Settings** | Invite code copy and share (with link), **Require admin approval** switch, **Join requests** approve/decline, members (add, remove unjoined), edit trip details, compression toggle, leave or delete the orbit, sign out. |
| **PWA** | Installable (manifest + icons); a service worker caches the app shell so it opens without signal. |

**Isolation:** every read goes through `listenMyTrips(userId)` / membership checks. A profile only ever sees orbits whose `memberUserIds` include it (the same boundary the Firestore rules enforce later).

**v0 limits:** data lives in this browser only (localStorage + IndexedDB). No cross-device sync, so invite codes only work between profiles on the same device. That is what the Firebase phase adds. Map tiles and place search need a connection; everything else works offline. Data from earlier builds is upgraded automatically on first launch (`lib/migrate.ts`).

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

The same app ships as a native Android app via [Capacitor 8](https://capacitorjs.com) (`android/`, app id `com.minionlabs.orbit`, Android 7.0+).

**Install on your phone:** open the repo's **Releases** on GitHub → newest release → download `orbit-vX.Y.Z.apk` → open it and allow "install unknown apps" for your browser. Newer APKs install over older ones and keep your data (all builds share one signing key, see `android/keystore/README.md`).

> **App id changed after v0.4:** builds before the change used `com.shiv53336.orbit`. A newer APK installs as a separate "Orbit" next to the old one, and trips saved in the old app don't carry over. Uninstall the old one once you no longer need its trips.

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

## AI itinerary import (Gemini)

The app never holds the Gemini key. Import calls the `importItinerary` Cloud Function (`functions/`, region `asia-south1`), which checks the user's Google sign-in, calls Gemini and returns the plan. Not signed in, offline, or the function not deployed: import uses the offline reader.

1. **Blaze plan** on the Firebase project (Cloud Functions need it).
2. **Key:** [Google AI Studio](https://aistudio.google.com/apikey) → Create API key in the Orbit project. With billing linked, prompts aren't used to improve Google's products (itineraries carry names and PNRs).
3. **Secret:** Google Cloud console → Secret Manager → create `GEMINI_API_KEY` with the key.
4. **Deploy:** `npm run deploy:firebase` (functions + Firestore rules; see `functions/README.md`).

Limits: 12 imports per 10 minutes and 25 per day per user (`IMPORT_DAILY_LIMIT`), text up to 60k characters, scans up to 8 pages. Usage counts live in Firestore `importUsage/{uid}` (server-only).

## Invites across phones

Share the trip's invite code (Trip → Share invite). A friend signs in with Google and enters it under **Join Orbit**. The `invite` Cloud Function checks the code and adds them; for approval-only trips the admin approves the request in the trip's settings. Codes are registered on the server so no two trips share one; new codes look like `ORB-GOA7K2M`.

## Photos and files across phones

Photos, vault files, receipts and badge covers are saved on the phone first (IndexedDB: instant, offline) and then uploaded to **Cloud Storage for Firebase** in the background (`lib/repo/cloudBlobs.ts`). The upload queue survives restarts. Other members download a file the first time they open it, and it stays cached for offline use. Private vault files go under `users/{uid}/files/`, everything else under `trips/{tripId}/files/` (members only, checked against Firestore in `firebase/storage.rules`). Badge covers go to `badges/`.

One-time setup:
1. Firebase console → **Storage** → Get started → production mode → location `asia-south1`.
2. Let the app read files (CORS). In the Google Cloud console open **Cloud Shell** and run
   `gcloud storage buckets update gs://orbit-7ae96.firebasestorage.app --cors-file=cors.json`
   with the contents of `firebase/storage-cors.json` saved as `cors.json`.
3. `npm run deploy:firebase` (also deploys the Storage rules; say yes when it asks to let Storage read Firestore).

## Project map

```
app/                 layout, single page, web manifest
components/
  OrbitApp.tsx       auth gate + hash router (#orbits, #trip-<id>-<tab>)
  AppShell.tsx       phone frame on desktop, full-screen on phones
  login/             Screen 1: sign-in, profile, welcome, invite / access requested
  screens/           Screen 2: My Orbits hub, New Orbit / Edit Badge, Join Orbit, profile
  trip/              TripScreen (tabs + nav) and per-tab headers
    ItineraryTab     Screen 3: Route (RouteMap), ScheduleView, PrepView
    PhotosTab        Screen 4
    ExpensesTab      Screen 5
    VaultTab         Screen 6 (+ DocSheet, DocViewer)
    ImportFlow       Import Itinerary sheet + Review Extracted Plan
    SettingsDrawer   members, approvals, invite, trip details
  ui/                Sheet/drawer, toast, confirm, avatar, icons, trip badge
lib/
  types.ts           domain model (Firestore-shaped)
  repo/              Repository interface + LocalRepository (swap point for Firebase)
  auth.ts            AuthService interface + local auth (swap point for Firebase Auth)
  money.ts           paise maths, splits, debt simplification (+ tests)
  polls.ts           votes, tallies, deadlines, Lock Decision → schedule pins (+ tests)
  ideas.ts           wishlist: link parsing, upvotes, Promote to Day, Make Poll drafts (+ tests)
  dates.ts           trip phase, live stop status, EXIF→day (+ tests)
  geo.ts             drive legs (typed or ≈ estimated), place search, Maps links
  cutoff.ts          "Running late?" cutoff guard
  migrate.ts         v1 → v2 data upgrade (+ tests)
  image.ts photos.ts EXIF time + GPS, compression, stop matching, upload queue
  qr.ts              UPI QR codes
  ops.ts             multi-record writes (delete a stop, link a ticket…)
  seed.ts            demo trips (South India Circuit, Varanasi Getaway)
  roads.ts           road routes (OSRM): fetch per day, split per leg, polyline, staleness (+ tests)
  video/             trip video: storyboard (story.ts, + tests), frame painter (draw.ts), MP4 encoder (encode.ts)
  import/            itinerary import: offline reader (parse.ts), Gemini prompt + schema (gemini.ts),
                     server route logic (server.ts), PDF text/pages via pdf.js (pdf.ts), map pins,
                     placing the plan in a trip (apply.ts) (+ tests)
scripts/copy-vendor.mjs  copies MapLibre and pdf.js into public/vendor on npm install
public/sw.js         offline app-shell service worker
docs/FIREBASE_PLAN.md   the next phase, step by step
firebase/firestore.rules draft isolation rules
```

## Next: Firebase

See **[docs/FIREBASE_PLAN.md](docs/FIREBASE_PLAN.md)**. In short: implement `FirebaseRepository` and `FirebaseAuth` against the existing interfaces, flip `lib/repo/index.ts` and `lib/auth.ts`, and the screens stay as they are.
