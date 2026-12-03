# 09 — Idempotency and Locking

## Delivery model

Infrastructure provides **at-least-once** delivery (BullMQ retries, multi-replica timers). Exactly-once is **not** claimed.

## Mechanisms

1. **Deterministic BullMQ `jobId`** on repeatable jobs.
2. **Existing DB uniqueness / dedupe** — Meta webhook dedupe, notification `has*Notification` guards, location `eventId` conflict do-nothing, call-log dedupe window.
3. **`runExclusiveJob` / `withJobExecutionLock`** (`apps/api/src/lib/jobExecutionLock.ts`):
   - Prefer Redis `SET NX EX` with token + Lua ownership-safe release.
   - If Redis unset: PostgreSQL `pg_try_advisory_lock` (no schema change).
   - If Redis enabled but lock not acquired: **skip** (fail closed; no unlocked fallback).
4. Applied to overlapping sync jobs + follow-up reminders + WhatsApp blaster tick.

## Blockers

Durable outbox / idempotency tables for all side effects would need a **schema migration** — **Confirmed and deferred** (out of Phase 1B scope). Propose Phase 1C if required.
