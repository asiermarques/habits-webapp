# Habits

[![CI](https://github.com/asiermarques/habits-webapp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/asiermarques/habits-webapp/actions/workflows/ci.yml)

A simple, mobile-first web app for tracking habits across multiple users — without accounts, logins, or paywalls. Built to consolidate the habits that no single off-the-shelf tracker handled well, and to surface weekly and monthly summaries that inform real lifestyle changes.

<p align="center">
  <img src="./docs/assets/demo.gif" alt="Habits on a phone: Today with its rewards and routines, logging a Writing entry from the Morning reward that completes the routine, marking a transfer on Rewards, then the Journal and the Metrics charts and heatmaps" width="340">
</p>

> This is also a **demo project used in talks and training sessions** about Claude Code harness engineering. The codebase is intentionally kept simple but real and functional so that the workflow patterns demonstrated here reflect actual development conditions.

### Features

- Log habits across three archetypes: **Workout**, **Writing**, and **Custom** (positive or negative, with an optional cost)
- Multiple named users on the same instance (no auth)
- Editable past entries and backfill for any date
- Mobile-first navigation: a bottom tab bar with **Today** (what you can act on today), **Journal** (a weekly chart and an infinite-scroll history of entries, filterable by habit), a central log button, **Rewards** and **Metrics**; Settings behind the header gear
- **Rewards**: give a positive habit (or a Routine) something to work for — a priced Reward whose pot grows towards its price, or a continuous one with no price. A week with at least 4 of 7 complete days earns a set amount per day; weeks settle on Monday. The app tells you what to move but never moves money itself
- **Routines**: named sets of positive habits ("Morning"), shown on Today as complete or not for today
- Dedicated metrics view: last-30-day summary cards, a stacked bar chart per habit over the last 13 weeks, and per-habit heatmaps over the last 26 weeks — raw counts only, no goals
- Archive a habit to keep its history out of the way, or delete it completely with its entries
- Installable PWA: opens offline, and entries can be logged, edited and deleted offline, syncing automatically once back online
- English or Spanish UI, and a choice of currency for costs and Rewards
- CSV export for any user and date range
- JSON backup & restore per user (export definitions + entries, re-import with merge/skip-duplicates)
- Pre-seeded example habits to start logging immediately
- Optional single-password instance gate for public deployments (off by default — see env vars below)

### Documentation

See the [docs](./docs) directory:

- [`ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — code structure, layers, conventions
- [`PRODUCT.md`](./docs/PRODUCT.md) — implemented features and product decisions
- [`UBIQUITOUS_LANGUAGE.md`](./docs/UBIQUITOUS_LANGUAGE.md) — canonical domain vocabulary
- [`DESIGN.md`](./docs/DESIGN.md) — the "Quiet Discipline" design system (tokens, typography, rules)
- [`OBSERVABILITY.md`](./docs/OBSERVABILITY.md) — enabling backend telemetry (OpenTelemetry/OTLP)
- [`adr/`](./docs/adr) — architecture decision records

### Project structure

```
habitsapp/
├── backend/        Express API, Drizzle schema and migrations, SQLite
├── frontend/       Vite + React app
├── shared/         Types and Reward settlement rules shared between backend and frontend
├── e2e/            Playwright end-to-end tests
├── docs/           Architecture, product, design and vocabulary docs, ADRs, README assets
└── .claude/        Claude Code path-scoped rules (backend, frontend, tests)
```

### Prerequisites

- Node.js 22.22+ or 24.15+ (developed on 24 LTS; jsdom, OpenTelemetry and Vite set this floor)
- npm 11+ recommended (workspaces required). npm 10 installs fine from the lockfile, but its peer resolver crashes when dependencies change. `allowScripts` in the root `package.json` approves the install scripts npm 11 would otherwise skip (better-sqlite3, esbuild, protobufjs)

### Setup

```bash
git clone <repo-url>
cd habitsapp
npm install
```

Copy the example env files:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

### Running

```bash
npm run dev             # starts both backend and frontend
npm run dev:backend     # backend only  — http://localhost:3001
npm run dev:frontend    # frontend only — http://localhost:5173
```

### Database

SQLite file lives at `backend/habits.db` (configurable via `DATABASE_URL`).

```bash
npm run db:generate     # generate migrations from schema changes
npm run db:migrate      # apply pending migrations
```

### Docker (production)

Build and run the app as a single container. The SQLite database is persisted in a named Docker volume so data survives container recreation.

```bash
docker compose up -d           # build (first time) and start in the background
docker compose logs -f app     # stream logs
docker compose down            # stop (data is kept in the volume)
docker compose down -v         # stop AND delete the volume (data lost)
```

The app is available at `http://localhost:8083`. To use a different port:

```bash
PORT=9000 docker compose up -d
```

To build the image manually without docker-compose:

```bash
docker build -t habitsapp .
docker run --rm -p 3001:3001 habitsapp
```

> **Note**: without a volume mount the database lives inside the container and is lost when it stops. Use `docker compose` for persistent deployments.

To migrate existing dev data (`backend/habits.db`) into the Docker volume before the first start:

```bash
docker run --rm \
  -v habitsapp_db-data:/data \
  -v $(pwd)/backend:/src \
  alpine cp /src/habits.db /data/habits.db
```

### Environment variables

Templates live in `backend/.env.example` and `frontend/.env.example` — copy them as shown in [Setup](#setup). Every variable is optional and has a default (the one exception: `SESSION_SECRET` becomes **required** once `GATE_PASSWORD` is set).

#### Backend (runtime — `backend/.env`)

Read by the Node server at startup, so a change takes effect on the next restart.

| Variable                      | Default                                                  | Description                                                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                        | `3001`                                                   | HTTP port the server listens on                                                                                                                                              |
| `DATABASE_URL`                | `./habits.db`                                            | Path to the SQLite file (also used by `drizzle-kit` for migrations)                                                                                                          |
| `CORS_ORIGIN`                 | `http://localhost:5173`                                  | Allowed CORS origin for the API                                                                                                                                              |
| `NODE_ENV`                    | _(unset)_                                                | Set to `production` to serve the built frontend, sign the gate cookie as `Secure`, and emit JSON logs. Also disables seeding under `test`                                    |
| `FRONTEND_DIST_DIR`           | `../../frontend/dist` (relative to the compiled backend) | Production only — path to the built frontend assets the server serves                                                                                                        |
| `GATE_PASSWORD`               | _(unset)_                                                | Shared password for the instance gate. **Unset = no gate (fully open).** Set it to require an unlock screen before the app                                                   |
| `SESSION_SECRET`              | _(unset)_                                                | Random secret used to sign the gate session cookie. **Required when `GATE_PASSWORD` is set** — the server refuses to start gated without it                                  |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | _(unset)_                                                | OTLP endpoint for traces/metrics/logs. **Unset = telemetry off** (fail-open). Signal-specific overrides `OTEL_EXPORTER_OTLP_{TRACES,METRICS,LOGS}_ENDPOINT` are also honored |
| `OTEL_EXPORTER_OTLP_HEADERS`  | _(unset)_                                                | Headers sent to the OTLP endpoint, e.g. `api-key=…` (secret — never commit a real value)                                                                                     |
| `OTEL_SERVICE_NAME`           | `habits-backend`                                         | Service name reported to the telemetry backend                                                                                                                               |

See [`docs/OBSERVABILITY.md`](docs/OBSERVABILITY.md) for the full telemetry setup.

> ⚠️ **Deploying publicly?** The instance has **no gate by default** — anyone with the URL can read and write every user's data. Before exposing a public URL (Railway, a free tier, etc.), set **both** `GATE_PASSWORD` and `SESSION_SECRET` in the host's dashboard. This adds a single shared-password unlock screen (a ~24h session per browser); it is a deployment safeguard, not per-user authentication. Both are set in the environment only — no rebuild, nothing committed to the repo.

#### Frontend (build-time — `frontend/.env`)

Baked into the bundle at `vite build`, so a change requires a **rebuild** to take effect (not just a restart). The defaults below apply to local dev (`frontend/.env`); the production Docker image overrides them via build args (see note).

| Variable                     | Default (dev)           | Description                                                                                                                                                                                                                |
| ---------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL`               | `http://localhost:3001` | Base URL of the backend API the SPA calls. The Docker image builds it as `""` so calls are **relative to the same origin** (Express serves the SPA); only set it when the SPA is hosted on a different origin than the API |
| `GATE_OFFLINE_GRACE_MINUTES` | `120` (2h)              | How long a gated instance stays readable offline after the last online unlock; past it the unlock screen is shown. A missing/non-numeric/non-positive value falls back to the default                                      |

> **Single-service / Railway:** the app deploys as one image (Express serves both the API and the built SPA), so only the **backend** variables above are read at runtime. The two frontend variables are baked at image-build time and exposed as Docker build args — pass them with `docker build --build-arg GATE_OFFLINE_GRACE_MINUTES=30 …`. On Railway, a matching service variable is forwarded to the build automatically; changing it requires a redeploy that rebuilds the image, not just a restart.

### Testing

**Type check** (TypeScript — all workspaces):

```bash
npm run typecheck
```

**Unit tests** (Vitest — backend + frontend):

```bash
npm test
```

**E2E tests** (Playwright — Chromium, full stack):

```bash
npm run test:e2e:install   # download Chromium binary (run once after clone)
npm run test:e2e           # run the suite
npm run test:e2e:ui        # open Playwright UI mode
```

E2E tests run against a separate database (`backend/habits.e2e.db`) and start their own backend (port 4001) and frontend (port 4173) so they never touch the dev environment.

**Demo GIF** — the animation at the top of this README is recorded, not hand-made:

```bash
npm run demo:record        # needs ffmpeg on PATH; rewrites docs/assets/demo.gif
```

It seeds a throwaway database (`backend/habits.demo.db`, ports 4002/4174, safe next to a dev session), walks the app once at phone size with Playwright (`e2e/demo/record-demo.spec.ts`) and converts the video to a palette-optimised GIF. Re-run it whenever the UI changes.

## License

[MIT](./LICENSE)
