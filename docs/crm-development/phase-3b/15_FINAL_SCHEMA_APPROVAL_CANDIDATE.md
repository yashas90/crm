# Final schema approval candidate

Status: **PHASE 3B MIGRATION PREFLIGHT BLOCKED — ASSIGNMENT EPISODE FRESHNESS**

The check constraints below are corrected. Exact migration approval stays blocked because a history-less A → B → A cannot be told apart from the original episode. See “Assignment episode freshness.”

This is the only SQL proposed for approval. It is not a migration file, it is not in the journal, and it was not executed.

Business policies below are approved. The technical corrections are the approved objectives applied to this candidate. The `CREATE TABLE` statement, the Drizzle declaration, the foreign keys, the checks, and the indexes are waiting for explicit approval before any schema change.

## Approved policies

- Duration is an integer number of elapsed hours. Minimum 1. Default 48. Maximum 168.
- The server generates `created_at` and `expires_at` after it holds the locks. A client timestamp does not decide validity.
- An authorized executive may record an exception. Managers and administrators keep their current permissions. No approval step and no new role.
- History is visible to users who can already view the lead. Ownership and organization scope stay as they are.
- Covered statuses are `qualified` and `negotiation`. No new status is added.
- Enforcement runs on create into a covered status, on transition into a covered status, on transition between the two, and on follow-up completion while the locked status is covered.
- A valid next action is a future follow-up, an eligible upcoming visit, or a valid temporary exception, read from the existing lead, visit, and exception rows.
- Reason is mandatory. A second unresolved exception is rejected. An active row is not extended or replaced in place.
- A later exception is allowed only after the previous row is closed, and it needs its own reason. History is kept.
- Reassignment, a valid future follow-up, and an eligible visit close the current exception.
- Leaving `qualified` or `negotiation` closes it with `status_changed`. Soft delete closes it with `lead_archived`.
- A move between `qualified` and `negotiation` does not close a still-valid exception.
- Returning to a covered status requires a valid next action. A closed row is never reopened.
- Cancelling a visit or clearing a follow-up does not restore a resolved exception.
- At exactly `expires_at` the exception is invalid and does not satisfy enforcement. The lead returns to review if nothing else is valid.
- No expiry scheduler, no customer message, and no automatic reassignment are added.
- Existing covered leads without a next action stay review-only. Their status, owner, and follow-up rows are not rewritten.

## Technical corrections in this candidate

1. `resolved_by` is not a foreign key with `ON DELETE SET NULL`. That pair contradicted itself: user hard-delete would null the actor, and the old check required a non-null actor for every non-expiry close. See the actor section.
2. `resolution_actor` is added. It is the only new column. It separates a human close from a system close so a null user id cannot be read as a human action.
3. `created_at` has no default. The insert supplies the post-lock evaluation time. A `now()` default would store transaction-start time and would be wrong after a lock wait.
4. The duration check is elapsed whole hours from 1 through 168, not “any time up to 168 hours.”
5. The reason check rejects POSIX whitespace, not only the space character that bare `btrim` removes.
6. Approved closers `status_changed` and `lead_archived` are in the reason check.
7. `org_id` is not indexed. The review query starts from `leads`, and the tenant has one organization. An expiry index is not added: the partial unique index already finds the single unresolved row.

## Why there is no user foreign key

`userService.deleteWithLeadReassignment` in `apps/api/src/services/userService.ts` reassigns open leads, deactivates the user, then `DELETE`s the user row. Migrations `0063_user_hard_delete.sql` and `0066_user_delete_fks.sql` rewrite restrictive user foreign keys to `ON DELETE SET NULL` (and drop `NOT NULL`) or `ON DELETE CASCADE`, so that delete can finish. A new `ON DELETE RESTRICT` on `created_by`, `assigned_to_at_creation`, or `resolved_by` would make that delete return `USER_DELETE_BLOCKED` for every person who had ever recorded or closed an exception, after their leads were already reassigned.

`ON DELETE SET NULL` would let the delete succeed and would erase the only copy of the human id. The row would then look like a system close.

The candidate therefore stores the user ids and does not declare user foreign keys:

- On insert, the transaction checks that a human id exists in `users` and is the authenticated actor, or, for `assigned_to_at_creation`, equals the locked lead’s `assigned_to`.
- On user delete, exception rows are left unchanged. The uuid remains the attribution.
- A system close stores `resolution_actor = 'system'` and `resolved_by` null. It does not invent a user.

`assignment_id`, `lead_id`, and `org_id` stay real foreign keys. Those parents are not removed by the user-delete workflow.

`0066` also rewrites `lead_assignments.to_agent_id` and `assigned_by`, which were `NOT NULL` and `ON DELETE RESTRICT` in `0025_lead_assignments.sql`. This candidate does not alter `lead_assignments`. An episode is usable only when its `to_agent_id` is not null and equals the locked `leads.assigned_to`. A null `to_agent_id` is not a current episode.

## Actor rules

| Close | `resolution_actor` | `resolved_by` |
|-------|--------------------|---------------|
| Person records a follow-up, visit, reassignment, status change, archive, or replacement | `user` | That person’s `users.id` |
| `naPoolJob` releases a lead, or any other existing job or integration mutates ownership or status with no `AuthUser` | `system` | null |
| Row still open | null | null |

Expiry is closed inside the request that needs the slot or rechecks enforcement. That request has a person, so the actor is `user` even when the reason is `expired`. There is no sweeper.

A check constraint makes the combinations exclusive. A human reason with a null `resolved_by` cannot be stored. A system row cannot carry a user id.

## Columns

| Column | PostgreSQL | Null | Default | Foreign key | ON DELETE | ON UPDATE | Server-generated | Purpose |
|--------|------------|------|---------|-------------|-----------|-----------|------------------|---------|
| `id` | `uuid` | not null | `gen_random_uuid()` | primary key | — | — | yes | Row id |
| `org_id` | `uuid` | not null | none | `organizations.id` | no action | no action | yes, copied from the locked lead | Tenant scope |
| `lead_id` | `uuid` | not null | none | `leads.id` | no action | no action | yes, from the route id | Lead |
| `assignment_id` | `uuid` | not null | none | `lead_assignments.id` | restrict | no action | yes, the episode selected in the transaction | Episode identity |
| `created_by` | `uuid` | not null | none | none | — | — | yes, authenticated user | Who recorded the reason |
| `assigned_to_at_creation` | `uuid` | not null | none | none | — | — | yes, locked `leads.assigned_to` | Owner snapshot. Not the validity key |
| `reason` | `text` | not null | none | none | — | — | no, trimmed client text | Mandatory reason |
| `created_at` | `timestamptz` | not null | none | none | — | — | yes, post-lock evaluation time | Window start |
| `expires_at` | `timestamptz` | not null | none | none | — | — | yes, evaluation time plus the hour count | Exclusive end |
| `resolved_at` | `timestamptz` | null | null | none | — | — | yes, same evaluation time when closed | When it stopped being effective |
| `resolution_actor` | `text` | null | null | none | — | — | yes | `user` or `system` |
| `resolved_by` | `uuid` | null | null | none | — | — | yes when the actor is a user | Human attribution that user delete must not clear |
| `resolution_reason` | `text` | null | null | none | — | — | yes | Approved closer |

Client bodies may send `exceptionReason` and `exceptionDurationHours` only. `org_id`, `lead_id`, `assignment_id`, `created_by`, `assigned_to_at_creation`, `created_at`, and `expires_at` are never taken from the client.

## Drizzle declaration

Not added to `packages/db/src/schema/index.ts`.

```ts
export const leadFollowUpExceptions = pgTable(
  "lead_follow_up_exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => leadAssignments.id, { onDelete: "restrict" }),
    createdBy: uuid("created_by").notNull(),
    assignedToAtCreation: uuid("assigned_to_at_creation").notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolutionActor: text("resolution_actor"),
    resolvedBy: uuid("resolved_by"),
    resolutionReason: text("resolution_reason"),
  },
  (table) => [
    check(
      "lead_follow_up_exceptions_reason_check",
      sql`(
        char_length(${table.reason}) between 1 and 1000
        and ${table.reason} = btrim(${table.reason}, chr(32) || chr(9) || chr(10) || chr(13) || chr(12) || chr(11))
        and ${table.reason} ~ '[^[:space:]]'
      ) is true`,
    ),
    check(
      "lead_follow_up_exceptions_duration_check",
      sql`(
        extract(epoch from (${table.expiresAt} - ${table.createdAt})) >= 3600
        and extract(epoch from (${table.expiresAt} - ${table.createdAt})) <= 604800
        and mod(extract(epoch from (${table.expiresAt} - ${table.createdAt})), 3600) = 0
      ) is true`,
    ),
    check(
      "lead_follow_up_exceptions_resolution_check",
      sql`(
        (
          ${table.resolvedAt} is null
          and ${table.resolutionActor} is null
          and ${table.resolvedBy} is null
          and ${table.resolutionReason} is null
        )
        or (
          ${table.resolvedAt} is not null
          and ${table.resolutionActor} is not null
          and ${table.resolutionReason} is not null
          and ${table.createdAt} is not null
          and ${table.expiresAt} is not null
          and ${table.resolvedAt} >= ${table.createdAt}
          and ${table.resolutionActor} in ('user', 'system')
          and ${table.resolutionReason} in (
            'reassigned',
            'follow_up_scheduled',
            'site_visit_scheduled',
            'expired',
            'status_changed',
            'lead_archived'
          )
          and (
            (${table.resolutionActor} = 'user' and ${table.resolvedBy} is not null)
            or (${table.resolutionActor} = 'system' and ${table.resolvedBy} is null)
          )
          and (
            ${table.resolutionReason} is distinct from 'expired'
            or ${table.resolvedAt} >= ${table.expiresAt}
          )
        )
      ) is true`,
    ),
    index("lead_follow_up_exceptions_lead_created_idx").on(
      table.leadId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("lead_follow_up_exceptions_assignment_id_idx").on(table.assignmentId),
    uniqueIndex("lead_follow_up_exceptions_one_unresolved_uidx")
      .on(table.leadId)
      .where(sql`${table.resolvedAt} is null`),
  ],
);
```

`created_by`, `assigned_to_at_creation`, and `resolved_by` have no `.references()`. The trim set is `chr(32)`, `chr(9)`, `chr(10)`, `chr(13)`, `chr(12)`, and `chr(11)`. Those calls are SQL literals. The Drizzle fragment does not bind a string parameter, so `drizzle-kit` will not emit `$1` inside the `CHECK`.

## PostgreSQL

Proposed file, not created: `packages/db/migrations/0073_lead_follow_up_exceptions.sql`.

Journal head is idx 72, tag `0072_calling_data_request_cap`. The next entry would be idx 73, version 7, breakpoints true, tag `0073_lead_follow_up_exceptions`. Do not append the journal in this batch. `drizzle-kit` would also write `packages/db/migrations/meta/0073_snapshot.json`. That snapshot is not created here.

```sql
CREATE TABLE "lead_follow_up_exceptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL,
  "lead_id" uuid NOT NULL,
  "assignment_id" uuid NOT NULL,
  "created_by" uuid NOT NULL,
  "assigned_to_at_creation" uuid NOT NULL,
  "reason" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "resolved_at" timestamp with time zone,
  "resolution_actor" text,
  "resolved_by" uuid,
  "resolution_reason" text,
  CONSTRAINT "lead_follow_up_exceptions_org_id_organizations_id_fk"
    FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id")
    ON DELETE no action ON UPDATE no action,
  CONSTRAINT "lead_follow_up_exceptions_lead_id_leads_id_fk"
    FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id")
    ON DELETE no action ON UPDATE no action,
  CONSTRAINT "lead_follow_up_exceptions_assignment_id_lead_assignments_id_fk"
    FOREIGN KEY ("assignment_id") REFERENCES "public"."lead_assignments"("id")
    ON DELETE restrict ON UPDATE no action,
  CONSTRAINT "lead_follow_up_exceptions_reason_check"
    CHECK (
      (
        char_length("reason") BETWEEN 1 AND 1000
        AND "reason" = btrim(
          "reason",
          chr(32) || chr(9) || chr(10) || chr(13) || chr(12) || chr(11)
        )
        AND "reason" ~ '[^[:space:]]'
      ) IS TRUE
    ),
  CONSTRAINT "lead_follow_up_exceptions_duration_check"
    CHECK (
      (
        extract(epoch FROM ("expires_at" - "created_at")) >= 3600
        AND extract(epoch FROM ("expires_at" - "created_at")) <= 604800
        AND mod(extract(epoch FROM ("expires_at" - "created_at")), 3600) = 0
      ) IS TRUE
    ),
  CONSTRAINT "lead_follow_up_exceptions_resolution_check"
    CHECK (
      (
        (
          "resolved_at" IS NULL
          AND "resolution_actor" IS NULL
          AND "resolved_by" IS NULL
          AND "resolution_reason" IS NULL
        )
        OR (
          "resolved_at" IS NOT NULL
          AND "resolution_actor" IS NOT NULL
          AND "resolution_reason" IS NOT NULL
          AND "created_at" IS NOT NULL
          AND "expires_at" IS NOT NULL
          AND "resolved_at" >= "created_at"
          AND "resolution_actor" IN ('user', 'system')
          AND "resolution_reason" IN (
            'reassigned',
            'follow_up_scheduled',
            'site_visit_scheduled',
            'expired',
            'status_changed',
            'lead_archived'
          )
          AND (
            ("resolution_actor" = 'user' AND "resolved_by" IS NOT NULL)
            OR ("resolution_actor" = 'system' AND "resolved_by" IS NULL)
          )
          AND (
            "resolution_reason" IS DISTINCT FROM 'expired'
            OR "resolved_at" >= "expires_at"
          )
        )
      ) IS TRUE
    )
);

CREATE INDEX "lead_follow_up_exceptions_lead_created_idx"
  ON "lead_follow_up_exceptions" USING btree ("lead_id", "created_at" DESC, "id" DESC);

CREATE INDEX "lead_follow_up_exceptions_assignment_id_idx"
  ON "lead_follow_up_exceptions" USING btree ("assignment_id");

CREATE UNIQUE INDEX "lead_follow_up_exceptions_one_unresolved_uidx"
  ON "lead_follow_up_exceptions" USING btree ("lead_id")
  WHERE "resolved_at" IS NULL;
```

No `CREATE TYPE` and no enum. Reasons stay constrained text, which is the existing style of `users_role_check` and `leads` status checks.

### Check null semantics

A PostgreSQL `CHECK` succeeds when the expression is unknown. `NULL IN (...)`, `NULL = 'user'`, and `NULL <> 'expired'` are unknown, not false. A resolved timestamp with a null reason or a null actor made the old `OR` unknown, and the check accepted the row.

Each check is now `(...) IS TRUE`. Unknown becomes not true, so the row is rejected. The closed branch also requires `resolved_at`, `resolution_actor`, and `resolution_reason` to be not null before the comparisons. `IS DISTINCT FROM` is never unknown: a null reason is distinct from `'expired'`, and the separate `IS NOT NULL` test still rejects that row. A human actor requires `resolved_by`. A system actor requires `resolved_by` to be null. An `expired` row requires `resolved_at >= expires_at`. An unresolved row requires all four resolution fields to be null.

`created_at` and `expires_at` are `NOT NULL`, so the duration expression is not unknown for a stored row. It is still wrapped in `IS TRUE`.

### Reason whitespace

`btrim(text)` without a second argument removes only U+0020. The second argument is a set of characters, built with `chr` so the migration text does not depend on JavaScript or PostgreSQL escape letters:

| Code | Character |
|------|-----------|
| `chr(32)` | space |
| `chr(9)` | tab |
| `chr(10)` | newline |
| `chr(13)` | carriage return |
| `chr(12)` | form feed |
| `chr(11)` | vertical tab |

The letter `v` is `chr(118)` and is not in that set. A reason that ends in `v` is stored unchanged. The Drizzle `check()` fragment contains only column references and these `chr` calls. A bound string would become `$1` in generated DDL, and a `CHECK` cannot use that placeholder. `drizzle-kit generate` is not run in this batch. The equivalence is the identical predicate in the declaration and the `CREATE TABLE` statement.

The API still trims with JavaScript `trim` before insert. That also removes Unicode whitespace such as U+00A0, which this `chr` set does not list. A raw insert of only U+00A0 can pass the check. The application is the write path.

Implementation tests against PostgreSQL, not run in this batch:

| Insert | Result |
|--------|--------|
| `''` | reason check rejects |
| space only | reason check rejects |
| `chr(9)` only | reason check rejects |
| `chr(10)` only | reason check rejects |
| `chr(11)` only | reason check rejects |
| leading or trailing space, tab, newline, or vertical tab | reason check rejects |
| `'Approved v'` and `'v'` | reason check accepts |
| 1000 non-space characters | reason check accepts |
| 1001 characters | reason check rejects |
| `resolved_at` set, `resolution_actor` null | resolution check rejects |
| `resolved_at` set, `resolution_reason` null | resolution check rejects |
| actor `user`, `resolved_by` null | resolution check rejects |
| actor `system`, `resolved_by` set | resolution check rejects |
| actor `'other'` | resolution check rejects |
| reason `'nope'` | resolution check rejects |
| `resolved_at` before `created_at` | resolution check rejects |
| reason `expired` and `resolved_at` before `expires_at` | resolution check rejects |
| `resolved_at` null and any resolution field set | resolution check rejects |

### Whole hours

`timestamptz` subtraction is elapsed time. 3600 seconds is one hour and 604800 seconds is 168 hours. `mod(..., 3600) = 0` rejects 90 minutes. The API accepts only integers 1 through 168 and stores `expires_at = evaluation_time + duration hours` from that same timestamp. The database check is the backstop.

## Indexes

| Index | Purpose |
|-------|---------|
| `lead_follow_up_exceptions_one_unresolved_uidx` | One unresolved row per lead. Predicate is `resolved_at IS NULL`. No time function. An expired unresolved row still holds the slot |
| `lead_follow_up_exceptions_lead_created_idx` | History for one lead, `created_at DESC, id DESC` |
| `lead_follow_up_exceptions_assignment_id_idx` | Rows that cite one episode |

The unique index is also the lookup for the current row. A second index on `expires_at` would not change that plan. `org_id` is omitted for the same reason: it does not serve history, episode, or the one-open invariant.

## What the database enforces, and what the transaction enforces

Database:

- The three foreign keys.
- Reason shape, whole-hour window, and resolution combinations.
- At most one unresolved row per lead.

Not available without new unique keys on existing tables, which this migration does not add:

- `leads` has no unique `(id, org_id)`, so `org_id` cannot be tied to `lead_id` by a foreign key.
- `lead_assignments` has no unique `(id, lead_id)`, so `assignment_id` cannot be tied to `lead_id` by a foreign key.
- `lead_assignments` has no `org_id`.

The transaction enforces those matches after the lead lock:

1. Copy `org_id` from the locked lead. Ignore any client organization.
2. Do not treat the latest `lead_assignments` row as current merely because `to_agent_id` equals `leads.assigned_to`. That match is stale after a history-less A → B → A. See the freshness section.
3. Set `assigned_to_at_creation` from the locked `leads.assigned_to` only when an episode was inserted in this transaction for that owner.
4. Set `created_by` from the authenticated user. `canEditLead` must already allow the operation. The client does not send the creator.
5. Reject the insert with `EXCEPTION_ASSIGNMENT_EPISODE_INVALID` when no episode was inserted in this transaction, when the lead is unassigned, or when the new row’s `to_agent_id` is not the locked owner.
6. History and `currentException` use the same `canViewLead` scope as the lead. Another lead’s exception id is not returned.

## Assignment episodes

`assignment_id` distinguishes A → B from a later B → A, and distinguishes a same-user reassignment that inserts a new `lead_assignments.id`. Comparing `assigned_to_at_creation` with the current owner does not.

Unassigned is not an episode. `recordLeadAssignment` requires `toAgentId`. Setting `assigned_to` null closes any open exception and does not insert a row.

Every ownership change closes the open exception in the same transaction, including a change to null and including a new episode whose destination user is unchanged. `resolved_at` is never cleared.

| Path | File | Episode today | Required behavior |
|------|------|---------------|-------------------|
| `assignLead` with history, including the same user | `leadService.ts` `assignLead` | Inserts a row in the lead transaction | Keep that insert. Close the open exception in that transaction. Lock the lead first |
| `assignLead` with `assignWithHistory: false` | same | Updates `assigned_to` only. Skips `lead_assignments` and the assignment activity | Owner change still commits. Open exception still closes as `reassigned`. No history row is added. A later exception cannot use the old episode |
| `updateLead` when `assignedTo` becomes a user | `leadService.ts` `updateLead` | Inserts a row | Same transaction as the owner change and the exception close |
| `updateLead` clearing `assignedTo` | same | No row, because there is no destination user | Close the exception. Do not block the clear |
| Bulk assign and reshuffle | `bulkAssignLeads`, `bulkReshuffleLeads` | Call `assignLead` per lead | Lock lead ids in sorted order inside each lead’s transaction. Do not hold two leads without that order |
| Import reassign | `mergeImportRow` | Calls `recordLeadAssignment` on the pool connection, not always on the update transaction | Move the history insert into the same transaction as the owner change. Do not change who was selected |
| `createLead` | `leadService.ts` `createLead` | Sets `assigned_to` and writes no episode | When `assigned_to` is not null, insert the episode in the same transaction as the lead. Selection is unchanged |
| `autoAssignLead` | `routes/assignmentRules.ts` | Advances `assignment_rule_state` before `createLead`, outside that insert | See creation strategy. Formula stays `(last + 1) % assignees` |
| Portal webhook | `portalWebhookService.ts` | Same advance-then-create order | Use the same transactional helper |
| WhatsApp conversion | `whatsappBlasterService.ts` | `createLead` at status `new` | No exception. The shared create helper still writes an episode when an owner is set |
| NA-pool release | `leadService.releaseLeadToNaPool`, called from `jobs/naPoolJob.ts` | Sets `assigned_to` null. No episode is possible | Close as `reassigned` / `system`. Do not block the release. Do not add a scheduler |
| Calling-data reassign | `callingDataService.reassignLead` | Updates `assigned_to`, activity, and audit. No episode | Insert `recordLeadAssignment` in the same transaction. `assigned_by` is the admin already passed in. The chosen agent does not change |
| User delete | `userService.deleteWithLeadReassignment` | Reassigns through `bulkAssignLeads` with history, then deletes the user | Those assignment transactions close exceptions. Exception user ids have no foreign key, so the delete is not blocked by this table |

Round-robin order, assignee eligibility, assignment permissions, first-contact SLA, and sales attribution stay as they are. No Phase 3C timer is added.

`assignWithHistory: false` keeps its current meaning. It does not gain a `lead_assignments` row.

## Assignment episode freshness

A latest-row match is not freshness. Executive A receives the lead and episode A1 is stored. A → B with `assignWithHistory: false` changes `assigned_to` and writes no row. B → A with the same flag changes `assigned_to` back and writes no row. The only history row is still A1, and its `to_agent_id` equals the current owner. A1 is not the current episode. Binding an exception to it reuses a stale episode.

Recording a `lead_assignments` row on that path was considered and is not proposed. `getAssignmentHistory` returns every row for the lead. The list filters `assignedFrom`, `assignedBy`, `originalOwner`, and `assignWithHistory=true` also read those rows. A row written when the caller passed false would show up in those reads. That changes historical consumers. The flag continues to skip both the history row and the assignment activity in `leadService.assignLead`.

What does not change if a row were added, and why that is not enough to add it: notifications already run from `POST /:id/assign` without reading the flag. Round-robin, first-contact SLA, and sales attribution do not read `lead_assignments`. The history readers do. No past rows are invented and no old `assigned_at` is backfilled.

No other existing record can prove freshness. The history-false path writes `leads.assigned_to` and `leads.updated_at`. `updated_at` also moves on notes, follow-ups, and status edits. The assignment activity is skipped by the same flag. There is no column that changes only when the owner changes. A new column or table is not in scope, and `lead_assignments` is not altered.

Until a history-recording assignment inserts a new episode in the same locked transaction as the exception, exception creation is rejected with `EXCEPTION_ASSIGNMENT_EPISODE_INVALID`. Reassignment itself is not rejected. This also rejects a legitimate follow-up exception on a lead whose only episode is older than this transaction, because that row cannot be distinguished from stale A1. That is the blocker. The approved lifecycle needs a current episode at qualification and follow-up completion, and the existing tables cannot prove one after a history-less round trip.

The review predicate that joined the latest assignment row and compared `to_agent_id` to `assigned_to` is withdrawn for the same reason. An exception does not satisfy `missingNextAction` through that join.

## Authoritative time

`now()` is transaction-start time. A session can start, wait on the lead lock, and acquire it after `expires_at`. Validity, follow-up comparison, visit start, exception creation, expiry, resolution, and the review decision inside that operation all use one `evaluation_at` taken after every lock in the protocol:

```sql
SELECT clock_timestamp();
```

Tests pass an injected `evaluationAt` instead of calling the clock. Production does not read `now()` or `transaction_timestamp()` for these decisions. `created_at` and `expires_at` are both set from `evaluationAt`. The column has no default, so an insert that forgets the timestamp fails instead of storing the stale transaction start.

An exception is effective only when `resolved_at` is null, `expires_at` is strictly after `evaluationAt`, the episode is current, the organization matches, and the lead status is covered. Equality with `expires_at` is expired.

## Lock order

1. Lead rows, `SELECT id FROM leads WHERE id = $id FOR UPDATE`, sorted by id when there are several.
2. The unresolved exception for each of those leads, `FOR UPDATE`.
3. A `site_visits` row, `FOR UPDATE`, only when that statement updates or cancels an existing visit.

Then read `clock_timestamp()` and mutate. Inserts of an exception, an assignment episode, a visit, or an activity come after the locks, in the same transaction.

Do not lock a visit, an assignment row, or an exception before the lead. A lead lock does not block a visit write. These writers must take the lead lock first:

- `leadService.createLead`, `updateLead`, `updateFollowUp`, `assignLead`, `bulkAssignLeads`, `bulkReshuffleLeads`, import merge, `releaseLeadToNaPool`, `softDeleteLead`
- `callingDataService.reassignLead`
- `siteVisitService.create`, `update`, `cancel`
- `siteVisitPublicService.cancel`, which calls `siteVisitService.cancel`
- `jobs/naPoolJob.ts`

`updateFollowUp` already locks the lead and then checks the latest follow-up activity before it increments `follow_up_count`. The exception lock is added after the lead lock and before the activity insert. Round-robin state, when this create needs it, is locked before the new lead row exists. Visit and follow-up transactions do not lock `assignment_rule_state`. Create does not lock an existing lead before the rule row. That keeps the two orders from deadlocking.

The partial unique index is the backstop if a writer skips the exception lock. The unique violation rolls the transaction back as `EXCEPTION_ALREADY_ACTIVE`.

## New covered lead

Today `POST /api/leads` can reject a bad qualification before `autoAssignLead`. It then advances the round-robin cursor, and only after that calls `createLead`, which checks the duplicate phone and inserts the lead with no assignment episode and no shared transaction. A failure after the cursor update does not roll the cursor back. Portal create uses the same split.

The implementation correction, without a new assignment rule:

1. Validate the body, including reason and duration, before any cursor update.
2. Open one transaction.
3. Re-check the duplicate phone inside it. A duplicate still returns the existing 409 and does not merge. The cursor is not updated.
4. If the caller is an agent, the owner is that agent. If an admin or manager sent `assignedTo`, use that user after the existing active-user check. Neither path changes round-robin.
5. If a rule must choose the owner, `SELECT` the `assignment_rule_state` row `FOR UPDATE` and apply the existing `(lastAssignedIndex + 1) % length` update in this transaction.
6. Insert the lead, then the `lead_assignments` row when the owner is not null, then the exception when the request asked for one and no follow-up or visit already satisfies the rule.
7. On any failure, roll back the lead, the episode, the exception, and the cursor update.

`withAllocatedLeadCode` retries the whole transaction on `leads_org_lead_code_uidx`. A code collision therefore does not leave the cursor advanced. The selection formula is unchanged. This rollback holds only after that helper is used. The current split code does not provide it.

## API contract

Not implemented. `EXCEPTION_NOT_SUPPORTED` stays until this migration and the writer ship together. Older clients that omit the new fields still fail the server check on a covered status.

Request additions on the existing qualification and completion bodies:

- `exceptionReason`: string. The server trims it. Empty after trim is `EXCEPTION_REASON_REQUIRED`. Longer than 1000 is the same code path as today’s validation error, HTTP 400, existing error body.
- `exceptionDurationHours`: integer 1 through 168. Omitted means 48. Anything else is `EXCEPTION_DURATION_INVALID`, HTTP 422.

A request that also contains a valid future follow-up or an eligible visit does not insert an exception.

| Code | HTTP | When |
|------|------|------|
| `NEXT_ACTION_REQUIRED` | 422 | Covered operation, and no future follow-up, eligible visit, or effective exception |
| `EXCEPTION_REASON_REQUIRED` | 422 | Reason present and blank after trim |
| `EXCEPTION_DURATION_INVALID` | 422 | Not an integer from 1 to 168 |
| `EXCEPTION_ALREADY_ACTIVE` | 422 | Unresolved unexpired row exists. The row is not extended |
| `EXCEPTION_ASSIGNMENT_EPISODE_INVALID` | 422 | Lead is unassigned, this transaction did not insert the episode, or the only matching history row is not proven to be the current episode |
| `DUPLICATE_FOLLOW_UP` | 422 | Unchanged |

Error body stays `{ ok: false, error: { code, message } }`.

`currentException` on the lead payload, only when `canViewLead` passes, and only when the row is effective at the request’s evaluation time:

```json
{
  "id": "uuid",
  "reason": "Customer travelling",
  "createdAt": "2026-12-04T10:00:00.000Z",
  "expiresAt": "2026-12-06T10:00:00.000Z",
  "assignmentId": "uuid",
  "createdBy": "uuid",
  "assignedToAtCreation": "uuid"
}
```

Otherwise `currentException` is null. An expired or closed row is not returned there.

`GET /api/leads/:id/follow-up-exceptions`

- Authorization: existing `canViewLead`. Agents do not receive another executive’s lead. The route id is the only lead.
- Query: `page` default 1, `pageSize` default 25, maximum 500, matching `listLeadsQuerySchema`.
- Order: `created_at DESC, id DESC`.
- Response: `{ ok: true, data: { currentException, items, page, pageSize, total } }`.
- Each history item adds `resolvedAt`, `resolutionActor`, `resolvedBy`, `resolutionReason`, and `effective: false` for every closed or expired row. `effective: true` only for the same row as `currentException`.
- No phone, no other lead id, and no customer message payload.

## Review query

Counts stay in SQL. The browser does not load every lead.

One `evaluation_at` per request, from `clock_timestamp()` on a read, or the post-lock timestamp inside a mutation. `missingNextAction=true` and `needsFollowUpReview` use it. Soft-deleted leads stay excluded by the existing `deleted_at` predicate. Agent scope stays `assigned_to = caller`. Manager and admin stay organization-wide. Status is `qualified` or `negotiation`.

```sql
lead_status in ('qualified', 'negotiation')
and deleted_at is null
and org_id = :tenant
and (:agent::uuid is null or assigned_to = :agent)
and (next_followup_at is null or next_followup_at <= :evaluation_at)
and not exists (
  select 1 from site_visits sv
  where sv.lead_id = leads.id
    and sv.status in ('scheduled', 'reminder_sent')
    and coalesce(
      sv.scheduled_at,
      ((sv.visit_date::text || ' ' || sv.visit_time)::timestamp at time zone 'Asia/Kolkata')
    ) > :evaluation_at
)
```

An unresolved exception is not subtracted here. The previous lateral join treated the latest assignment row as current when `to_agent_id` matched `assigned_to`. That is the stale A1 case, so it is not part of this query. A read does not close a row. Equality with `expires_at` is not a future follow-up and is not an upcoming visit.

## Concurrency tests

Not executed. They run only after this SQL is approved and migrated, on `127.0.0.1:5434` / `propninja_phase3a_test`, with two or three independent connections. Overlap is proved when an observer connection sees the second session in `pg_stat_activity` with `wait_event_type = 'Lock'` before the first session commits. `Promise.all` is not that proof. Each scenario is run in both start orders where both orders can acquire the lock. `lock_timeout` is 3 seconds on the session that is expected to wait. The observer polls for at most 2 seconds. Injected `evaluationAt` is the clock except in scenario I, which uses wall-clock `clock_timestamp()`.

Shared expectations unless a row says otherwise: no customer message, no second activity for one completion, `follow_up_count` increments only for a committed completion, and a thrown validation error rolls the transaction back.

| Id | Fixture | Steps | Result |
|----|---------|-------|--------|
| A | Covered lead, one current episode, no exception | A locks the lead and inserts. B blocks on the same lead lock, observed in `pg_stat_activity`, then proceeds | One unresolved row. The loser gets `EXCEPTION_ALREADY_ACTIVE`. No second activity. Follow-up count unchanged |
| B | Covered lead, completion requested with the same next timestamp | A locks, completes, commits. B was blocked | One follow-up activity, count increased by 1. B gets `DUPLICATE_FOLLOW_UP`. Open exception, if any, is closed once as `follow_up_scheduled` |
| C | Open exception for episode A1 | A holds the lock after insert. B reassigns to the other executive and is observed waiting | After both commit, owner is the destination, a new episode exists, the exception is `reassigned` / `user`. The reverse order closes or refuses the insert the same way. No open exception remains for the old episode |
| D | Open exception | One session schedules a future follow-up, the other inserts an exception. Both orders | Committed state is a future follow-up and no effective exception. One follow-up write. Count unchanged unless the operation was a completion |
| E | Open exception, no visit | Same as D with an eligible visit create | Visit row exists. Exception is `site_visit_scheduled`. It is not effective |
| F | Unresolved row with `expires_at` equal to the injected clock | Both sessions lock and try to close-then-insert. Observer sees the waiter | One row `expired`, one new unresolved row. The loser gets `EXCEPTION_ALREADY_ACTIVE`. Unique index holds |
| G | Covered lead whose visit or follow-up is the next action | One session qualifies or completes, the other cancels the visit or clears the follow-up. Both orders | The cancellation does not reopen a resolved exception. The enforcement transaction either sees the visit and commits, or does not see it and returns `NEXT_ACTION_REQUIRED` with status and count unchanged |
| H | Covered create or qualification that fails the duration check after taking the locks | One transaction | Status, owner, episode, exception, count, and cursor match the pre-transaction values |
| I | Open exception. Session B’s transaction starts before `expires_at`. Session A holds the lead lock until wall time is past `expires_at` | B is observed waiting. A commits. B then reads `clock_timestamp()` | B treats the row as expired. It does not use its transaction-start `now()`. The row is closed before any replacement |
| J | Owner A, episode 1, open exception | Assign to B, then back to A, each in its own committed transaction | Two new episodes. The original exception stays `reassigned`. The return does not clear `resolved_at`. A new exception requires a new reason and the newest episode |
| K | Owner A, open exception | `assignLead` to A again with history | New episode id, `assigned_to` still A. Exception `reassigned`. It is not effective |
| L | Open exception, lead in `not_interested` or `dropped` with an owner | NA-pool release and an exception insert, both orders, release actor `system` | Release commits, `assigned_to` null, no new episode, exception `reassigned` / `system` if it was still open. Insert gets `EXCEPTION_ASSIGNMENT_EPISODE_INVALID`. Release is not rolled back by the failed insert |
| M | Open exception | `reassignLead` and an exception insert, both orders | Reassign commits with a new episode for the chosen agent and closes the exception `reassigned` / `user`. The agent id is the one requested. Insert either waits and then binds to the new episode with a new reason, or loses because the slot was already taken |
| N | Open exception on a lead the NA job will release | Job transaction only | `resolution_actor = system`, `resolved_by` null, reason `reassigned`. No user row is created. Activity count follows the existing release activity, plus no customer send |
| O | Open exception | Soft delete and an exception insert, both orders | Delete commits, `deleted_at` set, exception `lead_archived` / `user`. Insert does not leave an unresolved row. Lead status and owner are otherwise unchanged |
| P | Episode id that belongs to a different lead | Insert using that id inside the locked transaction | `EXCEPTION_ASSIGNMENT_EPISODE_INVALID` before insert. No row. The database cannot see this mismatch without a new unique key, which is out of scope |
| Q | Client sends another `org_id` | Locked lead’s org is the tenant | Stored `org_id` is the lead’s. A mismatched client value is ignored. No row is written for another organization |
| R | Open exception, status `qualified` | One session moves to `contacted` or `won`, the other inserts. Both orders | Status change commits and closes `status_changed`. The insert does not leave an effective exception on an uncovered lead. A later return to `qualified` without a next action is `NEXT_ACTION_REQUIRED`, and the old row stays closed |
| S | New covered lead, reason, duration 48, round-robin rule, and a forced failure after the cursor update inside the transaction | One transaction, plus a read of `last_assigned_index` before and after | No lead, no episode, no exception. Cursor equals the before value. A successful twin of the same request writes one lead, one episode, one exception, and advances the cursor once |
| T | Owner A, only episode A1 | Two committed `assignLead` calls with `assignWithHistory: false`: A to B, then B to A. Then an exception insert | Both assignments commit. `assigned_to` is A. `lead_assignments` still contains only A1. The insert returns `EXCEPTION_ASSIGNMENT_EPISODE_INVALID` and writes no exception. A1 is not stored as `assignment_id`. Follow-up count and activity count for the exception stay 0. This is the blocker demonstration: no existing table can mark A1 stale after those two commits |

## Migration impact

Schema diff: one new table, three foreign keys, three checks, three indexes. No `ALTER` on `leads`, `users`, `lead_assignments`, `site_visits`, or `assignment_rule_state`. No backfill. Existing status, owner, and follow-up values stay. Existing covered leads stay review-only.

Lead delete: soft delete is an application close with `lead_archived` in the same transaction as `deleted_at`. Hard delete stays blocked by `lead_activities` and by this table’s `lead_id` no-action foreign key. `assignment_id` restrict also stops a cascading delete of episodes from removing history while an exception cites them.

User delete: this table adds no user foreign key, so it does not cause `USER_DELETE_BLOCKED`. Attribution uuids remain after the user row is gone. Names are resolved with a left join and may be absent.

Assignment history: no update to old rows. New episodes are written only by later application transactions, not by this migration.

Order: migrate, then deploy the API that inserts. Until that API exists, the empty table has no reader, and `EXCEPTION_NOT_SUPPORTED` remains. Deploying the writer first would fail its inserts.

Rollback before any exception row exists: `DROP TABLE lead_follow_up_exceptions`. After a row exists, fix forward. Dropping the table would delete history.

API compatibility: old clients send neither new field and still cannot skip enforcement once the writer is on. They receive the existing error shape.

## Still not in this batch

Persistence, the migration file, the journal, Phase 3B.2, Phase 3C, push, merge, and deploy. Production release blockers are unchanged.
