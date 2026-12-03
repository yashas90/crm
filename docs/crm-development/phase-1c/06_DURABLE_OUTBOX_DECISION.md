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

## Decision for Phase 1C

**Documented / deferred.** Concurrency locks ≠ durable idempotency.
