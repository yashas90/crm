# Hybrid architecture readiness

Historical classification: PHASE 3C HYBRID ARCHITECTURE FINALIZED — PROVIDER CAPABILITY VERIFICATION REQUIRED.

Current preparation status: **PHASE 3C.1V VERIFICATION PROTOCOL READY — CONTROLLED PROVIDER TEST AUTHORIZATION REQUIRED**. See `35_PROVIDER_VERIFICATION_PROTOCOL.md`. The schema is still not approved. Receipt backdating and automatic Sid attachment are withdrawn.

D-3C-01 through D-3C-07 stay as approved in `17_APPROVED_MANAGEMENT_DECISIONS.md`. D-3C-08, the hybrid channel, is recorded there as well. The schema in `30_REVISED_EXACT_SCHEMA_APPROVAL_CANDIDATE.md` is provisional. It is not approved and it is not migration 0074.

## Why verification is still required

Exotel's own pages document a two-leg connect call, `Leg2Status` as the customer leg, leg status `null` as not attempted, and an authenticated read by `Call.Sid`. They do not document a voice callback signature, an idempotency key, a customer-rejection status, or `CustomField` on the v1 call-detail sample. Overall `completed` and overall `no-answer` are not customer-leg proof. Until an authorized sandbox confirms the reads listed in `26_EXOTEL_CAPABILITY_AND_PROVENANCE_REVIEW.md`, the SQL must not be submitted for approval.

## Working time

Unchanged. Tuesday 09:00 is due Tuesday 10:30. Tuesday 18:45 is due Wednesday 10:15. Sunday 18:50 is due Tuesday 10:20. Sunday 19:00 and Monday 12:00 are due Tuesday 10:30. No historical timers. No automatic activation. The client countdown is a label.

## Roadmap

| Batch | Starts when | Scope |
|-------|-------------|-------|
| 3C.1H | This commit | Documentation only |
| 3C.1V | Separate authorization | Sandbox only. No production account. Confirms leg-2 values, signature absence, lost-response search, and `CustomField` |
| 3C.2A | Schema approval after 3C.1V | The SQL in `30`, still hand-written, still default disabled |
| 3C.2B | 3C.2A | Working-time function and admin schedule writes |
| 3C.2C | 3C.2B | Timer insert on `episodeReplaced` only |
| 3C.2D | 3C.2C and a passed sandbox | Sessions, adapter, inbox, evidence. No change to `call_records` |
| 3C.3A | 3C.2D | Job and one internal notification. No push |
| 3C.3B | 3C.3A | Web and mobile labels |
| 3C.4 | 3C.3B | The matrices in `21` and `32`, plus signed-in checks |
| 3D | 3C.4 | Integrated lead QA |

None of these batches are started. Each needs its own approval. Rollback before operational rows is dropping the new tables. After that, fix forward without deleting history.

## Decisions still open

These are not the seven closed policies.

The comparison `contact_receipt_at < due_at` is timely, and equality is late, is a proposal. It is not confirmed.

D-3C-03 creates a missing-manager review. It does not say that a manager assigned later receives an automatic notification. The design does not send one. Automatic delivery needs its own approval.

Whether a verified call also becomes one `call_records` row, and whether that row affects talk-time, TCF, or incentives, is not approved. The stores stay separate.

Voicemail and customer rejection stay ineligible because the docs do not give an unambiguous eligible status.

## Production blockers

Native mobile runtime, responsive browser verification, Linux standalone build, full monorepo regression, the 100,000-lead benchmark, production-like load, the refresh rate-limit policy, live duplicate-form verification, and the 0073 ownership-writer cutover remain. Add: no Exotel production credentials, no published voice IP allowlist in the docs, and no sandbox result. The contact-evidence gap is a development blocker, not a production deferral.

No product source, schema file, or migration was changed.
