# Phase 1A Final Acceptance Report

**Date:** 2026-12-03  
**Branch:** `phase-1a-engineering-baseline`  
**Base commit:** `1a415e1e303e6ae7631197ab0cb42f0b1a85da69`  
**Verdict:** **ACCEPT WITH DOCUMENTED BLOCKERS** (mandatory safety criteria PASS; full monorepo lint / web standalone build not green on this workstation)

### Local commits (not pushed)

| SHA | Message |
|-----|---------|
| `8a3912b` | docs(crm): establish discovery baseline and validated system inventory |
| `eabc1a5` | chore(crm): establish persistent project rules and engineering knowledge |
| `41fc889` | fix(crm): resolve shared types mobile and lint baseline failures |
| `13f2a44` | security(crm): enforce destructive database safeguards and environment isolation |

Regression tests for DB safety and mobile API isolation are included in `13f2a44` (no separate empty test-only commit).

---

## 1. Initial baseline

| Field | Value |
|-------|-------|
| Branch at start | `main` |
| Commit | `1a415e1` |
| Untracked prior | `docs/crm-audit/` (Phase 0 / 0.1) |
| App working tree | Clean |

## 2. Final branch

`phase-1a-engineering-baseline` (local commits created after this report’s mandatory gates passed).

## 3. Changed-file inventory (categories)

### A. Discovery / audit docs (pre-existing Phase 0/0.1 + errata)

- `docs/crm-audit/**` (including inventory script)

### B. Persistent rules + engineering knowledge

- `.cursor/rules/00`–`09` `.mdc`
- `docs/crm-development/**` (context, ADRs, invariants, workflow, changelog, known issues, feature registry pointer, phase-1a progress + this report)

### C. TypeScript / lint baseline fixes

- `packages/types/src/exports.test.ts`
- Mobile TS/test/screen fixes under `apps/mobile/src/**`
- `packages/db` CRLF normalize on seed/backfill/index (+ new guard module)

### D. Database safety + env isolation

- `scripts/assert-safe-database-target.lib.mjs` (+ `.d.ts`, CLI, regression test)
- `packages/db/src/assertSafeDatabaseTarget.ts`
- `packages/db/src/seed.ts` (execution-boundary guard + live identity)
- `scripts/wipe-production-db.ts` (same; truncate on verified connection)
- `scripts/reset-admin.ts` (`CONFIRM_RESET_ADMIN=yes`)
- `package.json` wrappers (`db:wipe`, `db:seed`, `db:safety-check`, `db:safety-test`)
- `.github/workflows/ci.yml` → disposable DB `propninja_ci` + `ALLOW_DESTRUCTIVE_ON_DATABASE`
- `packages/db/.env.example`, `apps/api/.env.example`, `apps/mobile/.env.example`
- `apps/mobile/src/lib/apiBaseUrl.ts` (+ tests) — refuse prod API in `__DEV__` without opt-in

### Unauthorized / out of scope

None observed: no schema/migrations, dependency upgrades, auth redesign, scheduler redesign, product features, marketplace, or secrets in docs.

## 4. Original failures and root causes

| Failure | Root cause | Class |
|---------|------------|-------|
| Types `tsc` | Lead fixture missing new Drizzle fields | Test fixture drift |
| Mobile `tsc` | Fixture/`leadCode`, unused `@ts-expect-error`, RQ types, FlatList prop order, screen props | Mixed typing |
| DB lint | CRLF vs Biome | Formatting |
| DB wipe/seed “safety” (interim 1A) | Loopback-only + override flags | **Failed acceptance** — replaced |
| Mobile remote API in `.env` | Explicit env + `__DEV__` could hit production silently | Env isolation gap |

## 5. Implemented fixes

- Types Lead fixture completed.
- Mobile typing/tests/screens corrected without business-rule changes.
- DB package Biome CRLF cleaned for touched files.
- **Fail-closed destructive DB policy** (see §6).
- Mobile `__DEV__` production API refusal unless `EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV=true`.
- Cursor rules + `docs/crm-development` hub.

## 6. Database safety design

**Fail closed.** Eligibility requires **all** of:

1. `NODE_ENV` ≠ `production` (**no flag override**)
2. Host class ∈ `{loopback, compose_local}` — cloud/staging/unknown remote **never** eligible (**no flag override**)
3. Database name disposable (`*_dev` / `*_test` / `*_ci` or `DISPOSABLE_DATABASE_NAMES`)
4. `ALLOW_DESTRUCTIVE_ON_DATABASE` **exactly** equals URL database name
5. Wipe: `CONFIRM_WIPE=yes` **and** `CONFIRM_WIPE_DATABASE` exact match
6. Live `select current_database()` must match URL name **before** truncate/seed mutation
7. Wipe truncate runs on the **same** connection used for identity verification
8. Direct `tsx scripts/wipe-production-db.ts` and `seed.ts` enforce guards at execution boundary (not only package.json preflight)
9. Credentials redacted in helper output; never printed by policy layer
10. `pnpm db:migrate` unchanged

**Answer to “can any override permit destructive remote access?”**  
**No.** `ALLOW_REMOTE_DB_*` / `ALLOW_PRODUCTION_DB_*` are **not** honored. Cloud, staging-token hosts, unknown remotes, and `NODE_ENV=production` always reject.

**Loopback alone is insufficient:** database name `propninja` (non-disposable) on `127.0.0.1` is rejected (SSH-tunnel protection).

**reset-admin:** privileged credential rotation (not full wipe); now requires `CONFIRM_RESET_ADMIN=yes`. Still capable of targeting whatever `DATABASE_URL` points at — documented residual risk (not a truncate wipe).

## 7. Database safety test results

```
node scripts/assert-safe-database-target.test.mjs
→ 21 tests passed, exit 0
```

Coverage includes: production/staging/remote rejection, loopback unsafe name, missing/mismatched confirms, allow-flag bypass attempts, invalid URL, credential redaction, live identity mismatch, executor never called when rejected, valid disposable wipe/seed/ci.

## 8. Environment isolation status

| Area | Status |
|------|--------|
| Mobile `__DEV__` prod API | **PASS** — throws without opt-in |
| EAS production/preview profiles | Unchanged (intentional prod URL) |
| API `VITEST` skips job start | Confirmed in `index.ts` |
| Local `db:safety-check` | Classifies host/db without secrets |
| Operator `.env` may still list remote URL | Mitigated by runtime throw in `__DEV__` |
| Web build against local | Attempted; **BLOCKED** by Windows symlink EPERM |

## 9. Verification results

| Command | Exit | Notes |
|---------|-----:|-------|
| types `tsc --noEmit` | 0 | |
| types `test` | 0 | 68 passed |
| ui `test` | 0 | 4 passed |
| api `tsc --noEmit` | 0 | |
| api unit sample | 0 | 39 passed; `DATABASE_URL` cleared |
| web `tsc --noEmit` | 0 | |
| db `tsc --noEmit` | 0 | |
| mobile `tsc --noEmit` | 0 | |
| mobile targeted jest | 0 | 28 passed (incl. apiBaseUrl) |
| db safety tests | 0 | 21 passed |
| db `lint` | 0 | |
| Phase 1A touched-file biome check | 0 | after delete-operator fix |
| `pnpm lint` (full turbo) | 1 | **Pre-existing CRLF** across api/mobile/web/types — not introduced by 1A |
| web `next build` | 1 | **EPERM symlink** on Windows standalone output |
| mobile EAS/export | — | Not run (avoid remote/cloud) |
| migrate / wipe / seed execute | — | **Not executed** (policy) |

**Do not describe the monorepo as fully green.**

## 10. Business logic impact

None intended. Lead fixture / SiteVisit `leadCode?` / CallingDataScreen unused props / FlatList threshold order / RQ `Pick<QueryClient>` are type-level or test-only. Calling formulas, assignment, incentives untouched.

## 11. Remaining risks

- Operator can still set `EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV=true` and hit prod intentionally.
- `reset-admin` is not bound to disposable DB names (by design for go-live rotation) — confirm flag only.
- Full repo Biome CRLF debt remains.
- Dual job schedulers / middleware gaps deferred (Phase 1B).
- Local Postgres may still be named `propninja` — operators must rename/create `propninja_dev` for seed/wipe.

## 12. Blocked verification tasks

- Full `pnpm lint` green
- Web production build on this Windows agent (symlink EPERM)
- Mobile export/EAS
- Full `pnpm test` / `check:ci` (would migrate/seed; isolation for entire suite not re-proven end-to-end here)

## 13. Acceptance criteria checklist

| Criterion | Result |
|-----------|--------|
| Persistent Cursor rules | **PASS** |
| Central project knowledge | **PASS** |
| Types compilation + tests | **PASS** |
| Mobile tsc + targeted tests | **PASS** |
| Narrow lint (db + touched files) | **PASS** |
| Destructive DB fail-closed + identity | **PASS** |
| Flags cannot override prod/cloud | **PASS** |
| Direct wipe/seed guarded | **PASS** |
| Safety regression tests | **PASS** |
| Mobile dev isolation | **PASS** |
| No product/schema/auth/scheduler/deps changes | **PASS** |
| Full monorepo lint | **BLOCKED** (pre-existing) |
| Web production build | **BLOCKED** (EPERM) |
| Phase 1B not started | **PASS** |

## 14. Recommended Phase 1B scope

1. Web middleware prefixes (`/locations*`, `/calling-data`)
2. Scheduler single-runner hardening
3. Repo-wide CRLF / Biome normalization in CI
4. Windows-safe web build / CI confirmation
5. Optional: bind `reset-admin` to stronger target policy if product agrees

## 15. Git status (pre-commit snapshot)

Working tree contained Phase 0 audit docs + Phase 1A code/docs/rules; commits split per Task 8 after mandatory PASS.
