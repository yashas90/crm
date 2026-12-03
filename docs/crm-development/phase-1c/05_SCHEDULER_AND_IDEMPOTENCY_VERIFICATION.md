# 05 — Scheduler and Idempotency Verification

## Modes (unit)

`schedulerMode.test.ts` — **7/7 pass**: disabled, vitest force-disable, auto+redis → bullmq without overlap, auto without redis → legacy, bullmq without redis fail-closed, forced legacy.

## Locks

`jobExecutionLock.test.ts` — **5/5 pass**: acquire, concurrent skip, ownership-safe release, Postgres refusal under Redis, Postgres-only when Redis is off.

### Redis vs PostgreSQL domains

Phase 1B took the Postgres advisory lock through the shared `postgres.js` pool. Those statements can land on different sessions, and a mixed fleet (one process with `REDIS_URL`, one without) could run the same job under two independent locks.

Phase 1C changes `withJobExecutionLock`:

- The critical section always holds `pg_try_advisory_xact_lock` on a **dedicated** connection (`withDedicatedAdvisoryLock`). The lock is released when that transaction ends.
- If Redis is enabled, the Redis key is acquired first and released last. If the Postgres lock is not acquired, the job does not run and the Redis key is released.
- If Redis is down, a Redis-configured process skips. It does not fall through to an unlocked run.
- There is no lock renewal. A crashed process drops the Postgres lock with the connection. The Redis key expires by TTL (default 14 minutes). A second worker blocked on Postgres cannot start while the first transaction is open, even if the Redis TTL has expired.

Evidence:

- `jobExecutionLock.test.ts` — 5 tests, including Postgres refusal while Redis was acquired, and Postgres-only mode when Redis is off.
- `schedulerMode.test.ts` — 7 tests.
- `advisoryLock.integration.test.ts` against `propninja_phase1c_test` — 2 tests: a second session can hold a different job id, and the same job id is refused until the first transaction commits.

The six overlap jobs (`age-out-new-leads`, `purge-expired-leads`, `purge-expired-tracking`, `tracking-health-eval`, `sla-breach-sync`, `task-due-notifications`) still enter through `runExclusiveJob`. This is single-execution mutual exclusion, not exactly-once side effects.

## Runtime

An earlier pass on this branch started the API with `SCHEDULER_MODE=disabled`. This verification pass did not start the API (nothing was listening on 3011 or 3001). Disabled mode still returns before BullMQ, legacy timers, Meta continuity, Google Ads, follow-up email, and report email. `startBackgroundJobs` still clears in-memory rate limits and stored IP blocks before that return.

## Not claimed

Exactly-once delivery. Multi-process Redis/BullMQ chaos on this workstation without Docker Redis service orchestration beyond unit mocks.
