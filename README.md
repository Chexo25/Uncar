# Uncar

Research tool that detects the transport mode of GPX traces (walk, bike, bus/tram, train, car) using the Filbleu and Rémi GTFS data. Participants sign in, drop a GPX file, review and correct the detected segments, then submit the trip to the laboratory.

## Architecture

```text
browser ──> web (SvelteKit, adapter-node) ──/api/*──> api (Hono on Bun) ──> PostgreSQL
                                                        │
                                       worker threads: analysis + GTFS index
                                                        │
                                              volumes: gpx-storage, gtfs (read-only)
```

| Path | Role |
|---|---|
| `apps/web` | UI only. Proxies `/api/*` to the API and overwrites `X-Forwarded-For` with the real client address. |
| `apps/api` | Hono API, Better Auth, Drizzle, analysis worker pool, exports (corrected GPX, GeoJSON, Excel workbook). |
| `packages/shared` | Types, zod schemas and the pure `applyOperation` used by both apps. |
| `data/gtfs` | GTFS data (`filbleu/` and `remi/`, only `stops.txt` and `shapes.txt` are read). Git LFS. |
| `legacy/` | Previous single-app implementation, kept until the migration is merged. |

Flow (stateless on the server until the user submits):

1. `POST /api/analyses` receives the GPX and returns segment summaries. Nothing is stored.
2. The browser edits segments locally (change mode, merge, delete, undo) and records the edit operations.
3. `POST /api/submissions` receives the GPX again plus the operations. The server re-runs the analysis, replays the operations and stores the original GPX, a corrected GPX, a GeoJSON and the segments. Segments sent by a client are never trusted.

GTFS data and analysis code never reach the browser.

## Configuration

Copy `.env.example` to `.env` and fill in the secrets (`POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, generated with `openssl rand -base64 32`). The API validates its configuration at start and exits with the list of invalid variables.

| Variable | Purpose |
|---|---|
| `PUBLIC_URL` | Public URL of the web app (cookies, origin checks). |
| `WEB_PORT` | Host port published by `web` (default 3000). The only published port. |
| `GTFS_HOST_DIR` | Host directory mounted read-only as the GTFS data (default `./data/gtfs`). |
| `ANALYSIS_WORKERS` | Analysis worker threads (default 2). |

### Memory

Each analysis worker loads its own GTFS index. With the full Filbleu + Rémi dataset, one index costs about **700 MB of RSS** and loads in under a second. With the default of 2 workers, plan for roughly 1.5 GB for the API container, or lower `ANALYSIS_WORKERS`. Concurrency is bounded: at most `ANALYSIS_WORKERS` analyses run, 4 wait, further requests get `503` with `Retry-After`.

### Rate limits

All answer `429` with `Retry-After`. Defaults (override with `RATE_LIMIT_*` variables, see `apps/api/src/config/env.ts`): sign-in 5/min, sign-up 5/hour, delete account 3/hour (per IP); analyses 10/min and 100/day, submissions 20/hour, listing 60/min (per user); 300/min per IP on the whole API. State is in memory, per API process, and reset on restart. `X-Forwarded-For` is only trusted when `TRUST_PROXY=true` (set in compose, where only the web service can reach the API).

## Run with Docker

```sh
cp .env.example .env        # then fill in the secrets
docker compose up --build -d
```

Services: `postgres` (named volume, no published port) -> `migrate` (one-shot, applies the Drizzle migrations) -> `api` (no published port, healthcheck on `/api/health`) -> `web` (published on `WEB_PORT`, proxies `/api`). Uploaded files live in the `gpx-storage` volume.

`scripts/smoke.sh` starts a throwaway copy of the stack and checks it end to end (health, sign-up with and without consent, analysis, submission, authorization, published ports).

There is no reverse proxy or TLS yet. When one is added in front of `web`, configure `XFF_DEPTH` / `ADDRESS_HEADER` for adapter-node so the real client address is still used.

## Development

```sh
bun install
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres   # PostgreSQL on localhost:5432
export DATABASE_URL=postgres://uncar:<POSTGRES_PASSWORD>@localhost:5432/uncar
bun run --cwd apps/api db:migrate
```

Run the API with `bun run --cwd apps/api dev` (needs `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `UPLOAD_DIR`, `GTFS_DIR`) and the web app with `bun run --cwd apps/web dev` (`API_URL` defaults to `http://localhost:3001`).

Create a migration after changing `apps/api/src/db/schema.ts`: `bun run --cwd apps/api db:generate`.

## Tests

Everything runs on the Bun test runner.

```sh
bun run test                       # all packages
bun run --cwd apps/web check       # svelte-check
```

API integration tests create a throwaway database on a PostgreSQL server. Start the dev database as above; the default connection is `postgres://uncar:uncar_dev_password@localhost:5432/postgres` (override with `TEST_DATABASE_URL`, an admin connection able to `CREATE DATABASE`).

The analysis is protected by golden tests: `apps/api/test/fixtures/golden` holds the output of the original browser algorithm for synthetic traces (including a trace above 10 000 points, which exercises the sampling path). Regenerate fixtures and goldens from `legacy/` with `bun scripts/gen-fixtures.ts` and `bun scripts/gen-golden.ts` (only while `legacy/` exists).
