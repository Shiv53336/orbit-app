# Orbit — v0

[![CI](https://github.com/ngandewa01/Orbit/actions/workflows/ci.yml/badge.svg)](https://github.com/ngandewa01/Orbit/actions/workflows/ci.yml)

**Every trip, its own private world.** A mobile-first multi-trip companion: each trip is an isolated private circle with a live itinerary, auto-sorted photos, split expenses and an offline document vault.

This is the **v0 build** of the HTML prototype: real Next.js + TypeScript + Tailwind, fully working on one device (local-first), structured so Firebase drops in behind two interfaces without touching the screens.

## What works in v0

| Area | What it does |
| --- | --- |
| **Welcome** | The first time the app opens signed out (and not from an invite link), before sign-in: the Orbit mark at night over a small painted world that four friends walk round. The mark's ring grows into the edge of that world, its moon sets, and its gold heart comes up again as the sun (get started / I have a code / sign in). It asks nothing: the next screen is sign-in, where an agency can say so. A finger spins the world. About 3 seconds to the words; a tap goes straight to the sunrise. It opens on a place from the person's part of the world. Shown once per device (`orbit.intro.v1`); it replaces the older two-second splash on a first launch. With "reduce motion" on it is one still picture. `components/login/IntroJourney.tsx` and `LittleWorld.tsx`, the drawing in `lib/littleWorld.ts`, pictures in `public/welcome/` (the headlines' font there, on sign-in and on Home is Gloock, SIL Open Font License). |
| **Sign in** (Screen 1) | "Continue with Google" → account picker (v0: profiles on this device) → first-time **Confirm your trip profile** (display name only; a UPI ID is asked for in Settle up, the first time someone pays you in ₹) → Home. Invite links (`#join-ORB-XXXX`) show the trip on the login screen; approval-only trips go to **Access Requested** and update live when the admin decides. |
| **Home** (Screen 2) | "Hi {name}" with a **bell** (join requests, new expenses with your share, files and photos from others, urgent bookings; gold dot when something is new). The trip that is live gets a cover card with the **next stop** and a gold **Navigate**; with nothing live, the next trip shows days planned and a Day 1 peek. **Coming up** and **Memories** below, join requests as gold banners, **New trip** / **Join with code** at the bottom. With no trip ahead it asks "Where to, {first name}?" over a painted train that crosses a bridge (`components/screens/home/TrainRide.tsx`: a short silent film in `public/art/`, or its still where a film can't play or motion is reduced). Covers are the trip's photo badge or a scene drawn from where it goes. |
| **Tips on a first trip** | The first time a person opens their first trip, a painted friend points at one real button at a time: a day, Add a stop, Invite, Expenses. An agency's first client trip gets its own four: the plan, the invite, Update, Payments. The tap does what it always does, and the next tip waits until whatever opened is closed. **Skip** ends them; each set is shown once per person on a phone (`orbit.v1.tips`), and never to someone who has more than one trip. Rules and words in `lib/tips.ts`, drawn by `components/trip/Tips.tsx`. |
| **Plan** (Screen 3) | One **card per day**, with day pills on top ("All", "Today", "Mon 6"…; long days fold after 3 stops). A new trip shows an **Invite your group** card until someone joins. Each stop has a tick, its chips and linked tickets, and the drive to the next stop. Today's next stop gets a gold card with **Navigate** and **Running late?** (the cutoff guard); **Latest safe exit** shows only on days with a hard cutoff. Tap a stop to edit it or **move it to another day**. **Map** (header or a day's card) opens the trip's map (MapLibre with Orbit's own light and dark look on free OpenFreeMap tiles): a colour for each day, the stops with their small pictures, numbers and names, and the km on each part of the way. Stops that would lie on each other are shown as one with all their numbers until you zoom in. Stops without a pin are listed under the map and can be placed by hand, one after another. With no signal it shows the parts of the map seen before, or draws the route from the saved stops, which can be moved and zoomed too. Import a plan and Make a trip video are in the ⋯ menu. |
| **To-do** | Bookings to make (Urgent / Book early / Optional, linked to a stop, attach the ticket) and shared checklists (Documents, Packing…), with a readiness bar. The tab badge counts bookings still to make. |
| **Pictures of places** | Every place is shown with one of Orbit's own drawings, never a photo from the web: 21 big scenes for trips and towns (`public/art/<scene>.jpg`) and about 50 small pictures for stops (`public/art/p-<kind>.jpg`). `lib/silhouette.ts` picks them from the name (a list of well-known places worldwide, then words such as "beach" or "fort"), a line about the place, and where it is on the map, so they are there at once and with no signal. On the map a stop's marker is its small drawing. A trip's cover is its place, another drawing (picked with an icon), or a photo from the phone. |
| **Pick your places** | A trip named after a place starts with a list of well-known places around it (within 10 km), each with a drawing and a line about it. It opens right after the trip is created and from the empty Plan ("Pick places in Varanasi"). Tick some, then choose **Plan the days for me** (places near each other share a day, spread evenly over the trip, `lib/arrange.ts`) or **I'll do it myself** (all on Day 1 to move by hand). No AI and no key: the list comes from Wikipedia's nearby search, best-read articles first, without stations, colleges, districts and the like (`fetchSights` in `lib/wikiPlaces.ts`). |
| **Road routes** | When the trip is open and online, each day's pinned stops are sent to a router (OSRM, `NEXT_PUBLIC_ROUTER_URL`, default the public demo server — fair use, ≈1 request/s) one day at a time. With the default server only drives are sent: a leg the plan marks as a flight, train, boat or walk (`lib/travel.ts`) is drawn dashed and never routed. Pointed at a server that routes on foot (`valhalla+https://…` or `ors+https://…`, see `docs/MAPS_SERVER.md`), walks and treks are routed too and come back with climb and a height profile; flights, trains and boats are still never sent. The drive is split per leg, simplified and saved on the stop, so the map follows real roads and legs show real km and drive time (no "≈") — offline too. Moving or adding a stop makes that leg refetch; a typed leg still wins. |
| **Trip video** | 🎬 **Make a trip video** in the Route view: whole trip or one day → live preview → a 1080×1920 MP4 made on the phone (WebCodecs + Mediabunny, nothing uploaded). Title card, the 🚗 driving each leg along the road with a km counter and clock, pins popping on arrival, up to 3 photos per stop (favourites first), a recap card with km, hours, stops and photos. Share to WhatsApp / Reels or save. |
| **Import a plan** | **⋯ → Import a plan** in the Plan header (or **✨ Import to Plan** on a PDF in the Vault). Upload a travel-agent PDF, a screenshot, or paste a WhatsApp plan → **Gemini** reads days, times, stays and transport legs (✈️ 🚆 🚌 🚗 🚤); with no AI (offline, or not set up) the **offline reader** handles day-wise plans with times from text PDFs and pasted text. **Review Extracted Plan**: untick stops, fix estimated times, rename, add notes, tap to change the mode, map pins found automatically (Photon). Dated plans land on the matching trip days, undated ones by day number; an empty orbit can move to the PDF's dates, longer plans add days, re-importing skips stops already there. The original PDF can be saved to the Vault (**Itinerary & Plans**); a scanned PDF that can't be read offline can be saved and imported later. |
| **Photos** (Screen 4) | Real uploads go through a pausable queue: EXIF time → day, EXIF GPS or time → **stop**, on-device 2048px JPEG + thumbnail. Filter by **who added** them, **By day** or **Most liked** (likes are shared with the group; double-tap a photo to like it), day filter, **Needs Tagging** strip, batch select → tag / download (.zip on web, share sheet in the app) / share, lightbox with captions, favourite, re-tag, download, share, delete. |
| **Expenses** (Screen 5) | Balance hero (your net, total spend, your share), Expenses / Balances / Breakdown. Equal split among chosen members, **exact amounts** (must add up) or **shares** (a couple = 2 shares), a **currency dropdown** next to the amount (balances are kept per currency — no conversion; UPI only for ₹), category (defaults to the last one you used; Food for your first) and day & stop (stop picker), the first expense in the currency of the phone's region, **receipt photo** compressed on the device. Minimal transfers with **Pay via UPI** (opens GPay/PhonePe/Paytm) or **Show my UPI QR** (a real, scannable UPI QR for the person paying you), Mark Paid with undo, category and per-day charts, **WhatsApp summary** (copy or share). |
| **Vault** (Screen 6) | Offline-readiness card (checks every file is really on the device), **Next ticket** hero card, **Needs a ticket** from To-do bookings, All / Shared / 🔒 Private (private docs are only ever shown to the person who added them), category filters, search by title / PNR / stop, PNR copy, masked IDs with Reveal, two-way **stop linking** (the stop shows its tickets in the Plan). **Gate-ready viewer**: full-screen ticket, Boost = white max-contrast page that keeps the screen awake, share (warns for private docs), open the PDF. |
| **Trip settings** | Invite code copy and share (with link), **Require admin approval** switch, **Join requests** approve/decline, members (add, remove unjoined), edit trip details, compression toggle, leave or delete the orbit, sign out. |
| **PWA** | Installable (manifest + icons); a service worker caches the app shell so it opens without signal. |

**Isolation:** every read goes through `listenMyTrips(userId)` / membership checks. A profile only ever sees orbits whose `memberUserIds` include it (the same boundary the Firestore rules enforce later).

**v0 limits:** data lives in this browser only (localStorage + IndexedDB). No cross-device sync, so invite codes only work between profiles on the same device. That is what the Firebase phase adds. Map tiles and place search need a connection; everything else works offline. Data from earlier builds is upgraded automatically on first launch (`lib/migrate.ts`).

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # unit tests
npm run test:rules   # Firestore and Storage rules, on the local emulator (needs Java; CI runs it too)
npm run build        # production build
npm run build:static # static export to ./out (any static host / Capacitor)
```

Node 20+ recommended.

## Android app (APK)

The same app ships as a native Android app via [Capacitor 8](https://capacitorjs.com) (`android/`, app id `com.minionlabs.orbit`, Android 7.0+).

**Install on your phone:** open the repo's **Releases** on GitHub → newest release → download `orbit-vX.Y.Z.apk` → open it and allow "install unknown apps" for your browser. Newer APKs install over older ones and keep your data (all builds share one signing key, see `android/keystore/README.md`).

> **App id changed after v0.4:** builds before the change used `com.shiv53336.orbit`. A newer APK installs as a separate "Orbit" next to the old one, and trips saved in the old app don't carry over. Uninstall the old one once you no longer need its trips.

Native differences from the web build: Save photo and vault files open Android's share sheet (Save to Files/Drive, open in a PDF viewer, WhatsApp); invite Share uses the native sheet; the back button closes sheets first, then goes from any trip tab to its Plan, then Home, then leaves the app (tab taps replace the history entry instead of adding one).

### Publishing to Google Play from CI

Every release builds the Play bundle and, once the secret below is set, uploads it to the **closed testing** track (`alpha`), with the "What's new" text from `distribution/whatsnew/whatsnew-en-US`. Testers get the update from Play after Google's review; no manual AAB upload and no promoting by hand. To send releases somewhere else, pick a track in the form or set the repo variable `PLAY_TRACK` (`internal`, `alpha`, `beta`, `production`). To send a build to closed testing instead, run the Release workflow by hand with track `alpha` (or your closed track's name), or promote the internal release in Play Console.

One-time setup (keeps the Firebase project untouched):

1. **Google Cloud console** → create a project just for publishing (e.g. `orbit-play-publish`) → APIs & Services → enable **Google Play Android Developer API**.
2. IAM & Admin → **Service accounts** → Create service account (e.g. `github-play-upload`, no roles) → Keys → Add key → **JSON**. The file downloads once; treat it like a password.
3. **Play Console** (account owner or admin) → Users and permissions → **Invite new users** → the service account's email → App permissions: Orbit → **Release apps to testing tracks** (add "Release to production" later) → Invite. New permissions can take a while to apply.
4. Save the key as a repo secret, then delete the file:
   ```bash
   gh secret set PLAY_SERVICE_ACCOUNT_JSON -R ngandewa01/Orbit < key.json
   ```

While Play still treats Orbit as a draft app (before its first review), it only accepts draft releases: the workflow then leaves the build as a draft on the track, to roll out in Play Console. A release published on GitHub also pushes its tag, which starts a second run; that run stops early, so each version reaches Play once.

Build locally (needs Android Studio / SDK and JDK 21):

```bash
npm run build:android            # static export + cap sync
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk
# or: npx cap open android
```

Regenerate every icon after a brand change: edit `public/icons/icon.svg`, then `npm run icons` (web icons, Android launcher and splash, and `store/play-icon-512.png` for the Play listing).

## CI/CD (GitHub Actions)

| Workflow | Runs on | What it does |
| --- | --- | --- |
| `ci.yml` | every PR, every push to `main`, manual | **Web:** `npm ci` → typecheck → unit tests → Next.js build → static export → single-file preview. **Android:** Gradle wrapper check → `build:android` → signed `assembleRelease`. Uploads the static build, preview page and APK as run artifacts (14 days). |
| `release.yml` | **Run workflow** (one button), publishing a release, or pushing a `v*` tag | Same checks, then publishes a GitHub Release with **`orbit-<tag>.apk`** (install on Android), `orbit-<tag>-static.zip` (deploy anywhere) and `orbit-<tag>-preview.html`. Tags with a suffix (`v0.2.0-beta.1`) are marked pre-release. |
| `promote.yml` | manual | Moves the newest build from one Google Play track to another, e.g. closed testing → production. |
| `dependabot.yml` | weekly (npm), monthly (actions) | Grouped minor/patch dependency PRs, which CI then verifies. |

### Releasing

One button does a whole release: **Actions → Release → Run workflow**. Leave the version empty to take the next patch number (`v0.9.1` → `v0.9.2`), or type one. In order, the run:

1. checks types and tests, and builds the web export, the APK and the Play bundle
2. deploys Firebase: functions, Firestore rules and Storage rules
3. publishes the GitHub Release, which creates the version tag, with the builds attached
4. uploads the bundle to Google Play closed testing with the "What's new" text

A step that fails stops everything after it, so Play never gets an app whose backend did not deploy. The run's summary page says what happened. Publishing a release on GitHub, or `git tag v0.9.2 && git push origin v0.9.2`, starts the same run.

Before a release, edit `distribution/whatsnew/whatsnew-en-US` (500 characters at most; add `whatsnew-hi-IN` and so on for other languages, named after the languages of the store listing).

Still by hand: Google's review takes as long as it takes, and going to production is its own button, **Actions → Promote on Google Play** (`promote.yml`), which moves the newest closed-testing build to production after you type `promote`.

One-time setup for the Firebase step (nothing in the Firebase project's config changes, and the Gemini key stays in Secret Manager):

1. **Google Cloud console**, project `orbit-7ae96` → IAM & Admin → **Service accounts** → Create service account (e.g. `github-deploy`).
2. Give it these roles: **Firebase Admin**, **Cloud Functions Admin**, **Cloud Run Admin**, **Service Account User**, **Secret Manager Viewer**, **Service Usage Consumer**. If a deploy stops on a missing permission, the error names it: add the role that has it.
3. Keys → Add key → **JSON**. Save it as a repo secret, then delete the file:
   ```bash
   gh secret set FIREBASE_SERVICE_ACCOUNT_JSON -R ngandewa01/Orbit < key.json
   ```

Without that secret the release still runs and warns that Firebase was not deployed. If the first automatic deploy asks for a cleanup policy for function images, run `npx firebase-tools functions:artifacts:setpolicy --project orbit-7ae96` once from a laptop.

Hosting is not wired in yet: when Vercel is connected through its GitHub integration, it deploys `main` and gives every PR a preview URL with no workflow changes.

## Deploy to Vercel

1. Push this folder to a GitHub repo.
2. In Vercel: **Add New → Project → Import** the repo. Framework preset: Next.js. No env vars are needed for v0.
3. Deploy. Open the URL on your phone → Share → **Add to Home Screen** to install it.

(Or `npx vercel` from this folder.)

## AI itinerary import (Gemini)

The app never holds the Gemini key. Import calls the `importItinerary` Cloud Function (`functions/`, region `asia-south1`), which checks the user's Google sign-in, calls Gemini and returns the plan. Not signed in, offline, or the function not deployed: import uses the offline reader.

1. **Blaze plan** on the Firebase project (Cloud Functions need it).
2. **Key:** [Google AI Studio](https://aistudio.google.com/apikey) → Create API key in the Orbit project. With billing linked, prompts aren't used to improve Google's products (itineraries carry names and PNRs).
3. **Secret:** Google Cloud console → Secret Manager → create `GEMINI_API_KEY` with the key.
4. **Deploy:** `npm run deploy:firebase` (functions + Firestore rules; see `functions/README.md`).

Plans in other languages:

- **Indian-script PDFs** (Marathi, Hindi, Tamil…): the PDF's text layer often drops vowel signs and splits words, so the app also sends the first 12 pages as images and the AI copies names from them (`needsPageImages` in `lib/import/pdf.ts`).
- **Map pins:** the AI always writes each stop's map search in English, because the free place search (Photon) barely matches Devanagari.
- **English switch:** the AI also returns English copies of day titles, stays, stop names and notes. They're stored next to the original (`titleEn`, `stayEn`, `placeEn`, `noteEn`, and `Trip.planLanguage`), and each person picks मराठी / English on the Plan screen (`lib/planText.ts`). Editing a stop or day drops the English copy of whatever changed.

Limits: 12 imports per 10 minutes and 25 per day per user (`IMPORT_DAILY_LIMIT`), text up to 60k characters, scans up to 8 pages. Usage counts live in Firestore `importUsage/{uid}` (server-only).

## Invites across phones

Share the trip's invite code (Trip → Share invite). A friend signs in with Google and enters it under **Join Orbit**. The `invite` Cloud Function checks the code and adds them; for approval-only trips the admin approves the request in the trip's settings. Codes are registered on the server so no two trips share one; new codes look like `ORB-GOA7K2M`.

The shared message carries a link, `https://orbit-7ae96.web.app/join/ORB-GOA7K2M`:

- **Orbit installed (Android):** the link opens the app on the join screen. Android only does this for verified links, so `public/.well-known/assetlinks.json` must list the SHA-256 of every certificate that signs the app: Play Console → Protected with Play → **App signing** (current and previous app signing keys), plus the upload and dev keys. Deploy it with `npm run deploy:web`.
- **Otherwise:** Hosting serves `/join` (`app/join/page.tsx`): **Open in Orbit** opens the app, or Google Play when it isn't installed. On an iPhone or computer it offers **Join on the web** (`/#join-<code>`, the same app in the browser) and a Google Play link.

### View-only link

An organiser (the trip's owner, or the agency and its tour leaders on a client trip) can turn on **Share a view-only link** beside the invite (Invite screen, Trip settings, Trip info). The link, `https://orbit-7ae96.web.app/t#<24 random letters and digits>`, opens the plan in any browser with no sign-in and no app. Off by default; turning it off stops the link at once, and turning it on again makes a new one.

What the link shows is a cleaned copy, never the trip record. The exact list is `SHARED_FIELDS` in `lib/shareLink.ts`: trip name, start date, which drawn cover, who shared it (agency name, or the organiser's first name), agency name and logo, and per day its title, night stay, and each stop's time and name. Nothing else leaves: no travellers' names, phone numbers, notes, payments, photos (the cover photo too), tickets, rooming, roll call or invite code. `lib/shareLink.test.ts` fails if another field gets out.

The `share` function writes the copy to `sharedTrips/{linkId}` and `shareSync` keeps it in step with the plan. The rules let anyone read one copy by its id and nobody list them. The page reads it with a plain request to Firestore (no Firebase SDK), keeps the last copy on the device, is marked `noindex`, and the id sits after the `#` so it never reaches a server log. Needs `npm run deploy:firebase` (functions and rules) and `npm run deploy:web`.

## Terms, reporting and blocking

Google Play requires apps where people share content to have terms of use and a way to report and block.

- **Terms:** `/terms` (`app/terms/page.tsx`), linked from the sign-in screen, the first profile step and the profile sheet. Use `https://orbit-7ae96.web.app/terms` in Play Console.
- **Report:** photos (viewer), documents (viewer), members and the trip itself (Trip settings), and AI import results (review screen). Each report is one document in the Firestore collection **`reports`**: who reported, what, the reason and a note. The app can only create them (`firebase/firestore.rules`); read and act on them in the Firebase console → Firestore → `reports`. The terms say reports are reviewed within two working days.
- **Hide (block):** Trip settings → a member's ⋯ → Hide their photos and files. Saved on the phone and in `users/{uid}.blockedUserIds`. Expenses stay visible, because they are the group's money record.
- **Remove:** the trip's admin can remove a joined member (same menu). Their name stays on old expenses and photos; with an open invite code they can rejoin, so turn on admin approval to keep them out.

Deploy the new rule with `npm run deploy:firebase`.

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
  screens/           Screen 2: Home (HubScreen), Notifications, New Orbit / Edit Badge, Join Orbit, profile
  trip/              TripScreen (tabs + nav) and per-tab headers
    ItineraryTab     Screen 3: Plan (day cards in ScheduleView), the map overlay (RouteMap)
    TodoTab          bookings and checklists (PrepView)
    PhotosTab        Screen 4
    ExpensesTab      Screen 5
    VaultTab         Screen 6 (+ DocSheet, DocViewer)
    ImportFlow       Import Itinerary sheet + Review Extracted Plan
    SettingsDrawer   members, approvals, invite, trip details
  ui/                Sheet/drawer, toast, confirm, avatar, icons, trip badge, trip cover
lib/
  types.ts           domain model (Firestore-shaped)
  repo/              Repository interface + LocalRepository (swap point for Firebase)
  auth.ts            AuthService interface + local auth (swap point for Firebase Auth)
  money.ts           paise maths, splits, debt simplification (+ tests)
  activity.ts        what others did in a trip, for the Notifications bell (+ tests)
  silhouette.ts      which of Orbit's drawings stands for a place or a stop (+ tests); stopArt.ts gives a stop's file
  cover-scene.ts     the drawing of a trip: from its icon, or the place it goes to (+ tests)
  dates.ts           trip phase, live stop status, EXIF→day (+ tests)
  geo.ts             drive legs (typed or ≈ estimated), place search, Maps links
  cutoff.ts          "Running late?" cutoff guard
  migrate.ts         v1 → v2 data upgrade (+ tests)
  image.ts photos.ts EXIF time + GPS, compression, stop matching, upload queue
  qr.ts              UPI QR codes
  ops.ts             multi-record writes (delete a stop, link a ticket…)
  demoTrips.ts       finds the made-up trips that versions up to 0.9.0 could add, so Home can offer to remove them (+ tests)
  wikiPlaces.ts      places from Wikipedia: where one is, sights around it, cache (+ tests); mapMarkers.ts builds the map's pins
  roads.ts           routes saved with the trip: the one router setting (osrm, valhalla, ors), what to fetch, polyline, staleness (+ tests)
  routing/           the routing engine: leg kinds, the three route servers behind one shape, polite requests,
                     the walking rule for treks, and the day's timing check (timing.ts) (+ tests); docs/MAPS_SERVER.md
  video/             trip video: storyboard (story.ts, + tests), frame painter (draw.ts), MP4 encoder (encode.ts)
  import/            itinerary import: offline reader (parse.ts), Gemini prompt + schema (gemini.ts),
                     server route logic (server.ts), PDF text/pages via pdf.js (pdf.ts), map pins,
                     placing the plan in a trip (apply.ts) (+ tests)
scripts/copy-vendor.mjs  copies MapLibre and pdf.js into public/vendor on npm install
public/sw.js         offline app-shell service worker
docs/FIREBASE_PLAN.md   the next phase, step by step
docs/MAPS_SERVER.md     Orbit's own route server (Valhalla): what to rent, the commands, upkeep
docs/ux-audit/          UI/UX audit (Dec 2026): findings, journeys, design system, release plan, backlog
firebase/firestore.rules draft isolation rules
```

## Next: Firebase

See **[docs/FIREBASE_PLAN.md](docs/FIREBASE_PLAN.md)**. In short: implement `FirebaseRepository` and `FirebaseAuth` against the existing interfaces, flip `lib/repo/index.ts` and `lib/auth.ts`, and the screens stay as they are.
