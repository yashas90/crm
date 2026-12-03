# 02 — Isolated Staging Runbook

## Preferred (Docker) — when Docker is available

```bash
docker compose -f docker-compose.phase1c.yml up -d
export DATABASE_URL=postgres://propninja_stage:propninja_stage_only@127.0.0.1:55432/propninja_phase1c_test
export ALLOW_DESTRUCTIVE_ON_DATABASE=propninja_phase1c_test
export REDIS_URL=redis://127.0.0.1:56379
export AUTH_JWT_SECRET=phase1c-local-secret-min16
export SCHEDULER_MODE=disabled
export NEXT_PUBLIC_API_URL=http://127.0.0.1:3011
pnpm db:migrate && pnpm db:seed
PORT=3011 pnpm --filter @propninja/api start
```

Shutdown: `docker compose -f docker-compose.phase1c.yml down`

## Workstation Phase 1C (no Docker)

Used local PostgreSQL 18.4 on `localhost:5432` with **new** disposable DB `propninja_phase1c_test` (not `propninja`).

```powershell
$env:DATABASE_URL='postgresql://USER:PASS@localhost:5432/propninja_phase1c_test'
$env:ALLOW_DESTRUCTIVE_ON_DATABASE='propninja_phase1c_test'
$env:AUTH_JWT_SECRET='phase1c-test-secret-min16'
$env:SCHEDULER_MODE='disabled'
$env:PORT='3011'
pnpm db:migrate
pnpm db:seed
pnpm --filter @propninja/api start
```

## Isolation rules

- Disposable DB name (`*_test` / `*_dev` / `*_ci`)
- `ALLOW_DESTRUCTIVE_ON_DATABASE` exact match
- `SCHEDULER_MODE=disabled` for smoke (or `legacy`/`bullmq` for scheduler tests only)
- No production API URLs, Meta/WA/Twilio/Resend/Expo live credentials
- API on port **3011** to avoid colliding with default 3001
