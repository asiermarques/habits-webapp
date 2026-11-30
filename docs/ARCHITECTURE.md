# Architecture

This document decribe the architecture behind of the codebase: structure, conventions, tech tradeoffs, and reference files to copy when adding a slice. For *what* the app does, see [`PRODUCT.md`](./PRODUCT.md). For setup and run commands, see the [`README`](../README.md). For canonical vocabulary, see [`UBIQUITOUS_LANGUAGE.md`](./UBIQUITOUS_LANGUAGE.md).

## Stack

| Concern | Choice | Why |
|---|---|---|
| Backend runtime | Node.js (ESM, `"type": "module"`) | Single language across stack |
| HTTP framework | Express 5 | Minimal, well-known, easy to navigate |
| Database | SQLite via `better-sqlite3` (WAL + `foreign_keys=ON`) | Zero-ops; single-instance app |
| ORM / migrations | Drizzle + `drizzle-kit` | Typed schema, lightweight runtime |
| Frontend | React 19 + Vite 8 | Fast dev loop; ESM end-to-end |
| Styling | Tailwind v4 + shadcn primitives | v4 reads config from CSS (`@theme inline` in `index.css`) — **no `tailwind.config.js`** |
| Data fetching | TanStack Query | Caching + global mutation-error toasts via `MutationCache` |
| Validation | Zod via `validateBody` / `validateQuery` middleware | Single way to validate; never hand-roll `req.body` checks |
| Shared types | `@habitsapp/shared` workspace | TS source consumed directly — no build step |
| Tests | Vitest + supertest (backend), Vitest + RTL (frontend), Playwright (e2e) | Same runner across packages |
| Charts | `@nivo` | Mocked in tests so assertions hit the chart model, not SVG |
| Toasts | `sonner` | Mounted once in `App.tsx`; piped from `MutationCache.onError` |

## Non-obvious tradeoffs

- **Unauthenticated multi-user.** There is no auth layer. `userId` is sent by the client. Every multi-user query filters by `userId`; cross-user access is enforced in the http/domain layer (e.g. entry creation rejects with HTTP 403 if `habitDefinitionId` belongs to a different user).
- **No build step for `shared/`.** Backend and frontend import `.ts` source directly through the workspace symlink, using Node 22's `--experimental-transform-types` at runtime in Docker. Don't add a `dist/`.
- **Entries split by archetype.** Each archetype gets its own child table (`entry_workout_data`, `entry_writing_data`, `entry_custom_data`) joined to `entries`. Each row only carries columns valid for its type, at the cost of one join.
- **Migrations run on startup.** `runMigrations()` is called from `createApp()`, so dev and prod pick up new migrations automatically.
- **Seeding is on user creation, not startup.** `createUser()` calls `seedHabitDefinitionsForUser(userId)`. **Skipped when `NODE_ENV=test`** so backend tests can assert exact counts.
- **`createApp()` factory.** Express setup is separated from the listener (`src/index.ts`) so `supertest` can hit the app without binding a port.

## Repository layout

npm workspaces monorepo: `backend/` (Express API), `frontend/` (React SPA), `shared/` (shared TS types).

```
habitsapp/
├── backend/src/
│   ├── app.ts             createApp() factory (index.ts owns the listener)
│   ├── shared/
│   │   ├── domain/        DomainError subclasses, value objects (IsoDate, Currency)
│   │   ├── db/            Drizzle connection, schema, migrations
│   │   └── middleware/    errorHandler, validateBody / validateQuery
│   ├── users/             command slice
│   ├── habit-definitions/ command slice
│   ├── entries/           command slice
│   ├── settings/          command slice
│   ├── routines/          command slice — Routines (sets of positive habits) + today's completion read
│   ├── rewards/           command slice — Reward per positive Habit Definition or per Routine
│   ├── metrics/           read-model slice
│   ├── export/            read-model slice
│   ├── sync/              read-model slice — data-version token
│   └── backup/            JSON export (read) + import orchestration over injected ports
├── frontend/src/
│   ├── pages/             Home (Today), Journal, Rewards, Metrics, Settings index + SettingsPages
│   ├── components/        Header, TabBar, PageHero + shadcn ui/ primitives
│   ├── users/ habits/ entries/ metrics/ rewards/ routines/ export/ backup/ settings/ sync/
│   └── lib/               apiFetch, currency formatter, i18n, locale, cn()
├── shared/src/index.ts    shared types (no build step)
├── e2e/                   Playwright tests
└── playwright.config.ts
```

## Backend slice patterns

The backend is split into **vertical slices**. Each slice owns its domain, persistence, and HTTP surface.

**Command slices** (`users/`, `habit-definitions/`, `entries/`, `settings/`, `routines/`, `rewards/`):

```
<slice>/
├── domain/          Pure types, invariant functions, repository port (interface)
├── infrastructure/  Drizzle adapter implementing the port; owns db.transaction
├── http/            createXxxRouter(repo) factory + Zod schemas
└── __tests__/       Vitest + supertest integration tests
```

**Read-model slices** (`metrics/`, `export/`, `sync/`) — no domain layer:

```
<slice>/
├── queries/     Drizzle/SQL query functions
├── http/        createXxxRouter() factory + Zod schemas
└── __tests__/
```

**`backup/`** is a hybrid: export is a read-model `queries/buildBackup.ts`, but import is a *write* that spans two slices. Rather than touch their tables, `importBackup.ts` orchestrates the injected `HabitDefinitionRepository` and `EntryRepository` ports (so per-type validation, ownership, and FK mapping are reused), and `createBackupRouter(habitRepo, entryRepo)` is wired in `app.ts`. Import goes through `habitRepo.archive` for Archived Habits, so the same invariants apply. The bundle is fully validated in `http/schemas.ts` before any write, so a bad row never half-applies; merge-skip then makes re-import idempotent. Import is intentionally non-atomic (one transaction per repo call).

### Slice rules

- **Domain is pure** — no Drizzle imports; functions are synchronous and throw `DomainError` subclasses
- **Infrastructure owns transactions** — `db.transaction(...)` lives only in Drizzle adapters
- **Repositories return domain values or throw `DomainError`** — no `{ status: 'not_found' }` objects
- **`http/` routes use `validateBody` / `validateQuery`** — never read `req.body` directly
- **Cross-slice dependencies go through injected repository ports**, not direct file imports
- **Router factories take their repo as a parameter** — composition happens in `app.ts`

### DomainError → HTTP mapping

All errors thrown from domain or repository code must extend `DomainError` (`backend/src/shared/domain/errors/DomainError.ts`). `domainErrorHandler` middleware translates them to HTTP responses of the form `{ "error": "<message>" }`. Anything else falls through to Express's default 500 handler.

| Subclass | Status | Use for |
|---|---|---|
| `ValidationError` | 400 | Domain invariants beyond what Zod can express (e.g. forbidden state transitions) |
| `ForbiddenError` | 403 | Cross-user access attempts (e.g. entry references another user's habit) |
| `NotFoundError` | 404 | Repository lookups that miss |
| `ConflictError` | 409 | State conflicts: deleting the last user, changing type after entries exist, changing an Archived Habit or its Entries, archiving a habit with no Entries or already archived, pausing an Archived or already paused habit, resuming one that is not paused, a new Entry / Reward / Routine membership for a Paused Habit |

Zod failures from `validateBody` / `validateQuery` short-circuit with their own 400 response before reaching the domain layer — don't try to mirror Zod errors with `ValidationError`.

### `userId` trust boundary

There is no auth, by design. The client sends `userId` in every multi-user request (query string for GETs, body for POST/PUT). The HTTP layer trusts it verbatim — **every repository method that touches a multi-user table takes `userId` and filters by it**. This is the only thing standing between users; treat it as a load-bearing invariant, not boilerplate to refactor away. Cross-user references (e.g. an entry pointing at another user's habit) are caught in the slice's domain/http layer and rejected with `ForbiddenError`.

### Reference implementations

When adding a new **command slice**, copy `habit-definitions/`:

| Layer | Reference file |
|---|---|
| domain type + invariants | `backend/src/habit-definitions/domain/HabitDefinition.ts` |
| domain errors | `backend/src/habit-definitions/domain/errors.ts` |
| repository port | `backend/src/habit-definitions/domain/HabitDefinitionRepository.ts` |
| Drizzle adapter | `backend/src/habit-definitions/infrastructure/DrizzleHabitDefinitionRepository.ts` |
| router factory | `backend/src/habit-definitions/http/routes.ts` |
| Zod schemas | `backend/src/habit-definitions/http/schemas.ts` |
| integration tests | `backend/src/habit-definitions/__tests__/habit-definitions.test.ts` |

When adding a new **read-model slice**, copy `metrics/`:

| Layer | Reference file |
|---|---|
| query function | `backend/src/metrics/queries/weekly.ts` |
| router factory | `backend/src/metrics/http/routes.ts` |
| Zod schemas | `backend/src/metrics/http/schemas.ts` |

## Domain model

```
User (1) ─< HabitDefinition (1) ─< HabitEntry >─ has one of:
                                                   WorkoutData | WritingData | CustomData
```

### User
Global; `id`, `name`, `isDefault`, `createdAt`. Invariants in `users/domain/User.ts`:
- First user created is automatically default
- Setting one default un-sets the others
- Deleting the default promotes the next-oldest
- The last user cannot be deleted (HTTP 409)

### HabitDefinition
Per-user; `id`, `userId` (FK, cascade), `name`, `type` (`workout` | `writing` | `custom`), `positive`, `color`, `createdAt`. Plus `archivedAt` (nullable, set once; the response exposes it as `archived: boolean`) and two response-only fields computed from the Entries, `entryCount` (one grouped count for the whole list, `EntryRepository.countEntriesForDefinition` for a single habit) and `hasEntries` (`entryCount > 0`). They drive the UI's type lock and the delete / archive dialog, which states the count. Invariants in `habit-definitions/domain/HabitDefinition.ts`:
- Workout and Writing are forced to `positive: true`
- Color is user-selectable from a curated 8-color set (`CURATED_COLORS` in `habit-definitions/domain/Color.ts`, also exported as `HABIT_CURATED_COLORS` from `shared`). Red (`HABIT_NEGATIVE_COLOR = #ef4444`) is excluded for Positive Habits; it is the default for Negative Habits. If no color is provided, the server auto-assigns (rotating palette for Positive, red for Negative). `validateColor` enforces set membership and the red-reservation rule; it is called in the Drizzle adapter for the create and update paths. Backup import bypasses this check intentionally.
- Color is always editable — unlike type, it is not locked once entries exist
- Type cannot change once entries reference the definition (HTTP 409)
- **Delete completely**: a habit with entries can be deleted. Inside the adapter's single `db.transaction` the order is: abandon the active Reward (its final Pot is derived from Entries, which must still exist) → remove the habit from its Routines → delete the Entries through the injected `HabitEntriesPort` (`habit-definitions/infrastructure/EntriesPort.ts`, implemented by `DrizzleEntryRepository`, wired in `app.ts`; `habit-definitions/` never imports `entries/`) → delete the habit → bump `user:<id>`. `entries.habit_definition_id` stays `ON DELETE RESTRICT`, so a plain delete still fails loudly
- **Archive** (`POST /api/habit-definitions/:id/archive`): one-way and only for a habit with entries (`assertArchivable`, 409 otherwise). Same transaction and order as delete minus removing the Entries, then it sets `archived_at`. While archived, `applyPatch` rejects every edit (409), `assertCanAttachReward` and `assertValidMembers` reject new Rewards and Routine memberships (409), and the entries adapter refuses to create, update or delete an Entry of it (`ArchivedHabitEntryError`, 409) inside its own transaction, so a queued offline change for it settles as a Rejected change. `GET /api/entries` leaves Entries of Archived Habits out
- **Pause / resume** (`POST /api/habit-definitions/:id/pause` and `/resume`, body `{ userId, today }`): pausing is reversible and kept as **history**, not a flag — `habit_pauses(id, habit_definition_id FK cascade, paused_on, resumed_on)` in the User's local day, `resumed_on` NULL while paused (at most one open row per habit). Paused Days run from `paused_on` up to the day before `resumed_on`. The response's `paused` is "has an open pause and is not archived" (archiving during a pause leaves the history alone; an Archived Habit is never reported paused). Invariants in `assertPausable` / `assertResumable` (409: archived, already paused, not paused); another User's habit is 403. Pausing runs in one transaction: `removeHabitFromRoutines` through the Routines port (a Routine left with one habit is deleted and its Reward abandoned), then the pause row, then the data-version bump. The habit's own Reward is **not** abandoned. Resuming only closes the open row (a `today` before `paused_on` closes it on `paused_on`). While paused, the entries adapter refuses a create (`PausedHabitEntryError`, 409, naming the habit — so a queued offline create settles as a Rejected change), while updates and deletions still work; `assertValidMembers` refuses the habit in a Routine and `assertCanAttachReward` refuses a new Reward (both 409). The habit stays in `GET /api/entries` and editable

### HabitEntry
`id`, `habitDefinitionId` (FK, restrict), `userId` (FK, cascade), `date` (`YYYY-MM-DD`), `createdAt`. Cross-user `habitDefinitionId` is rejected with HTTP 403. Archetype data lives in child tables, each with `entry_id` PK FK→cascade:

- `entry_workout_data` — `duration` (int, required), `distance` (real), `weight` (real), `number` (real, repetitions), `notes` (text)
- `entry_writing_data` — `words` (int, required), `time` (int)
- `entry_custom_data` — `number` (real, repetitions), `amount` (real, cost spent), `duration` (int)

`name` and `positive` for Custom live on the parent `HabitDefinition`, not on the entry.

### Adding a new archetype

The three archetypes (`workout`, `writing`, `custom`) are spread across many files. To add a fourth, touch all of these in one slice — order matters because TypeScript will catch missed updates once the shared types change:

1. **Shared types** — extend the `HabitType` union and the entry data discriminated union in `shared/src/index.ts`.
2. **DB schema** — add a new `entry_<archetype>_data` table in `backend/src/shared/db/schema.ts` (PK FK→`entries.id` cascade), then `npm run db:generate` and review the SQL.
3. **Domain** — update the `HabitDefinition` invariants in `habit-definitions/domain/HabitDefinition.ts` if the new archetype has rules like Workout/Writing being forced `positive: true`.
4. **Entries http** — extend the discriminated `data` schema in `entries/http/schemas.ts` and the create/update branching in `entries/http/routes.ts`.
5. **Entries infrastructure** — add the insert/update/delete branch in the Drizzle adapter so the child row is written inside the same `db.transaction(...)`.
6. **Metrics** — apply the repetition-counting rule (sum `number` when set, otherwise count as 1, unless the archetype is count-as-1 like Writing) in `metrics/queries/*`.
7. **CSV export** — add any new columns to the header and row mapping in `export/queries` and `export/http/routes.ts`. Unused columns stay blank for other archetypes.
8. **Backup** — `backup/queries/buildBackup.ts` reconstructs the new archetype's `data` from its child table, and `backup/http/schemas.ts` validates the new per-type invariants on import (it mirrors `entries/domain` rather than importing it).
9. **Seed** — extend `backend/src/habit-definitions/seed.ts` if the archetype should ship as a default habit.
10. **Frontend** — add a form variant in `frontend/src/entries/EntryForm.tsx`, render in `EntriesList`, and update `HabitForm` so users can pick the new type.
10. **Tests** — integration test under `backend/src/entries/__tests__/` covering create + list + cross-user 403; frontend RTL test for the form variant.

### Reward
Per-user; `id`, `userId` (FK, cascade), `habitDefinitionId` (FK, **set null** — a Reward outlives its habit so it can stay in the history), `kind` (`priced` | `continuous`, ADR 0006), `name` and `price` (nullable; a CHECK requires both for `priced` and neither for `continuous`), `tariff` (the Tariff in force now), `status` (`active` | `achieved` | `abandoned`), `startDate` (the User's local creation day), `habitName` (the habit's name, kept when its Habit Definition is deleted; while the habit exists the history reads its current name), `closedOn` (the User's local day it left `active`; prompts of a closed Reward are derived as of this day), `finalPot` (the Pot it ended at; null while active — a closed Reward keeps what it reached even if Entries change later), `createdAt`. `reward_transfers(reward_id, week_start, amount)` records each prompt the User marked as transferred (command state in this slice; PK per week so a week can only be marked once; cascades with the Reward). `reward_tariff_history(reward_id, until_week, tariff)` holds the Tariffs a Reward used to have, so settled weeks keep the Tariff they earned at while the Pot stays a pure derivation. The shared `Reward` type is a union discriminated by `kind` (`PricedReward` | `ContinuousReward`; the active variants add `lastWeekEarned` for the continuous one), so the compiler forces every consumer to handle both. The migration that added `kind` rebuilds the table and copies `reward_transfers` / `reward_tariff_history` aside first, because `PRAGMA foreign_keys=OFF` is a no-op inside the migration transaction and the `DROP TABLE` would otherwise cascade-delete them. A Continuous Reward is never achieved (`settleAchieved` skips it), its Pot is uncapped, its `final_pot` is the uncapped total, and `settleWeeks` walks every week since its start (acceptable at this scale). `transferPrompts(reward, entries, today, marked)` in `shared/src/pot.ts` takes the marked transfers so they consume the price first (ADR 0006). Switching kind: continuous → priced is `PUT /api/rewards/:id` with both `name` and `price`; priced → continuous is `POST /api/rewards/:id/switch-to-continuous` (one transaction). Invariants in `rewards/domain/Reward.ts`: only positive habits can carry a Reward (400), at most one active Reward per habit (409), cross-user habit rejected (403). **Automatic abandonment:** `habit-definitions/` never imports `rewards/`. The Habit Definition adapter takes a `HabitRewardsPort` (`habit-definitions/infrastructure/RewardsPort.ts`) which `DrizzleRewardRepository` implements; it is called with the open transaction when a habit is deleted or turns negative, so both changes commit or roll back together. The port lives in `infrastructure/` (not `domain/`) because it carries a Drizzle transaction handle. `app.ts` binds the two adapters late because each needs the other. The final Pot is derived as of the server's UTC day (a habit edit carries no client `today`). The Habit Definition is reached through the `HabitLookup` port (`rewards/domain/RewardRepository.ts`), satisfied structurally by the habit-definitions repository and wired in `app.ts`. The Pot is never stored: it is a read model derived from Entries (ADR 0005). `rewards/queries/listRewardsWithPot.ts` reads the User's active Rewards and the Entries of their habits in two queries and runs the pure settlement in `shared/src/pot.ts` (`computePot`, `settleWeeks`, `firstWeekMinimum`; imported as `@habitsapp/shared/pot`, a subpath export so the same rules can run on the client). **Paused Days (006):** `PotReward.pauses` carries the habit's pause history (`loadPauses` reads `habit_pauses` once for all the Rewards' habits). `isPausedDay` excludes Paused Days from the Complete Days, and a week's minimum is `round(4/7 × counted days)`, floor 1, 0 when nothing can count (`weekMinimum`, which `firstWeekMinimum` is now a special case of); `currentWeek` reports them as `paused`. `earningDates` leaves out Entries on Paused Days, and the client overlay passes `reward.pauses` into the same functions. Routine Rewards get no pauses: a Paused Habit has already left its Routines. **Floor:** the figure the Pot, achievement and abandonment all use is `max(derived from Entries, total marked as transferred)` (`flooredPot` in `shared/src/pot.ts`), capped at the price — so correcting the log can never contradict money already moved, and the server and the client overlay agree. **Offline overlay:** `frontend/src/rewards/pendingOverlay.ts` (`overlayPendingPot`, following `metrics/pendingOverlay.ts`) re-runs `computePot` over the server's `earningDates` plus the queued creates (in-window ones only, judged by the `recordedOn` stamped when queued) minus the queued deletions, then caps at the price; there is a single settlement implementation, in `shared/`. `RewardsBlock` uses it and shows a pending hint; each Reward renders as a `RewardCard`, whose this-week track (`WeekTrack`) runs `currentWeek` from `shared/src/pot.ts` over the overlaid `earningDates` the overlay returns, so the preview of the unsettled week follows the same rules as the Monday settlement, and whose *Log today* button calls `openLogFor(habitId)` (or, for a Routine Reward, `openLogForHabits(missingToday)`) on the shared `LogEntryDialog`; the achievement settle call still keys off the server's figure only, and a drain that pushed invalidates `rewards`. **Accrual Window:** `entries.recorded_on` holds the User's local day an Entry was logged (or last re-dated) on, sent by the client — `created_at` is server UTC and, for a queued Entry, the sync moment, so it cannot answer the question. NULL (legacy rows, backup restores) is treated as inside the window; an edit that keeps the date does not refresh it. Writes bump the `user:<id>` data-version token inside the same transaction.

### Routine
Per-user; `routines(id, user_id, name)` and `routine_habits(routine_id, habit_definition_id, position)` (both FKs cascade). The domain (`routines/domain/Routine.ts`) enforces BR-001 — at least `MIN_ROUTINE_HABITS` (2) distinct members, each existing (404), owned by the same User (403) and positive (400) — and is wired to Habit Definitions through a `HabitLookup` port satisfied by the habit-definitions repository in `app.ts`. **Automatic removal (BR-006):** `habit-definitions/` never imports `routines/`; its adapter takes a `HabitRoutinesPort` (`habit-definitions/infrastructure/RoutinesPort.ts`, implemented by `DrizzleRoutineRepository`) called inside its transaction when a habit is deleted or turns negative; a Routine left below the minimum is deleted. **Membership history (BR-005):** `routine_membership_history(routine_id, until_week, habit_definition_id)` records the habits a Routine had before each change, keyed by the Monday the change takes effect from (a second change in the same week keeps the first record), mirroring `reward_tariff_history`; it has no FK to the habit so a deleted habit keeps counting for the weeks it belonged to. `PUT /api/routines/:id` takes the User's local `today` for this; automatic removals use the server's UTC day. **Rewards port:** the routines adapter takes a `RoutineRewardsPort` (`routines/infrastructure/RewardsPort.ts`, implemented by `DrizzleRewardRepository`) to reject adding a habit already covered by another active Reward and to abandon the Routine's Reward when it is deleted; the Reward adapter reads Routines through a `RoutineLookup` port. **Today's completion** is a read model, `routines/queries/routinesToday.ts` (`GET /api/routines/today`): per Routine, which members have an Entry dated `today`, plus the per-habit count so the client overlay can apply queued deletions. Routine Rewards: `rewards.routine_id` (FK **set null**) and `rewards.routine_name` / `rewards.routine_snapshot` (JSON `{habitIds, previous}`) are set when the Routine is deleted, so the history still names it and can derive its prompts. `shared/src/routine.ts` (`@habitsapp/shared/routine`: `membersForWeek`, `routineCompleteEntries`) derives one synthetic Entry per Routine Complete Day, judging each week with the members in force for it, and that list is passed to the one settlement in `shared/src/pot.ts` — there is no second settlement. `GET /api/rewards` adds `routine` (id, name, members, `previousMembers`) and `habitEarningDates` (per-habit in-window dates) to a Routine Reward so the client overlay (`rewards/pendingOverlay.ts`) applies queued Entries per habit and re-derives the days with the same function. A habit is covered by at most one active Reward (BR-004), enforced at Reward creation and at Routine membership edits with 409 naming the Reward in the way.

### AppSettings
Singleton key/value table — currently `currency` (default `EUR`) and `locale` (default `en`).

## HTTP surface

All data-bearing endpoints are mounted under an **`/api`** prefix (an `express.Router()` group in `app.ts`). This keeps them from colliding with the SPA's client-side routes (`/`, `/journal`, `/rewards`, `/metrics`, `/settings/…`) — without it, a hard-reload/deep-link to `/settings` would hit the API and return JSON instead of the app shell. `GET /health` deliberately stays at the **root** (un-prefixed) so platform healthchecks have a stable path; it is also the carve-out from the instance gate (the gate guards `/api/*`, leaving `/health` and the static SPA open).

| Endpoint | Notes |
|---|---|
| `GET /health` | `{ ok: true }` — **root, not under `/api`** |
| `GET /api/auth/status`, `POST /api/auth/login`, `POST /api/auth/logout` | instance password gate (see "Instance password gate"). **Open** — mounted before the gate middleware. `status` returns `{ gated, authenticated }`; `login` takes `{ password }` and sets a signed session cookie |
| `GET/POST /api/users`, `PUT/DELETE /api/users/:id` | CRUD |
| `GET /api/habit-definitions?userId=`, `POST /api/habit-definitions` (body requires `userId`), `PUT/DELETE /api/habit-definitions/:id`, `POST /api/habit-definitions/:id/archive`, `POST /api/habit-definitions/:id/pause` and `/resume` (`{ userId, today }`) | per-user list; includes Archived Habits (`archived: true`), `paused` and `entryCount`; `DELETE` removes the habit and its Entries; pause/resume answer 403 for another User's habit and 409 for an Archived, already paused or not paused habit |
| `GET /api/entries?userId=&habitDefinitionId=&cursor=&limit=`, `POST /api/entries`, `PUT/DELETE /api/entries/:id` | cursor pagination ordered by `(date DESC, id DESC)`; cursor is base64url JSON `{date, id}`; default page size 15, max 100 |
| `GET /api/metrics/weekly?userId=&habitDefinitionId=&today=` | current week (Mon–Sun), per-day sparse `counts` per habit; `today` (YYYY-MM-DD) is optional and used by tests |
| `GET /api/metrics/by-type?userId=&today=` | 13-week range (Mon–Sun) ending at the anchor week; per-archetype repetitions; always 13 ordered weeks, zero-filled |
| `GET /api/metrics/by-habit?userId=&today=` | same 13-week range; per-habit instead of per-archetype; sparse |
| `GET /api/metrics/summary?userId=&today=` | last-30-day rollup: `mostRegistered`, `leastRegistered` (zero-entry habits can win), `badHabitsTotalCost` (sum of `entry_custom_data.amount` where the definition is `positive=false`), `activeHabitsCount` |
| `GET /api/metrics/heatmap?userId=&today=` | rolling 26 weeks per habit; sparse `{date, count}[]`; habits ordered by most-recent in-range entry, empty habits last; `archivedHabits` and `pausedHabits` carry the Archived and the Paused Habits' heatmaps apart (same range and ordering; an Archived Habit is never under `pausedHabits`). Scoped to the User. The other metrics (`summary`, `weekly`, `by-type`, `by-habit`) ignore Archived Habits via `NOT_ARCHIVED_SQL` / `archived_at IS NULL`; `summary`, `by-type` and `by-habit` also ignore habits paused now via `NOT_PAUSED_SQL` / `DEFINITION_NOT_PAUSED_SQL` (`metrics/queries/sql-fragments.ts`), while `weekly` (the Journal chart) keeps them |
| `GET /api/export/csv?userId=&from=&to=` | `text/csv; charset=utf-8`, attachment. Columns: `date, habit_name, type, positive, duration, distance, weight, amount, notes, words, time, number`. RFC-4180 escaped; unused archetype columns are blank; Entries of Archived Habits are included (no marker column) |
| `GET /api/backup?userId=` | `application/json`, attachment. Full round-trippable bundle `{ version, exportedAt, habitDefinitions[], entries[] }` for one user; each definition carries a bundle-local `key` (never a database id), `archived?` and `paused?` (current state only, never on an Archived Habit); entries cite it as `habitKey` and keep `habitName` as the fallback for older bundles (`backup/resolveDefinition.ts`: key first, else the active habit of that name). The bundle version is unchanged: the new fields are optional |
| `POST /api/backup/import` | body `{ userId, version, habitDefinitions[], entries[] }` → `ImportResult { habitsCreated, habitsSkipped, entriesCreated, entriesSkipped }`. Merge-skip (definition by name **and** archived state, entry by habit+date; an Archived Habit already present is frozen, so its bundle Entries are skipped). An imported Archived Habit is created active, gets its Entries, then archived through the repository port; an imported Paused Habit the same way, then paused through `habitRepo.pause` from the server's UTC day (the paused state never splits a match: an existing habit is left as it is); the schema rejects an archived definition with no entries; whole bundle is Zod-validated up-front, then applied via the habit-definition + entry repository ports |
| `GET /api/rewards/history?userId=` | achieved and abandoned Rewards, newest first, each with `habitName`, its `prompts` (derived as of `closed_on`, or the optional `today` for rows closed before that was recorded) and `pot` = `final_pot` (the Pot they ended at; a pre-existing achieved row without one ends at its price) |
| `POST /api/rewards/:id/switch-to-continuous` | body `{ userId, today, tariff }` → 201 new Continuous Reward. One transaction: the active Priced Reward closes as `abandoned` (`final_pot`, `closed_on` = `today`), or as `achieved` at its price if its Pot had already reached it, and a Continuous Reward starts on the same habit with `startDate` = `today`. 400 if the Reward is not priced or the Tariff is not positive; 403/404/409 as for edit |
| `PUT /api/rewards/:id` | body `{ userId, today, name?, price?, tariff? }`. On a Continuous Reward only `tariff` is an edit; `name` **and** `price` together turn it into a Priced Reward (same row; achieved at once if the Pot reaches the price), and either alone is 400. Active Rewards only (409 otherwise), owner only (403), 404 if missing. A Tariff change records the replaced Tariff in `reward_tariff_history` (applies to weeks before this week's Monday); a price at or below the derived Pot achieves the Reward in the same transaction |
| `POST /api/rewards/:id/transfers` | body `{ userId, weekStart, today }` → 201 `{ weekStart, amount, transferred: true }`. Records that the money for that week's prompt was moved, for the prompt's own full amount (the amount is never taken from the request). Any Reward status; owner only (403); 409 if the week is already marked; 400 if the week has no prompt (below the minimum, not settled yet, or after the Reward closed). Bumps the data-version token. Never touches the Pot |
| `POST /api/rewards/:id/abandon` | body `{ userId, today }`. Moves an active Reward to `abandoned` and records the Pot it had reached in `final_pot` |
| `POST /api/rewards/settle` | body `{ userId, today }` → `{ achieved: number[] }`. Records the active → achieved transition for every Reward whose derived Pot has reached the price, in one transaction that bumps the data-version token. Idempotent. A POST on purpose: the transition is persisted state and must not be a side effect of a GET; Home calls it (silently, via `settleRewards` in `rewards/queries.ts`) when it sees a Pot capped at its price |
| `GET /api/rewards?userId=&today=`, `POST /api/rewards` | active Rewards of one User, each with its derived `pot`, capped at the price, plus `pauses` (the habit's pause history, `{ pausedOn, resumedOn }[]`, empty for a Routine Reward) and `prompts` (the weekly transfer prompts: `{ weekStart, amount, transferred }` — derived by `transferPrompts` in `shared/src/pot.ts` and merged with the recorded transfers by `withTransfers`, so a marked week keeps the amount recorded), `earningDates` (one date per Entry inside the Accrual Window) and `previousTariffs` — what a client needs to recompute the Pot and the prompts offline (`today` is the User's local day; defaults to the server's UTC day); create takes `{ kind, userId, habitDefinitionId | routineId (exactly one), name, price, tariff, startDate }` (`kind` defaults to `priced`; `continuous` takes only `{ userId, habitDefinitionId, tariff, startDate }`) where `startDate` is the User's local day; a Continuous Reward is listed without `name`/`price` and with `lastWeekEarned`. 400 for a Negative Habit or a non-positive price/tariff, 403 for another User's habit, 404 for a missing habit, 409 when the habit already has an active Reward |
| `GET /api/routines?userId=`, `POST /api/routines` (`{ userId, name, habitDefinitionIds }`), `PUT /api/routines/:id` (`{ userId, name?, habitDefinitionIds?, today? }`), `DELETE /api/routines/:id?userId=` | per-user Routines. 400 below two habits or for a Negative Habit, 403 for another User's habit or Routine, 404 when missing, 409 when adding a habit already covered by another active Reward to a rewarded Routine. Delete abandons the Routine's active Reward |
| `GET /api/routines/today?userId=&today=` | today's completion per Routine: `{ routineId, name, complete, done[], missing[], counts }` |
| `GET /api/sync/version?userId=` | `{ version }` — opaque change token for one User's view of the instance (their data plus the instance-wide bits). Two indexed lookups, no scan. Clients compare for equality only; the format is not part of the contract |
| `GET /api/settings`, `PUT /api/settings/currency`, `PUT /api/settings/locale` | global singleton; currency validated against `SUPPORTED_CURRENCIES`, locale against `SUPPORTED_LOCALES` (`en`, `es`) |

The frontend never hardcodes the prefix per call: `apiFetch` prepends `/api` once (`frontend/src/lib/api.ts`), and feature hooks pass bare paths like `/entries`.

**Repetition-counting rule** shared across all metrics endpoints: for Workout and Custom entries, sum the `number` field when set, otherwise count the entry as 1. Writing entries always count as 1.

## Backend runtime

- **Config**: `dotenv` loads `backend/.env`. Variables: `PORT` (default 3001), `DATABASE_URL` (default `./habits.db`), `CORS_ORIGIN` (default `http://localhost:5173`), `FRONTEND_DIST_DIR` (production only), `GATE_PASSWORD` + `SESSION_SECRET` (instance gate, see below), and the standard `OTEL_*` vars (telemetry, see below)
- **Production static serving**: when `NODE_ENV=production`, `createApp()` registers `express.static(FRONTEND_DIST_DIR)` *after* the API routes and a catch-all `GET /{*splat}` that serves `index.html` for React Router deep links. In other environments unknown routes return 404

### Instance password gate

An optional, instance-wide barrier for public deployments — **not** per-user auth. It lives in `backend/src/shared/auth/gate.ts` (a cross-cutting concern, not a slice: no domain/infrastructure layer, no DB table). `app.ts` reads the config once via `readGateConfig()`, mounts the open `/api/auth` router, then `createGateMiddleware()` on the rest of `/api`.

- **Fail-open**: when `GATE_PASSWORD` is unset the gate is disabled and every endpoint behaves as before. This keeps local dev and tests config-free (no gate env vars in `test-setup`).
- **Session**: on a correct password the server issues a signed, HTTP-only cookie (`habits_gate`) — `base64url(payload).HMAC-SHA256(payload, SESSION_SECRET)` with a ~24h expiry, `Secure` in production. The middleware verifies the signature (timing-safe) and expiry on every `/api` request; the password itself is compared via fixed-length SHA-256 digests so there's no length leak.
- **Startup guard**: `assertGateConfig()` throws if `GATE_PASSWORD` is set without `SESSION_SECRET`, so a gated instance can never boot with unsigned (forgeable) sessions.
- **Frontend**: `GateGuard` (`frontend/src/gate/`) reads `GET /api/auth/status` above the feature providers and shows the unlock screen when `gated && !authenticated`. A `401` from any call re-checks status (handled centrally in `main.tsx`), so an expired session bounces the user back to the unlock screen instead of a toast.
- **Dev runner**: `tsx watch src/index.ts`

### Telemetry / observability

An optional OpenTelemetry layer that exports backend traces/metrics/logs to a managed external backend over OTLP — a cross-cutting concern in `backend/src/shared/observability/` (no domain/infrastructure layer, no DB table), like the instance gate. Full operator guide: [`OBSERVABILITY.md`](./OBSERVABILITY.md).

- **Fail-open**: telemetry starts only when an OTLP endpoint (`OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`) is configured, and is always inert under `NODE_ENV=test`. Unconfigured ⇒ no SDK, no overhead, behaviour identical to today. `readTelemetryConfig()` decides on/off; `startTelemetry()` boots the SDK once.
- **Startup ordering**: `src/index.ts` imports `shared/observability/instrument.ts` *before* `app.ts`, so the SDK initialises ahead of any instrumentable module (express, `http`, better-sqlite3). The `createApp()`/`index.ts` split is preserved — `supertest` still builds the app without a port.
- **Naming**: called *telemetry/observability* throughout; "Metrics" stays reserved for the habit Metrics product domain. Observability counters are *telemetry metrics*.
- **Privacy**: no Entry Data, Cost Spent, habit names, or User names are ever exported — only operational attributes (route, status, duration, error class).
- **Status**: the SDK bootstrap + fail-open config is implemented (the SDK connects but emits nothing on its own). Trace export with payload suppression, telemetry metrics, and correlated logs are planned on top of it.

## Database layer

- Connection (`src/shared/db/index.ts`): opens `DATABASE_URL`, applies `journal_mode = WAL` and `foreign_keys = ON`
- Schema (`src/shared/db/schema.ts`): `users`, `habit_definitions`, `habit_pauses`, `entries`, the three archetype child tables, `rewards`, and `app_settings`
- Migrations live in `backend/drizzle/`. Generate with `npm run db:generate`, apply with `npm run db:migrate`. Also applied on startup via `runMigrations()` in `src/shared/db/migrate.ts`
- Seeding is **not** at startup — it's triggered in `createUser()` and skipped when `NODE_ENV=test`

## Frontend

- Build: Vite 8 (port 5173); plugins `@vitejs/plugin-react`, `@tailwindcss/vite`
- Path alias `@/*` → `src/*` (defined in both `tsconfig.json` and `vite.config.ts`)

### Provider stack

Transport-level in `src/main.tsx` (outer → inner):
1. `React.StrictMode`
2. `QueryClientProvider` — TanStack Query with `refetchOnWindowFocus: true`, a retry predicate that gives up immediately on `OfflineError` and 4xx, and a `MutationCache` whose `onError` surfaces toasts via `sonner` (every mutation error becomes a toast for free)
3. `BrowserRouter`
4. `<App />`

### How reads stay fresh without polling

Three mechanisms, in order of who handles what:

1. **Local writes** invalidate their own query keys in `onSuccess`. Instant, no network guesswork.
2. **Remote writes** (another device) are caught by `DataVersionSync` — see below.
3. **`staleTime: 30 min` + `refetchOnWindowFocus`** is only a *backstop*, bounding how long the app could sit on old data if (2) were failing silently.

The default in `main.tsx` is deliberately long and uniform: no `queries.ts` overrides it except the gate (`Infinity` — it changes only via login/logout or a 401, each of which invalidates the key explicitly, and it is the one resource with no cross-device path). Per-resource staleness tuning would just be guessing at how often data changes; the token *knows*.

**`DataVersionSync`** (`frontend/src/sync/`, mounted once in `App.tsx`) is the mirror image of `EntrySync`: that one pushes local changes out, this one pulls remote ones in. It calls `GET /api/sync/version?userId=` and, only when the token differs from the last one it saw, invalidates `users`, `settings`, `habit-definitions`, `entries`, `metrics` and `rewards`. It runs on mount, on `visibilitychange` to visible, on `online`, and on a 60s interval **while the document is visible** — a backgrounded tab polls nothing, and the foreground transition covers the catch-up. That transition is the load-bearing one on mobile: returning to an installed PWA remounts nothing and reconnects nothing, so without it a phone would sit on stale data until a reload it rarely gets.

Two deliberate details: the first check for a user only records a baseline (invalidating there would refetch data the app has just loaded, on every cold start), and it uses `apiFetch` directly rather than a `useQuery` — like `drainPendingEntries`, it is a background signal that is never rendered and whose failures must stay silent, where a `useQuery` would route every offline foreground through the global `QueryCache.onError` toast.

**The token** (`backend/src/shared/db/dataVersion.ts`, table `data_versions`) is a counter per scope — `global` for the User list and instance settings, `user:<id>` for that User's Habit Definitions and Entries — bumped **inside the same transaction as the write it describes**, which is what the "infrastructure owns transactions" rule buys: a bump outside the transaction could be observed without its change, or survive a rollback and advertise one that never happened. A counter rather than a timestamp because it moves for updates and deletes too, which a `max(created_at)` over the data tables would miss entirely. Paths that apply nothing don't bump: an idempotency-key replay, a no-op `PUT`. The per-user scope is why one person logging on a shared instance doesn't make everyone else's devices refetch.

Reading it is two indexed primary-key lookups, so a check that answers "nothing changed" — the overwhelmingly common case — costs a fraction of the entries + metrics refetch it replaces.

Metrics reads are additionally keyed by — and send — `today`, the user's **local** calendar day (`entries/date.ts`'s `todayIso`). Entries are logged against the local day, so metrics must be windowed the same way or a late-evening Entry falls outside "this week" for users whose offset differs from the server's. Keying by it also means a session left open across midnight rolls to the new day's window instead of serving the previous one indefinitely.

App-level in `src/App.tsx` (outer → inner):
1. `UserProvider` — active user state + `localStorage` persistence
2. `LogEntryDialogProvider` — owns the shared Log/Edit modal opened from the tab bar's `+`, a Reward's *Log today* and the entries lists
3. `LocaleProvider` — calls `setActiveLocale()` and re-keys its subtree so static `t(...)` calls re-evaluate on locale change
4. `EntrySync` + `DataVersionSync` — headless, render nothing; the outbound and inbound halves of staying in sync (see "How reads stay fresh without polling")
5. `Header` + `Routes` + `TabBar` (fixed bottom navigation; `<main>` pads its bottom to clear it and the safe area) + `<Toaster richColors position="top-center" />`

### Routing

| Path | Component |
|---|---|
| `/` | `Home` (labelled *Today*) |
| `/journal` | `Journal` |
| `/rewards` | `Rewards` |
| `/metrics` | `Metrics` |
| `/settings` | `Settings` (index) |
| `/settings/habits` | `SettingsHabits` — Habit Definitions + Routines |
| `/settings/data` | `SettingsData` — CSV export, backup, discard pending |
| `/settings/users` | `SettingsUsers` |
| `/settings/preferences` | `SettingsPreferences` — language + currency |
| `/settings/session` | `SettingsSession` — instance gate logout (linked only when gated) |

The four destinations of the bottom `TabBar` (Today, Journal, Rewards, Metrics) are the ones used by rhythm; Settings is reached from the header gear. The `Settings*` subpages live in `pages/SettingsPages.tsx` and only compose existing feature sections. Rewards-wide derived values shared by several surfaces (the settle trigger, the money-to-move total behind Today's strip and the Rewards tab dot) are hooks in `rewards/hooks.ts`.

### UI primitives

- shadcn components under `src/components/ui/`: `button`, `input`, `select`, `dialog`, `dropdown-menu`, `switch`, `label`, `alert-dialog`
- `date-picker.tsx` is **in-house** (not a shadcn install) — built to avoid pulling Popover/Calendar deps. Used in the entry form and the CSV export
- Compose classes with `cn()` from `@/lib/utils` (clsx + tailwind-merge)
- Use the `radix-ui` umbrella package for primitives (Slot, Dialog, Select)

### Styling

- Tailwind v4 via `@tailwindcss/vite` — **no PostCSS, no `tailwind.config.js`**
- `src/index.css` contains:
  - `@import "tailwindcss"`
  - `:root` with shadcn neutral tokens (oklch)
  - `@theme inline` mapping tokens to Tailwind utilities
  - `@layer base` resets (border, background, full-height layout, font)

### i18n and locale

- `settings.locale` (`en` | `es`) is the source of truth, applied by `LocaleProvider`
- UI strings: `t(key)` against a flat-key dictionary in `src/lib/i18n.ts`
- Date/number formatting: `getLocale()` in `src/lib/locale.ts` maps `en` → `en-US`, `es` → `es-ES`
- **Never** call `Intl.DateTimeFormat(undefined, …)` or `Date#toLocaleDateString(undefined, …)` — always pass `getLocale()`
- `VITE_LOCALE` works as a build-time override for tests

### API client

`src/lib/api.ts` exports `apiFetch<T>(path, options)` which prefixes `VITE_API_URL`, defaults `Content-Type: application/json`, serializes the body, throws on non-2xx, and returns `response.json()` typed as `T`.

### Data fetching conventions

Each frontend feature folder (`entries/`, `habits/`, `users/`, `metrics/`) owns a `queries.ts` that exports its TanStack Query hooks and a `<feature>Key(...)` builder. Conventions:

- **Query keys** are tuples starting with the feature name, e.g. `['entries', userId, habitDefinitionId ?? 'all']`. Always include `userId` so switching active user invalidates cleanly.
- **`enabled: userId > 0`** on any query that depends on the active user — `UserProvider` returns `0` before a user is selected.
- **Mutation hooks invalidate by feature prefix**, not by exact key: `qc.invalidateQueries({ queryKey: ['entries'] })`. Anything that changes entries also invalidates `['metrics']` since metrics are derived. Follow the same pattern when adding new derived read models.
- **No manual error toasts** — `MutationCache.onError` in `main.tsx` already surfaces every mutation error. Only catch in components for inline UI state.
- **Cursor pagination** uses `useInfiniteQuery` with `getNextPageParam: (lastPage) => lastPage.nextCursor`; see `useEntriesInfinite` for the canonical example.

### Active user

`UserProvider` (`frontend/src/users/UserContext.tsx`) owns the active `userId` and persists it to `localStorage`. Components read it via the `useUserContext()` hook. Before the first user exists or is selected, the active id is `0` — feature queries gate on `userId > 0` rather than rendering empty states from a request that 400s.

### PWA / service worker

The app is an installable PWA with read-only offline support, configured through `vite-plugin-pwa` (`generateSW`, Workbox under the hood) in `frontend/vite.config.ts`. No separate `sw.js` is hand-written — the worker is generated at `vite build`. It is built **only in production builds**; `vite dev` has no worker, and the plugin is `disable`d entirely under `--mode e2e`, so the Playwright harness never registers it.

- **Registration / updates** — `registerType: 'prompt'`; `injectRegister: false`. `PwaUpdatePrompt` (`frontend/src/pwa/PwaUpdatePrompt.tsx`) calls `useRegisterSW` from `virtual:pwa-register/react`, which registers the worker and exposes `needRefresh`. When a new build is waiting it shows a persistent Sonner toast whose action calls `updateServiceWorker(true)` to skip-waiting and reload — so installed users never pin to a stale worker.
- **App shell** — `globPatterns` precache the built JS/CSS/HTML/icons; `navigateFallback: 'index.html'` serves the SPA offline for every client-side route (with `/api/` denied). Google Fonts are runtime-cached (`CacheFirst`/`StaleWhileRevalidate`) so type stays legible offline.
- **Runtime API cache** — `GET /api/*` responses are cached `NetworkFirst` in the `habits-api-cache` (keyed by full URL, only 200s, `maxAgeSeconds` 1 day). Online always prefers fresh data; offline falls back to the last-fetched response. Non-GET methods are never cached. One normalisation: a `cacheKeyWillBeUsed` plugin strips the `today` param from the **cache key** (the network request still carries it). Without it, the first launch of a new day would request a URL that was never cached and the offline fallback would find nothing where yesterday's copy sits. The plugin is serialised into `sw.js` by `workbox-build`, so it must stay self-contained — no closing over anything in `vite.config.ts`.
- **Gate × cache policy (RISK-G1)** — `/api/auth/*` is **deliberately excluded** from the runtime cache, so an expired gate can never be satisfied from cache. The last gate status confirmed online — `{ gated, authenticated, at }` — is persisted by the gate module (`frontend/src/gate/storage.ts`); when the gate status can't be fetched (typically offline), `GateGuard` opens a gated instance **only within a 2-hour grace window** (`OFFLINE_GRACE_MS`) of the last online unlock, and **fails closed** past that window (or when last known locked) by showing the unlock screen rather than serving cached data. Known-open instances pass through so the offline shell still works. On logout, `clearApiCache()` (`frontend/src/pwa/cache.ts`) evicts the whole API cache. **Residual limitation:** because there is no server to consult offline, a gate session that expires purely by server-side timeout cannot be enforced while offline — the privacy guarantee holds for explicit lock/logout and for online expiry (401 → locked), and offline access is bounded to the 2-hour grace window, but an unattended device unlocked within that window can still read cached data offline.
  - **Pending offline Entry changes are hidden but retained across a re-lock, not evicted (`001-offline-entry-logging.md` OQ-002).** `GateGuard` renders either `<GateScreen>` or `{children}` — never both — so when it shows the lock screen, everything mounted under it (`EntrySync`, `Header`, every page) unmounts too: the drain stops, the pending-count indicator disappears, and nothing reads the local pending store. `clearApiCache()` only evicts the Service Worker's `GET` response cache; it never touches the `localStorage`-backed pending-Entry store (`frontend/src/entries/offlineStore.ts`), so a logout, a 401, or an expired grace window all leave pending changes on the device, invisible until the next successful unlock remounts the app and the drain resumes. This is a materially larger residual privacy claim than the read-cache limitation above: unsynced **Entry Data**, including **Cost Spent**, can now sit at rest on a locked device indefinitely, not just within the bounded grace window. It's a deliberate trade (`001-offline-entry-logging.md` BR-005: no local change is dropped without either reaching the backend or being explicitly discarded by the user) — losing data the user believed was saved was judged worse than this exposure. The only way to clear it is the explicit "Discard pending changes" action in Settings (see below), which the user must trigger themselves.
- **Offline mutations** — scoped to **Entries** only; **Habit Definitions**, **Users** and **Settings** stay online-only. `apiFetch` (`frontend/src/lib/api.ts`) wraps `fetch` and, when the request never reaches the server (a network-level `TypeError`), throws a distinct `OfflineError` rather than a generic failure. The global `MutationCache.onError`/`QueryCache.onError` handler in `frontend/src/main.tsx` maps it to a clear "you're offline" Sonner toast for every mutation still covered by that non-goal. Those mutations carry no optimistic updates (they only invalidate `onSuccess`), so a failed offline write never appears saved.
  - **Entry writes** (`frontend/src/entries/offlineStore.ts`, `queries.ts`, `sync.ts`, `EntrySync.tsx`) are the one exception, and offline create/edit/delete all go through it. `useCreateEntry` catches `OfflineError` and, instead of failing, writes the create to a durable `localStorage`-backed store (`offlineStore.ts`) keyed by a client-only negative `localId` that is never sent to the server. `useUpdateEntry`/`useDeleteEntry` branch on the id's sign: a negative id (a create that hasn't synced yet) is amended or removed in the store in place — there's nothing to `PUT`/`DELETE` against — while a positive id queues an update or delete **op** keyed by that server id. Ops collapse by design: the store holds at most one op per Entry id, so a second edit replaces the first (net update) and a delete replaces any queued update (net delete) — this is what satisfies the "local changes collapse before push" requirement without any separate reconciliation step. The store write is synchronous; if it throws (e.g. quota exceeded) the mutation fails for real rather than silently dropping the change (BR-001). Pending creates and ops are **overlaid at read time** onto `useEntriesInfinite` (`EntriesList` — suppressing deleted Entries and substituting updated values) and `useWeeklyMetrics` (`WeekChartSection`, via `metrics/pendingOverlay.ts` — creates and deletes only; queued edits aren't reflected on the chart) rather than injected into TanStack Query's cache — cursor pagination on `(date DESC, id DESC)` would otherwise break. `EntrySync` (mounted once in `App.tsx`) drains the store sequentially — creates via `POST /api/entries`, then ops via `PUT`/`DELETE /api/entries/:id` — on mount, on the browser's `online` event, and every 30s while online, using `apiFetch` directly (not a mutation) so a failing background drain never spams the global error toast; a Header pill (`usePendingChangesCount`) shows the total pending count (creates plus ops), absent at zero.
  - **Sync resilience** (`syncStatus.ts`, `sync.ts`'s `handleDrainError`) — a drain attempt's outcome per item is decided by what `apiFetch` threw: `OfflineError` stops the whole drain without affecting the failure streak (offline is expected, not a failure — the indicator stays neutral "pending"); a 401 mid-drain invalidates the gate-status query key instead (routes into the existing `main.tsx`/`GateGuard` re-lock path) rather than being treated as a rejection; any other 4xx is treated as an unfixable rejection — the item is discarded and a Sonner toast names it and the server's reason (`t('sync.rejected', ...)`), so one poisoned item never blocks the rest of the backlog (two carve-outs from that blanket 4xx-discard are described below); anything else (5xx, unexpected) is a transient failure and counts toward a module-level `failureStreak` in `syncStatus.ts`. A run that completes without stopping resets the streak to 0 on any outcome that isn't a transient failure (success, nothing to do, or an item discarded) — `isSyncFailing()` only flips true once the streak reaches a threshold of 3 consecutive failing *runs*, so a single blip never surfaces as a problem. The Header's failing pill (`useIsSyncFailing`, `entries/queries.ts`) additionally requires `navigator.onLine` — going offline always shows the neutral state regardless of the streak — and offers a manual retry that just calls `drainPendingEntries` again.
  - **Discard pending changes** (`offlineStore.ts`'s `discardAllPending`, `entries/DiscardPendingSection.tsx`) — the one sanctioned exception to BR-005 ("no local change is dropped without either reaching the backend or being explicitly discarded by the user"): an explicit, confirmed, all-or-nothing action in Settings under "Your data" that clears every pending create and op across every User on the device in one shot. Rendered only while `usePendingChangesCount() > 0`.
  - **Exactly-once push (`002-entry-sync-protocol.md`, closes GRISK-001)** — every Pending change carries an opaque Idempotency Key, generated once with `crypto.randomUUID()` at queue time in `offlineStore.ts` (`addPendingEntryCreate`/`addPendingEntryUpdate`/`addPendingEntryDelete`) and persisted with the change, so it stays stable across retries and survives a reload. It identifies the *change*, never the Entry (BR-003) — it's never derived from Entry Data, Cost Spent, or any name, and authenticates nothing (BR-007; that's `003`'s problem). `sync.ts` sends it on every create/update/delete push (body field on create/update, JSON body on the otherwise-bodyless `DELETE`). The backend records applied keys in `applied_idempotency_keys` (`key` — the primary key, no FK to `entries` since the record must outlive a deleted Entry — `entryId`, `responseBody`, `createdAt`) and, inside the same `db.transaction(...)` as the write it guards (`entries/infrastructure/DrizzleEntryRepository.ts`), checks for a recorded key *before* doing anything else: a hit replays the original outcome verbatim without re-applying, even if the retried payload differs; a miss applies the change and records it before the transaction commits, so a crash between the two can't happen. A unique-index collision on the insert (EDGE-002, two drains racing) is mapped rather than left to escape as a raw driver error, though within this single-process, synchronous-SQLite app a true interleaving is only a defensive concern, not a reachable one. The key is optional everywhere (`InsertInput`/`UpdateInput`/`deleteEntrySchema`) so a pre-upgrade client's keyless backlog still drains as before (at-least-once, same as today). **Retention (US-002, resolves OQ-001)**: `entries/infrastructure/idempotencyKeyRetention.ts` deletes recorded keys older than `IDEMPOTENCY_KEY_RETENTION_MS` (30 days — deliberately longer than a Pending change could plausibly stay queued on a device, e.g. a phone offline for a long trip; storage is cheap compared to silently reinstating GRISK-001 with no error, RISK-002). `startIdempotencyKeyCleanup()` runs it on an unref'd `setInterval` (every 6h) from `index.ts`, inert under `NODE_ENV=test` and wrapped in try/catch so a failed run logs and retries next tick instead of silently stopping — the same fail-quiet discipline as telemetry and the instance gate.
  - **Vanished target resolution (`002-entry-sync-protocol.md`, Slice 2)** — the backend keeps its HTTP semantics honest (`DELETE`/`PUT /entries/:id` still 404 via `EntryNotFoundError` when the target is gone); the "already gone is fine" judgement is entirely a client-side decision in `sync.ts`'s `handleDrainError`/`attemptVanishedUpdateRecreate`, the single seam both cases share rather than parallel branches per call site. **A queued delete (US-003)**: a 404 on a delete op is passed `silentNotFound: true` and settles as a plain `'continue'` — discarded, no toast, no failure-streak effect — since the user's intent (the Entry gone) is already satisfied; any other status on a delete still falls through to the ordinary discard-with-toast Rejected-change path. **A queued update (US-004)**: a 404 on an update op routes to `attemptVanishedUpdateRecreate`, which re-creates the Entry via `POST /entries` from the values the op carries — `habitDefinitionId` and `type` were added to the update op's shape in `offlineStore.ts` for exactly this (a pre-upgrade op predating them can't be re-created and falls back to the Rejected-change path instead of crashing the drain) — reusing the *update's own* Idempotency Key so a lost re-creation response and a retry can't produce a second Entry (EDGE-003; the backend's replay check handles it, same mechanism as US-001). On success it shows a Sonner toast naming the Habit Definition (looked up from the `habitDefinitionsKey` TanStack Query cache) and the Date (`t('sync.recreated', ...)`, `entries/date.ts`'s `formatDate`); if re-creation itself is refused (the Habit Definition or the User is also gone, or the data no longer fits the archetype), it falls through to the same generic 4xx-discard-with-toast path as any other unfixable rejection.
- **Install affordance** — `InstallPrompt` (`frontend/src/pwa/InstallPrompt.tsx`) is a dismissible, design-system card mounted in the app shell. On Android/Chrome it defers `beforeinstallprompt` and triggers the native flow from its own button; on iOS Safari (which never fires that event) it shows manual "Add to Home Screen" guidance. Platform detection and dismissal persistence live in `frontend/src/pwa/install.ts`. It is suppressed when running standalone (already installed), once dismissed (persisted in `localStorage`), or after `appinstalled`.

## Shared types

`shared/src/index.ts` is imported as `@habitsapp/shared` from both packages. It is the contract for every slice and groups types by feature area (Health, Users, HabitDefinitions, Entries, Metrics). No build step — both apps consume `.ts` source directly.

## Communication

- REST + JSON
- Backend allows requests from `CORS_ORIGIN` (default `http://localhost:5173`)
- Frontend targets `VITE_API_URL` (default `http://localhost:3001`)

## Testing

- **Backend**: Vitest + supertest. `src/test-setup.ts` runs migrations against in-memory SQLite (`DATABASE_URL=:memory:` set in `vitest.config.ts`) and truncates `users`, `habit_definitions`, and the entries tables before each test. Tests live in `backend/src/**/__tests__/`
- **Frontend**: Vitest + jsdom + `@testing-library/react`. Setup at `src/test/setup.ts` registers matchers, per-test cleanup, and the jsdom polyfills Radix needs (`ResizeObserver`; pointer capture and `scrollIntoView` for opening a `Select`). `src/test/test-utils.tsx` exports a `TestProviders` wrapper (QueryClient + UserProvider + LogEntryDialogProvider); tests that need routing add their own `MemoryRouter`. Nivo `ResponsiveBar` is mocked so chart tests assert keys/data/colors instead of SVG output
- **E2E**: Playwright at the repo root (`playwright.config.ts`, tests in `e2e/tests/`):
  - Separate DB (`backend/habits.e2e.db`); `e2e/global-setup.ts` deletes it before each suite run
  - Backend on port **4001** (`DATABASE_URL=./habits.e2e.db`, `CORS_ORIGIN=http://localhost:4173`), frontend on **4173** (reads `frontend/.env.e2e` for `VITE_API_URL=http://localhost:4001`)
  - `workers: 1` / `fullyParallel: false` — enforced because tests share one SQLite file
  - `NODE_ENV` is **not** `test`, so seeding runs as in production
  - Install Chromium once with `npm run test:e2e:install`

## Deployment

The repo ships a multi-stage `Dockerfile` that produces a single production image (~266 MB). The frontend is compiled with `VITE_API_URL=""` so API calls are same-origin, and Express serves the static assets when `NODE_ENV=production`. SQLite persistence is a named Docker volume declared in `docker-compose.yml`.

The shared package is **not** built — its TypeScript is loaded at runtime via the workspace symlink using Node 22's `--experimental-transform-types`.

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs two sequential jobs on every push: `test` (typecheck, unit tests, build) and then `e2e` (Playwright; the HTML report and test results are uploaded as workflow artifacts).

## Commands

The canonical run/setup commands live in [`README.md`](../README.md). Drizzle-specific:

```bash
npm run db:generate    # generate migrations from schema changes
npm run db:migrate     # apply pending migrations
```
