# Product

What the app does today. For *how* it's built, see [`ARCHITECTURE.md`](./ARCHITECTURE.md). For setup and run instructions, see the [`README`](../README.md).

## Vision

A mobile-first web app for tracking habits across multiple unauthenticated users on the same instance. Habits fall into three archetypes — **Workout**, **Writing**, **Custom** — and are logged with type-specific fields. The app surfaces top habits by frequency for the last week, last 30 days, and last 3 months, plus per-habit GitHub-style heatmaps, CSV export, and JSON backup/restore. Metrics themselves carry no goals or targets — only raw counts, from which the user draws their own conclusions. Motivation is handled outside the metrics layer by **Rewards** — each positive habit can say what it is *for* (see "Rewards" below).

The visual identity is **"Quiet Discipline"** — an editorial, warm-paper aesthetic with a deep moss-green primary accent, ember red for negative signals, and a Fraunces serif paired with Geist sans. The full design system (tokens, typography, rules) lives in [`DESIGN.md`](./DESIGN.md) — read it before adding UI.

## Navigation

Destinations are grouped by how often they are used, not by data type.

- A fixed **bottom tab bar** in the thumb zone with four destinations and the one primary action in the middle: **Today** (`/`), **Journal** (`/journal`), **＋ Log entry**, **Rewards** (`/rewards`), **Metrics** (`/metrics`). The current destination is marked; Rewards carries a clay dot whenever there is money to move (unmarked transfer prompts on any Reward, active or closed)
- A sticky **header** with the app name (linking to Today), the pending-changes indicator, the user switcher and a **Settings** gear. On a Settings page the app name gives way to a way back to the Settings index
- **Settings** (`/settings`) is an index of pages, grouped into what belongs to the active User and what every User shares (see "Settings" below)
- A user switcher appears in the header automatically once a second user is created
- The active user persists across reloads; first user created is the default; deleting the default promotes the next user

## Settings

The index (`/settings`) has two groups. **"<User>'s"** (only with an Active User): *Habits & routines* (`/settings/habits`) and *Your data* (`/settings/data`). **"Shared by everyone"**: *Users* (`/settings/users`, its row lists the User names), *Language & currency* (`/settings/preferences`, its row shows the current pair) and, only on a gated instance, *Session* (`/settings/session`). Each row opens a page with the sections below.

- **User management**: add, rename inline, delete, mark one as default
- **Language**: English or Spanish — shared across all users, default English. Drives UI strings and date/number formatting
- **Currency**: curated dropdown (EUR, USD, GBP, JPY, CHF, CAD, AUD) — shared across all users, default EUR. Used for the "Cost spent" field on negative custom habits
- **Habit definitions**: per-user list grouped by archetype. Add/edit/delete via modal. Deleting a habit that has Entries offers two options: **Archive** (keeps its Entries, see below) or **Delete completely**, which removes the habit and all of its Entries permanently; the confirmation says exactly how many Entries will go ("<habit> and its 12 entries will be deleted permanently", singular and plural, en/es). A habit without Entries keeps the plain delete. There is no undo or trash. The "positive" toggle is only meaningful for Custom habits; the type selector is locked once entries exist. Each habit's color is user-selectable from a curated 8-color set; red (`#ef4444`) is reserved for Negative Habits and excluded from the Positive palette. If no color is chosen, the server auto-assigns (rotating palette for Positive, red for Negative). Color is always editable — it is never locked by entries.
- **Archived habits**: when the User has at least one Archived Habit, a collapsible **Archived** group (collapsed by default, chevron toggle) sits under the Habit Definitions. Each row shows the name, color and Archetype and offers only *Delete completely* (the same confirmation, with its Entry count). There is no restore or unarchive and no edit, Reward or reorder on an Archived Habit
- **Routines**: per-user list, below the Habit Definitions. A **Routine** is a named set of at least two of the User's Positive Habits ("Morning": meditate, stretch, journal). Add/edit/delete via modal; the form offers only Positive Habits and keeps the submit disabled until two are chosen. A habit can be in several Routines. Deleting a Routine asks for confirmation and leaves its habits and Entries alone. A habit leaves every Routine by itself when it is deleted, archived or when a Custom habit is switched to negative; a Routine left with fewer than two habits is deleted. Managing Routines needs a connection, like Habit Definitions. Routines are not categories and appear nowhere in Metrics
- **Per-user seeding**: each new user starts with eight example habits (running, rowing, writing, reading, meat consuming, fast food consuming, cooking, social interactions), using rotating positive-palette colors (red is reserved for negative habits)
- **Your data** page, usable only when an Active User is selected, groups data-egress and offline-store controls:
  - **Backup & restore**, collapsed behind a chevron toggle: **export** the active user's habit definitions and entries as a single JSON file, or **import** one back. Import merges — it adds definitions/entries that aren't already present and skips duplicates (a definition matching by name, an entry matching by habit + date), so re-importing the same file is safe. Colors round-trip; ids do not (each definition carries a bundle-local `key` that its entries cite, with the name as fallback for bundles from before archiving, so a backup restores cleanly into a different instance). **Archived Habits are included**, marked `archived`, with their Entries, and import restores them as archived. Definitions match by name **and** archived state, never across states: an Archived "Running" and an active "Running" stay two separate habits, each with its own Entries. An Archived Habit already present is left untouched on re-import. Older bundles without the new fields still import, as active habits
  - **Export CSV**, collapsed behind a chevron toggle: pick a date range, then download `habits-{user}-{from}-{to}.csv` with one row per entry (columns not applicable to the archetype are blank; Entries of Archived Habits are included, with no extra column). For analysis only — not a backup, habit definitions are not included, and the file cannot be re-imported
  - **Discard pending changes**, shown only while there are unsynced offline Entry changes: a confirmed, all-or-nothing action that clears every pending change on the device and returns the app to a clean state. The one deliberate exception to "no local change is dropped without explicit user action" — an escape hatch for a backlog that will never sync

## Logging entries

The `+` button in the middle of the bottom tab bar opens a modal with:

- a habit picker (alphabetical)
- a mobile-friendly date picker — defaults to today, supports backfill, bounded by today
- dynamic fields per archetype:
  - **Workout**: duration, distance, weight, repetitions, notes
  - **Writing**: words, time
  - **Custom**: repetitions, cost spent, duration

The button stays disabled until there is an active user **and** at least one habit definition. Entries can be edited (habit locked, date and data editable) or deleted (with confirmation).

## Today (Home)

Only what can be acted on today, top to bottom:

- The hero: today's date and a greeting to the Active User
- **Money to move**, only when it is not zero: one strip with the total of every unmarked transfer prompt (active and closed Rewards) that links to Rewards. The prompts themselves are marked there
- **Rewards**, compact: per active Reward the habit or Routine it is for, its name (linking to Rewards), the Pot against the price (or, for a Continuous Reward, what it earned last week), and the same this-week track with **Log today** as on Rewards. No transfer prompts and no editing here. With no Reward and a positive habit, the invitation to add one (it links to Settings › Habits & routines)
- **Routines block** (below)
- **Marked today**: the Entries dated today, queued offline ones included, with edit and delete, and a link to the full Journal

- **Routines block**, under the Rewards block and only when the User has at least one Routine: each Routine as *Complete today* or *Not complete today*, with its habits listed as *Missing* or *Done*. A Routine is complete on a day when every one of its habits has an Entry dated that day, in any order (the Accrual Window plays no part here). Entries queued offline count at once (queued creates add, queued deletions remove) and the block says *"Includes changes not synced yet"*. Only today is shown, never a past day or a target

## Journal

- Weekly stacked bar chart of entries per day for the current week (Mon–Sun)
- Recent entries list with infinite scroll (15 per page, newest first). Each row shows a habit-colored dot, the habit name, the archetype label, date, and logged data
- A habit filter at the top — ordered by most active over the last 13 weeks — drives both the chart and the entries list

## Metrics

- **Archived Habits stay out of the main view.** The summary cards (including "of N total" and the bad-habit cost), the stacked chart, the Journal weekly chart and the per-habit heatmaps ignore Archived Habits and their Entries. When the User has any, a collapsible **Archived** section (collapsed by default) shows one heatmap per Archived Habit with the same range, colors, ember for Negative Habits and ordering, and no actions. No extra metrics exist for them (no all-time totals or cards)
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

## Rewards

Each positive **Habit Definition** — or each **Routine** (see "Routine Rewards" below) — can carry a **Reward** of one of two kinds. A **Priced Reward** has a name, a price and a **Tariff** (the amount earned per **Complete Day**), all in the global **Currency**; it answers "what am I doing this habit for?". A **Continuous Reward** has only a Tariff (see "Continuous Reward" below). Rationale, rejected alternatives and trade-offs are in [ADR 0005](./adr/0005-per-habit-rewards-with-weekly-transfer.md), which partially supersedes [ADR 0004](./adr/0004-focus-periods-with-a-monetary-reward-pot.md).

**Shipped:**

- A User creates a Reward from the habit's row in **Settings** (gift icon, positive habits only). The row then shows the Reward's name and price
- A habit has at most one active Reward; different habits can each have their own. Negative Habits can never carry one. Creating or listing Rewards needs a connection, like managing Habit Definitions
- A Reward records its creation day (the User's local day) as its start date
- The **Rewards** page (`/rewards`) shows the total still to move, then one card per active Reward: the habit it is for, the Reward's name, the Pot as money against the price with a progress bar, and a note that weeks settle on Monday. For a Reward created on any day but Monday, it also shows the minimum for the first partial week, until that week settles
- **This-week track:** each card shows the current, unsettled week Monday to Sunday — which days already count, which can still count (yesterday stays open because of the Accrual Window), which were missed and which fall before the Reward started — with "<done> of <minimum> days" and one line on what the week is on course for: how many more days it needs and what it would then earn, what it is earning and what each extra day adds, that the Reward will be reached on Monday, or (without blame) that the week can no longer reach its minimum. The progress bar previews, as a paler segment, what the week adds when it settles. It is computed with the same settlement rules as the Pot (`currentWeek` in `shared/src/pot.ts`), including Entries queued offline. While today can still count, a **Log today** button opens the log form with the Reward's habit already chosen
- **Today** shows each active Reward compactly (see "Today" above); the full card, its transfer prompts and editing live on Rewards
- With no active Reward and at least one positive habit, Today and Rewards show a quiet invitation linking to Settings › Habits & routines to add one
- The **Pot** accrues under the ADR 0004 rules applied to one habit: a **Complete Day** is a date with at least one Entry for that habit; a week with at least **4 of 7** Complete Days accrues `tariff x complete_days`. The first week is partial when the Reward is created on any day but Monday (minimum `round(4/7 x remaining_days)`, floor 1: Mon 4, Tue 3, Wed 3, Thu 2, Fri 2, Sat 1, Sun 1). A missed day or weak week never subtracts. Days before the Reward's start date never count
- A **24-hour Accrual Window** applies: an Entry counts toward a day if it was logged no later than the following day (the client sends the local day it was logged on; re-dating an Entry re-records it). An Entry outside the window is still a valid Entry and still lists — it just earns nothing. Weeks therefore settle on **Monday**, not Sunday night
- The Pot is windowed against the User's local day, like metrics, and **capped at the price**
- A User can **edit** an active Reward's name, price and Tariff from **Rewards** (pencil on each Reward card) or from **Settings** (the Reward line or the highlighted gift button in the habit row) — all open the same Edit Reward dialog. A Tariff change reaches only weeks that have not settled yet — settled weeks keep the Tariff they earned at. Lowering the price to or below the Pot **achieves the Reward immediately**, with the Pot capped at the new price
- A User can **abandon** an active Reward (with confirmation). It leaves the active Rewards and stays in the Reward history as *abandoned* with the Pot it had reached, which later Entry edits never change; the habit then accepts a new Reward
- **Deleting a habit, or switching a Custom one to negative, abandons its active Reward automatically**, in the same transaction as the habit change (deleting a habit completely removes its Entries after the Reward has been closed, so the Pot it ended at is the one derived with them). Archiving a habit abandons its Reward the same way, keeping the Pot it reached. The Reward stays in the history as *abandoned* with the Pot it had reached, and keeps naming the habit even if it was deleted. Renaming or recoloring a habit leaves its Reward alone
- **Weekly transfer prompts and pending to move:** after each Monday settlement, every Reward whose week accrued has a prompt for exactly what that week earned — except the week that reaches the price, which is capped at what was left (nothing is asked for after it). **The marks count first toward the price:** what the User already marked consumes the price before any unmarked week, which is then capped in week order, so pending to move never exceeds `Pot − transferred` even when weeks were marked out of order. Each Reward card on Rewards shows its **pending to move** (the sum of its prompts) whenever it is not zero. Closed Rewards keep their pending to move in the Reward history; it is derived as of the day the Reward closed, so a week that settles afterwards asks for nothing toward a Reward that is over. No money moves automatically: the app keeps the ledger and the User moves the money
- **Marking a prompt as transferred:** each unmarked prompt on Rewards (on the active card, and in the Reward history, for achieved and abandoned Rewards) has a *Mark as transferred* action. It records the prompt's **full amount only** — there is no amount to type — and a week cannot be marked twice. Pending to move drops by that amount, the Reward shows **Transferred** next to what it earned, and the Pot never changes (achievement depends on what was earned, not on what was moved). Marking needs a connection and is disabled while offline changes are queued, since the prompts shown may not exist on the server yet
- **Offline:** Entries queued offline count toward the Pot on Today and Rewards optimistically — queued creates (and edits of a still-unsynced create) add, queued deletions subtract, using the very same settlement rules as the server, and the Accrual Window is measured from the day the Entry was queued, not the day it syncs. While anything is queued for the Reward's habit the block says *"Includes changes not synced yet"*, and the server's figure replaces the estimate as soon as the queue drains (a rejected change simply lowers it again). Queued edits of an Entry that already synced are flagged as pending but not applied: the queue only holds the new date. Creating, editing and abandoning Rewards still needs a connection
- When a settlement reaches the price the Reward becomes **achieved**: it leaves the active Rewards and appears in the **Reward history** at the bottom of the Rewards page with its final Pot, and the habit accepts a new Reward. Achievement is a recorded transition, not a live condition: Today or Rewards asks the server to record it (`POST /api/rewards/settle`, idempotent), and it survives deleting Entries from the settled weeks afterwards

- **Correcting the log never contradicts money that left.** Deleting or re-dating an Entry in a settled week recalculates the Pot and the *unmarked* prompts (they can shrink or disappear, e.g. when a week falls below the minimum), but the Pot never drops below the total already marked as transferred: `pot = min(price, max(derived from Entries, transferred))` (a Continuous Reward has no price, so its total is `max(derived, transferred)`). A marked prompt is never altered, and an achieved Reward stays achieved

**Standing rules:**

- **Continuous Reward.** When creating a Reward the User chooses its kind. A **Continuous Reward** asks only for the Tariff: no name, no price. It accrues under the same rules (Complete Day, Accrual Window, 4-of-7 gate, partial first week, Monday settlement) but is **never achieved and never capped**. Each settled Earning Week has a prompt for exactly what it earned, with the same *Mark as transferred* action; what the User then does with the money is not recorded. Rewards shows a card titled "Continuous reward", with **what it earned last week** (0 until a week settles, together with the first-week minimum), its pending to move, the same this-week track and offline hint — no total, price or progress bar. The habit row in Settings reads "Continuous reward · <tariff>", and Edit Reward shows only the Tariff (a Tariff change reaches only unsettled weeks). Abandoning it (manually, by deleting its habit or by turning a Custom habit negative) puts it in the Reward history as "Continuous reward", *abandoned*, with the total it earned and its unmarked prompts still pending
- **Switching kind** (ADR 0006). *Continuous → priced:* "Give it a name and price" in Edit Reward turns the **same** Reward into a Priced one, keeping its start date, what it earned and what was marked; a price at or below what it earned achieves it immediately with the Pot at the price, and a price below what was already marked is accepted, never rejected. *Priced → continuous:* "Switch to a continuous reward" closes the Priced Reward as *abandoned* (or *achieved*, if its Pot had already reached the price) with its Pot and unmarked prompts, and starts a new Continuous Reward from zero **today** with a partial first week. The confirmation says that the days already logged this week count for neither Reward
- A Reward has **no end date** and there is no cap on how many habits can have one. It is *active*, *achieved* or *abandoned*
- Money moves manually: personal Revolut accounts have no transfer API, so the app can never move it for the User
- The Pot is a **read model derived from Entries**, never stored accrual state, and is always shown as money

**Routine Rewards** (requirement 003):

- A Reward can belong to a **Routine** instead of a habit, of either kind (Priced or Continuous), created from the Routine's row in **Settings** (gift icon). It follows every rule above with one change: its **Complete Day** is a day on which **every** habit of the Routine has an Entry inside the Accrual Window. Days where the Routine was only partly done earn nothing; the 4-of-7 gate, partial first week, Monday settlement, floor, cap, Tariff history, weekly prompts and *Mark as transferred* are unchanged
- **One Reward per habit.** A habit is covered by at most one active Reward, its own or a Routine's. Creating a Reward on a habit that is in a rewarded Routine, or on a Routine one of whose habits is already covered (by its own Reward or another rewarded Routine), is rejected naming the Reward in the way; the User abandons it first. A Routine has at most one active Reward
- On **Rewards** (and compactly on Today) the card is named after the Routine and has the same Pot, this-week track, pending to move and *Mark as transferred*. **Log today** opens the log form offering only the Routine's habits that have no Entry today, and disappears once all have one or today can no longer count. Entries queued offline update the Pot and the track using the same settlement rules, with the *"Includes changes not synced yet"* hint
- The Routine row in Settings shows its Reward and opens the same Edit Reward dialog; edit, abandon and switching kind work as for a habit Reward (priced → continuous starts on the same Routine)
- **Changing a rewarded Routine's habits** (adding, removing, or a habit leaving by itself) reaches only weeks that have not settled yet; settled weeks keep the habits they were judged with. The current week is judged with the new habits for all of its days. Adding a habit already covered by another active Reward is rejected
- **Deleting a Routine abandons its active Reward** in the same change. The Reward stays in the history as *abandoned* with the Pot it had reached, still naming the Routine, and its pending transfers survive. A Routine that drops below two habits is deleted the same way
- Routine completion is never shown in Metrics: Reward is not a goal

Out of scope: planning, external calendar integration, automated money movement, recording where the money of a Continuous Reward went, and Rewards on Negative Habits.

## Product decisions worth knowing

Intentional constraints settled during scoping, not omissions:

- **No login/registration** — users are just names on a list. The optional instance password gate (below) is a separate, instance-level concern and does not change this: there are still no accounts, and switching user remains a client-side pick
- **Optional instance password gate** — for public deployments, a single shared password (set via the `GATE_PASSWORD` env var) puts the whole instance behind an unlock screen. It's an operational deployment safeguard, *not* per-user authentication — one password unlocks everything equally, with no usernames, accounts, or roles. Unlocking lasts ~24h per browser (a signed, HTTP-only cookie). When `GATE_PASSWORD` is unset (local dev, tests), the gate is disabled and the app behaves exactly as before
- **No goals or targets in metrics** — the `metrics/` read models are raw counts only, and stay that way. The broader "no goals anywhere" constraint was **reversed** on 2026-08-21 after product discovery with the primary user; goal-shaped motivation now lives in a separate slice, not in metrics. See [ADR 0004](./adr/0004-focus-periods-with-a-monetary-reward-pot.md), [ADR 0005](./adr/0005-per-habit-rewards-with-weekly-transfer.md) and "Rewards" above
- **No categories** — cut from MVP scope to keep the data model lean
- **No automated insights** — analysis is manual; the app surfaces numbers, not recommendations
- **Installable PWA, offline Entry logging, editing and deleting** — the app ships a web manifest and a service worker, so it installs to the home screen and opens offline. A dismissible in-app prompt offers installation on Android/Chrome and shows manual "Add to Home Screen" guidance on iOS Safari (it never nags — hidden once installed or dismissed). The app shell is precached and previously-viewed API reads (Home, Metrics) are served from cache when the network is down, preferring fresh data when online. A newly deployed build reaches installed users via an in-app "refresh to update" prompt. **Creating, editing and deleting an Entry offline all work** — writes go to a durable local store and appear immediately in the Home entries list (a queued edit shows its new values, a queued deletion disappears, both surviving a reload while still offline), with creates and deletions also reflected in the weekly chart; queued edits aren't reflected on the chart until they sync. Everything is pushed to the backend automatically once the app is back online (a single header indicator says how many changes are still pending). A sequence of offline changes to the same Entry collapses to its net effect before anything is pushed — create it, edit it twice, then delete it, and nothing is ever sent to the backend. This is scoped to Entries only: creating/editing a **Habit Definition**, managing **Users**, and changing **Settings** still require a connection and fail with a clear "you're offline" message when attempted offline.
- **Sync resilience for offline changes** — the indicator distinguishes "pending" (waiting, including simply being offline) from "failing" (online, but repeated attempts to reach the server haven't gone through), and a failing state offers a manual retry. A single transient error never shows as failing — only a run of consecutive failures does, and it clears the moment a drain succeeds. A retried push is exactly-once: every pending change carries an opaque key generated when it's queued, and the backend recognizes a repeat of the same change instead of applying it twice, so a dropped response can never double-log an Entry. Not every server refusal is simply discarded, either: a queued deletion whose Entry was already removed elsewhere settles silently (the user's intent was already satisfied — no toast, no failure); a queued edit whose Entry was deleted elsewhere is recreated with the edited values under a new id and announced with a toast naming the habit and the date, so the edit isn't lost and the reappearance isn't a mystery. Only when recreation itself is impossible (its Habit Definition or the User is also gone) does the change fall back to being discarded automatically with a toast explaining why, rather than retried forever or left blocking the rest of the backlog. Users can also clear a permanently stuck backlog themselves via **Discard pending changes** in Settings (above)
- **Offline changes and the instance gate** — when the optional instance gate is enabled, cached API data is served offline only within a 2-hour grace window of the last online unlock; past that window (or after logout, which also evicts the cache) the unlock screen is shown instead, so caching only ever weakens the gate for a bounded time after a confirmed unlock. Pending offline Entry changes follow a stricter rule than cached reads: they are **never evicted** by a gate re-lock (logout, a 401, or grace-window expiry) — hidden from the locked screen, but retained on the device, and reachable again the moment the instance is unlocked. This is a deliberate trade: losing data the user believed was saved is worse than the residual privacy cost of unsynced Entry data (including Cost Spent) sitting at rest on a locked device
- **Habit type cannot change** once entries exist (data integrity)
- **Habit color is always editable** — unlike type, color is not locked once entries exist
- **Negative Habits render as ember in Metrics** regardless of their chosen color (BR-003). The chosen color only shows on entry dots (Today, Journal) and the Settings list
- **A habit with Entries can be deleted completely** (the habit and all its Entries go, confirmed with the exact Entry count) **or archived**. This reverses the earlier decision that such a habit could not be deleted
- **Archiving is one-way and only for a habit with Entries.** An Archived Habit keeps its Entries but accepts no new Entry, edit or deletion of them (the server answers 409, so a queued offline change for it is discarded as a Rejected change with a toast), no rename, recolor, retype or positive toggle, no Reward and no Routine membership. It leaves the log picker, the Journal habit filter, the Journal weekly chart, the entries lists (Today, Journal), the active Settings list and the main Metrics view
- **Habits are per-user**; **users** are the only globally shared entity
- **Settings (language, currency) are global**, shared across all users
