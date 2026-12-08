# Orbit: User Journeys and Minimum-Tap Audit

Commit `dda8d83`. Tags: **[Code]** read in source · **[Runtime]** seen in the running app · **[Device]** needs a real Android phone. The method is in the [screen inventory](ORBIT_SCREEN_INVENTORY.md).

## How taps are counted

- **Tap** = one deliberate touch on an Orbit control. **(sys)** marks a touch in a system UI (Google account picker, Android file or time picker, share sheet). It is counted, but its exact number is **[Device]**.
- **Field** = a text field the person types into. It is counted separately because typing is unavoidable work.
- Waiting (animations, AI reading) is noted, not counted.
- The **minimum** is the shortest path when defaults are accepted. The **typical** path is what a person usually does (sets real dates, pins a place on the map, and so on). Comparisons use the typical path unless stated.
- Proposed counts are estimates for the proposed design; they need to be re-counted after the change ships.

---

## Summary table

| # | Workflow | Current steps | Proposed steps | Improvement | Basis |
|---|---|---:|---:|---|---|
| J1 | First launch → Home (new user, no invite) | 7 taps (1 sys) | 3 taps (1 sys) | −57 %; two unsaved survey screens removed or made optional | [Runtime] + [Device] for Google |
| J2 | Create a trip with real dates, then invite the group | 9 taps (1 sys) + 1 field | 6 taps (1 sys) + 1 field | −33 %; invite moved out of ⋯ | [Runtime] |
| J3a | Pick places for a trip named after a place (first time) | n + 2 | n + 2 | same taps; available again later | [Code] |
| J3b | Add sights for a second city, or after the plan has stops | not available; ≈8 taps per stop by hand | n + 3 | the picker reopens per day or destination | [Code] |
| J4 | Add a stop with a real time and a map pin | 8 taps (3 sys) + 1 field | 3–4 taps + 1 field | −50 to −63 %; time and pin come from one step | [Runtime] + [Device] for time picker |
| J5 | Push one stop 30 minutes later | 6 taps (3 sys) | 2 taps | −67 %; quick actions on the stop | [Code] |
| J6a | Swap the order of two stops in a day | 12 taps (6 sys) | 2 (long-press + drop) | −83 %; drag to reorder | [Code] |
| J6b | Move one stop to another day | 3–4 taps | 2 taps | −33 to −50 % | [Runtime] |
| J6c | Move three stops to another day | 9–12 taps | 5 taps | −44 to −58 %; multi-select in reorder mode | [Code] |
| J7 | See members, invite code and settings from inside a trip | 2 taps | 1 tap | −50 %; header opens a trip info sheet | [Runtime] |
| J8a | Rename a trip | 4 taps + 1 field | 2 taps + 1 field | −50 % | [Runtime] |
| J8b | Approve a join request while inside the trip | 3 taps | 1 tap | −67 %; in-trip banner like Home | [Code] |
| J8c | Change the trip cover from inside the trip | not available (Home only) | 2 taps | new entry point | [Code] |
| J9a | Back to Home after visiting all five tabs | up to 8 back presses | 2 | −75 %; tabs replace history | [Runtime] |
| J9b | Switch tab and come back to the same scroll position | position lost | position kept | tabs keep their state | [Runtime] |
| J10 | Log an expense while on the Plan tab | 5 taps + 2 fields | 3–4 taps + 2 fields | −20 to −40 %; autofocus and remembered category | [Runtime] |
| J11 | Running late: re-time the rest of today (3 stops left) | 19 taps (9 sys) | 3 taps | −84 %; one "Shift the rest of today" action | [Runtime] |
| J12 | Import a travel agent's PDF (plan already has stops) | 5 taps (1 sys) | 5 taps (1 sys) | already efficient; optional share-to-Orbit [Device] | [Code] |

---

## J1. First launch → Home

**Entry:** first app open, signed out, not from an invite link (`LoginFlow.tsx:57`).

| Step | Screen | Action | Taps |
|---|---|---|---:|
| 1 | Intro opening (≈5 s; a tap skips it) | wait | 0 |
| 2 | Taj Mahal panel | **Get started** | 1 |
| 3 | "Who do you usually travel with?" | pick one (auto-advances after 420 ms) | 1 |
| 4 | "What's the hardest part of a group trip?" | optional picks, then **Continue** | 1 |
| 5 | "Made for trips with …" | **Continue** | 1 |
| 6 | Login ("The whole trip, in one place") | **Continue with Google** | 1 |
| 7 | Google account picker | choose account | 1 (sys) |
| 8 | Confirm your trip profile ("Step 2 of 2") | **Continue to Orbit** (name prefilled) | 1 |
| | | **Total** | **7** |

**Findings**

- **Repeated data entry / unnecessary screens.** The answers from steps 3–4 live only in component state (`IntroJourney.tsx:116-117`) and are dropped on sign-in, so two screens ask questions whose answers are thrown away. [Code]
- **Duplicate entry points.** The intro already offers "I have an invite code" and "I already have an account". Step 6 then shows a second value proposition and a second invite-code button ([Runtime] `screens/01-onboarding-intro-to-login.png`).
- **Jarring theme switch.** The intro is navy; the login (step 6) is light warm-white. [Runtime]
- **"Step 2 of 2"** appears without a visible step 1 (`LoginFlow.tsx:220`). [Runtime]
- **UPI ID** is asked during onboarding, even though Orbit is meant for travellers worldwide and UPI only matters when settling in ₹ (`LoginFlow.tsx:252-276`). [Runtime]

> **Decided 8 Dec 2026:** the welcome journey and its questions stay as they are for this release; only the profile changes (no UPI, no step counter) go ahead (UX-13). The analysis below is kept for a later release.

**Proposed flow (3 taps).** Keep the opening and the welcome panel. Put **Continue with Google** and **I have an invite code** on the welcome panel itself, so the login screen is no longer a separate stop. Either drop the two survey panels or keep them after sign-in as an optional "Tell us about your group" card that actually saves its answers (and then tailors the empty-state suggestions). Skip "Confirm your trip profile" when Google supplies a name; show a dismissible "Shown to your group as Asha. Change?" line on Home, and ask for UPI only in Settle up. *Safety and clarity kept:* the Terms line stays next to the sign-in button.

## J2. Create a trip and invite the group

**Entry:** Home → **New trip** (`HubScreen.tsx:501`).

| Step | Action | Taps | Fields |
|---|---|---:|---:|
| 1 | **New trip** | 1 | |
| 2 | Type a name (place photo found after 700 ms, online) | | 1 |
| 3 | Tap **Dates** → first day → last day → **Confirm dates** (+ month arrows if needed) | 4 | |
| 4 | **Create trip** → Plan (Pick your places opens if the name is a known place) | 1 | |
| 5 | ⋯ → **Share invite** → choose an app | 3 (1 sys) | |
| | **Total** | **9** | **1** |

**Findings**

- **Hidden action.** The only hint about inviting is a toast that lasts 2.6 s: "Invite people from ⋯ → Share invite." (`NewOrbitSheet.tsx:233`). [Code]
- **Smart default, but blind.** Dates default to 7–10 days from today (`NewOrbitSheet.tsx:78-79`), which is reasonable, but the default is not visible as a suggestion until the field is read. [Runtime]
- **Nested picker.** The calendar opens as a second sheet over the New trip sheet, which adds the open and confirm taps. [Runtime]
- **Single destination.** The trip name is the only place Orbit looks up (`NewOrbitSheet.tsx:97-146`), so a multi-city trip cannot get a place photo or place suggestions per city. [Code]

**Proposed flow (6 taps).** Show the calendar inline in the New trip sheet (first tap = start, second = end, no Confirm). After creation, show a one-time **Invite your group** card at the top of the Plan, with Share and Copy code (1 tap + sys). *Not reduced:* the "Create trip" confirmation stays, because it commits the trip.

## J3. Add destinations (places to see)

**J3a: trip named after a place, first time (online).** The picker opens by itself after creation, or from the empty Plan's **Pick places in X**: tick n places → **Add n places** → **Plan the days for me** or **I'll do it myself** (only when the trip has more than one day). That is **n + 2** taps. [Code] `PlacePicker.tsx`, `ScheduleView.tsx:107-121`

**J3b: later, or for a second city.** The place lookup only runs while the plan is empty (`useTripPlace(trip.name, online && empty)`, `ScheduleView.tsx:48`). Once any stop exists, **Pick places is no longer offered**, and every extra sight costs a full J4 (≈8 taps). [Code]

**Proposed.** Make the picker a permanent entry in each day card's **Add** action ("Add a stop" / "Pick places near here"), centred on that day's stay or last pinned stop, and allow more than one destination per trip. That is **n + 3** (Add → Pick places → ticks → Add). *Kept:* the "Plan the days for me / I'll do it myself" choice, which is a clear, safe way to say who arranges the days.

## J4. Add a stop (activity) to a day

**Entry:** day card **Add** (`ScheduleView.tsx:185-193`), which pre-selects that day.

| Step | Action | Taps | Fields |
|---|---|---:|---:|
| 1 | **Add** on the day card | 1 | |
| 2 | Type the stop name | | 1 |
| 3 | Time field → Android time picker (hour, minute, OK) | 4 (3 sys) | |
| 4 | **Find** (searches the name) → choose a result | 2 | |
| 5 | **Add to the day** | 1 | |
| | **Total (typical)** | **8** | **1** |
| | Minimum (accept 10:00, no pin) | 2 | 1 |

**Findings**

- **No smart default for time.** Every new stop starts at 10:00 (`ScheduleView.tsx:506`). [Runtime] On Day 3, which has stops at 8:30 AM and 8:30 PM, the new stop still said 10:00 AM (`screens/05-…png`).
- **Typing twice in spirit.** The name is typed, then a separate **Find** search runs on the same text; places are not suggested while typing (`ScheduleView.tsx:534-549`). [Code]
- **Progressive disclosure works well.** Notes, tags, drive time and tickets sit behind "More details" (`ScheduleView.tsx:698-759`). [Runtime]

**Proposed (3–4 taps).** Default the time to the previous stop's time plus its drive time (or 1 h), with "−15 / +15 min" chips beside the field. Show place suggestions under the name field as the person types (debounced Photon search, `searchPlaces`), and let picking one fill both the name and the pin. Enter submits.

## J5. Edit a stop

**Current:** tap the stop name → edit → **Save stop** = **2 taps** + edits. Changing only the time = 1 + 1 + 3 (sys) + 1 = **6**. Ticking a stop done = **1 tap** (48 px target, good). [Runtime]

**Proposed.** Long-press (or a small ⋯) on a stop opens quick actions: **+15 min**, **+30 min**, **Move to…**, **Add expense here**, **Delete** (with undo). Pushing a stop 30 minutes later = **2 taps**. The full Stop sheet stays for everything else.

## J6. Rearrange the itinerary

Order is always derived from each stop's `time` (`sortStops`, `ScheduleView.tsx:556`). There is no drag handle and no reorder mode. [Code]

| Task | Current path | Current | Proposed path | Proposed |
|---|---|---:|---|---:|
| Swap two stops in a day | edit stop A's time (6) + edit stop B's time (6) | 12 | long-press → drag → drop (Orbit offers to re-time the day, or keeps the times) | 2 |
| Move a stop to another day | tap stop → Day chip (scroll the chip row if needed) → **Save stop** | 3–4 | long-press → **Move to Day N** | 2 |
| Move three stops to another day | 3 × above | 9–12 | **Reorder** → tick 3 → **Move to** → day | 5 |

*Safety kept:* when reordering would re-time stops that have a "Closes at" cutoff, show the cutoff check from the Running-late logic before saving.

## J7. View trip details

- **Open a trip from Home:** 1 tap on the hero's "Open today's plan" / "See full plan", or on a row. [Runtime] Good.
- **Navigate to the next stop:** 1 tap on Home's hero **Navigate**, without opening the trip. [Runtime] Excellent shortcut.
- **Members, invite code, settings:** ⋯ → **Trip settings** = 2 taps inside the trip. [Runtime]

**Proposed.** Tapping the trip name in the header opens a **Trip info** sheet (cover, dates, members, invite, settings links): 1 tap.

## J8. Manage trip information

| Task | Current | Taps | Proposed | Taps |
|---|---|---:|---|---:|
| Rename | ⋯ → Trip settings → **Edit** (23 × 16 px target) → type → Save | 4 + field | Trip name → Trip info → edit inline → Done | 2 + field |
| Change dates (owner) | date chip under the name → first → last → **Confirm dates** | 4 | same (already contextual) | 4 |
| Change cover / badge | **Home only**: ⋯ or pencil → choose → **Save badge**; not reachable inside the trip | 3 | also from Trip info | 2–3 |
| Share invite | ⋯ → **Share invite** → app | 3 (1 sys) | Trip info → Share | 2 (1 sys) |
| Approve a join request | Home: banner **Approve** = 1. In trip: ⋯ (red dot) → Trip settings → **Approve** = 3 | 1 / 3 | banner at the top of the Plan, as on Home | 1 |
| Require admin approval | ⋯ → Trip settings → checkbox | 3 | Trip info → switch | 2 |

## J9. Navigate between major sections

| Task | Current | Proposed |
|---|---|---|
| Tab → tab | 1 tap [Runtime] | 1 tap |
| Back to Home after visiting all tabs | **8 browser-back presses** in the test (each tab tap pushes a hash) [Runtime]; Android back uses the same history (`native.ts:173-182`) [Device] | Tabs **replace** history; Back from any tab → Plan → Home (≤ 2) |
| Return to a tab | scroll and state reset (Expenses scrollTop 761 → 0) [Runtime] | keep each tab mounted, or save its scroll per trip in `ui-state` |
| Trip A → trip B | Back + tap = 2 | 2 (fine) |
| Plan ↔ map | **Map** opens a full-screen overlay (1), Back (1) | collapsible map strip on top of Plan (1 to expand); the full map stays for the video and stats |

## J10. Log an expense during the trip

From the Plan tab: **Expenses** (1) → **Add** (1) → tap the amount (1; not autofocused) → type the amount → type a description → pick a category (1; the default is "Fuel & FASTag", `ExpensesTab.tsx:535`) → **Save expense** (1) = **5 taps + 2 fields**. Day defaults to today and the split defaults to everyone equally (good). [Runtime]

**Proposed (3–4 taps):** autofocus the amount; default the category to the last one used (like currency already is, `lastUsedCurrency`) or guess it from the description; add **Add expense here** to the stop quick actions with day and stop prefilled.

## J11. Running late

**Current.** On a live day, **Running late?** sits on the gold "Next / Happening now" card. On other days it appears only if a stop has a "Closes at" time (`ScheduleView.tsx:198`, `278`). Tap it (1) → choose a delay (the "Now +X" option is preselected) → read the verdict. **The sheet cannot apply the delay**, even though its text says it "Shifts the rest of the day" (`ScheduleView.tsx:444`). To actually move 3 later stops, each must be re-timed (3 × 6 taps): **19 taps**. [Runtime]

On an upcoming trip, or on a day without closing times, the button doesn't show at all. That explains "I can't see Running late". [Code]

**Proposed (3 taps).** Show **Running late?** on today's card on every live day. End the sheet with **Shift the rest of today by 45 min** (1 tap), then an undo toast. Keep the per-stop cutoff checks above the button, so the person sees what will be missed before applying (clarity and safety kept).

## J12. Import a plan

⋯ → **Import a plan** → **Upload a file** → choose (sys) → AI or offline reading → review (untick, fix times, map pins) → **Import** = **5 taps**; 4 from the empty Plan's button. The review step is an important safety check and must stay. [Code] A useful optional addition is Android share-target support, so a PDF can be shared from WhatsApp straight into a trip [Device].

---

## Principles applied

| Principle | Where it shows up above |
|---|---|
| Minimum navigation depth | J7, J8 (Trip info sheet), J9 (tab history) |
| One-tap access to frequent actions | J5, J6, J10, J11 (stop quick actions, Shift-the-day) |
| Inline editing | J2 (inline calendar), J8 (name), checklist items (already inline) |
| Contextual actions | J3b (pick places per day), J10 (expense from a stop) |
| Smart defaults | J4 (time after previous stop), J10 (last category) |
| Progressive disclosure | kept: Stop sheet "More details", New trip "icon and colour (optional)" |
| Fewer modals | J2 (no nested calendar), deletes with undo instead of a confirm modal (see backlog UX-05) |
| No unnecessary confirmations | "Undo this payment?" confirms an undo; ticking or unticking a booking already has no confirm (good) |
| Not at the cost of safety | the import review, the cutoff check before re-timing, deleting a whole trip and leaving a trip all keep their confirmations |
