# Orbit: Design System, Current State and Proposal

Commit `dda8d83`. Tags: **[Code]** · **[Runtime]** · **[Device]** (see the [inventory](ORBIT_SCREEN_INVENTORY.md)). Counts come from grepping `components/` and `app/` unless noted.

**Brand to keep.** Royal navy (`#14213d` / `#1f3a68`) with gold (`#e9c46a`) used only for "live" and "needs you", the warm off-white ground (`#f7f5f0`), Plus Jakarta Sans, the Orbit mark (gold world, open gold orbit, white moon on navy), navy line-art empty states, and the 12 tested day colours. Nothing below changes that identity; the proposal makes it apply everywhere.

---

## Part A: Current inventory

### A1. Colour tokens (`app/globals.css` `@theme`)

| Group | Tokens | Notes |
|---|---|---|
| Brand navy | `orbit-50 … orbit-900` (`#e8edf6` → `#0b1220`) | 600 = primary fill, 700 = strong text, 50 = tint |
| Accent gold | `gold-50, 100, 200, 400, 500, 800`, `ongold` | 400 = fill, 800 = text on 50 |
| Legacy aliases | `violetacc-500/600/700` = navy; `terracotta-50/100/200` = gold tints, `terracotta-600` = navy, `terracotta-700` = gold-800 | Names no longer describe the colours (C-09) |
| Surfaces | `warmbg`, `card`, `well`, `line`, `hero`, `hero-muted`, `obsidian`, `surface` | |
| Text | `ink`, `muted` | |
| Illustration | `art-halo, art-line, art-fill, art-solid, art-soft, art-grey` | well organised |
| Dark mode | `.dark` overrides surfaces, text and some brand steps | only the steps listed are overridden |

**Colour outside the tokens** [Code]

| Source | Uses | Where |
|---|---:|---|
| `slate-*` | 133 | LoginFlow (61), AccountSheet (37), DocViewer (19), PhotosTab (3) … |
| `emerald-*` | 81 | success states, Welcome check, compression banner, "Adds up", live dot |
| `rose-*` | 76 | danger, Urgent tag, errors |
| `amber-*` | 38 | dark-mode warning variants |
| `teal-*` in `lib/` | 21 | `TRIP_THEME.orbit` is still labelled **"Sage"** with a teal gradient; `CHIP_CLASS.indigo` → teal; the Stay category and the "Tickets & Darshan" band are teal |
| Hex literals in class names | 35 | `#E9C46A` ×15, `#AAB4C8` ×8 (intro), `#134e4a` (teal desktop backdrop in `AppShell.tsx:18`) |
| Non-token hex in config | 3 | Capacitor `backgroundColor: "#F7F4EE"` ≠ `warmbg #f7f5f0`; `theme-color` `#14213D`; preview `#4F46E5` (old indigo) |

**Contrast** (WCAG 2.2 relative-luminance formula applied to the token values; light theme unless stated)

| Pair | Ratio | Result |
|---|---:|---|
| `muted` on `warmbg` | 6.07 | pass |
| white on `orbit-600` (primary button) | 11.27 | pass |
| `ongold` on `gold-400` (Navigate, badges) | 9.56 | pass |
| `gold-800` on `gold-50` | 8.40 | pass |
| hero-muted on hero | 7.66 | pass |
| all 12 day colours with white text | 4.76 – 11.51 | pass |
| **placeholder** `muted/60` on `warmbg` | **2.60** | fail (1.4.3); the "1200" amount placeholder looks like a value |
| **`line` border** on card (input and card edges) | **1.29** | fail (1.4.11 non-text 3:1) |
| **unticked stop ring** `orbit-300` on card | **2.14** | fail (1.4.11); this is the main tick control on the Plan |
| `gold-400` dot or border on white | 1.67 | fail as a sole indicator |
| `slate-400` "Optional" on white | 2.56 | fail |
| `emerald-600` small text on white | 3.77 | fail at 12–13 px |
| Dark: `orbit-600` "Running late?" on the gold-50 card | 2.75 | fail |
| Dark: doc chip `orbit-600` on `orbit-50` | 3.02 | fail at 12 px |

### A2. Typography

Defined scale (`globals.css:164-207`), with the comment "Nothing smaller than 11px … and no hand-set sizes":

| Style | Size / line / weight | Uses |
|---|---|---:|
| `t-display` | 24 / 1.25 / 700 | 3 |
| `t-title` | 16 / 1.375 / 700 | 19 |
| `t-body` | 14 / 1.43 / 500 | 73 |
| `t-label` | 13 / 1.38 / 600 | 112 |
| `t-caption` | 12 / 1.33 / 600 | 122 |
| `t-eyebrow` | 11 / 1.27 / 700 caps | 38 |

**Bypassed** [Code]: `text-xs` ×228, `text-sm` ×39, `text-base` ×26, `text-lg` ×5, `text-xl` ×11, `text-2xl/3xl` ×4, and 22 arbitrary sizes (`text-[10px]` ×2, `[11px]`, `[12.5px]`, `[13px]` ×4, `[14px]`, `[15px]`, `[22px]`, `[24px]` ×3, `[26px]`, `[28px]` ×2, `[30px]`). `text-xs` is concentrated in ExpensesTab (43), ImportFlow (33), PhotosTab (30), DocViewer (19), ScheduleView (18) and LoginFlow (18).

Screen titles have no token, so each screen sets its own: Home "Hi Asha" 26 px, hero trip name 22 px, Login 28 px, empty states `text-xl`, sheets `text-lg`, intro 24–30 px.

**Weights:** `font-extrabold` 188, `font-bold` 173, `font-medium` 113, `font-semibold` 103. Extra-bold is the default emphasis, so hierarchy relies on size alone and many screens look uniformly heavy [Runtime].

**Casing:** sentence case is the norm, but these labels are in Title Case: "Request Access" (×3), "Join Orbit" (×2), "Paste Link", "Running Late?", "Who Owes Whom", "Group Expenses", "Trip Admin", "Daily Avg", "Per Person", "Review Extracted Plan", "Import to Itinerary".

### A3. Spacing, radius, elevation

| Property | Values in use | Notes |
|---|---|---|
| Padding steps | 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10 | 3 (116), 2.5 (81), 4 (78), 3.5 (65): half-steps dominate |
| Screen side margin | Home `px-6` = **24 px**; trip tabs `p-3.5` = **14 px**; headers `px-4` = 16 px; sheets `px-5` = 20 px | four different gutters [Runtime] |
| Gap | 0.5 – 6 (10 values) | |
| Vertical rhythm | `space-y-1 … 6` (9 values) | |
| Radius | `full` 150, `2xl` 135, `xl` 101, `lg` 22, `3xl` 13, `md` 12, plus `[20px]` ×4, `[26px]` ×5, `[28px]`, `[22px]`, `[13px]`, `[11px]`, `[44px]` | about 13 radii |
| Shadow | `xs` 36, `orbit/…` 14, `sm` 13, `md` 10, `2xl` 8, `lg` 6, `xl` 1 | mixed coloured and neutral shadows |
| Control height | `min-h-11` (44) 38, `min-h-12` (48) 31, `min-h-9` (36) 17, `min-h-10` (40) 16, plus `py-*` buttons with no min height | |
| Disabled | `opacity-30/40/50/60` | four disabled looks |

### A4. Components

| Kind | Current implementations | Issues |
|---|---|---|
| **Primary button** | `primaryBtn` (form.ts), `gradientBtn`, `primaryCta` (login/parts), `HeaderButton`, plus about 40 inline `bg-orbit-600` recipes | 3 radii (`xl`, `2xl`, `full`), 6 text sizes, 3 weights, heights from 32 to 56 px |
| Secondary button | `secondaryCta`, inline `bg-card border` and `bg-well` variants | no shared recipe |
| Danger | `dangerBtn` (rose tint, `text-xs`), rose-600 fill in Confirm, `text-rose-600` text links | three looks for "delete" |
| Gold CTA | Navigate on Home (`gold-400`), intro CTAs (`#E9C46A` literal) | Navigate is gold on Home but navy on the Plan |
| Icon button | `IconButton`, `CloseButton`, `BackPill`, map controls | mostly 44 px (good); some 40 and 36 px |
| Chips / pills | `FilterPill` (36 px), `Chips` (rule chips), category chips (30 px), status pills, `DayBadge` | four chip shapes |
| Inputs | `inputCls`, `selectCls`; one-off inputs in JoinOrbitSheet, ProfileStep, StopSheet search, PrepView, Settings | border fails 3:1; `md:text-xs` shrinks inputs to 12 px on desktop |
| Toggles | raw checkboxes (16 and 20 px) in Settings, Upload and Import; segmented radiogroup in Profile | no Switch |
| Cards | `bg-card rounded-2xl border border-line` (most), `rounded-[20px]`, `[26px]`, `3xl`, hero `bg-hero` | radius varies by screen |
| Navigation | trip bottom nav (5 tabs, gold count badges), `TripHeader`, Home footer buttons | no Home bottom bar; badges on three tabs at once [Runtime] |
| Modals | `CenterModal` (confirm only) | |
| Bottom sheets | `Sheet` (32 call sites) | handle is decorative (no drag); no focus management; no `aria-labelledby` [Runtime] |
| Status indicators | live dot (**emerald** in the trip header, **gold** on Home), "Booked" (emerald), "To book" (gold), "Offline ready" (emerald), Urgent (rose), Book early (gold), Optional (grey) | live is two colours; green also means "done" or "saved" |
| Icons | 67 custom stroke glyphs; `strokeWidth` values 1.9, 2, 2.2, 2.3, 2.4, 2.5, 2.6, 2.8, 3 | nine stroke weights; untyped names (L-08) |
| Empty states | `EmptyArt` set + `EmptyCard` | the strongest consistent pattern in the app |
| Loading | skeletons (`animate-pulse`) ×12 for trip, Home and thumbnails | good coverage |

---

## Part B: Proposed unified system

The goal is **one token per decision**, kept in `globals.css` (CSS variables via Tailwind `@theme`) and a small `components/ui` kit. No new dependencies.

### B1. Semantic colour tokens

Add semantic names on top of the existing scales, then migrate screens to the semantic names. The scales stay, so nothing breaks while migrating.

| Token | Light | Dark | Replaces |
|---|---|---|---|
| `--color-bg` | `#f7f5f0` (warmbg) | `#0b1220` | `warmbg` |
| `--color-surface` | `#ffffff` | `#121b2e` | `card` |
| `--color-surface-sunken` | `#efece5` | `#1a2540` | `well` |
| `--color-border` | `#e6e2d8` | `#26324d` | `line` (decorative dividers only) |
| `--color-border-control` | **`#8f8a7e`** (3.4:1 on white, 3.2:1 on bg) | `#5b6b8c` (3.2:1) | input, checkbox and unticked-ring edges |
| `--color-text` | `#111827` | `#eef2f8` | `ink`, `slate-900` |
| `--color-text-muted` | `#565d6b` | `#9aa6bd` | `muted`, `slate-500/600` |
| `--color-text-placeholder` | `#646b78` (4.9:1 on bg, 4.55:1 on sunken) | `#8b97ad` (5.8:1) | `muted/60` |
| `--color-primary` | `#1f3a68` | `#4a74c0` | `orbit-600` |
| `--color-primary-strong` | `#14213d` | `#c3d1ea` | `orbit-700`, `hero` text |
| `--color-primary-tint` | `#e8edf6` | navy 16 % | `orbit-50` |
| `--color-accent` | `#e9c46a` | `#e9c46a` | `gold-400`, `#E9C46A` literals |
| `--color-on-accent` | `#14213d` | `#14213d` | `ongold` |
| `--color-accent-tint` / `--color-accent-text` | `#fbf3dc` / `#5c4300` | gold 14 % / `#e9c46a` | `gold-50/800`, `terracotta-*` |
| `--color-success` | `#1d6b4a` (6.5:1; status text and icons only) | `#6fd3a5` (9.4:1) | `emerald-*` |
| `--color-danger` | `#be123c` (6.3:1) | `#fb7185` (6.4:1) | `rose-*` |
| `--color-live` | = accent | = accent | the emerald live dot in `parts.tsx:59` |

**Retire:** `violetacc-*`, `terracotta-*` (after migration), `TRIP_THEME` teal/"Sage" (replace with navy "Orbit"; keep the other themes only if trips can still pick them), and the `#134e4a` desktop backdrop (use navy). Align the Capacitor `backgroundColor` with `--color-bg` or with the navy splash.

**Rules (extending the board already cited in the code):** gold = live and needs-you only; green = status text or icon only, never a fill or brand colour; navy = actions; day colours = days only.

### B2. Type scale

Keep the six styles and add two for titles, so no screen needs a hand-set size:

| Token | Size / line / weight | Use |
|---|---|---|
| `t-hero` | 28 / 1.15 / 800 | Home greeting, login title |
| `t-headline` | 20 / 1.25 / 800 | empty-state titles, sheet titles, hero trip name |
| `t-display` | 24 / 1.25 / 700 | money totals |
| `t-title` | 16 / 1.375 / 700 | card titles, stop names |
| `t-body` | 15 / 1.45 / 500 | body text (**up from 14**; better on phones) |
| `t-label` | 13 / 1.38 / 600 | buttons, field labels |
| `t-caption` | 12 / 1.33 / 500 | meta lines (**weight down** to quiet them) |
| `t-eyebrow` | 11 / 1.27 / 700 caps | section labels |

Map `text-xs` → `t-caption`, `text-sm` → `t-body`, `text-lg/xl` → `t-headline`. Use 800 only for `t-hero`, `t-headline` and money; 700 for titles; 600 for labels; 500 for body.

### B3. Spacing, radius, elevation

- **4-pt grid**: 4, 8, 12, 16, 20, 24, 32. Drop half-steps (2.5, 3.5) except inside chips.
- **One gutter**: 16 px on every screen (Home, tabs, headers); 20 px inside sheets.
- **Radius tokens**: `--radius-sm` 8 (chips, tags), `--radius-md` 12 (inputs, small buttons), `--radius-lg` 16 (cards, list groups), `--radius-xl` 24 (hero cards, sheets), `--radius-full` (pills, avatars, FAB).
- **Elevation**: `--shadow-1` (cards on bg), `--shadow-2` (floating buttons, toasts), `--shadow-3` (sheets). Neutral navy-tinted shadows only.

### B4. Component kit (in `components/ui`)

| Component | Spec | Replaces |
|---|---|---|
| `Button` | variants `primary` (navy), `accent` (gold, live actions such as Navigate), `secondary` (surface + control border), `ghost`, `danger`; sizes `md` 44 px and `lg` 52 px; `radius-md` for in-card buttons and `radius-lg` for full-width buttons; loading and disabled states (one opacity, 0.45) | `primaryBtn`, `gradientBtn`, `primaryCta`, `secondaryCta`, `dangerBtn`, about 40 inline recipes |
| `IconButton` | 44 px; `tone` = surface / onDark / onImage | `IconButton`, `CloseButton`, `BackPill`, map controls |
| `Chip` | `filter` (44 px hit area, 36 px visual), `tag` (rule chips), `status`; one radius (`radius-sm` for tags, `full` for filters) | `FilterPill`, category chips, status pills |
| `TextField`, `Select`, `TextArea` | `--color-border-control`, 16 px text everywhere (also on desktop), label, helper and error slots | `inputCls`, one-off inputs |
| `Switch` | 44 × 28 px, `role="switch"` | settings checkboxes |
| `Checkbox` | 24 px visual, 44 px hit area | 16 px checkboxes |
| `Stepper` | 44 px buttons | expense share ± (32 px) |
| `Card`, `ListGroup`, `ListRow` | `radius-lg`, `shadow-1`; `MenuRow` becomes a `ListRow` preset | card variants |
| `Sheet` | sets `aria-labelledby` on the title; moves focus in, traps it and restores it; drag-down to dismiss; optional `footer`; `inert` on the background | `Sheet` |
| `Toast` | supports `action` (Undo) by default for destructive actions; errors stay until dismissed | `Toast` |
| `SegmentedControl` | `role="radiogroup"` for filters, real `tablist` + `tabpanel` only for views | `Segmented` |
| `StatusDot` | `live` (gold), `upcoming` (navy), `done` (muted) | emerald/gold mix |
| `TripBadge` | one component everywhere | `login/parts.tsx TripBadge` |
| `EmptyState` | art + title + body + up to 2 actions | `PlanEmpty`, `EmptyHome`, `TodoEmpty`, `VaultEmpty`, `EmptyCard` |

### B5. Motion

Keep the CSS-only approach. Standardise on three durations (120 ms feedback, 200 ms enter, 280 ms sheet) and one easing (`cubic-bezier(0.2, 0.8, 0.2, 1)`). Add press feedback (`active:scale-[0.98]`) to every button through `Button`, not per screen. Keep `prefers-reduced-motion`.

### B6. Content style

Sentence case everywhere; "trip" in the UI (not "Orbit") for the object, e.g. "Join a trip", "Join trip"; worldwide-neutral examples and defaults (see the audit, G-01): placeholders like "e.g., Coffee stop", the category default "Food", and "Tickets & passes" instead of "Tickets & Darshan". Keep regional examples where the trip's currency or location makes them relevant.

### B7. Migration order (cheap → broad)

1. Add the semantic tokens and `Button`, `Chip`, `TextField`, `Switch`; no visual change for navy and gold.
2. Fix the contrast tokens (`border-control`, `placeholder`, unticked ring, dark "Running late").
3. Migrate LoginFlow, AccountSheet and DocViewer off `slate-*` (removes 117 of 133 slate uses).
4. Migrate the forms (Stop, Expense, Booking, Doc sheets) to `TextField` and `Button`.
5. Replace the `teal` theme and the `emerald` live dot; delete the legacy aliases.
6. Add a lint check that fails on `text-xs|text-sm|text-\[` and on `slate-|teal-|emerald-` in `components/` (a script in CI, no new dependency).
