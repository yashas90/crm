# 03 — CI Readiness

## Engineering Verification workflow

File: `.github/workflows/verify-engineering.yml`

| Requirement | Status |
|-------------|--------|
| Does not deploy | Yes — no Railway, Vercel, or EAS steps |
| No production secrets | CI-only `AUTH_JWT_SECRET` and loopback URLs |
| No production database | `postgres:16` service, database `propninja_ci` |
| Isolated config | `SCHEDULER_MODE=disabled`, `PHASE1C_DATABASE_URL` = same CI DB |
| Frozen lockfile | `pnpm install --frozen-lockfile` |
| Node / pnpm | Node 20, pnpm via `pnpm/action-setup` (repo `packageManager` 9.15.9) |
| Linux standalone | `pnpm --filter @propninja/web build` then asserts `.next/standalone` |
| Regression | safety tests, migrate, seed, lint, `pnpm test`, package `tsc`, mobile web export |

Triggers: `workflow_dispatch`, `pull_request`, and `push` to `phase-1c-staging-and-runtime-verification`, `phase-2.1-consolidated-baseline`, `main`, `master`.

This workflow has **not** been executed. Creating the file is not a green CI run.

## Existing `ci.yml`

`.github/workflows/ci.yml` runs on **every** `push` and `pull_request`: lint, test, `pnpm build`, Playwright, and an Android Maestro job. It uses disposable `propninja_ci` only.

No workflow in `.github/workflows` calls Railway, Vercel, or EAS. Hosting deploys are outside this repository’s GitHub Actions (Railway/Vercel project settings). A feature-branch push can still start `ci.yml` (build/test/Maestro) and, if the branch name matches, `verify-engineering.yml`. It does **not** deploy production from these files.

## Safe procedure (requires explicit approval)

1. Confirm working tree is the consolidated branch and contains no secrets.
2. `git push -u origin phase-2.1-consolidated-baseline`
3. Open a PR into the integration branch management names — **not** a merge to `main` until approved.
4. Read the Engineering Verification and CI checks. Do not treat a queued workflow as a pass.
5. Do not enable auto-deploy on the feature branch in Railway or Vercel.

**Not executed in Phase 2.1.**
