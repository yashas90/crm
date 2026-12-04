# Schema and policy decisions

No migration was created or executed. The Drizzle schema was not modified.

The executable candidate is `15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md`. It is waiting for approval of the SQL itself.

## Approved policies

- A dedicated `lead_follow_up_exceptions` table is approved in principle.
- Duration is an integer count of elapsed hours. Minimum 1. Default 48. Maximum 168. The server sets both timestamps after it holds the locks. Client timestamps do not decide validity.
- The reason is mandatory. An authorized executive may record it. Manager approval is not required. Managers and administrators keep their current visibility. No new role is added.
- Covered statuses are `qualified` and `negotiation`. Enforcement runs on create into a covered status, on every transition into a covered status, on a move between those two statuses, and on follow-up completion for a covered status.
- A valid next action is a future follow-up, an eligible upcoming visit, or a valid temporary exception.
- Overlapping active exceptions are rejected. An active row is not extended. A later exception needs a new reason after the previous row is closed. History is kept.
- Reassignment invalidates the current exception. A valid future follow-up or an eligible visit resolves it.
- Leaving `qualified` or `negotiation` closes it. Soft delete closes it. A move between those two statuses does not.
- A closed row never becomes effective again. Cancelling a visit or removing a follow-up does not restore one.
- At exactly `expires_at` the exception is invalid. The lead returns to review when no other next action exists. No expiry job, customer message, or automatic reassignment is added.
- Existing covered leads without a next action stay review-only. Their status, owner, and follow-up rows are not rewritten.
- Every other business rule stays as it is.

## Approved correction objectives

- Do not use `ON DELETE SET NULL` on the human actor. Do not use `ON DELETE RESTRICT` on that actor either, because `deleteWithLeadReassignment` hard-deletes users after open leads are moved, and migrations 0063 and 0066 exist so user foreign keys do not block that delete.
- Represent system closes, including NA-pool release, with `resolution_actor = 'system'` and a null user. Do not invent a user.
- Bind the exception to `lead_assignments.id`, not to the owner snapshot.
- Record a missing episode with the existing assignment table only when that write is already what the caller requested. `assignWithHistory: false` does not gain a history row, because history reads would change. A matching `to_agent_id` is not proof of the current episode. That gap blocks migration approval. See document 15.
- Put round-robin cursor updates in the same transaction as a covered create so a rejected create does not advance the cursor. The selection formula stays.

## Why existing columns still cannot store this

`leads.notes`, `custom_fields`, `close_reason`, `close_reason_note`, and `site_visits.next_action` are not this record. `leads.assigned_to` cannot tell A → B → A from the original episode.

Until the candidate SQL is approved and migrated, a blank reason returns `EXCEPTION_REASON_REQUIRED` and a nonblank reason returns `EXCEPTION_NOT_SUPPORTED`. The shipped enforcement still covers only `qualified`.

## Not approved yet

The `CREATE TABLE` in document 15, its Drizzle declaration, its foreign keys, its checks, its indexes, and any execution of that SQL.
