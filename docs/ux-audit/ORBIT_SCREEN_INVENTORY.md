# Orbit: Screen and Component Inventory

Audit of `ngandewa01/Orbit` at commit `dda8d83` (8 Dec 2026, "Merge pull request #26 from ngandewa01/feat/intro-journey").
Companion documents: [UX audit](ORBIT_UX_AUDIT.md) · [User journeys](ORBIT_USER_JOURNEYS.md) · [Design system](ORBIT_DESIGN_SYSTEM.md) · [Roadmap](ORBIT_REDESIGN_ROADMAP.md) · [Backlog](ORBIT_UX_BACKLOG.md)

**Evidence tags used in every document**

| Tag | Meaning |
|---|---|
| **[Code]** | Read in the source; not checked on screen. |
| **[Runtime]** | Seen in the running app (method below). |
| **[Device]** | Needs a real Android phone to confirm (native back button, Google sign-in, WebView behaviour). |

**How the app was run.** The app was bundled with esbuild from the repo's own components (same approach as `scripts/build-preview.mjs`), through a harness kept outside the repo. It used `NEXT_PUBLIC_REPO_PROVIDER=local` and `NEXT_PUBLIC_AUTH_PROVIDER=device`, with the demo trips from `lib/seed.ts`. It ran in Chrome with mobile emulation at 390 × 844, timezone Asia/Kolkata, on 8 Dec 2026. The sandbox blocks outside hosts, so these were **not** verified: map tiles, OSRM road routes, Wikipedia place photos, Google sign-in, and Gemini import. The demo photo thumbnails also did not draw in the harness, so the photo grid visuals are code-only. Screenshots are in [`screens/`](screens/).

---

## 1. Architecture at a glance

| Area | What the code uses |
|---|---|
| Framework | Next.js 16 (App Router) + React 19, TypeScript 7, `reactStrictMode` |
| Delivery | One client-side page. Static export (`output: "export"`) wrapped by **Capacitor 8** for Android (`com.minionlabs.orbit`), plus web/PWA with a service worker (`public/sw.js`) |
| Entry points | `app/page.tsx` → `components/OrbitApp.tsx`. Separate static pages: `/join` (`components/join/JoinLanding.tsx`), `/terms`, `/privacy`, `/delete-account` |
| Routing | Hash router in `lib/router.ts` (`#orbits`, `#trip-<id>`, `#trip-<id>-<tab>`, `#join-<code>`), read with `useSyncExternalStore` |
| Data | `Repository` interface (`lib/repo/types.ts`) with `FirebaseRepository` (Firestore + Cloud Storage, the default) and `LocalRepository` (localStorage + IndexedDB) |
| Auth | `AuthService` (`lib/auth.ts`): Firebase Google sign-in (native picker on Android, popup on web) or device profiles (`device`) |
| State | No state library. Live data comes from repo listeners through hooks (`lib/hooks.ts`), per-trip view state from a module store (`lib/ui-state.ts`), prefs from localStorage (`lib/storage.ts`), and three small module stores (toast, confirm, onboarding outcome) |
| Forms | Controlled inputs with `useState`; no form library; validation is inline per form |
| Styling | Tailwind CSS v4. Tokens are in `@theme` in `app/globals.css`, class maps in `lib/theme.ts`, form recipes in `components/ui/form.ts` |
| Typography | Plus Jakarta Sans Variable (`@fontsource-variable`), six utility type styles (`t-display`…`t-eyebrow`) |
| Icons | Custom inline-SVG set, 67 glyphs (`components/ui/Icon.tsx`); no icon package |
| Animation | CSS keyframes only (`fade-up`, `sheet-up`, `toast-pop`, `drawer-in`, `pop-in`, intro journey), `prefers-reduced-motion` respected; no animation library |
| Heavy libraries | MapLibre GL and pdf.js (served from `/vendor`, loaded on demand), Mediabunny (video, dynamic import), exifr, fflate, qrcode-generator |
| Native | `@capacitor/app` (back button, deep links), `filesystem`, `share`, `@capacitor-firebase/authentication` |

## 2. Navigation map

```
Cold start ─► Splash (navy, OrbitApp.tsx)
   │
   ├─ first launch, signed out ─► IntroJourney (5 panels) ─► LoginStep
   ├─ signed out ─────────────────────────────────────────► LoginStep ─► AccountSheet (device only)
   │                                                            └─► CodeSheet ("I have an invite code")
   ├─ signed in, no profile ─► ProfileStep ─► Home  (or Trip / RequestedStep when joining)
   └─ signed in ─► Home (#orbits)
                     ├─ Notifications sheet · Profile sheet (─► Delete account sheet)
                     ├─ New trip sheet (OrbitEditorSheet) ─► DateRangeSheet ─► Trip (Plan) ─► Pick your places
                     ├─ Join with code sheet (JoinOrbitSheet) ─► Trip | RequestedStep
                     ├─ Card ⋯ menu ─► Edit dates · Change badge · Share invite
                     └─ Trip (#trip-<id>[-tab])
                          ├─ header: Back · trip name + date chip (owner: dates sheet) · tab action · ⋯ Trip menu
                          │     Trip menu ─► Edit dates · Import a plan · Make a trip video · Share invite · Trip settings
                          ├─ Plan ─► Stop sheet · Day sheet · Running late (cutoff) sheet · Doc viewer · Map overlay · Import flow · Place picker
                          ├─ To-do ─► Booking sheet · Doc sheet · Doc viewer
                          ├─ Photos ─► Upload sheet · Tag sheet · Lightbox (─► Report sheet)
                          ├─ Expenses ─► Expense sheet · Expense detail · Settle-up / UPI sheet · Summary sheet
                          └─ Vault ─► Doc sheet · Category picker · Doc viewer (Boost) · Linked-stop sheet
```

Bottom navigation exists **only inside a trip** (5 tabs). Home has no bottom bar; it has a fixed footer with **New trip** and **Join with code**. Each tab tap pushes a new hash entry, so Back walks back through tabs ([Runtime], see the audit, N-01).

## 3. Screen inventory

LOC = lines in the file that holds the screen.

### 3.1 Launch, onboarding and sign-in

| # | Screen / state | File | LOC | Reached from | Notes |
|---|---|---|---:|---|---|
| S1 | Splash (navy, animated mark) | `components/OrbitApp.tsx` | 163 | every cold start; full version only on later launches | `bg-[#14213d]` hard-coded |
| S2 | Welcome journey: mark draws itself → 4 landmark panels (Taj Mahal welcome, Eiffel "who do you travel with", Pyramids "hardest part", Great Wall "what Orbit does") | `components/login/IntroJourney.tsx` | 484 | first launch, signed out, no invite link | [Runtime] polished; answers are kept only in component state |
| S3 | Login ("The whole trip, in one place", Continue with Google, I have an invite code) | `components/login/LoginFlow.tsx` → `LoginStep` | 586 | after the intro, or sign-out | [Runtime] light screen right after a dark intro |
| S4 | Account sheet (v0 device profiles) | `components/login/AccountSheet.tsx` | 136 | Login, device auth only | dev / v0 only |
| S5 | Invite-code sheet (`CodeSheet`) | `LoginFlow.tsx` | – | Login, intro "I have an invite code" | |
| S6 | Confirm your trip profile ("Step 2 of 2", name, UPI ID) | `LoginFlow.tsx` → `ProfileStep` | – | first sign-in | [Runtime] uses `slate-*` classes, not tokens |
| S7 | Welcome / "You're in" | `LoginFlow.tsx` → `WelcomeStep` | – | outcome `welcome` (mostly skipped now, see l.195) | |
| S8 | Access requested / approved / declined (live) | `LoginFlow.tsx` → `RequestedStep` | – | joining an approval-only trip | |
| S9 | Join invite screen (signed in, opened from a link) | `components/login/JoinInviteScreen.tsx` | 74 | `#join-<code>` | |
| S10 | Web join landing (`/join/<code>`) | `components/join/JoinLanding.tsx`, `app/join/page.tsx` | 96 | shared invite link | outside the app shell |

### 3.2 Home and account

| # | Screen / sheet | File | LOC | Notes |
|---|---|---|---:|---|
| H1 | Home: greeting, bell, avatar; live/next trip hero; "Coming up"/"Later"; "Memories"; join-request banners; cloud-migration card; footer New trip / Join with code | `components/screens/HubScreen.tsx` | 520 | [Runtime] |
| H2 | Home empty state ("Plan your first trip" + Goa suggestion) | `HubScreen.tsx` → `EmptyHome` | – | [Runtime] |
| H3 | Home card ⋯ menu (Open the plan, Edit dates, Change badge, Share invite) | `HubScreen.tsx` → `CardMenu` | – | |
| H4 | New trip / Edit badge (name, dates, optional icon/colour/photo, auto place photo) | `components/screens/NewOrbitSheet.tsx` → `OrbitEditorSheet` | 630 | [Runtime] place photo not verified (network) |
| H5 | Join an Orbit (code / pasted link → claim member slot / request access) | `NewOrbitSheet.tsx` → `JoinOrbitSheet` | – | |
| H6 | Notifications (join requests, photos, expenses, files) | `components/screens/Notifications.tsx` | 105 | [Runtime] |
| H7 | Profile (appearance light/dark, name, UPI, sign out, legal) | `components/screens/ProfileSheet.tsx` | 132 | [Runtime] |
| H8 | Delete account | `components/screens/DeleteAccountSheet.tsx` | 94 | |
| H9 | Date range picker (shared) | `components/ui/DateRangeSheet.tsx` | 179 | only swipe gesture in the app (month change) |

### 3.3 Trip (inside `TripScreen`)

| # | Screen / sheet | File | LOC | Notes |
|---|---|---|---:|---|
| T0 | Trip shell: tab host, bottom nav with badges, loading skeleton, "not available" | `components/trip/TripScreen.tsx` | 164 | [Runtime] |
| T0a | Trip header + ⋯ trip menu (shared by all tabs) | `components/trip/parts.tsx` → `TripHeader` | 295 | [Runtime] |
| P1 | **Plan**: day pills, day cards (3-stop preview, "Show more"), live "Happening now / Next" card, Navigate, Running late, night stay, Map | `components/trip/ItineraryTab.tsx` + `ScheduleView.tsx` | 307 + 807 | [Runtime] |
| P2 | Plan empty state (Pick places / Import / Add a Day 1 stop) | `ScheduleView.tsx` → `PlanEmpty` | – | [Code] |
| P3 | Stop sheet (add/edit: day chips, name, time, closes-at, map search, more details, tickets, remove) | `ScheduleView.tsx` → `StopSheet` | – | [Runtime] |
| P4 | Day sheet (route title, night stay) | `ScheduleView.tsx` → `DaySheet` | – | [Code] |
| P5 | Running late / cutoff guard | `ScheduleView.tsx` → `CutoffSheet` | – | [Runtime] read-only result |
| P6 | Map overlay (MapLibre or offline sketch, day filter, stats, trip video entry, day list) | `ItineraryTab.tsx` → `RouteView`, `RouteMap.tsx` | 378 | [Runtime] offline sketch only |
| P7 | Photo credits | `components/trip/PhotoCredits.tsx` | 29 | |
| P8 | Pick your places → "Do you want a day-by-day plan?" | `components/trip/PlacePicker.tsx` | 193 | [Code] (needs Wikipedia) |
| P9 | Import a plan (pick → reading → review extracted plan) | `components/trip/ImportFlow.tsx` | 638 | [Code] |
| P10 | Trip video (whole trip / one day, preview, export) | `components/trip/VideoSheet.tsx` + `lib/video/*` | 255 | [Code] |
| D1 | **To-do**: readiness bar, advance bookings, checklists with inline edit, starters | `components/trip/TodoTab.tsx` + `PrepView.tsx` | 20 + 404 | [Runtime] |
| D2 | Booking sheet | `PrepView.tsx` → `BookingSheet` | – | |
| F1 | **Photos**: uploader chips, By day / Most liked, Select, day pills, Needs tagging, grouped grid | `components/trip/PhotosTab.tsx` | 782 | [Runtime] layout; thumbnails not drawn in harness |
| F2 | Upload sheet · Tag sheet · Lightbox (caption, like, re-tag, download, share, delete, report) | `PhotosTab.tsx` | – | [Code] |
| E1 | **Expenses**: balance hero, Settle up, Share summary, Expenses / Balances / Breakdown, category chips, day-grouped feed | `components/trip/ExpensesTab.tsx` | 1113 | [Runtime] |
| E2 | Add / edit expense (amount + currency, description, category, paid by, day & stop, split equal / exact / shares, receipt) | `ExpensesTab.tsx` → `ExpenseSheet` | – | [Runtime] |
| E3 | Expense detail · UPI pay / QR sheet · WhatsApp summary sheet | `ExpensesTab.tsx` | – | [Code] |
| V1 | **Vault**: search, offline readiness, next-ticket hero, "N bookings need a ticket", scope + category filters, doc cards with PNR copy, reveal | `components/trip/VaultTab.tsx` | 522 | [Runtime] |
| V2 | Doc sheet (add/edit) · Category picker · Linked-stop sheet | `DocSheet.tsx`, `CategoryPicker.tsx`, `VaultTab.tsx` | 256 + 61 | |
| V3 | Gate-ready doc viewer (Boost, copy ref, link stop, share, delete) | `components/trip/DocViewer.tsx` | 276 | [Runtime] |
| X1 | Trip settings (invite code, approval switch, join requests, members, details, photo/file settings, leave/delete, report) | `components/trip/SettingsDrawer.tsx` | 421 | [Runtime]; a bottom sheet despite the file name |
| X2 | Report sheet (photo, doc, member, trip, import) | `components/safety/ReportSheet.tsx` | 96 | |
| X3 | Stop picker (shared by expenses, bookings, docs) | `components/trip/StopPicker.tsx` | 188 | |

### 3.4 Web-only pages

| Page | File |
|---|---|
| `/terms`, `/privacy` | `app/terms/page.tsx`, `app/privacy/page.tsx` via `components/legal/LegalPage.tsx` |
| `/delete-account` | `app/delete-account/page.tsx` via `components/legal/DeleteOnWeb.tsx` |

**Totals:** 47 inventory rows (10 launch/onboarding, 9 Home/account, 25 trip, 3 web pages); a few rows group 2–3 related sheets. Bottom sheets are the main pattern (32 `<Sheet>` call sites). There are 4 full-screen overlays (map, photo lightbox, doc viewer, import review), 1 centre modal (confirm) and no navigation drawer.

## 4. Reusable UI components

| Component | File | Used for | Observations |
|---|---|---|---|
| `Sheet` / `CenterModal` / `Overlay` / `useEscape` / `CloseButton` | `ui/Sheet.tsx` | every sheet and dialog | No focus move, focus trap, focus return or accessible name ([Runtime], A-02); no drag-to-dismiss |
| `confirmAction` + `ConfirmHost` | `ui/Confirm.tsx` | 11 destructive confirms | One undo toast exists elsewhere (checklist) |
| `toast` + `ToastHost` | `ui/Toast.tsx` | feedback, one undo action | 2.6 s timeout, also used for errors |
| `Segmented` | `ui/Segmented.tsx` | 2–3-way view toggles | `role="tablist"` without tab panels |
| `MenuCard` / `MenuRow` / `InviteRow` | `ui/MenuRow.tsx` | trip menu, Home card menu | Good shared pattern |
| `Icon`, `OrbitMark`, `OrbitLogo`, `GoogleG` | `ui/Icon.tsx` | all icons | `IconName` is typed as `string` (l.3, l.396), so a typo renders nothing |
| `Avatar` | `ui/Avatar.tsx` | member chips | initials only |
| `BadgeTile` / `TripBadgeTile` / `BadgeGlyph` | `ui/TripBadge.tsx` | trip badges | duplicated by `login/parts.tsx → TripBadge` (teal pin, ignores the real badge) |
| `TripCover` | `ui/TripCover.tsx` | Home hero cover | drawn scene or photo |
| `DateRangeSheet` | `ui/DateRangeSheet.tsx` | trip dates | swipe between months |
| `EmptyArt` (`HomeArt`, `PlanArt`, `TodoArt`, `PhotosArt`, `ExpensesArt`, `VaultArt`) | `ui/EmptyArt.tsx` | empty states | consistent navy line art, floats gently |
| `form.ts` recipes (`labelCls`, `inputCls`, `selectCls`, `primaryBtn`, `gradientBtn`, `dangerBtn`) | `ui/form.ts` | forms | bypassed by many screens (see design system) |
| Trip `parts.tsx`: `BackPill`, `TripHeader`, `FilterPill`, `HeaderButton`, `AddButton`, `IconButton`, `SectionLabel`, `EmptyCard`, `DayBadge`, `Chips`, `stopChips`, `useStopIndex`, `TabBody` | `trip/parts.tsx` | all trip tabs | Good consolidation; three more back buttons exist outside it |
| `StopPickerField` / `StopPickerSheet` | `trip/StopPicker.tsx` | expense, booking, doc | |
| `login/parts.tsx`: `page`, `card`, `primaryCta`, `secondaryCta`, `InviteCard`, `TripBadge` | `login/parts.tsx` | sign-in flow | a second button and card system, separate from `ui/form.ts` |

## 5. Duplicated components, inconsistent patterns, unnecessary abstractions

| ID | Finding | Evidence |
|---|---|---|
| C-01 | **Two badge components.** `login/parts.tsx → TripBadge` draws a teal pin from `TRIP_THEME` and ignores the trip's chosen icon or photo; `ui/TripBadge.tsx → TripBadgeTile` draws the real badge. The same trip looks different on the Requested/Welcome screens and on Home. | [Code] `components/login/parts.tsx:27-33` |
| C-02 | **Two button systems.** `ui/form.ts` (`primaryBtn`: `text-sm font-semibold rounded-2xl py-3.5`) vs `login/parts.tsx` (`primaryCta`), plus ~40 one-off `bg-orbit-600` recipes across 7 radii, 6 text sizes and 3 weights. | [Code] grep of `bg-orbit-600` = 70 uses |
| C-03 | **Five back-button implementations**: `BackPill` (parts), the inline back in `TripLoading`, the Map overlay back, the ProfileStep "Back" with a hand-drawn SVG, and the IntroJourney back. | [Code] `TripScreen.tsx:48`, `ItineraryTab.tsx:85`, `LoginFlow.tsx:210-219` |
| C-04 | **Hand-drawn SVGs outside the icon set** in `AppShell`, `LoginFlow` (check, lock, chevron) and `NewOrbitSheet` presets, which duplicate glyphs already in `Icon.tsx`. | [Code] 13 inline `<svg>` outside `Icon.tsx` |
| C-05 | **Two delete patterns.** 11 destructive actions use a centre confirm modal; only checklist items use undo-toast. "Undo this payment?" asks for confirmation of an *undo*. | [Code] `ExpensesTab.tsx:429`, `PrepView.tsx:299` |
| C-06 | **Three ways to show the invite code** (Home card menu, trip ⋯ menu, Trip settings), each with its own layout. | [Runtime] |
| C-07 | **Settings toggles are raw checkboxes** (16 px and 20 px) while Profile uses a segmented radiogroup; there is no `Switch` component. | [Runtime] `SettingsDrawer.tsx:148` |
| C-08 | **Three opening surfaces**: the Android launch screen, the `Splash` in `OrbitApp`, and `IntroJourney`, each with its own colours (`#F7F4EE` in Capacitor vs `#f7f5f0` warmbg vs `#14213d`). | [Code] `capacitor.config.ts:11` |
| C-09 | **Stale names**: `SettingsDrawer` is a bottom sheet; `terracotta-*` and `violetacc-*` tokens now hold navy and gold; booking delete copy says "leaves the Prep list" (the tab is To-do); `formatINR` shadows a currency-aware formatter. | [Code] `PrepView.tsx:348`, `globals.css:34-43` |
| C-10 | **README and code disagree**: the README says Plan has "arrows, swipe" day switching and opens "one card at a time"; the code shows all day cards with pills and has no swipe. | [Code] `README.md:16` vs `ScheduleView.tsx:125-147` |
| C-11 | **Unnecessary abstraction risk (low)**: `parts.tsx` re-exports `Segmented` from `ui/`; harmless but two import paths for one component. | [Code] `parts.tsx:169` |

## 6. Technical limits that affect UX

| ID | Limit | UX effect | Evidence |
|---|---|---|---|
| L-01 | Stops are always ordered by `time` (`sortStops`) | Users can't drag to reorder; changing order means editing times | [Code] `ScheduleView.tsx:556` |
| L-02 | Tab content is keyed by tab (`key={tab}`) and remounts | Scroll position and in-tab state are lost on every tab switch | [Runtime] Expenses scrollTop 761 → 0 |
| L-03 | Tabs navigate by pushing hashes | Back walks back through every tab visited (8 presses to Home in the test) | [Runtime] |
| L-04 | Hash-based single page | No per-screen URLs for analytics or sharing beyond the trip/tab | [Code] |
| L-05 | The trip context value is rebuilt every render, with no `memo` anywhere | Every tab re-renders on any trip update and every 30 s tick | [Code] `TripScreen.tsx:96`, `ScheduleView.tsx:37` |
| L-06 | Place search is a separate "Find" step (Photon) | Typing a stop name doesn't suggest places; it's a second search | [Code] `ScheduleView.tsx:534-549` |
| L-07 | Destination is just the trip name | One place lookup per trip, so several-city trips can't get places per city | [Code] `NewOrbitSheet.tsx:97-146`, `ScheduleView.tsx:48` |
| L-08 | `IconName = keyof Record<string, …>` = `string` | Icon typos fail silently | [Code] `Icon.tsx:3, 396` |
