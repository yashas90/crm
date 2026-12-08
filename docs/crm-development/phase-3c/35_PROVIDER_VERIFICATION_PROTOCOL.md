# Provider verification protocol

Superseded as the primary calling path by personal SIM calling. See `41_PERSONAL_SIM_CALLING_ARCHITECTURE.md` and `51_PERSONAL_SIM_CALLING_READINESS_REPORT.md`. This protocol remains the historical Exotel evaluation. Do not create a trial for the primary workflow.

Phase 3C.1V preparation. The hybrid direction stays accepted for evaluation. Migration 0074 is not approved. Provider integration is not approved. D-3C-01 through D-3C-08 stay approved. D-3C-09, D-3C-10, and D-3C-11 stay pending.

The harness is not created by this document. Proposed future files, and only those files:

```text
tools/exotel-capability-harness/README.md
tools/exotel-capability-harness/src/run-scenario.ts
tools/exotel-capability-harness/src/budget.ts
tools/exotel-capability-harness/src/sanitize.ts
tools/exotel-capability-harness/evidence/.gitkeep
```

`evidence/` is gitignored. It stores sanitized JSON plus a local raw file when a scenario requires the bytes. Phone numbers in committed text keep the last four digits only. Credentials come from environment variables. The process refuses a thirteenth `Calls/connect`. It uses synthetic session UUIDs in `CustomField` and no CRM lead. It does not open the CRM database. Unknown results do not retry.

Scenarios and the capability matrix are in `39_PROVIDER_VERIFICATION_TEST_MATRIX.md`. Receipt rules are in `37_TRUSTED_RECEIPT_TIMESTAMP_CORRECTION.md`. Correlation rules are in `38_PROVIDER_DISPATCH_CORRELATION_AND_RECOVERY.md`. The authorization checklist is `40_PHASE_3C_1V_EXECUTION_APPROVAL_CHECKLIST.md`.

## Schema fields that stay provisional

| Field or rule | Depends on |
|---------------|------------|
| `provider_call_sid` uniqueness per account | Sandbox showing `Call.Sid` is stable and unique. Documented, not yet observed |
| `customer_leg_id` | A leg id on the authenticated read. The v1 sample has leg `Id` values and does not prove they are durable customer-leg identifiers |
| `event_fingerprint` | Observed callback body shape. Voice signature is undocumented, so the fingerprint dedupes bytes and does not authenticate them |
| `contact_receipt_at` | Local clock of the first qualifying authenticated read. Does not depend on callback backdating |
| `received_at` | Local insert time of an untrusted callback |
| `normalized_outcome` | Observed `Leg2Status` values. `rejected` is not a documented outcome and has no column value |
| `dispatch_state = unknown` | Required because idempotency and searchable session metadata are not documented |
| Automatic Sid attachment | Not allowed unless V09 shows `CustomField` on an authenticated read |
| Provider account scope | Account SID from the authorized trial only |

## Lock findings

No current API file references `escalation_schedules`, because that table does not exist. No current ownership writer can lock it. `createLead` locks the round-robin rule before the lead row exists. `logCall` does not take escalation locks. The proposed order remains: schedule share or exclusive first, rule only on the create path that already locks it, then the lead, then escalation, session, and notification. A future writer that locks the lead and then the schedule would deadlock with that order. None exists today. Provider HTTP stays outside the transaction. A disablement that commits before the share lock prevents the timer and the notification. Snapshots stay frozen. Notification insert stays in the escalation transaction. These statements are design constraints, not an executed lock test.

## Railway

Not required for V01 through V18. Do not create a Railway database, Redis, or service for this protocol. A later staging environment, if separately approved, needs its own Postgres, its own Redis, no production URLs, no production telephony secrets, synthetic fixtures, Meta and WhatsApp disabled, and the scheduler left off. That environment is larger than this verification needs.
