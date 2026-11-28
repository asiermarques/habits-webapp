---
title: Add a Continuous Reward kind with no price, and count marked transfers first toward the price cap
status: Accepted
date: 2026-11-28
tags: [product, domain, data-model]
---

# 0006. Add a Continuous Reward kind with no price, and count marked transfers first toward the price cap

## Context and problem statement

[ADR 0005](./0005-per-habit-rewards-with-weekly-transfer.md) defines a **Reward** as a named thing with a price. A Reward is achieved when its **Pot** reaches the price. Requirement 002 (`.workflow/requisites/002-continuous-reward-accrual.md`) asks for a second kind, the **Continuous Reward** ("Continuous reward" / "Recompensa continua" in the UI). It has only a **Tariff**, no name and no price. It is never achieved and its earnings are never capped. Each **Earning Week** still produces a **Weekly Transfer Prompt**. The User can switch an active Reward between the two kinds in both directions.

This amends ADR 0005. It does not supersede it. Every accrual rule in ADR 0005 stays in force for both kinds: Complete Day, Accrual Window, the 4-of-7 gate, the partial first week, Monday settlement, Tariff history, automatic abandonment, and the Pot as a read model derived from Entries.

The current model assumes a price everywhere:

- `rewards.name` and `rewards.price` are `NOT NULL` (`backend/src/shared/db/schema.ts`).
- The shared `Reward` type requires both (`shared/src/index.ts`).
- `settleAchieved`, `cappedPot` and `final_pot` read `price` (`backend/src/rewards/infrastructure/DrizzleRewardRepository.ts`).
- `transferPrompts` caps prompts at the price in week order, without knowing which weeks were marked (`shared/src/pot.ts`). `withTransfers` then overrides the marked weeks with their recorded amounts.

That last point is a latent flaw, and the continuous → priced switch exposes it. Take three settled weeks of 30, with only the third marked, and then a price of 80. The Pot is 80, but the derived prompts are 30, 30 and 20. Merging them with the marked 30 leaves 60 pending to move, so the User would move 90 toward a price of 80. A Priced Reward whose weeks were marked out of order can already reach the same state.

## Decision drivers

- **Maintainability:** the kind must be explicit. Achievement, the cap, the Home line, the history row and the habit row all branch on it.
- **Data honesty:** a Reward must never be half one kind and half the other (a name without a price, or the reverse). Money the User already moved must never be contradicted (ADR 0005, "never below what was transferred").
- **Product fit:** continuous → priced is the *same* Reward. It keeps what it earned and what was marked.
- **Offline-first:** the client overlay must keep running the same settlement as the server, so the new rules live in `shared/src/pot.ts`.

## Considered options

For representing the kind:

1. **Explicit `kind` column with a CHECK constraint:** `rewards.kind` is `'priced' | 'continuous'`. `name` and `price` become nullable, and a CHECK requires both for `priced` and neither for `continuous`.
2. **Kind implied by `price IS NULL`:** no new column, and a Reward without a price is continuous.
3. **A separate `continuous_rewards` table** alongside `rewards`.

For the price cap on weekly transfer prompts:

- **A. Week-order cap (current):** cap the derived prompts in week order and overlay the marked weeks afterwards.
- **B. Marked transfers count first:** the marked total consumes the price first, and the unmarked prompts are then capped in week order against what is left.

## Decision outcome

Chosen option: **"Explicit `kind` column with a CHECK constraint"**, combined with **"Marked transfers count first"**.

The `kind` column states the kind outright, and the database enforces the all-or-nothing shape that `price IS NULL` would only imply. Option 2 allows half-states such as a name without a price, and it makes every reader infer the kind. Option 3 would duplicate the `reward_transfers` and `reward_tariff_history` foreign keys. It would also split the one-active-Reward-per-habit invariant across two tables, and it would turn continuous → priced into a cross-table move instead of keeping the same row.

The marked-first cap is the only rule that keeps `transferred + pending to move ≤ price` and also never alters a marked prompt.

Rules:

- **Two kinds.** A **Priced Reward** has a name, a price and a Tariff, exactly as in ADR 0005. A **Continuous Reward** has only a Tariff. A Habit Definition still has at most one active Reward of either kind. Only positive habits can carry either kind.
- **A Continuous Reward is never achieved and never capped.** Its Pot, shown as "the total it earned", is `max(derived from Entries, transferred total)` with no price term. Its prompts are one per settled Earning Week, for exactly what that week earned. `POST /api/rewards/settle` never moves it. On abandonment, `final_pot` records that uncapped total.
- **Continuous → priced** is an update of the same row: `kind`, `name` and `price` are set, while `id`, `startDate`, Tariff history and transfers are kept. If the floored Pot is at or above the new price, the Reward is achieved in the same transaction, with `final_pot` equal to the price, as when lowering a price today. A price below what was already marked is accepted, never rejected.
- **Priced → continuous** happens in one transaction: the Priced Reward closes as *abandoned* (`final_pot`, `closed_on` = the User's local today), and a new Continuous Reward is inserted on the same habit with `startDate` = today and a partial first week. Days already logged that week count for neither Reward. The UI says so before the User confirms.
- **Marked first.** For any Priced Reward, `transferPrompts` receives the marked transfers. Their total consumes the price before any unmarked prompt, and the unmarked prompts are then capped in week order against what is left. Marked prompts are never altered. As a result, pending to move is never more than `Pot − transferred`, and it is 0 when the marks already reach the price.
- **Shared type.** `Reward` becomes a union discriminated by `kind`, so the compiler forces every consumer to handle the Continuous Reward.

### Consequences

- **Good:** the kind is explicit and enforced by the database, and one table keeps one Reward identity across the continuous → priced switch.
- **Good:** the marked-first cap closes a latent over-ask on Priced Rewards too, not only after a switch.
- **Good:** the settlement stays a single pure implementation in `shared/src/pot.ts`, used by the server and the offline overlay alike.
- **Trade-offs:** SQLite cannot relax `NOT NULL` or add a CHECK in place. The migration rebuilds `rewards`, and it must keep the rows of `reward_transfers` and `reward_tariff_history`, which cascade from it.
- **Trade-offs:** `transferPrompts` changes signature, because it now needs the marked transfers. A Priced Reward with weeks marked out of order will show a smaller pending to move after this change. That is a visible behaviour change for existing data, and it is the intended one.
- **Trade-offs:** a Continuous Reward never closes on its own. `settleWeeks` walks every week since its start date, and pending to move can grow without bound if the User never marks prompts (requirement 002, RISK-001). This is acceptable at the current scale; revisit if the weekly walk shows up in latency.
- **Trade-offs:** switching priced → continuous mid-week forfeits the current week's days. The product accepted this in exchange for a clean start date.
- **Follow-ups:** update `docs/PRODUCT.md` and `docs/ARCHITECTURE.md` (Reward model, endpoints) as part of the first implemented story. The glossary (`docs/UBIQUITOUS_LANGUAGE.md`) already has **Priced Reward**, **Continuous Reward**, a two-kind **Reward**, a **Pot** capped only for a **Priced Reward**, and a **Weekly Transfer Prompt** that no longer says "into savings"; mark them implemented then.
- **Follow-ups:** the open edge case in requirement 002 (OQ-001) is a switch from priced to continuous when the Pot has reached the price but the achievement is not recorded yet. It should record the achievement in the same transaction. Confirm before implementing US-007.

## Links

- [`0005-per-habit-rewards-with-weekly-transfer.md`](./0005-per-habit-rewards-with-weekly-transfer.md), amended by this ADR.
- `.workflow/requisites/002-continuous-reward-accrual.md`, the driving requirement.
