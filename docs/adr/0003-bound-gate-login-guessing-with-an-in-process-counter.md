---
title: Bound Instance Gate login guessing with an in-process counter, not a rate-limiting library
status: Proposed
date: 2026-08-04
tags: [security, auth, maintainability]
---

# 0003. Bound Instance Gate login guessing with an in-process counter, not a rate-limiting library

## Context and problem statement

`POST /api/auth/login` accepts unlimited password attempts. `passwordMatches` in `backend/src/shared/auth/gate.ts` is a plain SHA-256 digest comparison with no key stretching, so each attempt costs the server microseconds, and nothing anywhere in the backend limits attempt rate — a grep for rate limiting across `backend/src` returns nothing. An instance exposed to the public internet therefore permits guessing the **Instance Gate** password at whatever rate the network sustains, indefinitely and silently.

This matters because of the deployment shape the operator stated: **self-hosted, single operator**, app installed as a PWA on their own devices, `GATE_PASSWORD` set so that nobody who doesn't know the password can use the app. The **Instance Gate** is the only barrier — `PRODUCT.md:70` rules out per-**User** authentication, and `ARCHITECTURE.md:109` keeps `userId` trusted verbatim behind it. Unlimited guessing against a single shared password directly contradicts the one thing the gate exists to do.

The question is not *whether* to bound guessing but **how much machinery it justifies**. This ADR exists because the first answer was too big: `.workflow/requisites/003-device-sync-authentication.md` proposed per-device sync tokens with a persistent device registry (discarded — see DISC-001 through DISC-005 there), and the requisite that replaced it initially specified per-source throttling with configurable cooldowns and telemetry, which was challenged during review as disproportionate for a single-operator app. The scope was cut twice. This records where it landed and why, so it isn't re-inflated later.

## Decision drivers

- **Security** — bounding guess rate is the only control that stops an unattended wordlist attack against the sole barrier protecting every **User**'s data. The **primary** control remains the entropy of `GATE_PASSWORD`; this is explicitly a second layer.
- **Maintainability** — the gate is a cross-cutting concern with no domain/infrastructure layer and no DB table (`ARCHITECTURE.md:215`). Whatever is added must fit inside `backend/src/shared/auth/gate.ts` without changing that shape.
- **Maintainability** — fail-open is load-bearing: with `GATE_PASSWORD` unset the gate is disabled and local dev and tests stay config-free (`ARCHITECTURE.md:217`). A mechanism that needs setup would force auth configuration into the whole test suite.
- **Cost-effectiveness** — single production image, same-origin API, SQLite, zero-ops (`ARCHITECTURE.md:343`). One operator, a handful of personal devices. Machinery sized for a multi-tenant service is waste here.
- **Availability for the operator** — any limit that can lock the owner out of their own instance is worse than the attack it prevents.

## Considered options

1. **Nothing; rely on password entropy alone** — document a strong-password requirement and stop there.
2. **A fixed delay on each failed attempt** — `sleep` before responding to a wrong password.
3. **An in-process global counter** — a module-level attempt count and window inside `gate.ts`; refuse past a threshold, reset when the window elapses.
4. **Per-source (per-IP) rate limiting via `express-rate-limit`** — the conventional answer, with per-IP buckets and configurable policy.
5. **Key stretching (Argon2 / bcrypt / PBKDF2) on the gate password** — make each individual attempt expensive instead of limiting their number.

## Decision outcome

Chosen option: **"An in-process global counter"**, because it is the only option that bounds the attack rate without adding a dependency, persistence, or a configuration surface to a module that deliberately has none.

Option 1 is rejected as the sole answer, but its premise is kept and promoted: entropy *is* the primary control, and no bound rescues a weak password forever. It is insufficient alone precisely because this password is typed by hand on a phone regularly, which pressures toward short and memorable.

Option 2 is rejected because it does not bound concurrency. An attacker opening many connections in parallel multiplies their budget by the connection count, so a per-request delay buys a constant factor, not a bound. This is the specific reason the decision is a *rate* bound rather than the simpler-looking sleep.

Option 4 is rejected as disproportionate. It adds a dependency to satisfy a single endpoint on a single-operator instance, and per-source keying introduces a real footgun: behind a reverse proxy or CDN, every request shares one apparent address unless forwarding headers are honoured correctly, silently collapsing per-IP buckets into a global one — the same behaviour as option 3, reached by accident and after more code. Choosing global *deliberately* is honest about what is being bought.

Option 5 is rejected for now (`004` NOGOAL-005). It is a genuine improvement to the password comparison, but it is a larger change to `gate.ts` and addresses attempt *cost* rather than attempt *rate*; it composes with this decision rather than replacing it, and is worth revisiting if the counter proves insufficient.

### Design

- Two module-level variables in `gate.ts` — an attempt count and a window start timestamp. No per-source keying, so nothing is allocated from attacker-controlled input and the memory bound is trivially satisfied.
- Checked in `POST /login` **before** `passwordMatches`, so a refused attempt costs a timestamp read and never evaluates the password.
- Refusal is distinguishable from a wrong password (a `429` rather than the existing `401`), so the unlock screen can say "too many attempts, try again shortly" instead of "wrong password", which would mislead a legitimate user.
- The window is short — the bound lifts on its own within seconds, with no admin action and no restart. There is no lockout state and no unlock procedure to document.
- Inert when `GATE_PASSWORD` is unset, matching the gate's existing fail-open discipline.
- The onset of limiting is logged through the existing path (`ARCHITECTURE.md:230`) — a log line, not a metrics pipeline.

### Consequences

- **Good:** guessing drops from network speed to a few attempts per window, which turns a wordlist attack from seconds into something slow enough that the log line arrives first.
- **Good:** no new dependency, no table, no migration, no configuration. The gate keeps its "no persistent state" property (`ARCHITECTURE.md:215`), which was the main objection to the discarded `003`.
- **Good:** nothing to get wrong behind a reverse proxy, because nothing is keyed by source address.
- **Trade-offs:** a global bound is a denial-of-service surface against the operator — an attacker hammering login also slows the owner's own unlock. Accepted deliberately: the short self-lifting window caps this at a brief annoyance, never a lockout requiring server access, and per-source keying was rejected above.
- **Trade-offs:** process-local state resets on restart, so a restart loop resets the attacker's budget. Accepted; the alternative is auth state in the database.
- **Trade-offs:** the threshold must sit far enough above realistic human mistyping — including fast retries on a phone keyboard — that a legitimate user is never meaningfully inconvenienced.
- **Risk to watch:** rate bounding can create false confidence in a weak password. The deployment documentation must state the entropy requirement for `GATE_PASSWORD` as plainly as it already states the `SESSION_SECRET` requirement (`README.md:129-130`, `:137`), and note that not exposing the instance publicly at all (VPN, Tailscale, an authenticating proxy) removes this class of risk entirely.
- **Follow-ups:** concrete values (attempt budget, window length) and whether they are env-configurable or fixed constants are left to planning (`004` OQ-001, ASM-003). Key stretching (option 5) stays available if this proves insufficient.

## Links

- `.workflow/requisites/004-gate-login-rate-limiting.md` — the driving requisite.
- `.workflow/requisites/003-device-sync-authentication.md` — discarded; records why per-device tokens were rejected for this threat model.
- `.workflow/requisites/005-offline-gate-session-longevity.md` — deferred; the session-TTL, offline-grace-window and TLS-check half of the original gate work.
