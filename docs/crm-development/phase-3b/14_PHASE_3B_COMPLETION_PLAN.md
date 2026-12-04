# Phase 3B completion plan

Status: **PHASE 3B EXACT SCHEMA APPROVAL REQUIRED**

Do not start this work until management approves the exact table in `12_EXACT_SCHEMA_APPROVAL_PROPOSAL.md` and the lifecycle in `13_EXCEPTION_LIFECYCLE_AND_CONCURRENCY_DESIGN.md`. This batch does not implement it.

## What the shipped code still does

- Covered status is only `lead_status = qualified`. `negotiation` is not enforced.
- A nonblank `exceptionReason` returns `EXCEPTION_NOT_SUPPORTED` and is not stored.
- Review is `missingNextAction` for qualified leads with no future follow-up and no eligible visit.
- `updateFollowUp` locks the lead row. Assignment and site-visit writes do not share that protocol.

## Approved batch, after the schema is accepted

1. Add migration `0073_lead_follow_up_exceptions` exactly as proposed. No other table changes.
2. Extend the next-action decision so `qualified` and `negotiation` are both covered at entry into either status and at follow-up completion.
3. Replace `EXCEPTION_NOT_SUPPORTED` with an insert into `lead_follow_up_exceptions` inside the same transaction as the lead change.
4. Accept `exceptionDurationHours` 1 to 168, default 48 elapsed hours.
5. Close an unresolved row before inserting another, using the lock order in document 13.
6. Close the unresolved row when a future follow-up is saved, when an eligible visit is saved, and on every `assigned_to` change listed in document 12, including NA-pool release and calling-data reassignment.
7. Treat an effective exception as a valid next action in the review query. An expired unresolved row does not count. Include `negotiation` in that query.
8. Return `currentException` on the lead payload the caller can already view. History stays behind the existing view permission.
9. Enable the exception reason and duration on the web follow-up panel. Mobile shows the same requirement text it shows today until a mobile form batch is separately approved.
10. Run the two-connection tests in document 13 on `127.0.0.1:5434` / `propninja_phase3a_test` only.

## Stays out of that batch

- New routes beyond the history read if management has not accepted it. The contract is specified, not built.
- A background expiry job.
- Automatic customer contact, WhatsApp, email, SMS, or push.
- Auto-resolving an exception when status leaves the covered set, or when `deleted_at` is set, until a resolution reason is approved.
- Changes to round-robin, duplicate 409, first-contact SLA, talk-time, incentives, attendance, or pipeline transitions other than the next-action check.
- Phase 3C.
- Production deploy, push, or merge.

## Existing data

No backfill. Covered leads that already lack a next action stay in review until an approved enforcement operation. A later code deploy must not rewrite their status or send a message.

## Order

Migrate first, then deploy the API that writes the table. Web copy that offers a duration ships with that API. Rollback before any row exists is `DROP TABLE lead_follow_up_exceptions`. After rows exist, fix forward.
