# Orbit: UX Backlog (developer-ready)

Commit `dda8d83`. Finding IDs (N-, P-, O-, I-, V-, A-, PF-, G-, C-, D-) refer to the [audit](ORBIT_UX_AUDIT.md) and the [inventory](ORBIT_SCREEN_INVENTORY.md). Steps are in the [release plan](ORBIT_REDESIGN_ROADMAP.md). Decisions of 8 Dec 2026 are applied to UX-03, UX-07, UX-13 and the new UX-35.

**Priority:** P0 do first (high impact, or an accessibility blocker) · P1 next · P2 after the foundation · P3 nice to have.
**Effort:** XS < ½ day · S ≈ 1 day · M 2–4 days · L 1–2 weeks.
**Rules for every ticket:** no new dependencies; keep the navy/gold brand; keep existing behaviour unless the ticket says otherwise; add or extend unit tests where logic changes (Vitest is set up).

## Index

| ID | Title | P | Effort | Step |
|---|---|---|---|---|
| UX-01 | Tabs replace history; Back goes Plan → Home | P0 | S | 1 |
| UX-02 | Keep each tab's scroll and state | P0 | S–M | 1 |
| UX-03 | Running late: always on today's card, and "Shift the rest of today" | P0 | M | 4 |
| UX-04 | Add stop: smart default time + place suggestions while typing | P0 | M | 4 |
| UX-05 | Undo instead of confirm for reversible deletes | P1 | M | 4 |
| UX-06 | Stop quick actions | P1 | M | 4 |
| UX-07 | Reorder mode with drag | P1 | L | 4 |
| UX-08 | Allow zoom | P0 | XS | 1 |
| UX-09 | Accessible sheets (focus, name, drag-to-dismiss) | P0 | M | 3 |
| UX-10 | Touch targets ≥ 44 px | P0 | S–M | 6 |
| UX-11 | Contrast tokens | P0 | S | 1 |
| UX-12 | Worldwide-neutral defaults and copy | P0 | S | 1 |
| UX-13 | Lighter first profile (survey stays) | P1 | S | 1 |
| UX-14 | Trip info sheet from the header title | P1 | M | 5 |
| UX-15 | "Invite your group" card after creating a trip | P1 | S | 1 |
| UX-16 | Compact live card; chip truncation; one Navigate style | P1 | S | 4 |
| UX-17 | Collapsible map header on the Plan | P2 | L | E (built) |
| UX-18 | Photos: one filter row, instant open, swipe | P2 | M | E (built) |
| UX-19 | Faster expense form | P1 | S | 6 |
| UX-20 | Semantic colour tokens; retire legacy palettes | P1 | M | 3 |
| UX-21 | Component kit (Button, IconButton, Chip, TextField, Switch, Checkbox, Stepper) | P1 | M | 3 |
| UX-22 | Extend the type scale and migrate hand-set sizes | P2 | L | 6 |
| UX-23 | One TripBadge; login screens on tokens | P1 | S | 3 |
| UX-24 | Style guard in CI | P2 | S | 6 |
| UX-25 | Render performance on the trip screen | P1 | M | 6 |
| UX-26 | Code-split heavy sheets | P2 | S | E (built) |
| UX-27 | Plan headings, Segmented semantics, persistent errors | P1 | S | 6 |
| UX-28 | Pick places from a day card at any time | P2 | M | 5 |
| UX-29 | Android share target for imports | P3 | M | E (built) |
| UX-30 | One "needs you" badge per tab | P2 | S | E (built) |
| UX-31 | Readable day pills | P2 | XS | 1 |
| UX-32 | Home footer: one primary action | P2 | S | E (built) |
| UX-33 | New checklist without a placeholder item | P2 | S | E (built) |
| UX-34 | Sentence case sweep and README sync | P3 | XS | 1 |
| UX-35 | Trips with several places | P1 | L | 5 |

---

### UX-01 · Tabs replace history; Back goes Plan → Home
**P0 · S · N-01 · [Runtime] + [Device]**
- **Problem:** Each bottom-tab tap calls `navigate()` with a push (`TripScreen.tsx:136`). In testing it took **8** back presses to get from Expenses to Home. The Android back handler walks the same history (`lib/native.ts:173-182`).
- **Proposed solution:** Pass `{ replace: true }` for tab taps. In `installBackButton`: if the route is a trip on a non-Plan tab → `navigate(Plan, { replace: true })`; if on Plan → `history.back()` when there is history, otherwise `navigate(hub, { replace: true })` (rather than leaving the app when a trip was opened from an invite link).
- **Expected outcome:** Back behaves like Android bottom navigation: tab → Plan → Home → exit.
- **Affected components:** `components/trip/TripScreen.tsx`, `lib/native.ts`, `lib/router.ts` (tests in `lib/router.test.ts`).
- **Acceptance criteria:**
  - [ ] From any tab after visiting all five, Home is reached in ≤ 2 Back presses (browser and Android).
  - [ ] Opening `#trip-<id>-expenses` from a link, then Back, goes to Plan, then Home.
  - [ ] Old `#trip-<id>-polls` links still open To-do.
  - [ ] Open sheets still close first on Android Back.

### UX-02 · Keep each tab's scroll and state
**P0 · S–M · N-02 · [Runtime]**
- **Problem:** Tab content remounts (`key={tab}`, `TripScreen.tsx:118`). Expenses scrollTop went 761 → 0 after visiting Plan and coming back. The Plan's "scroll to today" re-runs on every return.
- **Proposed solution:** Save `scrollTop` per `tripId+tab` in `lib/ui-state.ts` when leaving a tab (from `TabBody`'s ref), and restore it on mount. Move the Plan's `landed` flag into `ui-state`, so it scrolls to today once per trip per session. (Alternative: keep visited tabs mounted with `hidden` + `inert`; more memory, simpler.)
- **Expected outcome:** Switching tabs never loses the person's place.
- **Affected components:** `TripScreen.tsx`, `trip/parts.tsx` (`TabBody`), `ScheduleView.tsx` (`landed`), `lib/ui-state.ts`.
- **Acceptance criteria:**
  - [ ] Scroll Expenses down, open Plan, return: the same item is at the top (±8 px).
  - [ ] Plan scrolls to today only the first time the trip opens in a session.
  - [ ] Filters already in `ui-state` (photo day, expense view, vault scope) keep working.

### UX-03 · Running late: always on today's card, "Shift the rest of today", and AI suggestions
**P0 · M–L · P-04 · [Runtime] · prototype first · decided 8 Dec: shift + AI suggests**
- **Problem:** "Running late?" appears only on today's next-stop card or on days with a "Closes at" stop (`ScheduleView.tsx:198`, `278`). The sheet computes ETAs but can't apply them, although it says it "Shifts the rest of the day" (`ScheduleView.tsx:444`). Re-timing 3 stops costs 19 taps.
- **Proposed solution:**
  1. On a live trip, show **Running late?** on today's day card whenever a not-done stop remains (not only on the hero).
  2. In `CutoffSheet`, keep the per-stop checks and add a primary button **"Shift the rest of today by {delay}"**. It moves the time of every not-done stop at or after now by the delay, in one `repo().updateTrip` call.
  3. Show a toast: "Moved 3 stops by 45 min · Undo" (Undo restores the previous times).
  4. Add an activity item ("Asha shifted Day 3 by 45 min") to Notifications.
  5. Copy: title "Running late?" (sentence case); body "Moves the rest of today by the delay and checks closing times."
  6. On non-live days keep the read-only what-if (no Apply).
  7. **AI suggestions** when a closing time will be missed or the day ends late. A new callable Cloud Function `lateAdvice` (same region, `GEMINI_API_KEY` secret and per-user rate limits as `importItinerary`) receives today's remaining stops (time, place, closes-at, done), the delay, the night stay and tomorrow's first stops. It returns up to 3 structured suggestions, each one of: `skip` a stop, `move` a stop to another day, `shorten` a stop by N minutes. Each suggestion shows its reason ("Kapila Theertham closes at 6 PM; you'd arrive at 6:40") and its own **Apply** button; nothing applies automatically.
  8. **Offline or AI unavailable:** rule-based suggestions from `delayOutcome` (skip the first stop that would be missed; move it to tomorrow if tomorrow has room), labelled "Suggested by Orbit".
- **Expected outcome:** J11 drops from 19 to 3 taps, and the feature becomes visible.
- **Affected components:** `ScheduleView.tsx` (`CutoffSheet`, day card), `lib/cutoff.ts` (pure `shiftStops(stops, fromMin, delay)` and `ruleSuggestions(...)` + tests), `lib/ops.ts`, `lib/activity.ts`, `ui/Toast.tsx`, `functions/src/` (new `lateAdvice` function + tests, like `inviteOps.test.ts`), `lib/import/ai.ts` pattern for the client call.
- **Acceptance criteria:**
  - [ ] On a live day with remaining stops, Running late is visible on today's card without scrolling past the hero.
  - [ ] Apply shifts only not-done stops at or after now; done stops and other days are unchanged (unit-tested).
  - [ ] Stops whose new ETA misses "Closes at" are listed as missed **before** Apply.
  - [ ] Undo within 5 s restores every original time exactly.
  - [ ] Other members see the new times and a Notifications entry.
  - [ ] When a closing time will be missed, 1–3 suggestions appear within about 5 s online; each has its own Apply and Undo.
  - [ ] With no network, rule-based suggestions appear immediately and are labelled as Orbit's.
  - [ ] The function rejects signed-out callers and respects the per-user limit (unit-tested).

### UX-04 · Add stop: smart default time + place suggestions while typing
**P0 · M · P-02, P-03 · [Runtime]**
- **Problem:** New stops always default to 10:00 (`ScheduleView.tsx:506`); on Day 3 (stops at 8:30 AM and 8:30 PM) the new stop still showed 10:00 AM. The place pin needs a second search (**Find**) after typing the name (`ScheduleView.tsx:534-549`). Typical path: 8 taps.
- **Proposed solution:**
  - **Time default:** the last stop of the day + the leg duration (or 60 min), rounded up to 15 min; with no stops, 09:00; on today, the next quarter hour after now if later. Add **−15** / **+15** chips beside the time field.
  - **Suggestions:** while the name has ≥ 3 characters, coords are unset and the device is online, run a debounced (400 ms, abortable) `searchPlaces(name, nearestKnownCoords(...))` and show up to 5 results under the field. Tapping one sets `coords` and keeps the typed name (or uses the result's label if the field was empty). Keep **Find** as the manual and offline path.
  - Enter submits the form.
- **Expected outcome:** J4 drops from 8 to 3–4 taps.
- **Affected components:** `ScheduleView.tsx` (`StopSheet`), `lib/geo.ts` (`searchPlaces`, unchanged API), a new pure `suggestTime(stops, day, now)` in `lib/dates.ts` + tests.
- **Acceptance criteria:**
  - [ ] Adding to a day whose last stop is 18:00 with a 30-min leg defaults to 18:30.
  - [ ] Suggestions appear within about 1 s on a normal connection; at most 1 request per 400 ms of typing; in-flight requests are aborted.
  - [ ] Offline: no suggestion requests; the existing coordinates hint still shows.
  - [ ] Keyboard: arrow keys and Enter pick a suggestion; screen readers announce the result count.

### UX-05 · Undo instead of confirm for reversible deletes
**P1 · M · I-01, C-05 · [Code]**
- **Problem:** There are 11 confirm modals. Checklist delete already uses undo (`PrepView.tsx:299`). "Undo this payment?" asks for confirmation of an undo (`ExpensesTab.tsx:429`).
- **Proposed solution:** Add a helper in `lib/ops.ts`: `removeWithUndo(trip, collection, record, { blobs })`, which removes the record and shows "Removed · Undo" for 5 s; blobs are deleted only after the toast expires. Use it for stop, booking, expense, the person's own photo, a doc, and a recorded payment. **Keep** confirms for deleting a trip, leaving a trip, removing a member and deleting the account.
- **Expected outcome:** One modal fewer per delete, with the same safety.
- **Affected components:** `lib/ops.ts`, `ScheduleView.tsx`, `PrepView.tsx`, `ExpensesTab.tsx`, `PhotosTab.tsx`, `DocSheet.tsx`, `DocViewer.tsx`, `ui/Toast.tsx`.
- **Acceptance criteria:**
  - [ ] Each listed delete happens immediately, with an Undo toast for ≥ 5 s.
  - [ ] Undo restores the record, its links (stop ↔ doc, expense ↔ stop) and its file.
  - [ ] Trip delete, leave, member removal and account deletion still ask for confirmation.

### UX-06 · Stop quick actions
**P1 · M · P-09 · [Code] · prototype first**
- **Problem:** Every change to a stop opens the full sheet; pushing a stop 30 minutes later costs 6 taps.
- **Proposed solution:** Add a visible ⋯ button (44 px) on each stop row, with long-press as a shortcut (Pointer Events, 450 ms, cancelled by movement). It opens an action sheet: **+15 min**, **+30 min**, **Move to…** (day list), **Add expense here** (opens `ExpenseSheet` with the stop preselected), **Navigate**, **Edit**, **Delete** (UX-05 undo).
- **Expected outcome:** J5 drops from 6 to 2; J6b from 3–4 to 2; logging an expense from a stop takes 1 tap to reach the form.
- **Affected components:** `ScheduleView.tsx`, `ExpensesTab.tsx` (export a prefilled entry point), `lib/ops.ts`.
- **Acceptance criteria:**
  - [ ] Each action is reachable by the ⋯ button (screen reader and keyboard), not only by long-press.
  - [ ] +15/+30 respects the day boundary (no wrap past 23:45; shows a message instead).
  - [ ] Move to Day N keeps the time and its linked tickets (same as the current day-chip move).

### UX-07 · Reorder mode with drag
**P1 · L · P-01, L-01 · [Code] · prototype first · decided 8 Dec: stops swap time slots**
- **Problem:** Order comes from `time`; swapping two stops costs 12 taps.
- **Proposed solution:** **Reorder** in the day card's actions turns on handles. Drag (Pointer Events + `setPointerCapture`) within a day or onto another day card. On drop, the day **keeps its time slots** and the stops move between them (decided 8 Dec 2026; no re-time prompt). Run the cutoff check (`lib/cutoff.ts`) before saving and show misses. Provide ↑/↓ buttons as the keyboard and screen-reader alternative. Allow multi-select + **Move to** in reorder mode.
- **Expected outcome:** J6a drops from 12 to 2; J6c from 9–12 to 5.
- **Affected components:** `ScheduleView.tsx`, a new `lib/arrange.ts` function `reorder(stops, from, to, mode)` + tests, `lib/ops.ts`.
- **Acceptance criteria:**
  - [ ] Dragging stop 3 above stop 1 leaves the day's set of times unchanged and the stops in the new order.
  - [ ] Dropping a stop on another day gives it the time slot where it was dropped; the stops below it on that day move down one slot, and the day gains one slot at the end (the moved stop's old time + the last leg).
  - [ ] Normal scrolling never starts a drag outside reorder mode.
  - [ ] ↑/↓ buttons produce the same result as dragging.
  - [ ] Cutoff misses are shown before the change is saved.

### UX-08 · Allow zoom
**P0 · XS · A-01 · [Code] + [Device]**
- **Problem:** `maximumScale: 1, userScalable: false` (`app/layout.tsx:21-22`) blocks pinch-zoom (WCAG 1.4.4).
- **Proposed solution:** Remove both keys. Inputs are already 16 px, so iOS won't zoom on focus. On Android, check that the Capacitor WebView follows the system font size [Device].
- **Affected components:** `app/layout.tsx`, `scripts/build-preview.mjs` (same meta).
- **Acceptance criteria:**
  - [ ] The viewport meta has no `maximum-scale` or `user-scalable=no`.
  - [ ] At 200 % zoom or the largest system font, no text is clipped on Home, Plan, Expenses and the Stop sheet [Device].

### UX-09 · Accessible sheets
**P0 · M · A-02 · [Runtime]**
- **Problem:** When a sheet opens, focus stays on the trigger; 26 of 40 Tab presses left the dialog; focus goes to `<body>` on close; dialogs have no accessible name; the drag handle is decorative.
- **Proposed solution:** In `Sheet` and `CenterModal`: generate a title id and set `aria-labelledby`; on open, focus the first focusable element (or the title, with `tabIndex=-1`); trap Tab; set `inert` on the app content behind the overlay root; restore focus to the previously focused element on close; support dragging the handle or header down by more than 80 px (or a fast flick) to close.
- **Affected components:** `components/ui/Sheet.tsx`, `components/ui/Confirm.tsx`.
- **Acceptance criteria:**
  - [ ] Playwright: 40 Tab presses in an open sheet never leave it.
  - [ ] After closing, `document.activeElement` is the control that opened it.
  - [ ] Screen readers announce the sheet title on open.
  - [ ] Drag-down closes the sheet; the Escape and Android Back behaviour are unchanged.

### UX-10 · Touch targets ≥ 44 px
**P0 · S–M · A-03 · [Runtime]**
- **Problem:** Measured under 44 px: the trip date chip (28 px tall), expense share steppers (32 × 32), split checkboxes (16 px in 24 px rows), category chips (30 px), undo payment (≈ 22 px), Settings "Edit" (23 × 16), Approve/Decline (≈ 28 px), booking title buttons (20 px tall), filter pills (36 px), lightbox prev/next (36 px), the `text-xs` "Remove stop" link (≈ 32 px).
- **Proposed solution:** Use `min-h-11` or the existing hit-area pattern (`before:absolute before:-inset-2.5`) on each; make whole rows clickable where a row holds one action (booking title, split member).
- **Affected components:** `trip/parts.tsx` (`DateChip`, `FilterPill`), `ExpensesTab.tsx`, `PrepView.tsx`, `SettingsDrawer.tsx`, `PhotosTab.tsx`, `ScheduleView.tsx`.
- **Acceptance criteria:**
  - [ ] The audit's touch-target script reports 0 interactive elements under 44 × 44 px (hit area) on Plan, To-do, Expenses, the Add-expense sheet and Trip settings, except inline links in running text.

### UX-11 · Contrast tokens
**P0 · S · A-04 · [Runtime calc]**
- **Problem:** Control borders are 1.29:1, the unticked stop ring 2.14:1, placeholders 2.60:1, slate-400 helper text 2.56:1, and the dark-mode "Running late?" 2.75:1.
- **Proposed solution:** Add `--color-border-control` (`#8f8a7e` light / `#5b6b8c` dark) and `--color-text-placeholder` (`#646b78` / `#8b97ad`). Use them in `inputCls`, `selectCls`, the unticked stop ring (`ScheduleView.tsx:249`) and checkboxes. In dark mode, use `gold-800` (`#e9c46a`) for text on gold-50 cards. Replace `slate-400` helper text with `muted`.
- **Affected components:** `app/globals.css`, `components/ui/form.ts`, `ScheduleView.tsx`, `LoginFlow.tsx`.
- **Acceptance criteria:**
  - [ ] Every pair in the design-system contrast table meets 4.5:1 (text) or 3:1 (controls), recomputed with the same formula.

### UX-12 · Worldwide-neutral defaults and copy
**P0 · S · G-01 · [Code] / [Runtime]**
- **Problem:** India-specific defaults in a worldwide app: `en-IN` dates on Home; a Goa suggestion; the expense category defaults to "Fuel & FASTag"; "Tickets & Darshan", "Aadhaar", "Darshan slot", "Temple Dress Code"; "darshan slot and ferry" in the cutoff copy.
- **Proposed solution:** Use the device locale for dates (`toLocaleDateString(undefined, …)`). Suggest a neutral "Weekend away" (or derive one from the device region). Rename "Fuel & FASTag" → "Fuel & tolls" (migrate old values in `lib/migrate.ts`), "Tickets & Darshan" → "Tickets & passes", the Aadhaar description → "Passport, licence & IDs". Change the starters to "Timed entry" and "Dress code", and the cutoff copy to "timed entries, gates and last boats". Make the expense default category the last one used, else "Food".
- **Affected components:** `HubScreen.tsx`, `ExpensesTab.tsx`, `lib/types.ts`, `lib/theme.ts`, `lib/migrate.ts` (+ test), `PrepView.tsx`, `ScheduleView.tsx`.
- **Acceptance criteria:**
  - [ ] With an `en-US` device locale, Home shows "Tuesday, December 8".
  - [ ] Existing expenses saved as "Fuel & FASTag" show under the renamed category after migration (unit test).
  - [ ] A grep of default UI copy finds no "Darshan", "Aadhaar", "FASTag" or "Goa" (the demo seed may keep regional content).

### UX-13 · Lighter first profile (the welcome journey stays)
**P1 · S · O-03 · [Runtime] · decided 8 Dec: keep the welcome journey and its survey as they are**
- **Problem:** The first profile shows "Step 2 of 2" with no step 1, asks every new user worldwide for a UPI ID, and its "Back" button silently signs out (`LoginFlow.tsx:210-276`).
- **Proposed solution:** Remove the step counter. Remove the UPI field from the first profile; ask for it in Settle up when the trip has ₹ balances and the person has none (it stays editable in Profile). Rename "Back" to "Use another account". Leave `IntroJourney` and the login screen unchanged.
- **Affected components:** `login/LoginFlow.tsx` (`ProfileStep`), `trip/ExpensesTab.tsx` (Settle up prompt), `screens/ProfileSheet.tsx` (unchanged).
- **Acceptance criteria:**
  - [ ] First sign-in shows only the display name (prefilled) and Continue.
  - [ ] Settle up in a ₹ trip asks once for a UPI ID if the person has none, with "Not now".
  - [ ] The welcome journey and the login screen look and behave exactly as before.

### UX-14 · Trip info sheet from the header title
**P1 · M · N-03, N-06, C-06 · [Runtime]**
- **Problem:** Members, invite, cover and settings sit behind ⋯ → Trip settings; rename takes 4 taps through a 23 × 16 px "Edit"; the cover can't be changed inside the trip.
- **Proposed solution:** Make the trip name in `TripHeader` a button that opens **Trip info**: cover (owner: change, opens `OrbitEditorSheet`), name (owner: inline edit), dates (owner), places (owner: add, remove, reorder; UX-35), members with pending requests (Approve/Decline), invite (Share / Copy code), the "Require approval" switch, and "More settings" (the current `SettingsDrawer` content). The ⋯ menu keeps Import, Trip video and Settings.
- **Affected components:** `trip/parts.tsx` (`TripHeader`), `trip/SettingsDrawer.tsx`, `screens/NewOrbitSheet.tsx`.
- **Acceptance criteria:**
  - [ ] Rename = 2 taps + typing; change cover from inside the trip = 2–3 taps.
  - [ ] The invite code has one layout across Home card menu, Trip info and settings.
  - [ ] The trip name button has an accessible name ("Trip info for South India Circuit").

### UX-15 · "Invite your group" card after creating a trip
**P1 · S · I-05 · [Code]**
- **Problem:** The only hint about inviting is a 2.6 s toast ("Invite people from ⋯ → Share invite", `NewOrbitSheet.tsx:233`).
- **Proposed solution:** On the Plan, the owner of a trip with no other joined members sees a dismissible card: "Invite your group" with **Share invite** and **Copy code**. The dismissal is remembered per trip.
- **Affected components:** `ScheduleView.tsx` or `ItineraryTab.tsx`, `trip/actions.ts`, `lib/storage.ts`.
- **Acceptance criteria:**
  - [ ] The card shows right after creation and disappears once someone joins or it is dismissed.
  - [ ] Share opens the native share sheet with the existing `inviteMessage`.

### UX-16 · Compact live card; chip truncation; one Navigate style
**P1 · S · P-05, P-06, P-10 · [Runtime]**
- **Problem:** The "Happening now" card is about 400 px tall (4 chips, a ticket chip, Navigate, Running late). Ticket chips are clipped mid-word with no ellipsis (`ScheduleView.tsx:225`). Navigate is gold on Home and navy on the Plan.
- **Proposed solution:** In the live card show the title, time or countdown, a one-line note, up to 2 chips + "+N", a **Ticket** button when one is linked, then **Navigate** (gold accent, same as Home) and **Running late?**. Put chip text in `<span className="truncate min-w-0">` inside the flex button.
- **Affected components:** `ScheduleView.tsx`, `trip/parts.tsx` (`Chips`).
- **Acceptance criteria:**
  - [ ] At 390 × 844, the stop after the live card is at least partly visible without scrolling (demo Day 3).
  - [ ] Long ticket names end with "…".
  - [ ] Navigate uses the same style on Home and on the Plan.

### UX-17 · Collapsible map header on the Plan
**P2 · L · N-04 · [Runtime] · prototype first**
- **Problem:** The map is a separate full-screen overlay; the plan and the map can't be seen together.
- **Proposed solution:** A 160 px map strip at the top of the Plan (lazy-loaded MapLibre, offline sketch fallback) that follows the day card in view (`IntersectionObserver`) and expands to the current full map. Stats, the trip video entry and credits stay in the expanded view.
- **Affected components:** `ItineraryTab.tsx`, `RouteMap.tsx`, `ScheduleView.tsx`.
- **Acceptance criteria:**
  - [ ] Scrolling to Day 4 focuses the strip on Day 4 within 300 ms.
  - [ ] The strip collapses with one tap and remembers that per trip.
  - [ ] No map code loads until the Plan has rendered (no regression to first paint).

### UX-18 · Photos: one filter row, instant open, swipe
**P2 · M · I-07, I-02, I-03, PF-04 · [Runtime] layout / [Code]**
- **Problem:** Three filter rows (≈ 200 px) before the first photo; a 280 ms delay on every tap (`PhotosTab.tsx:123`); no swipe in the lightbox; 36 px prev/next buttons.
- **Proposed solution:** One row: day pills + a **Filter** button (who added, most liked) + **Select**. Open on a single tap instantly; like with a heart button on the tile and in the lightbox (keep double-tap like only inside the lightbox). Swipe left/right in the lightbox (Pointer Events); 44 px prev/next. Render thumbs only near the viewport (`IntersectionObserver`).
- **Affected components:** `PhotosTab.tsx`.
- **Acceptance criteria:**
  - [ ] The first photo row starts within 120 px of the header bottom.
  - [ ] A tap opens the lightbox in < 100 ms (no timer).
  - [ ] A horizontal swipe changes the photo; a vertical swipe down closes it.

### UX-19 · Faster expense form
**P1 · S · I-04, A-03 · [Runtime]**
- **Problem:** The amount isn't focused; the category defaults to "Fuel & FASTag"; the placeholder "1200" looks like a value (2.6:1); share steppers are 32 px.
- **Proposed solution:** Autofocus the amount on a new expense. Default the category to the last used (pattern: `lastUsedCurrency`). Use the placeholder "Amount" with the placeholder token. Use the `Stepper` from UX-21 (44 px).
- **Affected components:** `ExpensesTab.tsx` (`ExpenseSheet`).
- **Acceptance criteria:**
  - [ ] On open, the keyboard shows the decimal pad for the amount [Device].
  - [ ] After saving a Food expense, the next new expense defaults to Food.
  - [ ] J10 measures ≤ 4 taps from the Plan.

### UX-20 · Semantic colour tokens; retire legacy palettes
**P1 · M · V-01, C-09 · [Code]**
- **Problem:** 133 `slate-*`, 81 `emerald-*`, 76 `rose-*` in components, 21 `teal-*` in `lib/`; the teal "Sage" theme; an emerald live dot in trip headers vs gold on Home; a teal desktop backdrop; `terracotta-*` and `violetacc-*` names hold navy and gold.
- **Proposed solution:** Add the semantic tokens from ORBIT_DESIGN_SYSTEM.md §B1. Map status colours to `--color-success`, `--color-danger` and `--color-live`. Replace the teal `TRIP_THEME.orbit` with navy "Orbit". Change the live dot to gold. Then delete the legacy aliases.
- **Affected components:** `app/globals.css`, `lib/theme.ts`, `trip/parts.tsx`, `AppShell.tsx`, `capacitor.config.ts` (background), every screen using raw palettes.
- **Acceptance criteria:**
  - [ ] No `teal-`, `violetacc-` or `terracotta-` classes remain; `emerald-` and `rose-` only appear via the semantic tokens.
  - [ ] Live is gold everywhere.
  - [ ] Before/after screenshots of all main screens show no unintended colour changes.

### UX-21 · Component kit
**P1 · M · C-02, C-07 · [Code]**
- **Problem:** About 40 primary-button recipes, two button systems, raw checkboxes as switches, 4 chip shapes, 4 disabled opacities.
- **Proposed solution:** Add `Button`, `IconButton`, `Chip`, `TextField`, `Select`, `Switch`, `Checkbox` and `Stepper` to `components/ui` per ORBIT_DESIGN_SYSTEM.md §B4. Migrate `form.ts` and `login/parts.tsx` recipes into them first, then screen by screen.
- **Affected components:** `components/ui/*`, `components/ui/form.ts`, `components/login/parts.tsx`, then all screens.
- **Acceptance criteria:**
  - [ ] Settings "Require admin approval" and "Smaller photo uploads" use `Switch` (`role="switch"`, 44 px).
  - [ ] There is one disabled style (opacity 0.45).
  - [ ] Every new or edited screen uses the kit; `bg-orbit-600` button recipes decrease each sprint (tracked by UX-24).

### UX-22 · Extend the type scale and migrate hand-set sizes
**P2 · L (incremental) · typography (design system §A2) · [Code]**
- **Problem:** `text-xs` ×228, `text-sm` ×39, 22 arbitrary pixel sizes; no title tokens; extra-bold by default.
- **Proposed solution:** Add `t-hero` and `t-headline`; adjust `t-body` to 15 px and `t-caption` to weight 500. Migrate per screen, in this order: ExpensesTab, ImportFlow, PhotosTab, DocViewer, ScheduleView, LoginFlow.
- **Acceptance criteria:**
  - [ ] A migrated screen has 0 `text-xs|text-sm|text-[` occurrences.
  - [ ] Weights follow the role table (800 only for hero, headline and money).

### UX-23 · One TripBadge; login screens on tokens
**P1 · S · C-01, O-04 · [Code] / [Runtime]**
- **Problem:** `login/parts.tsx TripBadge` draws a teal pin and ignores the trip's badge; LoginFlow, AccountSheet and DocViewer use 117 of the 133 `slate-*` classes.
- **Proposed solution:** Use `TripBadgeTile` in the Welcome, Requested and Join screens; move these screens to the tokens and the kit.
- **Acceptance criteria:**
  - [ ] The same trip shows the same badge on Home, Requested and Join.
  - [ ] No `slate-` in `components/login/` or `DocViewer.tsx`.

### UX-24 · Style guard in CI
**P2 · S · prevents regressions · [Code]**
- **Proposed solution:** A Node script (`scripts/check-styles.mjs`, no new dependency) that fails CI on new occurrences of `text-xs`, `text-sm`, `text-\[`, `slate-`, `teal-`, `emerald-`, `rose-` and hex colours in `className` within `components/`, with an allow-list file for the remaining migration debt. Add it to `ci.yml` after typecheck.
- **Acceptance criteria:**
  - [ ] CI fails when a PR adds a banned class outside the allow-list.
  - [ ] The allow-list count only goes down.

### UX-25 · Render performance on the trip screen
**P1 · M · PF-01, PF-02, PF-05 · [Code]**
- **Problem:** The `TripData` value is rebuilt every render (`TripScreen.tsx:96`); there are no `memo` components; `ScheduleView` re-renders the whole plan every 30 s (`useNow()`); `useStopIndex` rebuilds a Map every render.
- **Proposed solution:** `useMemo` the context value; split it into stable slices if needed. Extract `DayCard` and `StopRow` and wrap them in `memo` with stable callbacks. Move the clock into small components (countdown chip, Today badge) and pass `nowMin` only to today's card. `useMemo` in `useStopIndex`.
- **Acceptance criteria:**
  - [ ] React Profiler: ticking one stop re-renders one day card, not all of them.
  - [ ] The 30 s clock tick re-renders only today's card.

### UX-26 · Code-split heavy sheets
**P2 · S · PF-03 · [Runtime build]**
- **Problem:** The `/` route loads 531 KB gzip (1,762 KB raw) of JS; one 455 KB app chunk includes the video, import and cutoff UIs.
- **Proposed solution:** `next/dynamic` (no SSR) for `VideoSheet`, `ImportFlow`, `DocViewer`, `RouteMap`/`RouteView`, `PlacePicker` and `DateRangeSheet`.
- **Acceptance criteria:**
  - [ ] Initial JS for `/` drops by ≥ 60 KB gzip (measured the same way as in the audit).
  - [ ] Opening each split sheet shows its skeleton within 100 ms.

### UX-27 · Plan headings, Segmented semantics, persistent errors
**P1 · S · A-05, A-06, A-07 · [Runtime] / [Code]**
- **Proposed solution:** Give each day card an `h2` ("Day 3 · Tue, Dec 8 · Tirumala Darshan → Srirangam"). Make `Segmented` a `radiogroup` for filters, or a real `tablist` with `aria-controls` panels for views. Error toasts stay until dismissed and carry a Close button; non-error toasts keep 2.6 s.
- **Acceptance criteria:**
  - [ ] Screen-reader heading navigation lists every day on the Plan.
  - [ ] axe-core (run ad hoc in Playwright, not added as a dependency) reports no `aria-required-children` or `tabpanel` issues on the tabs.

### UX-28 · Pick places from a day card at any time
**P2 · M · P-08, J3b · [Code]**
- **Problem:** Pick places is offered only while the plan is empty, and only around the trip name (`ScheduleView.tsx:48`).
- **Proposed solution:** Day card **Add** opens a small menu: **Add a stop** · **Pick places nearby** (centred on the day's stay or last pinned stop, falling back to the trip name) · **Import a plan**. Already-added places are shown as added.
- **Acceptance criteria:**
  - [ ] On a trip with stops, picking 3 places for Day 2 takes ≤ 6 taps.
  - [ ] Offline, the option explains it needs a connection.

### UX-29 · Android share target for imports
**P3 · M · J12 · [Device]**
- **Proposed solution:** Register an intent filter for `application/pdf`, `image/*` and `text/plain` in `AndroidManifest.xml`; handle the incoming intent in `MainActivity.java` and hand the file to the web layer; on receipt, ask "Import into which trip?" and open `ImportFlow` with the file. Confirm this works without adding a Capacitor plugin before committing to it.
- **Acceptance criteria:**
  - [ ] Sharing a PDF from WhatsApp opens Orbit at the trip picker, then the import review.

### UX-30 · One "needs you" badge per tab
**P2 · S · I-08 · [Runtime]**
- **Problem:** To-do, Photos and Vault show gold count badges at the same time; Vault counts bookings without a ticket, which To-do already covers.
- **Proposed solution:** Keep the To-do count (bookings to make). Photos shows a dot only when someone else's photos need a day. Vault shows nothing; its "needs a ticket" card stays inside the tab.
- **Acceptance criteria:**
  - [ ] On the demo trip, at most one numeric badge shows in the bottom nav.

### UX-31 · Readable day pills
**P2 · XS · P-07 · [Runtime]**
- **Proposed solution:** Pills read "Today", "Mon 6", "Tue 7" (weekday + date); `aria-label` "Day 1, Monday 6 December, planned".
- **Affected components:** `ScheduleView.tsx:135`, `PhotosTab.tsx` day pills.
- **Acceptance criteria:**
  - [ ] No pill shows a bare "D1".

### UX-32 · Home footer: one primary action
**P2 · S · N-05 · [Runtime]**
- **Proposed solution:** Replace the two-button footer with a single full-width **New trip** (or a 56 px FAB). Move **Join with code** to a secondary button in the Home header area, or into the New trip sheet ("Have an invite code?").
- **Acceptance criteria:**
  - [ ] The footer takes ≤ 72 px including the safe area; Join stays reachable in ≤ 2 taps.

### UX-33 · New checklist without a placeholder item
**P2 · S · I-06 · [Code]**
- **Proposed solution:** "Add list" creates the group with an empty, focused "+ Add item" row instead of the item "First item — tap to edit text" (`PrepView.tsx:121`). Make the To-do header **Add** a small menu: Booking / Checklist.
- **Acceptance criteria:**
  - [ ] Creating a list adds 0 items until the person types one.

### UX-34 · Sentence case sweep and README sync
**P3 · XS · V-05, D-01 · [Code]**
- **Proposed solution:** Change "Request Access", "Join Orbit", "Paste Link", "Running Late?", "Who Owes Whom", "Group Expenses", "Trip Admin", "Daily Avg", "Per Person", "Review Extracted Plan" and "Import to Itinerary" to sentence case; prefer "trip" over "Orbit" for the object. Update README §Plan to describe the day pills (no swipe or arrows) until UX-17/UX-07 change them.
- **Acceptance criteria:**
  - [ ] A grep for the listed strings returns nothing.

### UX-35 · Trips with several places
**P1 · L · P-08, L-07 · [Code] · prototype first · decided 8 Dec: in the next release**
- **Problem:** A trip has one place, its name. The place photo, "Pick your places" and the Wikipedia lookup all use `trip.name` (`NewOrbitSheet.tsx:97-146`, `ScheduleView.tsx:48`), so a trip such as Srisailam → Mahanandi → Tirupati can't get sights or photos per city.
- **Proposed solution:**
  - **Data:** add optional `destinations?: Destination[]` to `Trip` (`lib/types.ts`), where `Destination = { id, name, coords?, photo?: { blobKey, credit }, fromDay, toDay }`. `lib/migrate.ts` gives an existing trip one destination from its name when a place photo was found; trips without one stay as they are. `name` stays the trip title. No Firestore rules change is needed (trip fields aren't restricted).
  - **New trip:** under the trip name, a "Places" field adds places as chips, each looked up with `fetchPlacePhoto` and shown with its photo. Days are split evenly across the places in order and can be adjusted (e.g. Srisailam Day 1–2, Mahanandi Day 3, Tirupati Day 4–5).
  - **Pick your places:** runs per destination, centred on its coordinates, and offers to place the picks within that destination's days ("Plan the days for me" works within the range).
  - **Plan:** day cards show their destination ("Day 3 · Mahanandi"); the day card Add menu offers "Pick places near Mahanandi" (UX-28).
  - **Home cover:** the first destination's photo (unchanged look); the hero shows "3 places" under the dates.
  - **Editing:** places are added, removed and re-ordered in Trip info (UX-14); removing a place keeps its stops.
- **Expected outcome:** A several-city trip gets photos and sights for each city in n + 3 taps per city, instead of adding every sight by hand (≈ 8 taps each).
- **Affected components:** `lib/types.ts`, `lib/migrate.ts` (+ test), `screens/NewOrbitSheet.tsx`, `trip/PlacePicker.tsx`, `lib/placePhoto.ts`, `lib/usePlacePhotos.ts`, `trip/ScheduleView.tsx`, `screens/HubScreen.tsx`, `ui/TripCover.tsx`, `lib/repo/firebase.ts` and `lib/repo/local.ts` (pass the field through), the Trip info sheet (UX-14).
- **Acceptance criteria:**
  - [ ] Creating "South India" with Srisailam, Mahanandi and Tirupati over 5 days shows three photo chips and a day split of 2 / 1 / 2 that can be changed.
  - [ ] Pick places for Mahanandi lists sights near Mahanandi and adds them only to its days.
  - [ ] Existing trips open unchanged; a trip opened in an older build still shows its name, dates and plan.
  - [ ] Offline, places can be added by name; photos and sights load later when online.

