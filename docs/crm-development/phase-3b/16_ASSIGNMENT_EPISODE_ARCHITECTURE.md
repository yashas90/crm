# Assignment episode architecture

Status: architecture approved in principle. The SQL in `15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md` is not approved to run.

Management approved one operational column so a history-less A → B → A is a new episode. `assignWithHistory: false` stays as it is. No extra `lead_assignments` rows are required. No historical assignment dates are invented. Phase 3C timers are not part of this column.

## Column

`leads.assignment_episode_id uuid`

Nullable. No default. No foreign key. No check that couples it to `assigned_to`. The migration statement is:

```sql
ALTER TABLE "leads" ADD COLUMN "assignment_episode_id" uuid;
```

There is no `UPDATE`. Existing rows stay null. In PostgreSQL 11 and later this does not rewrite the lead table.

Drizzle, not added to the schema file:

```ts
assignmentEpisodeId: uuid("assignment_episode_id"),
```

## Why it is nullable and not backfilled

A non-null column would require a value for unassigned leads or a backfill before the constraint can exist. Unassigned leads have no operational episode, so null is the honest state.

A migration `UPDATE` that stamps `gen_random_uuid()` on every assigned lead would lock those rows and would publish an identity before the API that maintains it is deployed. An old API build can reassign `assigned_to` without rotating that UUID. The new API would then trust a stale value.

Lazy initialization avoids that window. The column stays null until the new API runs. The old API never writes it. The new API, under `SELECT … FROM leads WHERE id = $id FOR UPDATE`, does this before it binds an exception or changes the owner:

- `assigned_to` is null: leave the episode null.
- `assigned_to` is not null and the episode is null: set a new UUID. That UUID means the operational assignment as of this transaction. It is not the original assignment date, and it does not insert `lead_assignments`.
- This transaction is a new assignment: set another new UUID, then close any open exception.
- This transaction releases the lead: set the episode null, then close any open exception.
- This transaction is a note, follow-up, status change, or a PATCH that does not change the owner: leave the UUID in place. If it was null and the lead is assigned, the bullet above initializes it once. That initialization is not a new assignment and does not close an exception, because there cannot be an open exception yet without an episode.

Two sessions that both see null take the lead lock in turn. The second reads the UUID the first committed. Lead volume is not measured in this batch. The cost is one UUID write per lead on its first maintaining transaction, not one migration update of every lead.

## What allocates a new UUID

`assignLead` is an explicit assignment. `POST /api/leads/:id/assign` and bulk assign call it even when the destination user equals the current owner. That allocates a new UUID whether or not `assignWithHistory` is true.

`updateLead` allocates a new UUID only when `payload.assignedTo` is present and different from the locked `assigned_to` (`leadService.ts`, the `assignmentChanged` check). The same value, or an omitted `assignedTo`, keeps the UUID.

`planReshuffle` in `apps/api/src/lib/reshuffleLeads.ts` skips the current owner. A reshuffle that runs is a change of user. A skipped row is not an assignment.

`callingDataService.reassignLead` is an explicit reassignment. It allocates a new UUID even when the agent id is unchanged. It keeps today’s activity and audit writes and does not start inserting `lead_assignments`.

`releaseLeadToNaPool` and any update that sets `assigned_to` null clear the UUID.

`createLead` sets a new UUID in the insert when `assigned_to` is not null, and leaves it null when the lead is unassigned. It does not add a `lead_assignments` row.

## What does not allocate a new UUID

Notes, follow-up scheduling, follow-up completion, status changes, and any other update that does not change ownership. Completing a follow-up on episode E3 keeps E3, so the exception for E3 stays valid.

## Exception row

`lead_follow_up_exceptions.assignment_episode_id uuid NOT NULL` copies the lead UUID at insert. It has no foreign key. When the lead later moves to E3, the exception row still stores E1. The lead update does not cascade into history.

A current exception matches only when all of these are true: same lead, same organization, `assignment_episode_id` equals the locked lead, `assigned_to_at_creation` equals `leads.assigned_to`, `resolved_at` is null, `expires_at` is strictly after the post-lock clock, and the status is `qualified` or `negotiation`.

History-less A → B → A therefore cannot revive an E1 exception. A new exception can be stored for E3. `getAssignmentHistory`, `assignedFrom`, `assignedBy`, `originalOwner`, and the list filter `assignWithHistory=true` still read only `lead_assignments`. That table is unchanged by the flag-false path.

## Ownership transactions

Every path below locks the lead first, then the unresolved exception, then decides the UUID, closes the exception when the episode changes or the lead is released, updates `assigned_to`, and writes history only where that path already writes it.

- `leadService.assignLead`, `updateLead`, `createLead`, `bulkAssignLeads`, `bulkReshuffleLeads`, `mergeImportRow`, `releaseLeadToNaPool`, `softDeleteLead`
- `callingDataService.reassignLead`
- `userService.deleteWithLeadReassignment`, which calls `bulkAssignLeads` with history
- `routes/assignmentRules.ts` `autoAssignLead`, only for the cursor, inside the create transaction
- `portalWebhookService.ts` and `whatsappBlasterService.ts`, through the create helper
- `jobs/naPoolJob.ts`, through `releaseLeadToNaPool`

A direct `assigned_to` write that appears later has to use this same transaction. The column does not maintain itself.

## Round-robin

The selection formula stays `(lastAssignedIndex + 1) % assignees`. Eligibility stays. The cursor update moves inside the create transaction, after the duplicate-phone check. A duplicate still returns 409 and does not merge. A failed covered create rolls back the lead, the episode UUID, the exception, and the cursor together. That rollback does not exist in the current split between `autoAssignLead` and `createLead`. It is part of the implementation that follows migration approval.

## Phase 3C

The UUID is the identity of one assignment stint. A later phase can attach first-contact tracking, the 30-minute manager escalation, a timer reset, and escalation deduplication to `(lead_id, assignment_episode_id)`. A new UUID starts a new stint. Returning to a previous executive does not reuse the old stint. This phase does not add timers, escalation tables, jobs, or notifications.

## Approval boundary

The architecture of this column is approved in principle. `0073_lead_follow_up_exceptions.sql` is not approved until management accepts the SQL in document 15, including this `ALTER TABLE` and the exception table that stores the copied UUID.
