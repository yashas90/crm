# 00 — Baseline Reconciliation

## Starting point

| Item | Value |
|------|--------|
| Product planning branch | `phase-2-product-architecture` |
| Planning HEAD | `4b6e040` |
| Phase 1C accepted baseline | `8e9c5ea` |
| Phase 1C tip not on planning | `e71ed77` |

Working tree was clean before reconciliation.

## Missing commits (not ancestors of `4b6e040`)

Merge-base of `4b6e040` and `e71ed77` is `8e9c5ea`. `e71ed77` was **not** an ancestor of the planning branch.

| SHA | Subject | Contents |
|-----|---------|----------|
| `9843ca3` | `fix(crm): hold scheduler locks on one postgres session` | Dedicated Postgres session + `pg_try_advisory_xact_lock` nested under Redis; drizzle-kit refuses empty `DATABASE_URL`; disposable lock integration test; describe script |
| `e71ed77` | `docs(crm): record phase 1c lock and migration evidence` | Phase 1C docs + registry notes matching the lock fix |

No other commits exist on `phase-1c-staging-and-runtime-verification` beyond `e71ed77`.

## Overlap review

- Phase 2 commits `e1ecab1` and `4b6e040` touch product docs and hub pointers only. They do not edit `jobExecutionLock.ts`.
- Auto-merge of `FEATURE_REGISTRY.md` and `KNOWN_ISSUES.md` succeeded (Phase 2 notes + Phase 1C lock notes coexist).
- No business-logic conflict. Scheduler change is fail-closed (skip when either lock is not acquired).

## Consolidated branch

Created `phase-2.1-consolidated-baseline` from `4b6e040` and merged `e71ed77` (includes `9843ca3`). History was not rewritten. Prior branches were not deleted.

`phase-1c-staging-and-runtime-verification` remains at `e71ed77`. `phase-2-product-architecture` remains at `4b6e040`.
