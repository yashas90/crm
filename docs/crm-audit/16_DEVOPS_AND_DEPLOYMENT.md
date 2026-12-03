# 16 — DevOps and Deployment

**Evidence:** `DEPLOY.md`, `railway.toml`, `Dockerfile`, `.github/workflows/ci.yml`, Vercel project history.

## Environments

| Env | Hosting |
|-----|---------|
| Production API | Railway service `crm` + Postgres + Redis |
| Production Web | Vercel `crm-api` → ninjamarketing.in |
| Mobile | EAS / local APK; download page on web |
| Staging | Not clearly separated in repo (**ASSUMED** missing dedicated staging) |

## Build / start

- API Docker via `railway.toml` Dockerfile builder
- `preDeployCommand`: `pnpm db:migrate`
- Start: `pnpm --filter @propninja/api start`
- Health: `/health` with version + gitSha + deployMarker

## CI

`.github/workflows/ci.yml` — lint/test/build patterns (inspect file for exact matrix). Husky prepare hook locally.

## Backups / monitoring

Documented in `docs/BACKUP_SETUP.md`, `docs/UPTIME_MONITORING.md`. **RUNTIME UNVERIFIED.**

## SPOFs

| Component | Risk |
|-----------|------|
| Single Railway API | Outage = full CRM down |
| Single Postgres | Data plane SPOF |
| Redis optional | Degrades to memory rate limits / in-process jobs |
| Meta/WA tokens | Integration outage |

## Rollback

Redeploy prior Railway/Vercel deployment; mobile via previous APK + min version env. No automated blue/green documented.
