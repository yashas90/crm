# 05 — Scheduler and Idempotency Verification

## Modes (unit)

`schedulerMode.test.ts` — **7/7 pass**: disabled, vitest force-disable, auto+redis → bullmq without overlap, auto without redis → legacy, bullmq without redis fail-closed, forced legacy.

## Locks

`jobExecutionLock.test.ts` — **3/3 pass**: acquire, concurrent skip, ownership-safe release.

### Redis vs PostgreSQL domains

When `REDIS_URL` is set, `withJobExecutionLock` **only** uses Redis. Failed acquire → **skip** (no PG fallback). PG advisory locks run only when Redis is unset. Therefore a Redis-holder and a PG-holder cannot both run for the same process configuration; split-brain requires misconfigured mixed fleets (one instance with Redis, one without) — operationally forbidden; document as residual multi-fleet risk.

## Runtime

API started with `SCHEDULER_MODE=disabled` — no background jobs. Overlap ownership from Phase 1B preserved in code (`startBackgroundJobs`).

## Not claimed

Exactly-once delivery. Multi-process Redis/BullMQ chaos on this workstation without Docker Redis service orchestration beyond unit mocks.
