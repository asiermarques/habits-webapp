# Product

What the app does today. For *how* it's built, see [`ARCHITECTURE.md`](./ARCHITECTURE.md). For setup and run instructions, see the [`README`](../README.md).

## Vision

A mobile-first web app for tracking habits across multiple unauthenticated users on the same instance. Habits fall into three archetypes — **Workout**, **Writing**, **Custom** — and are logged with type-specific fields. The app surfaces top habits by frequency for the last week, last 30 days, and last 3 months, plus per-habit GitHub-style heatmaps, CSV export, and JSON backup/restore. Metrics themselves carry no goals or targets — only raw counts, from which the user draws their own conclusions. Motivation is handled outside the metrics layer by **Focus Periods** (decided, not yet implemented — see below).

The visual identity is **"Quiet Discipline"** — an editorial, warm-paper aesthetic with a deep moss-green primary accent, ember red for negative signals, and a Fraunces serif paired with Geist sans. The full design system (tokens, typography, rules) lives in [`DESIGN.md`](./DESIGN.md) — read it before adding UI.

## Navigation

- Three routes: **Home** (`/`), **Metrics** (`/metrics`), **Settings** (`/settings`)
- Mobile-friendly sticky header. On Home it shows the log-entry button and nav icons (Metrics, Settings); on other routes it shows a back arrow
- A user switcher appears in the header automatically once a second user is created
- The active user persists across reloads; first user created is the default; deleting the default promotes the next user

## Settings

- **User management**: add, rename inline, delete, mark one as default
- **Language**: English or Spanish — shared across all users, default English. Drives UI strings and date/number formatting
- **Currency**: curated dropdown (EUR, USD, GBP, JPY, CHF, CAD, AUD) — shared across all users, default EUR. Used for the "Cost spent" field on negative custom habits
- **Habit definitions**: per-user list grouped by archetype. Add/edit/delete via modal. The "positive" toggle is only meaningful for Custom habits; the type selector is locked once entries exist. Each habit's color is user-selectable from a curated 8-color set; red (`#ef4444`) is reserved for Negative Habits and excluded from the Positive palette. If no color is chosen, the server auto-assigns (rotating palette for Positive, red for Negative). Color is always editable — it is never locked by entries.
- **Per-user seeding**: each new user starts with eight example habits (running, rowing, writing, reading, meat consuming, fast food consuming, cooking, social interactions), using rotating positive-palette colors (red is reserved for negative habits)
- **Your data** area, shown only when an Active User is selected, groups data-egress and offline-store controls:
  - **Backup & restore**, collapsed behind a chevron toggle: **export** the active user's habit definitions and entries as a single JSON file, or **import** one back. Import merges — it adds definitions/entries that aren't already present and skips duplicates (a definition matching by name, an entry matching by habit + date), so re-importing the same file is safe. Colors round-trip; ids do not (entries reference their definition by name, so a backup restores cleanly into a different instance)
  - **Export CSV**, collapsed behind a chevron toggle: pick a date range, then download `habits-{user}-{from}-{to}.csv` with one row per entry (columns not applicable to the archetype are blank). For analysis only — not a backup, habit definitions are not included, and the file cannot be re-imported
  - **Discard pending changes**, shown only while there are unsynced offline Entry changes: a confirmed, all-or-nothing action that clears every pending change on the device and returns the app to a clean state. The one deliberate exception to "no local change is dropped without explicit user action" — an escape hatch for a backlog that will never sync

## Logging entries

A `+` button in the header opens a modal with:

- a habit picker (alphabetical)
- a mobile-friendly date picker — defaults to today, supports backfill, bounded by today
- dynamic fields per archetype:
  - **Workout**: duration, distance, weight, repetitions, notes
  - **Writing**: words, time
  - **Custom**: repetitions, cost spent, duration

The button stays disabled until there is an active user **and** at least one habit definition. Entries can be edited (habit locked, date and data editable) or deleted (with confirmation).

## Home

- Weekly stacked bar chart of entries per day for the current week (Mon–Sun)
- Recent entries list with infinite scroll (15 per page, newest first). Each row shows a habit-colored dot, the habit name, the archetype label, date, and logged data
- A habit filter at the top — ordered by most active over the last 13 weeks — drives both the chart and the entries list

## Metrics

- **Summary score cards** for the last 30 days: most-logged habit, least-logged habit (zero-entry habits can win this), total cost across negative habits, and number of active habits (with an "of N total" hint). Two cards per row on mobile, four on larger screens
- **Stacked bar chart** of entries by individual habit over the last 13 weeks, using each habit's color
- **One heatmap per habit** over the last 26 weeks — a 26×7 grid where opacity reflects per-day count. Positive habits use their assigned color, negative habits use ember. Habits with no entries still render an empty grid. Habits are ordered by their most recent in-range entry (empty habits sink to the bottom)


## Counting rules

- Metrics count **repetitions, not entries**. For Workout and Custom habits the repetitions field is summed; entries without a repetitions field — and all Writing entries — count as one
- "Bad habit" total cost only includes Custom habits — only Custom can be negative

## Periods

- **Week** starts Monday
- **Month** = rolling 30 days
- **Year view** is the last 3 months only — a full year doesn't fit a phone screen

## Decided, not yet implemented

Accepted product decisions with no code behind them yet. Everything above this section describes shipped behaviour; everything in it does not exist in the app.

### Focus Periods and the reward pot

A time-boxed commitment that attaches a real consequence to logging, reversing the original "no goals or targets" constraint. Rationale, rejected alternatives and trade-offs are in [ADR 0004](./adr/0004-focus-periods-with-a-monetary-reward-pot.md).

- A **Focus Period** has a start date, an end date, **one to three Habit Definitions** (hard cap), a per-day **Tariff**, and a **Reward** named with its price at creation time. Duration is chosen per Period; there is no default length. One Period is active at a time
- A **Complete Day** is a date on which *every* Habit Definition in the Period has at least one Entry
- Accrual settles **weekly**: a week with at least **4 of 7** Complete Days accrues `tariff x complete_days`; a week below the threshold accrues nothing. Exceeding the minimum earns more, but the threshold is a real gate
- A **backfill window of 24 hours** applies for accrual — an Entry counts toward a day if recorded no later than the following day. Consequently a week settles on **Monday**, not Sunday night. Backfill beyond that window still works for ordinary logging; it simply earns nothing
- The pot **starts empty and only grows**. A failed day never subtracts
- **Negative Habits do not participate** — deducting for logging a bad habit would pay the user to conceal it
- At the end the user **keeps what they earned**, as progress toward the named Reward's price. No all-or-nothing cliff
- Habits outside the Period stay **visible but secondary** — nothing becomes unloggable
- **Money moves manually.** The app keeps the ledger and reports three figures: transferred, earned, surplus. The user configures a standing transfer into a savings pocket and the app reconciles against it; surplus is ordinary savings, not spendable as reward. Automating a personal Revolut pocket is not possible — the transfer endpoint is Business-API-only, and Open Banking targets regulated third-party providers
- The pot is a **read model derived from Entries**, never stored accrual state

Explicitly out of the first slice: **planning** (committing in advance to which days will be Complete) and any **external calendar integration**. Google Calendar write access would require storing a per-User OAuth refresh token, which is unsafe in an app where selecting a User is a client-side pick; a generated `.ics` feed is the one-way alternative if it is ever wanted.


## Product decisions worth knowing

Intentional constraints settled during scoping, not omissions:

- **No login/registration** — users are just names on a list. The optional instance password gate (below) is a separate, instance-level concern and does not change this: there are still no accounts, and switching user remains a client-side pick
- **Optional instance password gate** — for public deployments, a single shared password (set via the `GATE_PASSWORD` env var) puts the whole instance behind an unlock screen. It's an operational deployment safeguard, *not* per-user authentication — one password unlocks everything equally, with no usernames, accounts, or roles. Unlocking lasts ~24h per browser (a signed, HTTP-only cookie). When `GATE_PASSWORD` is unset (local dev, tests), the gate is disabled and the app behaves exactly as before
- **No goals or targets in metrics** — the `metrics/` read models are raw counts only, and stay that way. The broader "no goals anywhere" constraint was **reversed** on 2026-08-21 after product discovery with the primary user; goal-shaped motivation now lives in a separate slice, not in metrics. See [ADR 0004](./adr/0004-focus-periods-with-a-monetary-reward-pot.md) and "Decided, not yet implemented" below
- **No categories** — cut from MVP scope to keep the data model lean
- **No automated insights** — analysis is manual; the app surfaces numbers, not recommendations
- **Installable PWA, offline Entry logging, editing and deleting** — the app ships a web manifest and a service worker, so it installs to the home screen and opens offline. A dismissible in-app prompt offers installation on Android/Chrome and shows manual "Add to Home Screen" guidance on iOS Safari (it never nags — hidden once installed or dismissed). The app shell is precached and previously-viewed API reads (Home, Metrics) are served from cache when the network is down, preferring fresh data when online. A newly deployed build reaches installed users via an in-app "refresh to update" prompt. **Creating, editing and deleting an Entry offline all work** — writes go to a durable local store and appear immediately in the Home entries list (a queued edit shows its new values, a queued deletion disappears, both surviving a reload while still offline), with creates and deletions also reflected in the weekly chart; queued edits aren't reflected on the chart until they sync. Everything is pushed to the backend automatically once the app is back online (a single header indicator says how many changes are still pending). A sequence of offline changes to the same Entry collapses to its net effect before anything is pushed — create it, edit it twice, then delete it, and nothing is ever sent to the backend. This is scoped to Entries only: creating/editing a **Habit Definition**, managing **Users**, and changing **Settings** still require a connection and fail with a clear "you're offline" message when attempted offline.
- **Sync resilience for offline changes** — the indicator distinguishes "pending" (waiting, including simply being offline) from "failing" (online, but repeated attempts to reach the server haven't gone through), and a failing state offers a manual retry. A single transient error never shows as failing — only a run of consecutive failures does, and it clears the moment a drain succeeds. A retried push is exactly-once: every pending change carries an opaque key generated when it's queued, and the backend recognizes a repeat of the same change instead of applying it twice, so a dropped response can never double-log an Entry. Not every server refusal is simply discarded, either: a queued deletion whose Entry was already removed elsewhere settles silently (the user's intent was already satisfied — no toast, no failure); a queued edit whose Entry was deleted elsewhere is recreated with the edited values under a new id and announced with a toast naming the habit and the date, so the edit isn't lost and the reappearance isn't a mystery. Only when recreation itself is impossible (its Habit Definition or the User is also gone) does the change fall back to being discarded automatically with a toast explaining why, rather than retried forever or left blocking the rest of the backlog. Users can also clear a permanently stuck backlog themselves via **Discard pending changes** in Settings (above)
- **Offline changes and the instance gate** — when the optional instance gate is enabled, cached API data is served offline only within a 2-hour grace window of the last online unlock; past that window (or after logout, which also evicts the cache) the unlock screen is shown instead, so caching only ever weakens the gate for a bounded time after a confirmed unlock. Pending offline Entry changes follow a stricter rule than cached reads: they are **never evicted** by a gate re-lock (logout, a 401, or grace-window expiry) — hidden from the locked screen, but retained on the device, and reachable again the moment the instance is unlocked. This is a deliberate trade: losing data the user believed was saved is worse than the residual privacy cost of unsynced Entry data (including Cost Spent) sitting at rest on a locked device
- **Habit type cannot change** once entries exist (data integrity)
- **Habit color is always editable** — unlike type, color is not locked once entries exist
- **Negative Habits render as ember in Metrics** regardless of their chosen color (BR-003). The chosen color only shows on Home entry dots and the Settings list
- **Habit definitions cannot be deleted** if entries exist (data integrity)
- **Habits are per-user**; **users** are the only globally shared entity
- **Settings (language, currency) are global**, shared across all users
