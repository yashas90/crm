# Exact schema approval proposal

Status: **PHASE 3B EXACT SCHEMA APPROVAL REQUIRED**

This document proposes the table. It does not approve the migration, and this batch did not change the Drizzle schema, generate a migration, or execute SQL.

The policies in `04_SCHEMA_AND_POLICY_DECISIONS.md` are approved. The column list in the earlier draft of that file is replaced by this proposal.

## Why these columns differ from a user snapshot

`lead_assignments` is the assignment episode. Each call that records history inserts a new uuid, including a later assignment back to the same `to_agent_id`. `leads.assigned_to` is only the current user. Comparing that user with `assigned_to_at_creation` would treat A → B → A as the original episode and would revive a resolved exception. The exception therefore stores `assignment_id`, the `lead_assignments.id` that was current when the row was created. `assigned_to_at_creation` remains as the recommended snapshot for display and manager review. It is not the invalidation key.

`org_id` matches `leads`, `lead_activities`, and the other tenant tables. Reads stay scoped by `SINGLE_TENANT_ORG_ID`.

Unassigned leads cannot reference an episode: `lead_assignments.to_agent_id` is not null. Creating an exception on an unassigned lead is rejected until an assignment episode exists. That is a consequence of the existing assignment table, not a new permission model.

## Column specification

| Column | PostgreSQL | Drizzle | Null | Default | Foreign key | ON DELETE | Purpose |
|--------|------------|---------|------|---------|-------------|-----------|---------|
| `id` | `uuid` | `uuid("id").primaryKey().defaultRandom()` | not null | `gen_random_uuid()` | primary key | — | Row identity |
| `org_id` | `uuid` | `uuid("org_id").notNull().references(() => organizations.id)` | not null | none | `organizations.id` | no action | Tenant scope, same as `leads.org_id` |
| `lead_id` | `uuid` | `uuid("lead_id").notNull().references(() => leads.id)` | not null | none | `leads.id` | no action | The lead. No action matches `lead_activities`, so a hard lead delete stays blocked and history is not dropped |
| `assignment_id` | `uuid` | `uuid("assignment_id").notNull().references(() => leadAssignments.id)` | not null | none | `lead_assignments.id` | restrict | Episode that was current at creation. Restrict stops that episode from being removed while an exception cites it |
| `created_by` | `uuid` | `uuid("created_by").notNull().references(() => users.id)` | not null | none | `users.id` | restrict | Executive who recorded the reason. Maps to the recommended `created_by` |
| `assigned_to_at_creation` | `uuid` | `uuid("assigned_to_at_creation").notNull().references(() => users.id)` | not null | none | `users.id` | restrict | Owner snapshot for review. Not used to decide validity |
| `reason` | `text` | `text("reason").notNull()` | not null | none | — | — | Mandatory reason. Written reasons elsewhere in the API are limited to 1000 characters (`approvals`, transaction closures) |
| `created_at` | `timestamptz` | `timestamp("created_at", { withTimezone: true }).notNull().defaultNow()` | not null | `now()` | — | — | Start of the elapsed window |
| `expires_at` | `timestamptz` | `timestamp("expires_at", { withTimezone: true }).notNull()` | not null | none | — | — | Exclusive end. The application sets this from one clock. There is no column default, so a row cannot omit the window |
| `resolved_at` | `timestamptz` | `timestamp("resolved_at", { withTimezone: true })` | null | null | — | — | When the row stopped being effective. Null means unresolved, including an expired row that has not been closed yet |
| `resolved_by` | `uuid` | `uuid("resolved_by").references(() => users.id, { onDelete: "set null" })` | null | null | `users.id` | set null | Actor who closed the row. Null only when `resolution_reason` is `expired` |
| `resolution_reason` | `text` | `text("resolution_reason")` | null | null | — | — | Why the row closed. Null only while unresolved |

No other existing column stores this record.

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
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    assignedToAtCreation: uuid("assigned_to_at_creation")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolutionReason: text("resolution_reason"),
  },
  (table) => [
    check(
      "lead_follow_up_exceptions_reason_check",
      sql`char_length(btrim(${table.reason})) between 1 and 1000`,
    ),
    check(
      "lead_follow_up_exceptions_expiry_check",
      sql`${table.expiresAt} > ${table.createdAt} and ${table.expiresAt} <= ${table.createdAt} + interval '168 hours'`,
    ),
    check(
      "lead_follow_up_exceptions_resolution_reason_check",
      sql`${table.resolutionReason} is null or ${table.resolutionReason} in ('reassigned', 'follow_up_scheduled', 'site_visit_scheduled', 'expired')`,
    ),
    check(
      "lead_follow_up_exceptions_resolution_check",
      sql`(
        ${table.resolvedAt} is null
        and ${table.resolvedBy} is null
        and ${table.resolutionReason} is null
      ) or (
        ${table.resolvedAt} is not null
        and ${table.resolutionReason} is not null
        and (
          ${table.resolutionReason} = 'expired'
          or ${table.resolvedBy} is not null
        )
      )`,
    ),
    index("lead_follow_up_exceptions_org_id_idx").on(table.orgId),
    index("lead_follow_up_exceptions_lead_created_idx").on(table.leadId, table.createdAt.desc()),
    index("lead_follow_up_exceptions_assignment_id_idx").on(table.assignmentId),
    uniqueIndex("lead_follow_up_exceptions_one_unresolved_uidx")
      .on(table.leadId)
      .where(sql`${table.resolvedAt} is null`),
  ],
);
```

## PostgreSQL

Proposed file name, not created: `packages/db/migrations/0073_lead_follow_up_exceptions.sql`.

The journal's latest entry is idx 72, tag `0072_calling_data_request_cap`. The next sequence is 0073. Do not append the journal in this batch.

```sql
CREATE TABLE "lead_follow_up_exceptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL,
  "lead_id" uuid NOT NULL,
  "assignment_id" uuid NOT NULL,
  "created_by" uuid NOT NULL,
  "assigned_to_at_creation" uuid NOT NULL,
  "reason" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "resolved_at" timestamp with time zone,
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
  CONSTRAINT "lead_follow_up_exceptions_created_by_users_id_fk"
    FOREIGN KEY ("created_by") REFERENCES "public"."users"("id")
    ON DELETE restrict ON UPDATE no action,
  CONSTRAINT "lead_follow_up_exceptions_assigned_to_at_creation_users_id_fk"
    FOREIGN KEY ("assigned_to_at_creation") REFERENCES "public"."users"("id")
    ON DELETE restrict ON UPDATE no action,
  CONSTRAINT "lead_follow_up_exceptions_resolved_by_users_id_fk"
    FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "lead_follow_up_exceptions_reason_check"
    CHECK (char_length(btrim("reason")) BETWEEN 1 AND 1000),
  CONSTRAINT "lead_follow_up_exceptions_expiry_check"
    CHECK (
      "expires_at" > "created_at"
      AND "expires_at" <= "created_at" + interval '168 hours'
    ),
  CONSTRAINT "lead_follow_up_exceptions_resolution_reason_check"
    CHECK (
      "resolution_reason" IS NULL
      OR "resolution_reason" IN (
        'reassigned',
        'follow_up_scheduled',
        'site_visit_scheduled',
        'expired'
      )
    ),
  CONSTRAINT "lead_follow_up_exceptions_resolution_check"
    CHECK (
      (
        "resolved_at" IS NULL
        AND "resolved_by" IS NULL
        AND "resolution_reason" IS NULL
      )
      OR (
        "resolved_at" IS NOT NULL
        AND "resolution_reason" IS NOT NULL
        AND (
          "resolution_reason" = 'expired'
          OR "resolved_by" IS NOT NULL
        )
      )
    )
);

CREATE INDEX "lead_follow_up_exceptions_org_id_idx"
  ON "lead_follow_up_exceptions" USING btree ("org_id");

CREATE INDEX "lead_follow_up_exceptions_lead_created_idx"
  ON "lead_follow_up_exceptions" USING btree ("lead_id", "created_at" DESC);

CREATE INDEX "lead_follow_up_exceptions_assignment_id_idx"
  ON "lead_follow_up_exceptions" USING btree ("assignment_id");

CREATE UNIQUE INDEX "lead_follow_up_exceptions_one_unresolved_uidx"
  ON "lead_follow_up_exceptions" USING btree ("lead_id")
  WHERE "resolved_at" IS NULL;
```

The partial unique index predicate is `resolved_at IS NULL`. It does not call `now()` or any other time function. An expired row stays unresolved, and therefore still occupies the one-open slot, until a transaction sets `resolved_at`.

## How an expired row is closed before a replacement

In one transaction:

1. `SELECT id FROM leads WHERE id = $lead FOR UPDATE`.
2. `SELECT id FROM lead_follow_up_exceptions WHERE lead_id = $lead AND resolved_at IS NULL FOR UPDATE`.
3. If that row exists and `expires_at <=` the transaction timestamp, set `resolved_at` to that timestamp, `resolution_reason` to `expired`, and `resolved_by` to the acting user when one exists.
4. Insert the new row.

Step 3 makes the old row fall out of the partial index before the insert. If step 3 is skipped, the unique index rejects the second unresolved row. The application maps that unique violation to `EXCEPTION_ALREADY_ACTIVE` and rolls back. It does not extend `expires_at`.

## How reassignment invalidates immediately

A change of `leads.assigned_to`, including to null and including a new `lead_assignments` row whose `to_agent_id` equals the previous owner, closes the unresolved exception in the same transaction with `resolution_reason = 'reassigned'`. `resolved_at` is never cleared later. Returning the lead to the original executive does not make the old row effective again.

Paths that change `assigned_to` today and must join that transaction when this table exists:

- `leadService.assignLead`
- `leadService.updateLead` when `assignedTo` changes
- bulk assign and bulk-import reassign
- NA-pool release, which sets `assigned_to` null and does not insert `lead_assignments` because `to_agent_id` is not null
- `callingDataService.reassignLead`, which today updates `assigned_to` and writes `lead_activities` plus `audit_logs` without a `lead_assignments` row

Those last two still invalidate because `assigned_to` changed. A same-person episode is visible only when a new `lead_assignments.id` is inserted. `assignLead` already inserts that row even when the destination user is unchanged. Paths that claim a reassignment without changing `assigned_to` and without inserting a new episode do not invalidate, and they must be taught to insert the episode before exceptions are enabled.

## Migration impact

Expected diff: one new table, four indexes, four checks, six foreign keys. No existing table changes. No backfill. Existing leads stay review-only.

Deploy the migration before any API build that inserts into the table. Until that API is deployed, the empty table has no readers.

Rollback before any exception rows exist: `DROP TABLE lead_follow_up_exceptions`. After rows exist, roll forward by deploying the matching API. Dropping the table then would delete history, so that is not the recovery path once executives have used it.

`lead_id` uses `ON DELETE no action`, matching `lead_activities`. Soft delete (`leads.deleted_at`) keeps the lead and the history. A hard delete of the lead remains blocked, which is the current activity-table behavior. Closing a row because the lead was archived or left a covered status is not an approved resolution reason, so those values are not in the check. See the remaining decisions in `13_EXCEPTION_LIFECYCLE_AND_CONCURRENCY_DESIGN.md`.

## API shape to approve with the schema

Not implemented in this batch. The current API still returns `EXCEPTION_NOT_SUPPORTED` and does not write a row.

Additive fields on the existing qualification and follow-up completion bodies:

- `exceptionReason`: string, trimmed length 1 to 1000. Omitted means no exception was requested.
- `exceptionDurationHours`: integer 1 to 168. Omitted means 48. Ignored unless a reason is present.

A request that also contains a valid future follow-up or an eligible visit does not insert an exception. The concrete next action wins, which matches the rule that scheduling one resolves an exception.

Error codes, in the existing `{ ok: false, error: { code, message } }` body:

| Code | When |
|------|------|
| `NEXT_ACTION_REQUIRED` | Covered status, and no future follow-up, eligible visit, or effective exception |
| `EXCEPTION_REASON_REQUIRED` | Reason present but blank after trim |
| `EXCEPTION_DURATION_INVALID` | Duration is outside 1 to 168 whole hours |
| `EXCEPTION_ALREADY_ACTIVE` | An unresolved, unexpired row already exists. The new request is rejected rather than extended |
| `DUPLICATE_FOLLOW_UP` | Unchanged duplicate completion |

`EXCEPTION_NOT_SUPPORTED` remains only until the approved migration and the persistence code ship together. Older clients that omit the new fields still cannot skip the server check.

Effective exception on a lead the caller can already view:

```json
{
  "currentException": {
    "id": "uuid",
    "reason": "Customer travelling",
    "createdAt": "2026-12-04T10:00:00.000Z",
    "expiresAt": "2026-12-06T10:00:00.000Z",
    "assignmentId": "uuid"
  }
}
```

`currentException` is null when the row is resolved or when `expires_at` is not strictly after server time. History, when a later route is approved, is `GET /api/leads/:id/follow-up-exceptions` under the existing `canViewLead` rule, ordered by `created_at` descending. Manager review uses the existing organization-wide list scope. No new role and no manager approval are added.

The missing-next-action review, once enforcement is extended, includes `qualified` and `negotiation` rows with no future follow-up, no eligible visit, and no exception whose `resolved_at` is null and whose `expires_at` is after server time. An expired but not-yet-closed row does not satisfy the review. This batch does not change that query.
