# Orbit: Release Plan for the UX Fixes

Commit `dda8d83`. Items link to the [backlog](ORBIT_UX_BACKLOG.md) (UX-nn) and the [audit](ORBIT_UX_AUDIT.md). Effort is for one developer who knows the codebase: **XS** < ½ day · **S** ≈ 1 day · **M** 2–4 days · **L** 1–2 weeks.

## Decisions (8 Dec 2026)

| Question | Decision |
|---|---|
| What goes into the next release | **All four groups:** A quick fixes, B Plan screen upgrades, C trips with several places, D look and accessibility cleanup |
| Running late | **Shift and AI suggests:** one tap moves the rest of today (with undo); when a closing time will be missed, AI suggests what to drop or move |
| Drag to reorder | **Stops swap time slots:** the day keeps its times; the stops move between them |
| Welcome journey survey | **Keep as it is** for this release (UX-13 is reduced to the profile and UPI changes) |

## Status

| Step | Status (8 Dec 2026) |
|---|---|
| 1. Quick fixes | **Built** on branch `ux/step1-quick-fixes`. Measured in the browser harness: tab taps add no history entries (Home → trip → 6 tab taps = 1 entry; Back to Home = 1 press, was 8); Expenses scroll kept across a tab round trip (761 → 761, was 761 → 0); en-GB phone's first expense defaults to GBP; typecheck, 176 tests and the static build pass. Android Back and pinch-zoom still to check on a phone [Device]. |
| 2. Prototypes | **Approved** (Design canvas with the five flows). |
| 3. D foundation | **Built** on the same branch. **UX-20:** semantic tokens (`success`, `danger`, `live`, `navy`, `paper-*`, `primary-hover`) with dark values; no `teal-`, `violetacc-` or `terracotta-` classes and no hex literals in class names remain; `emerald-`/`rose-` only in the identity palettes in `lib/theme.ts` (member, badge and category colours people pick); the "Sage" theme is navy "Orbit"; live is gold everywhere; navy desktop backdrop; Capacitor background = `warmbg`. **UX-21:** `Button`/`buttonCls`, `IconButton`, `FilterChip`, `StatusChip`, `TextField`/`TextArea`/`Select`, `Switch`/`SwitchRow`, `Checkbox`, `Stepper`; `form.ts` and the login recipes come from the kit; Settings and upload toggles are switches; every raw checkbox is `Checkbox`; one disabled style (45 %); fields are 16 px on desktop too. **UX-09:** in the harness, 45 Tab presses never left any of 5 sheets; focus returns to the opener (including when a field autofocuses); titles name the dialog; the screen behind is `inert`; a confirm over a sheet makes the sheet inert and Escape closes only the confirm; dragging the title 175 px closes, 40 px snaps back. **UX-23:** Welcome, Requested and Join show the trip's own badge (`TripBadgeTile`, with an icon fallback when a photo can't load); no `slate-` in `components/login/` or `DocViewer.tsx`. Before/after screenshots of 40 screens (light and dark): changes only where intended. |
| 4. B. Plan screen upgrades | **Built** on the same branch: Running late on today's card with **Shift the rest of today** + Undo, rule-based suggestions offline and Gemini suggestions through the new `lateAdvice` Cloud Function (needs `npm run deploy:functions`); smart time ±15 and place suggestions while typing in Add stop; ⋯ / long-press quick actions (+15, +30, Move to day, Add expense here, Navigate, Delete with Undo); Reorder sheet where stops swap time slots, with the missed-closing-time warning; shorter live card with one gold Navigate. Taps in the harness: J4 Running late → shift = 2, J6a +15 min = 2, J11 reorder = 3 (open, drag, save). |
| 4 (rest). UX-05 | **Built:** deleting an expense, a recorded payment, a booking, a document or a photo happens at once with **Undo** for 5 s; files are removed only after the Undo window (or when the app closes). Undo brings back the record, its links and its file. Deleting or leaving a trip, removing a member and deleting the account still ask first. Running late now tells the group: the others see "Asha moved the rest of Day 3 by 45 min" in notifications and on today's card. |
| 5. C. Several places | **Built** (UX-35, UX-28, UX-14). New trip and **Trip info** share one places editor: places in order with their photos (Wikipedia, when online), day steppers that must add up to the trip, move earlier/later, remove (stops stay), and add by name offline or when the map has no match (its pin is looked up later). The trip name in the header opens **Trip info**: cover, rename (2 taps + typing), dates, places, members with join requests, the one invite layout, the approval switch and More settings. Any day's **Add** sheet offers "Pick places near …" (the day's place, else the last pinned stop, else the trip's name; offline it says it needs a connection); places already on the plan show "In your plan". Existing trips need no migration: a trip without places works as before. |
| 6. D rest | **Built.** **UX-10:** in the harness, 0 controls under 44 × 44 px on Home, Plan, To-do, Expenses (all three views), Add expense (all split modes), Trip settings and Trip info. **UX-19:** amount focused on a new expense, last-used category, 44 px share steppers (J10 = 3 taps + typing from the Plan). **UX-22:** `t-hero` and `t-headline` added, `t-body` 15 px, `t-caption` 500; no `text-xs`, `text-sm`, `text-lg/xl` or pixel sizes left in `components/`; 800 weight only on hero, headline and money. **UX-27:** each day card is an `h2`; `Segmented` is a radio group with arrow keys; error toasts stay until closed. **UX-25:** memoised trip context and stop index; day cards are memoised; ticking a stop re-renders only its day, and the 30 s clock re-renders only today's card (counted in the harness). **UX-24:** `scripts/check-styles.mjs` (`npm run check:styles`) with an allow-list that is now empty; it also runs inside `npm test`, so CI fails on a retired colour or size without a workflow change. The hand-styled navy buttons moved to the kit's `Button`/`buttonCls`. |
| E. Later items | **Built** on the same branch, measured in the browser harness unless noted. **UX-30:** one number on the tab bar (To-do: bookings still to make), a dot on Photos only for someone else's photos without a day, nothing on Vault. **UX-33:** Add › Checklist puts the cursor in the list name; a named list has 0 items and the cursor in its "Add an item" field; an empty list can be discarded. **UX-32:** one **New trip** button, footer 72 px including the safe area; **Join** is a header pill (1 tap). **UX-26:** initial JS 546 → 439 KB gzip (1,811 → 1,431 KB raw) on the current static export, measured like the audit; a split sheet shows its skeleton or content in 65–79 ms. **UX-18:** one row (day pills, **Filter**, Select); a tap opens the photo in 64–81 ms; swipe left/right changes photo, down closes; 44 px prev/next; heart on each tile; thumbs load near the viewport. The first photo row starts 141 px below the header when the "needs a day" banner shows (the 120 px target is met only without it). **UX-17:** a 160 px map strip above the days follows the day in view (Day 5 in 15 ms), opens the full map, folds and stays folded per trip; the map mounts after the Plan has painted. **UX-29:** Orbit takes PDFs, images and text from Android's share sheet (`MainActivity.java` copies the item into the app cache; no new plugin); a "Import into which trip?" sheet opens **Import a plan** with it. In the harness a shared WhatsApp-style text reached the review step (2 days, 4 stops). **Not yet run on a phone.** Also: places added to a trip share its days evenly (3 places over 5 days = 2/1/2) until someone changes the days by hand. Still later: km and maps on imported plans. |

## Guiding rules

1. **Prototype before building B and C.** Running late, add stop, stop quick actions, reorder and several-place trips each get an interactive HTML prototype to approve first.
2. **Foundation before new screens.** The tokens and component kit (D, first part) land before B and C are built, so the new screens use them from day one and don't add to the cleanup.
3. **No new dependencies.** AI for Running late uses the same Gemini Cloud Function setup as the import.
4. **Each step leaves the app shippable.** Step 1 can go to the closed-test track on its own.
5. **Measure.** After each step, re-count the journeys, re-run the touch-target and contrast checks, and re-score.

## Sequence

| Step | What | Items | Effort | Ships? |
|---|---|---|---|---|
| 1 | **A. Quick fixes** | UX-01, UX-02, UX-08, UX-11, UX-12, UX-15, UX-31, UX-34, UX-13 (profile/UPI part) | ≈ 1 week | yes: closed-test update |
| 2 | **Prototypes for B and C** (interactive HTML, navy/gold) | Running late, add stop, stop quick actions, reorder, several-place trip creation and places picker | ≈ 3–4 days | no; for approval |
| 3 | **D foundation:** semantic tokens + component kit + accessible sheets | UX-20, UX-21, UX-09, UX-23 | ≈ 1.5 weeks | yes (mostly invisible) |
| 4 | **B. Plan screen upgrades** | UX-03, UX-04, UX-06, UX-05, UX-16, UX-07 | ≈ 2.5 weeks | yes |
| 5 | **C. Trips with several places** | UX-35, UX-28, UX-14 | ≈ 2.5 weeks | yes |
| 6 | **D rest:** touch targets, type scale, Plan a11y, performance, style guard | UX-10, UX-22, UX-27, UX-25, UX-24, UX-19 | ≈ 2 weeks (can overlap 4–5) | yes |
| Later (built) | **E** | UX-17 map strip, UX-18 Photos, UX-26 code-splitting, UX-30 badges, UX-32 Home footer, UX-33 checklists, UX-29 share target, km/maps on imported plans | – | next release |

**Total:** about 9 weeks of developer time for steps 1–6. Since the release now holds all four groups, the suggested split is: **step 1 as a closed-test update now**, and **steps 3–6 as the next public release**, once the step-2 prototypes are approved.

---

## Step 1: Quick fixes (≈ 1 week)

| Item | Change | Effort |
|---|---|---|
| UX-01 | Tab taps replace history; Back goes tab → Plan → Home | S |
| UX-02 | Each tab keeps its scroll; Plan scrolls to today once per session | S–M |
| UX-08 | Pinch-zoom allowed | XS |
| UX-11 | Readable control borders, placeholders, empty stop circle, dark "Running late?" | S |
| UX-12 | Device date format; "Food" default and "Fuel & tolls"; no Goa, Darshan or Aadhaar in default text | S |
| UX-13 (reduced) | No UPI on the first profile (asked in Settle up for ₹); "Step 2 of 2" removed; "Back" renamed "Use another account". **The welcome journey stays as it is.** | S |
| UX-15 | "Invite your group" card on a new trip's Plan | S |
| UX-31 | Day pills read "Mon 6" | XS |
| UX-34 | Sentence case labels; README matches the app | XS |

**Done when:** Back reaches Home in ≤ 2 presses [Device]; the contrast table passes; no India-only defaults in default UI copy; no UPI field on first sign-in.

## Step 2: Prototypes (≈ 3–4 days)

Interactive HTML pages in Orbit's navy and gold, one per flow, clickable on a phone:

1. **Running late:** today's card → Running late → delay chips → per-stop check → AI suggestions (e.g. "Skip Kapila Theertham, it closes at 6 PM") → **Shift the rest of today** → undo toast.
2. **Add stop:** smart time + place suggestions while typing.
3. **Stop quick actions:** ⋯ / long-press sheet with +15/+30, Move to day, Add expense here, Delete with undo.
4. **Reorder:** Reorder mode, drag between time slots, the cutoff warning before saving.
5. **Several-place trip:** New trip with places added as chips (each with its photo) → days split per place → Pick places per place → Plan day cards labelled by place.

**Done when:** you approve or adjust each flow; the backlog acceptance criteria are updated to match.

## Step 3: D foundation (≈ 1.5 weeks)

| Item | Change | Effort |
|---|---|---|
| UX-20 | Semantic colour tokens; teal "Sage" theme, emerald live dot and teal desktop backdrop replaced; live = gold everywhere | M |
| UX-21 | `Button`, `IconButton`, `Chip`, `TextField`, `Select`, `Switch`, `Checkbox`, `Stepper` | M |
| UX-09 | Sheets: focus in, trap and return; accessible title; drag down to close | M |
| UX-23 | One `TripBadge`; sign-in screens on the tokens | S |

## Step 4: B. Plan screen upgrades (≈ 2.5 weeks)

| Item | Change | Effort |
|---|---|---|
| UX-03 | Running late on today's card every trip day; **Shift the rest of today** with undo; **AI suggestions** when a closing time will be missed (Gemini via a new Cloud Function; rule-based suggestions offline) | M–L |
| UX-04 | Smart default time; place suggestions while typing | M |
| UX-06 | Stop quick actions | M |
| UX-05 | Undo instead of confirm for reversible deletes | M |
| UX-16 | Smaller "Happening now" card; ticket names end with "…"; one Navigate style | S |
| UX-07 | Reorder mode; **stops swap time slots** | L |

**Done when:** J4 ≤ 4 taps, J5 = 2, J6a = 2, J11 = 3 (re-counted on the build).

## Step 5: C. Trips with several places (≈ 2.5 weeks)

| Item | Change | Effort |
|---|---|---|
| UX-35 | A trip holds several places (destinations), each with a photo and a day range; migration gives existing trips one place | L |
| UX-28 | Pick places per place and per day card, any time (not only on an empty plan) | M |
| UX-14 | Trip info sheet from the header title: cover, name, dates, **places**, members, invite, settings | M |

The Firestore rules don't restrict trip fields, so no rules change is needed for the new `destinations` field.

## Step 6: D rest (≈ 2 weeks; can overlap steps 4–5)

| Item | Change | Effort |
|---|---|---|
| UX-10 | Every control ≥ 44 px | S–M |
| UX-19 | Faster expense form (autofocus, last-used category, 44 px steppers) | S |
| UX-22 | Title styles + migrate `text-xs` and pixel sizes, screen by screen | L |
| UX-27 | Day headings on the Plan; `Segmented` semantics; errors stay until dismissed | S |
| UX-25 | Memoised trip data; only changed day cards re-render | M |
| UX-24 | CI style guard so old colours and sizes don't come back | S |

---

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Changing tab history breaks deep links (`#trip-<id>-<tab>`) | keep the hash format; only tab taps switch to `replace`; test invite links and the old `-polls` redirect |
| "Shift the rest of today" edits shared data for the whole group | show who shifted it in Notifications; one-tap undo; show cutoff misses before applying |
| AI suggestions are wrong or slow | suggestions are proposals with an Apply button each, never auto-applied; rule-based fallback offline or when the AI is unavailable; same rate limits as import |
| Drag reorder conflicts with scrolling | drag only in Reorder mode; large handles; ↑/↓ buttons as the alternative |
| Several-place trips break older app versions in the closed test | keep `name` as the trip title; `destinations` is optional; older builds ignore it |
| Token migration causes visual regressions | migrate screen by screen; before/after screenshots with the audit harness |
| Release grows too large | ship step 1 to the closed test first; steps 3–6 as the next release |

## How to verify each step

1. Re-run the tap counts in ORBIT_USER_JOURNEYS.md (the proposed column becomes the measured column).
2. Re-run the touch-target measurement and the contrast table (ORBIT_DESIGN_SYSTEM.md §A1).
3. On a real Android phone: Back behaviour, the time picker, large system font size, Google sign-in, and the share sheet.
4. Re-score with the rubric in ORBIT_UX_AUDIT.md §9.
