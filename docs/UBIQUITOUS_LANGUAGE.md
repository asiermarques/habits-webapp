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
| **Week**                   | Monday-to-Sunday range. The current **Week** anchors the Home weekly chart.                                           | 7-day window                     |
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
| **Backup**   | A portable JSON bundle of one **User**'s **Habit Definitions** and **Entries**, used to export and re-import their data. **Entries** reference their **Habit Definition** by name. | Dump, snapshot, archive |

## Focus Periods

> **Decided, not yet implemented.** These terms are canonical from now on, but no code implements them yet. See [ADR 0004](./adr/0004-focus-periods-with-a-monetary-reward-pot.md) and the "Decided, not yet implemented" section of [`PRODUCT.md`](./PRODUCT.md).

| Term | Definition | Aliases to avoid |
| ---- | ---------- | ---------------- |
| **Focus Period** | A time-boxed commitment over one to three of a **User**'s **Habit Definitions**, with a start date, an end date, a **Tariff** and a **Reward**. One is active at a time. | Goal, challenge, sprint, streak, program |
| **Complete Day** | A date within a **Focus Period** on which *every* **Habit Definition** in that Period has at least one **Entry**. Partial days do not exist — a day is Complete or it is not. | Successful day, hit, checked day |
| **Accrual Window** | The 24 hours after a date during which an **Entry** still counts toward that date's **Complete Day**. Beyond it, the **Entry** is still valid — it simply earns nothing. Distinct from **Backfill**, which has no time limit for ordinary logging. | Grace period, late window |
| **Earning Week** | A **Week** of a **Focus Period** that reached the minimum of 4 **Complete Days** and therefore accrues. A week below the minimum accrues nothing. Settles on **Monday**, because Sunday's **Entries** stay inside the **Accrual Window** until then. | Good week, successful week |
| **Tariff** | The per-**Complete Day** amount, in the global **Currency**. An **Earning Week** accrues `tariff x complete_days` — the minimum is a gate, not a cap. | Rate, stake, bet, price |
| **Pot** | The amount accrued so far in a **Focus Period**. Starts empty, only ever grows, and is a **read model derived from Entries** — never stored accrual state. | Balance, savings, score, points |
| **Reward** | The named thing, with its price, that a **User** commits to at the moment a **Focus Period** is created. The **Pot** is progress toward its price, not a binary unlock. | Prize, goal, target, treat |
| **Surplus** | Money moved into the savings pocket by the **User**'s standing transfer that the **Pot** did not earn. Ordinary savings — never spendable as **Reward**. | Leftover, unearned pot |

## Relationships

- A **User** owns many **Habit Definitions**; deleting the **User** cascades.
- A **Habit Definition** has one **Archetype** and is owned by exactly one **User**.
- An **Entry** belongs to one **User** and one **Habit Definition**; cross-user references are rejected (HTTP 403).
- An **Entry** has exactly one **Entry Data** row matching its **Habit Definition**'s **Archetype**.
- A **Habit Definition** with any **Entry** cannot change **Archetype** nor be deleted (HTTP 409).
- Exactly one **User** is the **Default User**; deleting it promotes the next-oldest.
- **Currency** is global — not per-**User**.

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

- **"Focus Period"** is not a goal and must not be named one in code or UI. It sets a *scope* and an *end date*; the number a **User** reaches is an outcome, not a threshold they are told to hit. The distinction is what keeps `metrics/` goal-free while motivation lives in its own slice.
- **"Pot"** is money, never points. If it is ever rendered as an abstract score it has become the gamification that [ADR 0004](./adr/0004-focus-periods-with-a-monetary-reward-pot.md) explicitly rejected.
- **"Habit"** is overloaded in code and UI: sometimes it means a **Habit Definition** (the catalogue item), sometimes an **Entry** (the occurrence). Prefer the explicit terms; reserve bare "habit" for casual UI copy only.
- **"Type"** in code (`HabitType`, `type` column) means **Archetype**. Prefer **Archetype** in domain conversation to avoid colliding with TypeScript's "type".
- **"Bad habit"** appears in UI ("Bad habit total cost"); the canonical term is **Negative Habit**. The UI string can stay since "bad" reads more naturally to end users, but specs and code should say **Negative Habit**.
- **"Number"** (the DB column) means **Repetitions** in the domain. The column name is kept for legacy reasons; never expose "number" in UI or specs.
- **"Year view"** on `/metrics` is actually 13 **Weeks** (~3 months). The name is a product-vocabulary holdover — call it **Year View** when referring to that screen section, but never imply it covers 12 months.
- **"Month"** always means a rolling 30-day window in this app, never a calendar month.
- **"Instance Gate"** (the optional shared-password unlock screen for public deployments) is **not** a **User**, an account, or a "login". It's a deployment-level barrier with no identity attached — one password unlocks the whole instance. Keep it out of the domain vocabulary: never model or name it as a **User** or "login", and don't let "log in" (the gate) bleed into the **User** concept (which has no authentication).
