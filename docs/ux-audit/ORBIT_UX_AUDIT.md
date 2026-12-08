# Orbit: UI/UX and Product Experience Audit

**Repository:** `ngandewa01/Orbit` · **Commit:** `dda8d83` (8 Dec 2026) · **Audit date:** 8 Dec 2026 · **No source code was changed.**

| Document | What it holds |
|---|---|
| **ORBIT_UX_AUDIT.md** (this file) | findings, benchmark, optimisation answers, performance and accessibility, score |
| [ORBIT_SCREEN_INVENTORY.md](ORBIT_SCREEN_INVENTORY.md) | architecture, navigation map, every screen and component, duplications |
| [ORBIT_USER_JOURNEYS.md](ORBIT_USER_JOURNEYS.md) | 12 journeys with tap counts, current vs proposed |
| [ORBIT_DESIGN_SYSTEM.md](ORBIT_DESIGN_SYSTEM.md) | token and component inventory, contrast table, proposed unified system |
| [ORBIT_REDESIGN_ROADMAP.md](ORBIT_REDESIGN_ROADMAP.md) | release plan with the 8 Dec decisions |
| [ORBIT_UX_BACKLOG.md](ORBIT_UX_BACKLOG.md) | developer-ready tickets with acceptance criteria |
| [screens/](screens/) | runtime screenshots used as evidence |

**Evidence tags:** **[Code]** read in the source · **[Runtime]** seen in the running app (a harness outside the repo; local repo and device auth; demo data; Chrome mobile emulation 390 × 844) · **[Device]** needs a real Android phone. The sandbox blocked outside hosts, so map tiles, OSRM routes, Wikipedia photos, Google sign-in and Gemini import are **not** runtime-verified. The demo photo thumbnails also did not draw, so photo-grid visuals are code-only.

---

## 1. Executive summary

**Score: 62 / 100** at the audit; **re-scored 84 / 100** after the release work (details in §9). Orbit has a strong, distinctive brand (navy and gold, the Orbit mark, line-art empty states) and unusually thoughtful travel features: Navigate from Home, approving join requests from Home, a cutoff guard, PDF and WhatsApp import with a review step, place picking, offline tickets with "Boost", and a split ledger with UPI. The experience falls short in three places:

1. **Rearranging and re-timing the plan is expensive.** Stop order is derived from time, so there's no drag and drop (swapping two stops costs 12 taps). Running late only *explains* the delay and can't apply it (re-timing three stops costs 19 taps). New stops always start at 10:00.
2. **Navigation fights the platform.** Every tab tap adds a history entry (8 back presses to reach Home in testing). Tabs lose their scroll position. Trip-level actions (invite, import, video, settings) sit behind ⋯.
3. **The design system is half-migrated.** The navy/gold tokens exist, but 133 `slate-*`, 81 `emerald-*` and 21 `teal-*` (in `lib/`) classes remain, along with 228 `text-xs`, about 40 primary-button recipes, 13 radii and a teal "Sage" trip theme. Contrast fails on control borders, unticked stops and placeholders. Sheets don't manage focus, and pinch-zoom is disabled.

### Top 10 high-impact improvements

| # | Improvement | Impact | Effort | Backlog |
|---:|---|---|---|---|
| 1 | Tabs replace history and keep their scroll/state | Back works as on Android; no lost place | S | UX-01, UX-02 |
| 2 | "Shift the rest of today" in Running late, visible on every live day | 19 → 3 taps; the user's stated need | M | UX-03 |
| 3 | Smart default time + inline place suggestions in Add stop | 8 → 3–4 taps per stop | M | UX-04 |
| 4 | Stop quick actions (long-press): +15/+30 min, Move to day, Add expense here, Delete with undo | 6 → 2 taps for nudges; fewer modals | M | UX-06 |
| 5 | Drag to reorder stops (reorder mode), with an option to re-time | 12 → 2 taps | L | UX-07 |
| 6 | Accessibility baseline: allow zoom, Sheet focus management, 44 px targets, contrast tokens | fixes WCAG failures across every screen | M | UX-08, UX-09, UX-10, UX-11 |
| 7 | Worldwide-neutral defaults and copy (locale, categories, examples, UPI only where relevant) | matches the global launch plan | S–M | UX-12 |
| 8 | Lighter first profile: no UPI or step counter on first sign-in (the welcome journey stays, decided 8 Dec) | fewer fields for every new user | S | UX-13 |
| 9 | Trip info sheet from the header title (members, invite, cover, settings) + invite card after creation | invite/rename/cover in 1–2 taps | M | UX-14, UX-15 |
| 10 | Finish the token migration (semantic colours, `Button`, `Chip`, `TextField`, `Switch`) | visual consistency, dark-mode parity | L (incremental) | UX-20 … UX-24 |

---

## 2. Scope and method

- **Phase 1 (discovery):** all 249 tracked files; 23.5 k lines of TS/TSX/CSS read or scanned. Architecture and inventory are in the [screen inventory](ORBIT_SCREEN_INVENTORY.md).
- **Phase 2 (screens):** every screen file read, and the main screens run and captured in light and dark mode. Touch targets were measured in the DOM; contrast was computed from the token values.
- **Phase 3 (journeys):** taps counted from the event handlers and confirmed in the running app where possible.
- **Build check:** `STATIC_EXPORT=1 next build` succeeded. The initial JavaScript of `index.html` was measured from `out/` (13 files, 1,762 KB raw, 531 KB gzip).
- **Limits:** native back button, Google sign-in, Android time picker, WebView font scaling and system share sheets are **[Device]** items.

---

## 3. Screen-by-screen audit

### 3.1 Criteria matrix

✓ good · ~ mixed · ✗ needs work. Each mark is explained in §3.2. R = runtime-checked; C = code only.

| Screen | Hierarchy | Density | Type | Spacing | Align | Colour | Consistency | A11y | Responsive | Interaction | Loading/empty | Errors | Navigation |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Intro journey (R) | ✓ | ✓ | ~ | ✓ | ✓ | ✓ | ~ | ~ | ✓ | ~ | n/a | n/a | ~ |
| Login + profile (R) | ~ | ✓ | ~ | ✓ | ✓ | ✗ | ✗ | ~ | ✓ | ~ | ✓ | ~ | ~ |
| Home (R) | ✓ | ~ | ~ | ~ | ✓ | ✓ | ~ | ~ | ✓ | ✓ | ✓ | ~ | ~ |
| New trip / Join (R) | ✓ | ✓ | ~ | ✓ | ✓ | ✓ | ~ | ~ | ✓ | ~ | ✓ | ✓ | ~ |
| Plan (R) | ~ | ✗ | ~ | ~ | ✓ | ~ | ~ | ✗ | ✓ | ✗ | ✓ | ~ | ~ |
| Stop sheet (R) | ✓ | ✓ | ~ | ✓ | ✓ | ✓ | ~ | ~ | ✓ | ✗ | n/a | ✓ | ✓ |
| Map overlay (R, offline) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ~ | ✓ | ~ | ✓ | ✓ | ~ |
| To-do (R) | ✓ | ~ | ✓ | ✓ | ✓ | ~ | ~ | ✗ | ✓ | ✓ | ✓ | ~ | ✓ |
| Photos (R layout / C grid) | ~ | ✗ | ~ | ✓ | ✓ | ✓ | ~ | ~ | ✓ | ~ | ✓ | ~ | ~ |
| Expenses (R) | ✓ | ~ | ~ | ✓ | ✓ | ✓ | ~ | ✗ | ✓ | ~ | ✓ | ~ | ✓ |
| Vault + viewer (R) | ✓ | ~ | ~ | ✓ | ✓ | ✓ | ~ | ~ | ✓ | ✓ | ✓ | ~ | ✓ |
| Trip settings (R) | ~ | ~ | ~ | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ | ~ | n/a | ~ | ~ |
| Import flow (C) | ✓ | ~ | ✗ | ✓ | ✓ | ✓ | ~ | ~ | ✓ | ✓ | ✓ | ✓ | ✓ |

"Responsive" means phone widths 360–430 px; the desktop phone frame (`AppShell`) was not judged as a product surface.

### 3.2 Findings by screen

#### Onboarding and sign-in

- **O-01 Survey answers are thrown away.** "Who do you travel with" and "hardest part" are held in component state only (`IntroJourney.tsx:116-117`) and are lost at sign-in. That's 2–3 taps with no lasting value. [Code]
- **O-02 The login repeats the intro and switches themes.** A dark navy intro ends on a light login screen with a second headline and a second "I have an invite code" ([Runtime] `screens/01-onboarding-intro-to-login.png`).
- **O-03 Profile step.** "Step 2 of 2" has no visible step 1 (`LoginFlow.tsx:220`). The UPI ID field is asked of every new user worldwide (`LoginFlow.tsx:252-276`). The "Back" button signs the person out (`LoginFlow.tsx:210-212`) without saying so. [Runtime]
- **O-04 Legacy styling.** ProfileStep, WelcomeStep, RequestedStep and AccountSheet use `slate-*` and `emerald-*` classes with 12–13 px text (LoginFlow has 61 slate uses and 18 `text-xs`). Their trip tile is the teal-pin `TripBadge` (C-01), not the trip's real badge. [Code; profile step R]
- ✓ The intro is polished: skippable, it respects reduced motion, has a gold `:focus-visible` ring, and gets to the first panel in about 5 s.

#### Home

- ✓ The live hero gives **Navigate** to the next stop without opening the trip; join requests can be approved inline; the owner can edit dates from the card; and there is a cloud-migration card. [Runtime]
- **N-05 Permanent footer.** **New trip** and **Join with code** take about 80 px on every visit, and the rare action (join) has the same weight as the common one. [Runtime]
- **V-07 Two primary buttons in one card.** The live hero has a gold **Navigate** and a white **Open today's plan** of equal size. [Runtime] `screens/03-home.png`
- **Status chips that look like buttons.** "19 days ›" has a chevron but isn't interactive; the whole row opens the trip (`HubScreen.tsx:270-272`). [Code]
- **Gutter.** Home uses 24 px side margins; trip tabs use 14 px (V-03). [Runtime]
- **G-01** Dates are formatted with `"en-IN"` (`HubScreen.tsx:390`). The empty state suggests "Goa · Fri to Mon" (`HubScreen.tsx:298`). [Runtime]

#### New trip / Join

- ✓ Name, then dates, with icon and colour hidden behind "Choose an icon and colour (optional)" (good progressive disclosure). A place photo is fetched by name. Defaults to 7–10 days ahead. [Runtime]
- **I-05 The invite is hidden after creation.** A 2.6 s toast says "Invite people from ⋯ → Share invite" (`NewOrbitSheet.tsx:233`). [Code]
- **Nested sheet.** The date picker is a second sheet over the New trip sheet. [Runtime]
- **Join sheet.** It uses `text-xs` buttons (`py-3` ≈ 40 px), Title Case ("Join Orbit", "Paste Link", "Request Access"), and the input shrinks to `md:text-xs` on desktop (`NewOrbitSheet.tsx:615`). [Code]

#### Plan (the core screen)

- ✓ Day cards with "DAY N · date · Today", a summary line ("Leave by…", "0 of 2 done · next 8:30 AM"), a 48 px tick target, drive legs between stops, linked tickets on stops, night stay, a per-day Map button, and "Show N more stops" folding. The plan scrolls itself to today. Empty plan: Pick places / Import / Add a Day 1 stop. [Runtime]
- **P-01 No reordering.** Order = time (`ScheduleView.tsx:556`); there's no drag handle or reorder mode. [Code]
- **P-02 New stops start at 10:00**, whatever the day holds (`ScheduleView.tsx:506`). [Runtime]
- **P-03 Place search is a separate step.** Type the name, then tap **Find**, then pick; no suggestions while typing (`ScheduleView.tsx:534-549`). [Code]
- **P-04 Running late.** (a) It only shows on today's next-stop card or on days with a "Closes at" stop (`ScheduleView.tsx:198`, `278`); otherwise it is invisible. (b) The sheet computes ETAs per stop but **can't apply** the shift, although its copy says it "Shifts the rest of the day" (`ScheduleView.tsx:444`). (c) The title is in Title Case, "Running Late?". [Runtime] `screens/05-…png`
- **P-05 Oversized live card.** The "Happening now" card holds 4 rule chips + a ticket chip + Navigate + Running late (about 400 px), which pushes the next stop below the fold on a 390 × 844 screen. [Runtime] `screens/04-plan-and-todo.png`
- **P-06 Clipped chips.** Linked-ticket chips are clipped mid-word ("Tirumala ₹300 Special Entry D", "Srirangam Grand Residenc"): `truncate` on an `inline-flex` button doesn't produce an ellipsis (`ScheduleView.tsx:225`). [Runtime]
- **P-07 Cryptic day pills.** "D1 · 6", "D2 · 7" (`ScheduleView.tsx:135`) are hard to read; the planned-dot is gold and identical for every day. [Runtime]
- **P-08 Places only once.** Pick places is offered only while the plan is empty (`ScheduleView.tsx:48`), and only for the trip name, one destination. [Code]
- **P-09 No contextual actions on a stop.** Every change opens the full sheet; deletion needs the sheet plus a confirm modal. [Code]
- **P-10 Mixed Navigate styles.** Gold full-width on Home, navy full-width on the Plan hero, a small gold circle on other stops. [Runtime]
- **A-05 One heading.** The Plan has a single `h1`; day titles are not headings, so screen-reader users can't jump between days. [Runtime]

#### Stop sheet

- ✓ Day chips to move a stop, a required name and time, "Closes at", a map-pin box with clear offline fallbacks ("paste coordinates"), "More details" disclosure, linked tickets, and **Remove stop** at the bottom (`ScheduleView.tsx:503-772`). [Runtime]
- The search input and the tickets list use `text-xs` and `md:text-xs`, and `Remove stop` is a `text-xs` link with `py-2` (about 32 px). [Code]

#### Map overlay

- ✓ An offline route sketch when tiles fail ("Route sketch · map tiles unavailable"), day filters, stats (days, km, driving, stops), the trip-video entry, and a day list with a "focus on map" or "open schedule" split. [Runtime offline] `screens/06-…png`
- **N-04** The map is a separate full-screen layer; the person can't see the map and the plan together. [Runtime]

#### To-do

- ✓ Readiness bar, bookings sorted to-book first, inline checklist editing, **undo** on checklist delete, and one-tap starters. [Runtime]
- **I-06** "+ Your own list" creates a placeholder item, "First item — tap to edit text" (`PrepView.tsx:121`), which must then be edited or deleted. [Code]
- **Duplicate Add.** The header "+ Add" and the section "+ Add booking" do the same thing; there is no header add for checklists. [Runtime]
- Booking titles are 20 px-tall tap targets; the status pills ("To book" / "Booked") are 36 px tall. [Runtime]
- **G-01** Starters "Darshan slot" and "Temple Dress Code" (`PrepView.tsx:27-32`). [Code]

#### Photos

- **I-07 Filter overload.** Three filter rows (uploader chips, By day / Most liked + Select, day pills) take about 200 px before the first photo. [Runtime] `screens/07-…png`
- **I-02 Tap delay.** A single tap waits 280 ms to rule out a double-tap like (`PhotosTab.tsx:123`), so opening any photo feels slow. [Code]
- **I-03 No gestures.** The lightbox has 36 px prev/next buttons and no swipe; there's no pinch-zoom (`PhotosTab.tsx:651-660`). [Code]
- ✓ The "Needs tagging" strip, batch select with tag/download/share, and a background upload queue that survives restarts. [Code]

#### Expenses

- ✓ A clear balance hero ("You get back ₹8,250", who owes what), Settle up with UPI QR or Mark received, a WhatsApp summary, per-currency balances, equal/exact/shares splits, and on-device receipt compression. [Runtime]
- **I-04** The amount isn't autofocused. The default category is **"Fuel & FASTag"** (`ExpensesTab.tsx:535`). The placeholder "1200" reads as a value (2.6:1 contrast). [Runtime]
- **A-03** Share steppers are 32 × 32 px (`ExpensesTab.tsx:782`); split checkboxes are 16 px in 24 px rows; category chips are 30 px; "undo payment" is about 22 px (`ExpensesTab.tsx:432`). [Runtime]
- **I-01** "Undo this payment?" asks for confirmation before an undo (`ExpensesTab.tsx:429`). [Code]
- Member rows use `text-xs` names; "Daily Avg" and "Per Person" are Title Case. [Code]

#### Vault and Doc viewer

- ✓ Offline readiness ("All 6 saved offline · Ready"), a "Next ticket" hero with **Open ticket** and **Copy PNR**, "N bookings need a ticket" with Attach, masked IDs with Reveal, and a gate-ready viewer with **Boost**. [Runtime]
- **I-08 Duplicate badges.** The Vault tab badge counts bookings without a ticket (`TripScreen.tsx:112`), the To-do badge counts bookings to make, and the Photos badge counts untagged photos. Three gold badges at once lose their meaning. [Runtime]
- DocViewer has 19 `slate-*` uses. [Code]

#### Trip settings

- **C-07** The "Require admin approval" and "Smaller photo uploads" toggles are raw checkboxes (16 and 20 px). [Runtime]
- **A-03** The trip-details **Edit** link is a 23 × 16 px target (`SettingsDrawer.tsx:239`); Approve and Decline are about 28 px tall. [Runtime]
- **N-06** Cover and badge can't be changed here; only from Home. [Code]

#### Import flow

- ✓ A clear pick → reading (with step progress) → review that keeps the person in control, an offline-reader fallback, and "Save the original PDF to the Vault". [Code]
- 33 `text-xs` uses (the densest screen typographically); its checkboxes are 16 px. [Code]

### 3.3 Cross-cutting findings

| ID | Finding | Evidence |
|---|---|---|
| **N-01** | Each bottom-tab tap calls `navigate()` (push), so Back walks every visited tab; 8 back presses to Home in the test. The Android back handler uses the same history (`native.ts:173-182`). | [Runtime] + [Device] |
| **N-02** | Tab content remounts (`key={tab}`, `TripScreen.tsx:118`); Expenses scroll went 761 → 0 after a round trip. The Plan's "scroll to today" also re-runs on every return. | [Runtime] |
| **N-03** | Import, video, invite and settings live behind ⋯; the trip title isn't tappable. | [Runtime] |
| **I-01** | 11 confirm modals vs 1 undo toast (C-05). | [Code] |
| **I-09** | Errors appear as toasts that vanish after 2.6 s (`Toast.tsx:24`), e.g. "Couldn't save: …". | [Code] |
| **V-01** | Legacy palette: the teal "Sage" theme (`theme.ts:19-22`), an emerald live dot in trip headers vs gold on Home (`parts.tsx:59`), a teal desktop backdrop (`AppShell.tsx:18`), slate in the login screens. | [Code] / [Runtime] |
| **V-02** | Extra-bold is the default emphasis (188 uses), so screens read uniformly heavy. | [Runtime] |
| **V-03** | Four different side margins: Home 24 px, trip tabs 14 px, headers 16 px, sheets 20 px. | [Runtime] |
| **V-05** | 11 Title Case labels (16 occurrences) among sentence-case UI. | [Code] |
| **G-01** | India-specific defaults in a worldwide app (details in §6). | [Code] / [Runtime] |
| **D-01** | The README describes swipe and arrow day switching that the code doesn't have. | [Code] |

---

## 4. Journeys and minimum taps (summary)

The full tables are in [ORBIT_USER_JOURNEYS.md](ORBIT_USER_JOURNEYS.md).

| Workflow | Current | Proposed | Change |
|---|---:|---:|---|
| First launch → Home | 7 | 3 | −57 % |
| Create a trip with dates + invite | 9 + 1 field | 6 + 1 field | −33 % |
| Add a stop with time and map pin | 8 + 1 field | 3–4 + 1 field | −50 to −63 % |
| Push a stop 30 min later | 6 | 2 | −67 % |
| Swap two stops | 12 | 2 | −83 % |
| Move a stop to another day | 3–4 | 2 | −33 to −50 % |
| Running late: re-time 3 stops | 19 | 3 | −84 % |
| Back to Home after all tabs | up to 8 | 2 | −75 % |
| Rename a trip | 4 + field | 2 + field | −50 % |
| Log an expense from the Plan | 5 + 2 fields | 3–4 + 2 fields | −20 to −40 % |

Confirmations that stay, for safety: deleting a trip, leaving a trip, removing a member, deleting a document or photo that others can see (these can move to undo only once deletes become soft deletes), and the import review screen.

---

## 5. Benchmark against modern patterns

The point is to adapt, not copy: Orbit is a **trip-scoped group workspace**, closer to Wanderlog's trip view than to Airbnb's browse-first shell.

| Pattern | Orbit today | Reference pattern | Recommendation |
|---|---|---|---|
| Bottom navigation | 5 trip tabs, pushed into history; no bar on Home | Material 3 and iOS: tabs keep their own stack; Back returns to the start tab, then leaves | Keep 5 tabs. Make them `replace`, keep each tab mounted, and send Back → Plan → Home (UX-01/02) |
| Bottom sheets | used everywhere; decorative handle; no drag | iOS sheets with detents and drag-to-dismiss; Google Maps' persistent sheet over a map | Add drag-to-dismiss. For the map, a persistent sheet with the day list over the map (Wanderlog / Google Maps), replacing the separate overlay (UX-17) |
| Cards | good card language; the live card is oversized | Uber's trip status card: one line of status, one primary action | Compact the live card: title, time, one rule line, Navigate; chips go in the stop sheet (UX-16) |
| Primary add action | "+ Add" top-right in headers | Material FAB / bottom-anchored add in Splitwise-style apps | Keep the header Add (it's clear) but add contextual adds: stop quick actions, "Add expense here". Use a FAB only on Expenses if usage data shows it's the top on-trip action |
| Contextual menus | none | iOS context menu on long-press; Linear's row actions | Long-press on a stop, booking, expense or doc → quick actions (UX-06) |
| Undo vs confirm | confirm modals | Gmail, Linear and Notion: do it, then offer undo | Undo toasts for reversible deletes (UX-05) |
| Inline editing | checklist items inline; everything else via sheets | Notion and Linear inline titles | Inline day title and night stay on the day card; trip name in Trip info (UX-14) |
| Smart defaults | currency remembered; dates +7 days | Google Calendar: next free slot; Splitwise: last category | Next-slot stop time; last-used category (UX-04, UX-19) |
| Map + list | separate overlay | Google Maps and Wanderlog: synced map and list | Collapsible map header on the Plan, synced to the visible day (UX-17) |
| Itinerary reorder | edit times | Wanderlog and TripIt: drag stops, auto re-time | Reorder mode with drag and "re-time day?" (UX-07) |
| Import | PDF, image, text → review | TripIt: forward an email / share a file | Keep. Add an Android share target for PDFs [Device] (UX-29) |
| Typography | heavy, many sizes | Apple and Linear: few sizes, weight contrast | The B2 scale in the design system |
| Motion | CSS fades, a polished intro | iOS spring sheets, haptic ticks | Standard durations; no haptics now (it would need a new Capacitor plugin, which these rules exclude) |
| Skeletons | Home, trip, thumbnails | standard | Keep; add skeletons to Expenses and Vault first loads |
| Gestures | only the calendar swipe | swipe lightbox, swipe-to-dismiss, drag reorder | UX-07, UX-18 |
| Accessibility | many labels; zoom disabled; no focus management | Apple Dynamic Type, pinch zoom, focus order | UX-08 … UX-11 |

**Outdated patterns to retire:** the duplicate value-proposition login after the intro, hand-set font sizes, raw checkboxes as settings switches, confirmations for undo, and permanent dual footer buttons.

---

## 6. UX optimisation opportunities (Phase 6 questions)

| Question | Answer, with evidence |
|---|---|
| **Can multiple screens be consolidated?** | Yes. (1) Intro welcome + Login → one panel (O-02). (2) Profile confirmation → optional inline card on Home (O-03). (3) Map overlay + Plan → a map header on the Plan (N-04). (4) Three invite-code layouts → one Trip info sheet (C-06, N-03). (5) Welcome and Requested screens → reuse the Home card styling (O-04). |
| **Can frequent actions move closer to the user?** | Yes: stop quick actions (time nudge, move, add expense), Running late on today's card every day, Approve on the Plan banner, Invite card after creation, and a bottom-reachable Add on Expenses. |
| **Can forms be simplified?** | Add stop: one field that searches places as you type, with a smart time. Expense: autofocus the amount and default the category to the last one used. New trip: inline calendar. New checklist: create the list with an empty input row, not a placeholder item. |
| **Can inputs be remembered?** | Yes: the last category (like currency already is, `lastUsedCurrency`), the last split mode per trip, the last delay picked in Running late, and the onboarding "who" answer used for suggestions. |
| **Can contextual actions replace generic menus?** | The ⋯ trip menu mixes trip info, import, video and invite. Move invite and cover to Trip info, import to the Plan's empty state and day Add, and video to the Map. |
| **Can navigation be simplified?** | Tabs replace history; Back → Plan → Home; keep tab state; make the trip title tappable. |
| **Can common tasks happen without leaving the screen?** | Re-timing (Shift the day), nudging, moving and logging an expense from a stop; approving requests from the Plan; picking places from a day card. |
| **Can information be presented more intelligently?** | Compact the live card (P-05). Replace "D1 · 6" pills with "Mon 6". Merge the three nav badges into one "needs you" signal per tab, with Vault's ticket count shown only in To-do. Collapse the Photos filters into one row plus a filter sheet. |

### G-01. Worldwide readiness (affects every screen)

Orbit is planned for travellers worldwide, but several defaults assume India. Currency handling is already international (per-currency balances; UPI only for ₹), which is good.

| Item | Where | Suggestion |
|---|---|---|
| `toLocaleDateString("en-IN")` on Home | `HubScreen.tsx:390` | use the device locale (`undefined`) |
| Empty-state suggestion "Goa · Fri to Mon" | `HubScreen.tsx:295-299` | suggest from the device region, or show a neutral "Weekend away" |
| Expense default "Fuel & FASTag" | `ExpensesTab.tsx:535`, `types.ts:198` | default to the last used or "Food"; rename to "Fuel & tolls" |
| Vault "Tickets & Darshan", "Aadhaar" | `theme.ts:98, 112` | "Tickets & passes"; "Passport, licence & IDs" |
| Starters "Darshan slot", "Temple Dress Code" | `PrepView.tsx:27-32` | "Timed entry", "Dress code" |
| UPI ID on the first profile | `LoginFlow.tsx:252-276` | ask in Settle up when the trip uses ₹ |
| Cutoff copy "darshan slot and ferry" | `ScheduleView.tsx:444` | "timed entries, gates and last boats" |
| Intro "Settle up by UPI" via timezone sniffing | `IntroJourney.tsx:73, 470` | fine as is; base it on locale or region rather than only the Kolkata timezone |

---

## 7. Performance and accessibility

### 7.1 Performance

| ID | Finding | Evidence | Effect |
|---|---|---|---|
| PF-01 | The `TripData` context value is a new object on every render (`TripScreen.tsx:96`), and there is no `React.memo` anywhere (0 uses) | [Code] | every repo update re-renders the whole open tab |
| PF-02 | `ScheduleView` calls `useNow()` (30 s), which re-renders every day card and stop every 30 s; `useStopIndex` rebuilds a Map on every render (`parts.tsx:281`) | [Code] | wasted work on long plans; scroll jank possible on low-end Android [Device] |
| PF-03 | Initial JS for `/` is **531 KB gzip / 1,762 KB raw**; one app chunk (455 KB raw) holds every screen including video, import and the cutoff guard | [Runtime build] | slower cold start on low-end phones (local files in the APK, so parse time matters more than download) |
| PF-04 | The photo grid isn't virtualised; each thumb creates an object URL | [Code] | memory grows with large albums |
| PF-05 | The 280 ms single-tap delay on photos (I-02) | [Code] | perceived latency |
| ✓ | MapLibre, pdf.js, Mediabunny, exifr and fflate load on demand; offline-first IndexedDB; road routes cached on stops; reduced-motion CSS | [Code] | |

**Recommendations:** memoise the context value per collection; wrap day cards (`DayCard`) and stop rows in `memo`; tick the clock only in the components that show time; `next/dynamic` for VideoSheet, ImportFlow, DocViewer and the Map; window the photo grid with plain `IntersectionObserver` (no dependency).

### 7.2 Accessibility

| ID | Finding | Evidence | WCAG |
|---|---|---|---|
| A-01 | Pinch-zoom disabled: `maximumScale: 1, userScalable: false` (`layout.tsx:21-22`) | [Code] | 1.4.4 Resize text |
| A-02 | Sheets: focus stays on the trigger when a sheet opens; **26 of 40** Tab presses left the dialog; focus goes to `<body>` on close; the dialog has no `aria-labelledby` or `aria-label` | [Runtime] | 2.4.3, 4.1.2 |
| A-03 | Targets under 44 px: date chip 28 px tall, share steppers 32 px, checkboxes 16–20 px, Settings "Edit" 23 × 16 px, undo payment ≈ 22 px, category chips 30 px, booking title rows 20 px, filter pills 36 px; 19 of 25 controls in the Add-expense sheet are under 44 px | [Runtime] | 2.5.8 (24 px minimum) and platform 44/48 px guidance |
| A-04 | Contrast: control borders 1.29:1, unticked stop ring 2.14:1, placeholder 2.60:1, slate-400 2.56:1, dark "Running late?" 2.75:1 | [Runtime calc] | 1.4.3, 1.4.11 |
| A-05 | The Plan has one heading; day cards are `section aria-label` without headings | [Runtime] | 1.3.1, 2.4.6 |
| A-06 | `Segmented` uses `role="tablist"/"tab"` with no tab panels; filters would be better as a radiogroup | [Code] | 4.1.2 |
| A-07 | Error toasts vanish after 2.6 s | [Code] | 2.2.1 |
| A-08 | Large system font sizes in the Android WebView aren't tested; `t-*` styles are rem-based (good) | [Device] | 1.4.4 |
| ✓ | Wide use of `aria-label`, `aria-pressed`, `aria-expanded`, sr-only spoken text for chips, a 48 px tick target, a focus-visible ring in the intro, reduced motion, `lang="en"`, all images have `alt` (0 missing) | [Runtime] | |

---

## 8. What to keep (do not redesign)

- The **brand**: navy and gold, the Orbit mark and icon, the line-art empty states, Plus Jakarta Sans.
- **Home shortcuts**: Navigate from the hero, Approve or Decline inline, the date chip to edit dates.
- **Empty states** that offer real next actions (Pick places / Import / Add a Day 1 stop; To-do starters; the Vault empty state).
- **Offline design**: the map sketch fallback, the "Offline" header marker, the Vault readiness card, Boost.
- **Import with review**, **Pick your places** with "Plan the days for me", the **cutoff guard** logic, the **split ledger** with minimal transfers and UPI QR.
- **Progressive disclosure** in the Stop and New trip sheets.
- The **trip-scoped 5-tab structure** (Plan, To-do, Photos, Expenses, Vault); Polls stay removed.

---

## 9. Score: 62 / 100

| Area | Score | Evidence |
|---|---:|---|
| **Visual design** | **14 / 20** | + A distinctive navy/gold brand, a premium intro, consistent cards and empty-state art, good dark-mode coverage on the main tabs ([Runtime] `screens/10-dark-mode.png`). − Legacy teal, emerald and slate (V-01, O-04), an oversized live card (P-05), clipped chips (P-06), uniformly heavy weights (V-02), four gutters (V-03). |
| **Usability** | **13 / 20** | + Clear copy, strong empty states, helpful offline fallbacks, smart features (import review, place picker, cutoff guard). − Running late hidden and read-only (P-04), reordering only by time (P-01), a 10:00 default (P-02), India-specific defaults for a global app (G-01), Photos filter overload (I-07), placeholder-as-value (I-04). |
| **Navigation** | **10 / 15** | + A clear trip tab bar, one-tap tab switches, Home → Navigate and Home → trip in 1 tap, a consistent trip header. − Tab history stacking (N-01, 8 back presses), lost tab state (N-02), trip actions behind ⋯ (N-03), the map as a separate layer (N-04), cover editing only from Home (N-06). |
| **Interaction efficiency** | **12 / 20** | + Approve from Home (1 tap), tick a stop (1 tap), checklist inline edit + undo, booking starters, remembered currency. − Add stop 8 taps (J4), swap two stops 12 (J6a), re-time after a delay 19 (J11), onboarding 7 with unsaved answers (O-01), 11 confirm modals (I-01), no gestures (I-03). |
| **Consistency** | **5 / 10** | + A shared trip header, MenuRow, EmptyArt and a type scale exist. − 228 `text-xs` + 22 hand-set pixel sizes, about 40 primary-button recipes, 13 radii, two badge and two button systems (C-01, C-02), 11 Title Case labels, two live-dot colours. |
| **Accessibility** | **5 / 10** | + Labels, sr-only text, reduced motion, most nav and header targets ≥ 44 px, all images have alt. − Zoom disabled (A-01), no sheet focus management (A-02), many sub-44 px targets (A-03), five contrast failures (A-04), no day headings (A-05). |
| **Performance** | **3 / 5** | + Lazy heavy libraries, offline-first, skeletons, the static export builds cleanly. − 531 KB gzip initial JS in one app chunk (PF-03), an unmemoised context, no memo, 30 s full-plan re-render (PF-01/02), a 280 ms photo-tap delay (PF-05). |
| **Total** | **62 / 100** | |

**Expected after release-plan steps 1–4:** about 78–82, mainly from navigation (+3), interaction efficiency (+5), accessibility (+3), consistency (+2) and usability (+3). This is an estimate to check by re-auditing.

### Re-score after steps 1–6 and the later items (8 Dec 2026): 84 / 100

Scored on the branch `ux/step1-quick-fixes` with the same harness and measures as the audit. The Android-only parts (Back button, share target, gestures on a real screen) are not yet checked on a phone, so those areas keep a point in hand.

| Area | Was | Now | Evidence |
|---|---:|---:|---|
| **Visual design** | 14 | **17 / 20** | + No teal, violet or terracotta classes or hex literals left; live is gold everywhere (UX-20); compact live card with one Navigate (UX-16); heavy weights only for hero, headline and money (UX-22); one trip badge on every screen (UX-23). − Four page gutters remain (V-03); the welcome survey is unchanged by decision. |
| **Usability** | 13 | **17 / 20** | + Running late shifts the day with suggestions and Undo (UX-03); reorder by time slots (UX-07); a smart default time (UX-04); neutral worldwide defaults (UX-12); Photos filters in one row (UX-18); checklists start empty (UX-33); places share a trip's days evenly. − km and maps on imported plans still later; Photos' first row is 141 px down when the "needs a day" banner shows. |
| **Navigation** | 10 | **14 / 15** | + Back to Home in 1 press, was 8 (UX-01); tab scroll kept (UX-02); the trip name opens Trip info (UX-14); a map strip beside the plan (UX-17); one primary action on Home with Join in the header (UX-32). − Android Back still to confirm on a phone. |
| **Interaction efficiency** | 12 | **17 / 20** | + J4 Running late = 2 taps, J6a +15 min = 2, J11 reorder = 3, J10 expense = 3 + typing; Undo replaces the delete confirms (UX-05); long-press quick actions, swipe in the photo viewer; share a PDF from another app straight into Import (UX-29). − Onboarding still 7 steps (O-01, kept by decision). |
| **Consistency** | 5 | **8 / 10** | + One component kit (UX-21); no hand-set text sizes (UX-22); a style guard with an empty allow-list in `npm test` (UX-24); sentence case (UX-34). − Some one-off card recipes remain outside the kit. |
| **Accessibility** | 5 | **8 / 10** | + Zoom allowed (UX-08); sheets trap and return focus, title names the dialog, background inert (UX-09); 0 controls under 44 px on the measured screens (UX-10); contrast tokens pass (UX-11); day headings and a radio-group Segmented (UX-27). − Not yet tried with TalkBack or large system fonts (A-08). |
| **Performance** | 3 | **3 / 5** | + Initial JS 546 → 439 KB gzip with the heavy sheets split out (UX-26); memoised trip context and day cards (UX-25); photo tap 64–81 ms, was 280 ms+; thumbs load near the viewport. − 439 KB gzip is still a lot for a cold start on low-end phones. |
| **Total** | **62** | **84 / 100** | |

---

## 10. Decisions (8 Dec 2026)

| Question | Decision |
|---|---|
| Scope of the next release | All four groups: quick fixes, Plan screen upgrades, trips with several places, look and accessibility cleanup ([release plan](ORBIT_REDESIGN_ROADMAP.md)) |
| Running late | One tap shifts the rest of today (with undo); AI suggests what to drop or move when a closing time will be missed (UX-03) |
| Reorder semantics | Stops swap time slots; the day keeps its times (UX-07) |
| Welcome journey survey | Stays as it is for this release (UX-13 reduced to the profile and UPI changes) |
| Several-place trips | In the next release (UX-35) |
| India-first content | Defaults become neutral (UX-12); the demo trips may stay regional |
