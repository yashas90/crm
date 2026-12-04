# Schema and policy decisions

No migration was created or executed. The Drizzle schema was not modified.

## Approved on 2026-12-04

Management approved these policies. The exact table and the migration are not approved. Persistence is not implemented. The shipped API still returns `EXCEPTION_NOT_SUPPORTED` for a nonblank reason and still enforces only `qualified`.

- A dedicated `lead_follow_up_exceptions` table is approved in principle.
- An exception is temporary. The default is 48 elapsed hours. The maximum is 168 elapsed hours.
- The reason is mandatory. Manager approval is not required. An authorized manager can review exceptions with the existing organization-wide lead visibility.
- Reassignment invalidates the current exception, including a later return to the same executive.
- Scheduling a valid follow-up resolves it. Scheduling an eligible upcoming site visit resolves it.
- Mandatory next-action enforcement applies to `qualified` and `negotiation`.
- Enforcement runs at qualification, at a transition into either covered status, and at follow-up completion for a covered status.
- An expired exception returns the lead to the review queue when no valid next action remains.
- A later exception is allowed with a new reason. History is kept and is visible to managers.
- No automatic customer contact.
- Existing leads without a next action stay review-only until an approved enforcement operation.
- Every other business rule stays as it is.

The exact columns, checks, indexes, and SQL are in `12_EXACT_SCHEMA_APPROVAL_PROPOSAL.md`. Lifecycle and locks are in `13_EXCEPTION_LIFECYCLE_AND_CONCURRENCY_DESIGN.md`. The implementation sequence is in `14_PHASE_3B_COMPLETION_PLAN.md`.

The earlier draft of this file, with `recorded_by`, `applies_to`, `invalidated_at`, and a nullable `expires_at`, is withdrawn.

## Why the current schema cannot store an exception

A durable exception must identify the lead, the actor, a nonblank reason, the assignment episode, and a lifecycle. The existing fields do not do that:

- `leads.notes` is a free-text customer note.
- `leads.custom_fields` is an unstructured bag and would hide the reason from audit and review.
- `leads.close_reason` and `close_reason_note` belong to a closed outcome.
- `site_visits.next_action` is visit outcome text, not a lead-level exemption.
- `leads.assigned_to` is only the current owner. It cannot distinguish a later assignment back to the same executive. The episode is `lead_assignments.id`.

Using any of those fields would misrepresent existing data. Until the exact schema is approved and migrated, a blank reason returns `EXCEPTION_REASON_REQUIRED` and a nonblank reason returns `EXCEPTION_NOT_SUPPORTED`. The submitted text is not written.

## Still not approved

- The exact `CREATE TABLE` statement and migration `0073_lead_follow_up_exceptions`.
- Writing exception rows.
- Extending the shipped enforcement from `qualified` to `negotiation`.
- A resolution reason for soft delete, archival, or leaving a covered status. Those questions are listed in document 13 and are not given a default closer.
