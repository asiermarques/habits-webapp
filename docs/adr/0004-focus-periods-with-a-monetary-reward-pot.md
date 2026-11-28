---
title: Introduce Focus Periods with a monetary reward pot, reversing "no goals or targets"
status: Superseded
date: 2026-08-21
tags: [product, domain, engagement]
superseded-by: 0005
---

# 0004. Introduce Focus Periods with a monetary reward pot, reversing "no goals or targets"

> **Partially superseded by [ADR 0005](./0005-per-habit-rewards-with-weekly-transfer.md).** The Reward is now per Habit Definition, with no end date, no habit cap and a weekly manual transfer instead of a standing transfer with Surplus. Everything else here stays in force.

## Context and problem statement

"No goals or targets — metrics are raw counts only" has been a founding constraint since scoping (`docs/PRODUCT.md`). It is recorded there as an intentional decision, not an omission, and it shapes the whole read-model design: the app surfaces numbers and the user draws their own conclusions.

That constraint is now contradicted by evidence from the app's primary user. A three-round product discovery interview produced findings that the current design cannot act on:

1. **Logging is abandoned, not merely delayed.** The habit is often performed and never recorded. When gaps are discovered, they are *not* backfilled — the stated reaction is "I write the day off." Any catch-up or repair feature would go unused.
2. **The reward for logging is a reproach.** Every visible gap "weighs" on this user, without exception. The flagship visual — a 26×7 per-habit heatmap — is, at the current logging rate, mostly empty cells. Logging leads to a screen that displays accumulated failure.
3. **What historically worked was a deadline plus a legible progress signal.** The single self-reported period of real consistency was driven by a fixed date in the calendar. Notably, when asked what was actually *looked at* to sense progress, the answer was an accumulating figure and comparison against a past self — not the countdown. Pressure came from the deadline; the signal came from accumulation.
4. **There is no fixed anchor in the day.** No repeatable moment exists to which a logging ritual or a time-based trigger could attach.
5. **Nothing social has ever worked.** No period of consistency involved another person's awareness.
6. **The user wants logging to *oblige*.** Stated directly, and confirmed by past experience: an empty slot in a paper journal, and logging that had its own place in a routine, have both obliged this user before.

Point 6 is the crux. Today an Entry is a **record**: you do the thing, then you note it. Nothing follows from the note. The interview asks for the inverse — a log that is a **cause**, something with a consequence attached, so that a missing day stops being a stain and becomes an unclaimed outcome.

Every mechanism that satisfies point 6 requires a target of some kind. The founding constraint is therefore the thing blocking the fix, and this ADR exists to reverse it deliberately rather than let a slice erode it quietly.

## Decision drivers

- **Product fit over principle purity** — the constraint was adopted on the belief that raw counts would suffice for motivation. The primary user's evidence says they do not. A principle contradicted by its own user's behaviour is a hypothesis that has been falsified.
- **The gap must acquire meaning, not lose its sting** — this rules out the obvious "make it hurt less" designs. The user explicitly rejected them as complacent, and their own history supports that: the visible empty slot is a mechanism that has worked, when something depended on it.
- **Avoid the guilt spiral** — the same user reports that gaps accumulate as discouragement and that they refuse repair. Any mechanism with a punishing failure mode risks producing abandonment rather than adherence.
- **Data honesty** — a mechanism that pays for logging creates an incentive to log things that did not happen. The design must not amplify self-deception.
- **No new authentication surface** — the app has no per-user authentication (`docs/PRODUCT.md`); `userId` is trusted verbatim behind the optional Instance Gate ([ADR 0003](./0003-bound-gate-login-guessing-with-an-in-process-counter.md)). Nothing in this feature may require storing third-party credentials per User.
- **Offline-first must survive** — Entry creation, edit and delete work offline and drain later. A reward mechanism derived from Entries inherits that and must not break it.
- **Feasibility over ambition** — the motivating idea involved automating a bank. Whether that is possible determines the shape of the whole feature.

## Considered options

1. **Shift the visual language from days to accumulation** — replace gap-bearing grids with monotonic totals and week-over-week self-comparison.
2. **Streaks, badges or points** — the conventional engagement mechanic.
3. **Social accountability** — sharing, partners, or visible-to-others records.
4. **Time-based reminders / push notifications** — a trigger to prompt logging.
5. **A catch-up grid for backfill** — make repairing missed days cheap.
6. **Focus Periods with a monetary reward pot** — a time-boxed scope over a small set of habits, where qualifying days accrue real money toward a named reward.
7. **Focus Periods with automated Revolut transfers** — as above, with the money movement automated.
8. **Google Calendar integration for planning** — commit sessions in advance to an external calendar.

## Decision outcome

Chosen option: **"Focus Periods with a monetary reward pot"** (option 6), with the money movement left manual and reconciled by the app.

It is the only considered option that makes the log a cause rather than a consequence, which is the interview's central request. It also reframes the gap correctly: an unlogged day stops being a stain on a permanent record and becomes an unearned euro — the sting is preserved and given a referent, which is precisely what option 1 failed to do.

Option 1 was drafted first and rejected by the primary user as complacent. The rejection is correct on the evidence: their own history shows the visible gap *working* as a motivator, so removing its sting discards a functioning mechanism to treat a symptom.

Option 2 is ruled out by finding 2. For a user who reports that any visible gap weighs on them without exception, a broken streak is a termination event for the app, not a setback.

Option 3 is ruled out by finding 5 — there is no evidence it has ever worked for this user, and it introduces exposure for no demonstrated benefit.

Option 4 is ruled out by finding 4: there is no fixed moment to anchor a trigger to. It was also explicitly excluded from the discovery scope by the user.

Option 5 is ruled out by finding 1. Building repair machinery for someone who writes off missed days is effort spent on a feature that would not be opened.

Option 7 is **infeasible**, and this is a hard constraint rather than a preference. Revolut's `POST /transfer`, which moves money between a holder's own accounts, belongs to the Business API and is documented as available exclusively to Revolut Business account holders. There is no public API for personal accounts or Pockets. The remaining route, the Open Banking API, targets regulated third-party providers and initiates payments to counterparties — not internal transfers between a private individual's own pockets. The mechanism therefore keeps the **ledger** in the app and leaves the **money movement** to the user; all of the psychological weight is in the ledger, and decoupling the two turns a blocked project into a buildable slice.

Option 8 is rejected on security grounds. Creating events requires the `https://www.googleapis.com/auth/calendar` scope with offline access, which means storing a per-User refresh token server-side. In an app where selecting a User is a client-side pick from a dropdown, any visitor to the instance could select another User and gain write access to their calendar. The Instance Gate does not mitigate this — it is a shared password with no identity attached. If external calendar output is wanted later, a generated `.ics` file or subscribable feed delivers most of the value one-way, with no OAuth and no stored credentials.

### The mechanism

A **Focus Period** has a start date, an end date, one to three **Habit Definitions**, a per-day **Tariff**, and a named **Reward** with a price. While it is active:

- A **Complete Day** is a date on which *every* habit in the Period has at least one Entry.
- Accrual is settled **weekly**: a week in which at least **4 of 7** days are Complete accrues `tariff × complete_days`. A week below the threshold accrues nothing. Exceeding the minimum is rewarded; the threshold stays a real gate.
- A **backfill window of 24 hours** applies: an Entry counts toward a day if it is recorded no later than the following day. This covers the dominant reported failure ("the next thing absorbed me") without turning the pot into an exercise in reconstructing a week from memory.
- **Negative Habits do not participate.** Deducting for logging a bad habit would pay the user to hide it; the cleanest way to avoid rewarding concealment is to keep them out entirely.
- The pot **starts empty and only ever grows.** A failed day does not subtract.
- At the end, the user **keeps what they earned**. The named Reward carries a price, and the accrued amount is progress toward it. Falling short means covering the difference knowingly or choosing something cheaper — no all-or-nothing cliff.
- Habits outside the Period remain **visible but secondary**; nothing becomes unloggable.

Money moves by **standing transfer plus reconciliation**: the user configures a recurring transfer into a savings pocket, and the app reports three figures — transferred, earned, surplus. Surplus is ordinary savings, not spendable as reward.

Period **duration is chosen per Period** rather than defaulted.

### Consequences

- **Good:** logging acquires a consequence, which is the one thing the primary user asked for and no previous design delivered.
- **Good:** a missed day is reframed from permanent stain to unearned amount, preserving the motivating force of the visible gap without the accumulating guilt.
- **Good:** the Period's end date reintroduces the deadline that is the only documented driver of sustained consistency for this user.
- **Good:** the one-to-three habit cap gives the app a hierarchy it has never had. Eight habits currently receive identical treatment despite mattering in different degrees.
- **Good:** the pot is a **read model derived from Entries**, not stored accrual state, so it cannot drift from the underlying data.
- **Good:** it uses money the app already models. Negative Habits already carry **Cost Spent**; positive habits earning is the mirror image, in vocabulary the domain already has.
- **Trade-offs:** **the user pays themselves.** Nothing enforces the reward's conditions — the dinner can be eaten unearned. The binding force is entirely psychological, and this is the mechanism's principal weakness. It is accepted knowingly rather than discovered later.
- **Trade-offs:** **paying per log rewards logging, not doing.** Self-reported and self-rewarded data invites inflation. The 24-hour backfill window is the main structural mitigation; excluding Negative Habits removes the sharpest perverse incentive. No further control is proportionate for a single-user app.
- **Trade-offs:** **the bar is high.** Three habits at a 4-of-7 minimum is twelve Entries per week that must coincide on the same four days. The cap is a ceiling, not a recommendation; a first Period should use one or two habits.
- **Trade-offs:** weeks settle on **Monday**, not Sunday night, because Sunday's Entries remain eligible for another 24 hours. Slightly counter-intuitive and must be stated in the UI.
- **Trade-offs:** choosing duration per Period means a decision at every creation. Accepted at the user's request over a default.
- **Trade-offs:** the founding "no goals or targets" line no longer holds. `docs/PRODUCT.md` and `docs/UBIQUITOUS_LANGUAGE.md` are updated alongside this ADR. The `metrics/` read models remain goal-free — the Focus Period is a separate slice and does not introduce targets into them.
- **Follow-ups:** whether an Entry queued offline counts toward the pot before it syncs is an open decision. The recommendation is yes, optimistically, consistent with how pending changes already surface on Home.
- **Follow-ups:** planning (committing in advance to which four days of the week will be Complete) is deliberately out of the first slice. Each planned-but-unmet slot is another visible gap, and the shape of a missed slot must be designed before it is built.
- **Follow-ups:** `focus-periods/` is a command slice with real invariants — at most three habits, coherent dates, a single active Period, a mandatory Reward — so it takes the full `domain/` + `infrastructure/` + `http/` split. Pot calculation is a read model and belongs in `queries/`.

## Links

- [`0003-bound-gate-login-guessing-with-an-in-process-counter.md`](./0003-bound-gate-login-guessing-with-an-in-process-counter.md) — the Instance Gate is a shared password with no identity attached, which is why it cannot protect per-User third-party credentials.
- `docs/PRODUCT.md` — "Product decisions worth knowing", where the reversed constraint was recorded.
