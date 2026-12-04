# Phase 3B completion plan

Status: **PHASE 3B ASSIGNMENT EPISODE BLOCKER RESOLVED — EXACT MIGRATION APPROVAL REQUIRED**

Do not start the work in this file until management approves the SQL in `15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md`. This batch does not implement it.

## Shipped code that stays until that approval

- Enforcement covers only `qualified`.
- A nonblank `exceptionReason` returns `EXCEPTION_NOT_SUPPORTED` and is not stored.
- Review is future follow-up and eligible visit only.
- `updateFollowUp` locks the lead. Assignment, visit, create, and NA-pool release do not share that protocol.
- `autoAssignLead` advances `assignment_rule_state` before `createLead`, outside the insert.
- `createLead` does not write `lead_assignments`.
- `callingDataService.reassignLead` changes `assigned_to` without an episode.

## After the SQL is approved

1. Add migration `0073_lead_follow_up_exceptions` exactly as in document 15. That is the nullable `leads.assignment_episode_id` column, with no backfill, and the exception table. Touch nothing else.
2. Extend the decision helper to `qualified` and `negotiation`.
3. Replace `EXCEPTION_NOT_SUPPORTED` with an insert that uses the post-lock clock, whole hours 1 to 168, default 48, and the authenticated user as `created_by`.
4. On create, keep duplicate rejection as 409. Move the round-robin cursor update into that same transaction, after the duplicate check, with the existing index formula. Roll back the cursor, the lead, the episode, and the exception together. Portal create uses the same helper.
5. When `createLead` sets a non-null owner, set `assignment_episode_id` in that same insert. Do not add a `lead_assignments` row. Calling-data reassign allocates a new UUID and keeps its current activity and audit writes, without a new history row.
6. Close the open exception when the operational UUID changes, when the lead is released, when a future follow-up or eligible visit is saved, when status leaves the covered set, and on soft delete. NA-pool release uses actor `system` and sets the UUID null.
7. Leave `assignWithHistory: false` as it is for history and activities. Still allocate a new operational UUID on that assignment.
8. Teach visit create, update, cancel, and the public cancel to lock the lead before the visit.
9. Extend the review SQL in document 15. Counts stay in the database.
10. Return `currentException` and `GET /api/leads/:id/follow-up-exceptions` under `canViewLead`.
11. Run scenarios A through S on `127.0.0.1:5434` / `propninja_phase3a_test` only.

## Stays out

A new role, an expiry scheduler, customer messages, changes to round-robin order, duplicate merge, first-contact SLA, talk-time, incentives, sales attribution, manual visit confirmation, auth, rate limits, and scheduler ownership. Phase 3C is not part of this plan. No production deploy.

Existing covered leads are not backfilled and are not blocked outside the approved enforcement operations.

Migrate before the API that inserts. Before any exception row exists, rollback is `DROP TABLE lead_follow_up_exceptions`. After a row exists, fix forward.
