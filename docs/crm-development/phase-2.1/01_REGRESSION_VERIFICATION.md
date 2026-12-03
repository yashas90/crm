# 01 — Regression Verification

Workstation: Windows. No production database, Redis, or external providers. `DATABASE_URL` and `REDIS_URL` cleared for unit runs.

| Check | Command | Exit | Result |
|-------|---------|------|--------|
| Lint | `pnpm lint` | 0 | 7/7 turbo tasks successful (warnings only) |
| DB safety | `pnpm db:safety-test` | 0 | **21** passed |
| Scheduler mode | `vitest run src/lib/schedulerMode.test.ts` | 0 | **7** passed |
| Job locks | `vitest run src/lib/jobExecutionLock.test.ts` | 0 | **5** passed |
| Advisory key unit | `pnpm --filter @propninja/db exec vitest run src/advisoryLock.test.ts` | 0 | **1** passed |
| Notes contract | `vitest run src/routes/leads.notes.contract.test.ts` | 0 | **3** passed |
| Location authz | `vitest run src/routes/locationRoutes.test.ts` | 0 | **20** passed |
| Contact-pool authz | `vitest run src/routes/contactPoolAuthz.test.ts` | 0 | **7** passed |
| Auth security | `vitest run src/lib/authSecurity.test.ts` | 0 | **4** passed |
| Password reset | `vitest run src/routes/auth.password-reset.test.ts` | 0 | **4** passed |
| API tsc | `pnpm --filter @propninja/api exec tsc --noEmit` | 0 | pass |
| Web tsc | `pnpm --filter @propninja/web exec tsc --noEmit` | 0 | pass |
| Mobile tsc | `pnpm --filter @propninja/mobile exec tsc --noEmit` | 0 | pass |
| DB tsc | `pnpm --filter @propninja/db exec tsc --noEmit` | 0 | pass |
| Types | `pnpm --filter @propninja/types test` | 0 | **68** tests + `tsc --noEmit` |
| Mobile isolation | `jest --ci src/lib/__tests__/apiBaseUrl.test.ts` | 0 | **6** passed |

Focused API batch that included locks + notes + locations: **35** tests, 4 files, exit 0.

## Not run this pass

- Disposable two-session advisory integration (`PHASE1C_DATABASE_URL` unset → test skips). Prior Phase 1C evidence remains in `phase-1c/05`.
- Full `pnpm test` monorepo.
- Linux `next build` standalone (still KI-10; CI workflow prepared, not executed).
- Live Redis/Postgres lock pairing.

## Scheduler safety conclusion

Redis NX + ownership-checked release remains. The critical section also holds `withDedicatedAdvisoryLock` on a dedicated connection (`pg_try_advisory_xact_lock`). A Redis-only worker and a Postgres-only worker contend on the same advisory key, so they cannot both enter. Acquisition failure skips the job. No lock renewal. Outbox schema was not added. Duplicate external side effects after a crash remain a documented residual (Phase 1C doc 06), not a dual-lock split-brain.
