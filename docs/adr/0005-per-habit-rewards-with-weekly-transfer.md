---
title: Attach a Reward to each Habit Definition, with no end date and a weekly manual transfer
status: Accepted
date: 2026-11-28
tags: [product, domain, engagement]
supersedes: 0004
---

# 0005. Attach a Reward to each Habit Definition, with no end date and a weekly manual transfer

## Context and problem statement

[ADR 0004](./0004-focus-periods-with-a-monetary-reward-pot.md) decided that logging must carry a monetary consequence, through a time-boxed **Focus Period** over one to three **Habit Definitions**. It was accepted but never implemented.

The user has since reframed the idea (`.workflow/requisites/001-habit-reward-accrual.md`): the question is "what is this habit *for*?", so the **Reward** belongs to a single habit, not to a shared Period. Two parts of ADR 0004 no longer fit:

- A Focus Period is shared across one to three habits and ends on a date. A Reward per habit is open-ended until its price is reached.
- ADR 0004 reconciles a standing transfer against a **Surplus**. The user wants a concrete weekly ritual: the app says how much to move, and the user confirms they did it.

This ADR changes those parts and keeps the rest of ADR 0004 in force: the reversal of "no goals or targets" outside `metrics/`, the rejected alternatives, the infeasibility of automating Revolut, the 4-of-7 gate, the **Accrual Window**, the exclusion of Negative Habits, and the **Pot** as a read model derived from Entries.

## Decision drivers

- **Product fit** — the user's own framing ("¿para qué haces este hábito?") puts the reason at the habit, not at a calendar period.
- **Maintainability** — one Reward per Habit Definition removes the multi-habit "Complete Day" intersection and the single-active-Period rule, and makes the Pot calculation a function of one habit.
- **Data honesty** — keep ADR 0004's mitigations (Accrual Window, no Negative Habits, a Pot derived from Entries).
- **Offline-first** — Entry logging keeps working offline and counts optimistically.
- **Feasibility** — money still cannot be moved by the app (no personal-account transfer API), so the ledger stays in the app and the money movement stays with the user.

## Considered options

1. **Keep Focus Periods as decided in ADR 0004** — a shared, time-boxed Period with a reconciled standing transfer.
2. **Per-habit Reward, open-ended, with a weekly manual transfer prompt** — each positive Habit Definition can carry one active Reward; the Pot accrues until the price is reached.
3. **Per-habit Reward with an optional end date** — as option 2, plus a deadline the user may set.

## Decision outcome

Chosen option: **"Per-habit Reward, open-ended, with a weekly manual transfer prompt"**, because it matches the user's reframing and removes the coordination cost of a multi-habit Period.

Four things change relative to ADR 0004:

1. **The Reward is per Habit Definition.** A Habit Definition has at most one active Reward. A Reward is in one of three states: active, achieved or abandoned. The Focus Period as a concept is dropped.
2. **There is no end date.** A Reward is achieved when its Pot reaches its price. The user can edit or abandon it at any time.
3. **There is no cap on the number of habits with an active Reward.**
4. **The weekly transfer replaces the standing transfer and Surplus.** Each Monday, for every Reward whose settled week accrued, the app shows a transfer prompt for exactly that amount. The user marks it transferred, only for the full amount. Unmarked prompts add up to a **pending to move** total. The **Surplus** concept disappears.

Accrual rules, applied to the single habit of the Reward:

- A **Complete Day** is a date with at least one Entry for that habit, inside the Accrual Window.
- A week with at least 4 Complete Days is an **Earning Week** and accrues `tariff × complete_days`. Weeks settle on Monday.
- The first week is partial when the Reward is created on a day other than Monday: its minimum is `round(4/7 × remaining_days)`, never below 1.
- At the settlement where the Pot reaches the price, it is capped at the price and the Reward becomes achieved.
- A Tariff change applies only to weeks that have not settled. Lowering the price to or below the Pot achieves the Reward immediately.
- **Recalculate, but never below what was transferred:** `pot = min(price, max(derived_from_entries, transferred_total))`. Unmarked prompts are recalculated with the Pot; marked prompts are never altered. An achieved Reward stays achieved.
- Marking a transfer never changes the Pot. Achievement depends on what was earned, not on what was moved.
- If the habit is deleted, or a Custom one becomes negative, its active Reward is abandoned automatically. Unmarked prompts stay pending.

The Reward is a command slice (`rewards/`) with the full `domain/` + `infrastructure/` + `http/` split. The Pot and the weekly prompts are calculated in `queries/`, not in `metrics/`. Access to Habit Definitions and Entries goes through injected repository ports, including the automatic abandonment, which crosses from `habit-definitions/` into `rewards/`.

### Consequences

- **Good:** each habit states its own reason, and Home can show progress per Reward.
- **Good:** the weekly prompt gives a concrete ritual with an exact amount, with no reconciliation against a bank statement.
- **Good:** the Pot stays a read model, so it cannot drift from the Entries.
- **Trade-offs:** **the deadline is gone.** ADR 0004 found a fixed date was the only documented driver of sustained consistency for this user. A low-frequency habit can leave a Reward open forever. The user chose this knowingly. If it fails in practice, an optional end date (option 3) can be added later without changing the Pot model.
- **Trade-offs:** **the habit cap is gone.** With eight habits there can be eight Rewards, eight competing figures on Home and eight separate 4-of-7 gates. The Home block should stay compact; revisit the cap if it becomes noise.
- **Trade-offs:** paying per log still rewards logging, not doing (inherited from ADR 0004). The Accrual Window remains the main mitigation.
- **Trade-offs:** optimistic offline accrual can show a Pot or a prompt that shrinks after sync, for example when a queued Entry is discarded or arrives after its Accrual Window.
- **Trade-offs:** the money is never verified. The app trusts the user's "transferred" mark, as ADR 0004 trusted the user to pay themselves.
- **Trade-offs:** a change of the global Currency re-labels prices, Tariffs and Pots without conversion.
- **Follow-ups:** update `docs/PRODUCT.md` and `docs/UBIQUITOUS_LANGUAGE.md` (the "Focus Periods" sections, **Surplus**, and the new **pending to move** and **Reward** states) as part of the first implemented story.
- **Follow-ups:** the `metrics/` read models remain goal-free (NOGOAL-002 in the requisites).

## Implementation decisions

- **"Recorded at" for the Accrual Window** (US-002): `entries.recorded_on`, the User's local day the Entry was logged on, sent by the client at creation (stamped when queued, not when synced) and refreshed when an Entry is re-dated. `created_at` was rejected because it is server UTC and, offline, the sync moment. NULL counts as inside the window.
- **Shared settlement** (US-002): the Pot is a pure function in `shared/src/pot.ts`, so the backend read model and the client's offline overlay (US-006) use one implementation.
- **Reward vs deleted habit** (US-005): the FK is `ON DELETE SET NULL` and the habit's name is snapshotted onto the Reward (`habit_name`) when the habit is deleted, so the history still says what it was for. The alternative — a cascading FK — would have erased the history.
- **Automatic abandonment** (US-005): the Habit Definition adapter calls an injected `HabitRewardsPort` inside its own transaction; the Reward slice is never imported.
- **Closed Rewards keep their Pot** (US-004): `final_pot` is recorded when a Reward leaves `active`, so later Entry edits cannot rewrite history. Tariff edits are kept as superseded Tariffs per week (`reward_tariff_history`), keeping the Pot a pure derivation.
- **Achievement is recorded by an explicit settle call** (US-003): `POST /api/rewards/settle`, idempotent, one transaction — never a side effect of a GET.
- **Weekly transfer prompts are derived, not stored** (US-007): one per settled Earning Week, capped by a cumulative price so the final week asks only for what is left. A closed Reward records `closed_on` so its prompts stop at the day it closed.
- **Transfers are stored, prompts are not** (US-008): `reward_transfers` keeps what the User marked (week + full amount); the prompt list is the derived prompts merged with those records, so a marked amount can never be altered by a later recalculation.
- **The transferred floor lives in the derived figure** (US-009): `max(derived, transferred)` is what achievement, abandonment and the displayed Pot all use, rather than a display-only clamp, so the three can never disagree.

## Links

- [`0004-focus-periods-with-a-monetary-reward-pot.md`](./0004-focus-periods-with-a-monetary-reward-pot.md) — partially superseded by this ADR.
- `.workflow/requisites/001-habit-reward-accrual.md` — the driving requirement.
