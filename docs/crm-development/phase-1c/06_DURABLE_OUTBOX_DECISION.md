# 06 — Durable Outbox Decision

## Classification (selected jobs)

| Job / path | Protection today | Outbox needed? |
|------------|------------------|----------------|
| Meta webhook ingest | DB dedupe + optional queue | Prefer durable outbox for Graph fetch / lead create if crash after side effect |
| WhatsApp blaster send | Queue row state + Redis lock | **Yes** if send succeeds then crash before mark-sent |
| Follow-up / task notifications | `has*Notification` guards | Low — naturally near-idempotent |
| Age-out / purge / SLA flags | DB transitions + locks | Low if transitions idempotent |
| CAPI send | Pending event rows | Medium — provider may support event_id |
| Report email / Expo push | Provider + row flags | **Yes** for true at-most-once UX |

## Crash scenario

External success → worker crash → retry → duplicate external effect remains possible where only locks exist.

## Recommendation (awaiting approval)

Minimal outbox table (`id`, `aggregate_type`, `aggregate_id`, `idempotency_key` UNIQUE, `payload`, `status`, `attempts`, `next_attempt_at`, `last_error`, timestamps) plus worker drain. **Do not implement without management approval** (schema/migration).

## What the Phase 1C lock does not cover

Nested Redis and Postgres locks stop two workers from running one job at the same time. They do not record that an external call succeeded. Crash after the provider accepts a send, and before the local row is marked sent, still retries the send.

## Minimal proposal (not implemented)

| Topic | Proposal |
|-------|----------|
| Schema | One table: `id`, `aggregate_type`, `aggregate_id`, `idempotency_key` UNIQUE, `payload` jsonb, `status` (`pending`/`sent`/`failed`), `attempts`, `next_attempt_at`, `last_error`, timestamps. No new migration in Phase 1C. |
| Reuse | Prefer existing queue rows where they already exist (`whatsapp` send queue, CAPI pending events) before adding a general outbox. |
| Transaction | Insert the outbox row in the same database transaction as the business state change. A worker sends only `pending` rows. |
| Key | Provider id when one exists (Meta event id, message id). Otherwise a UUID created before the first send and stored on the row. |
| Retry | Bounded attempts, exponential backoff, stop on permanent provider rejection. |
| Recovery | On process start, re-read `pending` rows. Do not invent a second send when the provider can dedupe on the stored key. |
| Retention | Delete `sent` rows after 30 days. Keep `failed` until an operator clears them. |
| Monitoring | Count of `pending` older than the retry horizon, and count of `failed`. |
| Rollback | Ship the table empty. Workers keep today's path until a flag switches one job. Dropping the unused table is the rollback. |
| Tests | Duplicate key, crash after a mocked 200, retry does not call the provider again, malformed payload stays `failed`. |
| Business impact | WhatsApp, report email, and Expo push can double-notify after a crash today. Lead and booking rows that only change local state do not need this table. |

## Decision for Phase 1C

**Documented and deferred.** Management approval is required before a migration. Concurrency locks are not durable idempotency.
