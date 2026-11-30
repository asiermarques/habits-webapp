# Ubiquitous Language

Canonical vocabulary for the habits app. Bootstrapped from `PRODUCT.md` and `ARCHITECTURE.md`.

## People

| Term             | Definition                                                                                | Aliases to avoid          |
| ---------------- | ----------------------------------------------------------------------------------------- | ------------------------- |
| **User**         | A named profile on the instance; not authenticated, just an identity to scope data to.    | Account, profile, login   |
| **Active User**  | The single **User** currently selected on the client; persisted in `localStorage`.        | Current user, logged-in user |
| **Default User** | The **User** auto-selected for new sessions; exactly one exists at any time.              | Primary user              |

## Habits

| Term                 | Definition                                                                                                       | Aliases to avoid                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| **Habit Definition** | A per-**User** catalogue item describing a habit to track (name, archetype, positive flag, color).               | Habit (when meaning the catalogue item), habit type config |
| **Archetype**        | The kind of **Habit Definition**: `workout`, `writing`, or `custom`. Determines which **Entry Data** shape applies. | Habit type, category, kind          |
| **Archived Habit**   | A **Habit Definition** with **Entries** that the **User** retired instead of deleting: its **Entries** are kept, it leaves every active surface, and it can no longer change. One-way. Shown in the Settings *Archived* group and the Metrics *Archived* section. | Hidden habit, disabled habit, inactive habit, soft-deleted habit |
| **Paused Habit**     | A **Habit Definition** the **User** is taking a break from: it accepts no new **Entry**, leaves the log picker, every **Routine** and the Metrics main view (shown in the Metrics *Paused* section), and keeps its **Entries**, its edits and its **Reward**. Reversible and open-ended. Any habit that is not an **Archived Habit** can be paused. UI: "Paused" (en), "Pausado" (es). Habits that are not paused are "unpaused", never "active": **Active Habit** is a Metrics term. | Inactive habit, suspended habit, snoozed habit, on-hold habit |
| **Pause / Resume**   | The two actions on a **Habit Definition** that start and end a **Paused Habit**'s break, each dated with the **User**'s local day. Every pause is kept as history, not as a flag. Resuming never rejoins a **Routine**. UI: "Pause"/"Pausar", "Resume"/"Reanudar". | Disable/enable, freeze/unfreeze, archive/unarchive |
| **Paused Day**       | A day on which a **Habit Definition** was paused: from the day it was paused up to the day before it was resumed (pausing and resuming the same day leaves none). Never a **Complete Day** and never counted against its **Week**. | Off day, skipped day, rest day |
| **Delete completely** | Deleting a **Habit Definition** together with all of its **Entries**, permanently. Offered next to *Archive* when the habit has **Entries**. | Purge, hard delete, erase |
| **Positive Habit**   | A **Habit Definition** the **User** wants to do more of. Workout and Writing are always positive.                | Good habit                          |
| **Negative Habit**   | A **Habit Definition** the **User** wants to do less of. Only Custom **Habit Definitions** can be negative.      | Bad habit, vice                     |

## Logging

| Term              | Definition                                                                                                                                   | Aliases to avoid           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| **Entry**         | A single occurrence of a **Habit Definition** logged by a **User** on a given **Date**. Multiple per `(user, definition, date)` are allowed. | Log, record, event, occurrence |
| **Entry Data**    | The archetype-specific payload attached to an **Entry**: `WorkoutData`, `WritingData`, or `CustomData`.                                      | Fields, payload            |
| **Repetitions**   | The `number` field on Workout and Custom **Entry Data**. Summed in metrics; an **Entry** without it counts as one.                           | Reps, count, times         |
| **Cost Spent**    | The `amount` field on Custom **Entry Data**, denominated in the global **Currency**. Drives the **Bad Habit Total Cost** card.               | Price, money, expense      |
| **Backfill**      | Creating an **Entry** with a **Date** earlier than today.                                                                                    | Retro log, late entry      |
| **Pending change**| An **Entry** create, edit, or delete made offline that hasn't yet reached the backend. Held in the client-only local store; counted (not per-row) by the header indicator. | Unsynced entry, offline entry |
| **Idempotency Key** | An opaque, client-generated identifier assigned to a **Pending change** when it is queued, sent with every push of that change. Identifies the *change*, never the **Entry** — never derived from **Entry Data**, **Cost Spent**, or any name — and authenticates nothing. Lets the backend recognise a retried push and replay its original outcome instead of re-applying it. | Idempotency token, dedupe key, request id |
| **Failing sync**  | The header indicator's problem state: online, but the drain has failed three or more times in a row against a reachable server. Distinct from the neutral "pending" state, which covers both waiting-while-online and being offline. Offers a manual retry. | Sync error, broken sync    |
| **Rejected change** | A **Pending change** the server refuses on its own merits (e.g. its **Habit Definition** was deleted elsewhere) rather than failing to arrive. Discarded automatically with a notice — not retried, not held for editing. | Failed entry, invalid change |
| **Discard pending changes** | The explicit, confirmed, all-or-nothing Settings action that clears every **Pending change** on the device. The one deliberate exception to "no local change is dropped without explicit user action." | Clear queue, reset sync    |

## Metrics & periods

| Term                       | Definition                                                                                                            | Aliases to avoid                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| **Week**                   | Monday-to-Sunday range. The current **Week** anchors the Journal weekly chart and each Reward's this-week track.                                           | 7-day window                     |
| **Month**                  | Rolling 30 days ending today. Window for the Summary score cards.                                                     | 30d, calendar month              |
| **Year View**              | The last 13 **Weeks** (~3 months) shown on `/metrics`. A literal year isn't shown — name kept for product continuity. | Year, 12 months                  |
| **Heatmap Range**          | The last 26 **Weeks** (~6 months) used by the per-**Habit Definition** heatmaps.                                      | 6-month window                   |
| **Summary Card**           | A `/metrics` score card for the rolling **Month**: most-logged, least-logged, bad-habit total cost, active habits.    | KPI, stat                        |
| **Most Logged Habit**      | The **Habit Definition** with the highest summed **Repetitions** over the **Month**.                                  | Top habit                        |
| **Least Logged Habit**     | The **Habit Definition** with the lowest count over the **Month**; zero-**Entry** habits can win.                     | Bottom habit                     |
| **Bad Habit Total Cost**   | Sum of **Cost Spent** across **Entries** of **Negative Habits** over the **Month**.                                   | Vice spend                       |
| **Active Habit**           | A **Habit Definition** with at least one **Entry** in the **Month**.                                                  | Used habit                       |

## Settings

| Term         | Definition                                                                                                  | Aliases to avoid     |
| ------------ | ----------------------------------------------------------------------------------------------------------- | -------------------- |
| **Settings** | Global singleton key/value store shared across all **Users**.                                               | Config, preferences  |
| **Currency** | The ISO code (`EUR`, `USD`, `GBP`, `JPY`, `CHF`, `CAD`, `AUD`) used to render **Cost Spent**. Default `EUR`. | Money unit           |
| **Backup**   | A portable JSON bundle of one **User**'s **Habit Definitions** and **Entries**, used to export and re-import their data. **Entries** reference their **Habit Definition** by a bundle-local key (or by name in older bundles); it includes **Archived Habits** and marks **Paused Habits**, which import restores as paused. | Dump, snapshot |

## Rewards

> **Implemented.** See [ADR 0005](./adr/0005-per-habit-rewards-with-weekly-transfer.md) (which partially supersedes [ADR 0004](./adr/0004-focus-periods-with-a-monetary-reward-pot.md)) and [`PRODUCT.md`](./PRODUCT.md). **Weekly Transfer Prompt** and **Pending to Move** are working names, pending a glossary decision (`/firefly:ubiquitous-language`). **Continuous Reward** and **Priced Reward** are implemented (requirement 002, [ADR 0006](./adr/0006-add-a-continuous-reward-kind-and-count-marked-transfers-first.md)); in the UI the priced kind is offered as "Something to buy" / "Algo que comprar".

| Term | Definition | Aliases to avoid |
| ---- | ---------- | ---------------- |
| **Reward** | What one positive **Habit Definition**, or one **Routine**, is *for*, earning a **Tariff** per **Complete Day**; either a **Priced Reward** or a **Continuous Reward**. A habit is covered by at most one active Reward of either kind, its own or its **Routine**'s. It has no end date and is **active**, **achieved** (a **Priced Reward** whose **Pot** reached the price) or **abandoned**. | Prize, goal, target, treat, objective |
| **Routine** | A named set of at least two Positive **Habit Definitions** of one **User** that are done together. It is complete on a date when every habit in it has an **Entry** that date, in any order. It is not ordered, has no partial threshold and is not a category. UI: "Routine" (en), "Rutina" (es). | Group, chain, category, tag, stack |
| **Routine Complete Day** | The **Complete Day** of a **Routine Reward**: a date on which every habit of the **Routine** has at least one **Entry** inside the **Accrual Window**. | Routine day, full day |
| **Priced Reward** | A **Reward** with a name and a price; achieved when its **Pot** reaches the price. | Purchase, item, target |
| **Continuous Reward** | A **Reward** with only a **Tariff** — no name, no price — that is never achieved and never capped; the **User** decides freely what to do with what it earns. UI: "Continuous reward" (en), "Recompensa continua" (es). | Ahorro continuo, continuous saving, open reward, free saving |
| **Tariff** | The per-**Complete Day** amount of a **Reward**, in the global **Currency**. An **Earning Week** accrues `tariff x complete_days` — the minimum is a gate, not a cap. | Rate, stake, bet, price |
| **Pot** | The amount a **Reward** has accrued so far. Starts empty and is a **read model derived from Entries** — never stored accrual state. Never below what the **User** has already marked as transferred; capped at the price for a **Priced Reward** and uncapped for a **Continuous Reward** (where the UI calls it the total earned). | Balance, savings, score, points |
| **Complete Day** | A date on which a **Reward**'s **Habit Definition** has at least one **Entry** inside the **Accrual Window**, and which is not a **Paused Day**; for a **Routine Reward**, the **Routine Complete Day**. | Successful day, hit, checked day |
| **Accrual Window** | The 24 hours after a date during which an **Entry** still counts toward that date's **Complete Day**. Beyond it, the **Entry** is still valid — it simply earns nothing. Distinct from **Backfill**, which has no time limit for ordinary logging. | Grace period, late window |
| **Earning Week** | A **Week** that reached the minimum of 4 **Complete Days** (proportionally fewer for the days that cannot count: before the **Reward**'s start date, or **Paused Days**) and therefore accrues. A week with no day that can count asks for nothing. A week below the minimum accrues nothing. Settles on **Monday**, because Sunday's **Entries** stay inside the **Accrual Window** until then. | Good week, successful week |
| **Weekly Transfer Prompt** | The amount the app tells the **User** to move out of their everyday money after an **Earning Week** settles, for one **Reward**; where it goes is the **User**'s choice and is not recorded. The **User** marks it transferred, for its full amount only; a marked prompt keeps the amount recorded and is never altered afterwards. | Payment, deposit, standing transfer |
| **Pending to Move** | The sum of a **Reward**'s unmarked **Weekly Transfer Prompts**. What has been marked is the **Reward**'s *transferred* total. Survives the **Reward** being achieved or abandoned. | Debt, balance due, surplus |

## Relationships

- A **User** owns many **Habit Definitions**; deleting the **User** cascades.
- A **Habit Definition** has one **Archetype** and is owned by exactly one **User**.
- An **Entry** belongs to one **User** and one **Habit Definition**; cross-user references are rejected (HTTP 403).
- An **Entry** has exactly one **Entry Data** row matching its **Habit Definition**'s **Archetype**.
- A **Habit Definition** with any **Entry** cannot change **Archetype** (HTTP 409). It can be deleted completely (the habit and all its **Entries** go) or archived.
- A **Paused Habit** is not an **Archived Habit**, and the two never overlap: an **Archived Habit** cannot be paused, and archiving a **Paused Habit** makes it archived only. A **Paused Habit** has no **Routine**, keeps its **Reward** (which gets no **Complete Day** on its **Paused Days**) and gets no new one.
- An **Archived Habit** is one-way and only possible for a habit with **Entries**: it keeps them, accepts no change (HTTP 409) and has no **Reward** or **Routine**.
- Exactly one **User** is the **Default User**; deleting it promotes the next-oldest.
- **Currency** is global — not per-**User**.
- A **Routine** belongs to one **User** and contains at least two of that **User**'s Positive **Habit Definitions**; a habit may be in several **Routines**. A habit that is deleted, archived, paused or turns negative leaves every **Routine**, and a **Routine** left with fewer than two habits is deleted.
- A **Reward** belongs to a **Habit Definition** or to a **Routine**, never both. A habit is covered by at most one active **Reward**, its own or one of its **Routines**'. Deleting a **Routine** abandons its active **Reward**.
- A positive **Habit Definition** has at most one active **Reward**, either a **Priced Reward** or a **Continuous Reward**. A **Continuous Reward** that gets a name and price becomes a **Priced Reward** and stays the same **Reward**; a **Priced Reward** switched to continuous is abandoned and a new **Continuous Reward** starts.

## Example dialogue

> **Dev:** "If a **User** logs an **Entry** for a **Workout** **Habit Definition** without filling in **Repetitions**, what does the **Most Logged Habit** card count?"

> **Domain expert:** "One. The repetition-summing rule says: if `number` is set, sum it; if not, the **Entry** still counts as one occurrence."

> **Dev:** "And for a **Writing** **Habit Definition**?"

> **Domain expert:** "Always one per **Entry** — Writing has no **Repetitions** field. `words` is for the **User** to read, not for metrics."

> **Dev:** "What about **Bad Habit Total Cost** — does it include **Workout** **Entries**?"

> **Domain expert:** "No. Only **Negative Habits** contribute, and only Custom **Habit Definitions** can be negative. So it's `entry_custom_data.amount` summed where the **Habit Definition** has `positive = false`."

> **Dev:** "Last one — can two **Users** share a **Habit Definition** called 'Running'?"

> **Domain expert:** "They each have their own. **Habit Definitions** are per-**User**. The only globally-shared thing is **Currency** in **Settings**."

## Flagged ambiguities

- **"Reward"** is not a goal and must not be named one in code or UI. It gives a *reason* to a habit; the number a **User** reaches is an outcome, not a threshold they are told to hit. The distinction is what keeps `metrics/` goal-free while motivation lives in its own slice.
- **"Pot"** is money, never points. If it is ever rendered as an abstract score it has become the gamification that [ADR 0004](./adr/0004-focus-periods-with-a-monetary-reward-pot.md) explicitly rejected.
- **"Ahorro continuo" / "saving"** was the interview's working name for the **Continuous Reward**. Avoid it: what a **Continuous Reward** earns may be spent, not saved, and "savings" is already an alias to avoid for **Pot**. Specs, code and UI copy say **Continuous Reward** ("Recompensa continua" in Spanish UI). A plain "Reward" in older specs means a **Priced Reward**.
- **"Habit"** is overloaded in code and UI: sometimes it means a **Habit Definition** (the catalogue item), sometimes an **Entry** (the occurrence). Prefer the explicit terms; reserve bare "habit" for casual UI copy only.
- **"Type"** in code (`HabitType`, `type` column) means **Archetype**. Prefer **Archetype** in domain conversation to avoid colliding with TypeScript's "type".
- **"Bad habit"** appears in UI ("Bad habit total cost"); the canonical term is **Negative Habit**. The UI string can stay since "bad" reads more naturally to end users, but specs and code should say **Negative Habit**.
- **"Number"** (the DB column) means **Repetitions** in the domain. The column name is kept for legacy reasons; never expose "number" in UI or specs.
- **"Year view"** on `/metrics` is actually 13 **Weeks** (~3 months). The name is a product-vocabulary holdover — call it **Year View** when referring to that screen section, but never imply it covers 12 months.
- **"Month"** always means a rolling 30-day window in this app, never a calendar month.
- **"Instance Gate"** (the optional shared-password unlock screen for public deployments) is **not** a **User**, an account, or a "login". It's a deployment-level barrier with no identity attached — one password unlocks the whole instance. Keep it out of the domain vocabulary: never model or name it as a **User** or "login", and don't let "log in" (the gate) bleed into the **User** concept (which has no authentication).
