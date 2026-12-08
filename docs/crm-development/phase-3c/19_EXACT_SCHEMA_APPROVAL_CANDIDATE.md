# Exact schema approval candidate

Superseded for the hybrid architecture by `30_REVISED_EXACT_SCHEMA_APPROVAL_CANDIDATE.md`. The SQL below is historical. Its check that forces `verified_at` null was correct for `call_records` and is the wrong constraint once a separate authenticated provider read can insert evidence. That file is still not approved.

Not migration 0074. Do not add this file under `packages/db/migrations`. Do not edit `packages/db/src/schema/index.ts`.

Journal today ends at idx 73, tag `0073_lead_follow_up_exceptions`. The next hand-written tag would be `0074_assignment_escalation`. This candidate is one migration. A second migration is not required for the timer tables. Contact verification cannot be turned on by this SQL. See the check that keeps `verified_at` null.

Existing rows are not updated. `enabled` defaults false. No organization is activated. No episode UUID is backfilled. `CREATE TABLE` locks only the new names.

## SQL

```sql
CREATE TABLE escalation_schedules (
  org_id uuid PRIMARY KEY REFERENCES organizations(id),
  timezone text NOT NULL,
  working_days smallint[] NOT NULL,
  opens_at time NOT NULL,
  closes_at time NOT NULL,
  version integer NOT NULL DEFAULT 1,
  enabled boolean NOT NULL DEFAULT false,
  activated_at timestamptz,
  disabled_at timestamptz,
  updated_by uuid,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT escalation_schedules_timezone_check CHECK (
    (char_length(timezone) BETWEEN 1 AND 64) IS TRUE
  ),
  CONSTRAINT escalation_schedules_days_check CHECK (
    (
      cardinality(working_days) >= 1
      AND working_days <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]
    ) IS TRUE
  ),
  CONSTRAINT escalation_schedules_hours_check CHECK (
    (opens_at < closes_at) IS TRUE
  ),
  CONSTRAINT escalation_schedules_activation_check CHECK (
    (
      (enabled = false AND activated_at IS NULL)
      OR (enabled = true AND activated_at IS NOT NULL)
    ) IS TRUE
  )
);

CREATE TABLE lead_assignment_escalations (
  assignment_episode_id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
  assignee_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  schedule_version integer NOT NULL,
  schedule_snapshot jsonb NOT NULL,
  contact_attempt_session_id uuid,
  contact_receipt_at timestamptz,
  contact_processed_at timestamptz,
  contact_classification text,
  escalated_at timestamptz,
  escalation_manager_id uuid,
  missing_manager boolean NOT NULL DEFAULT false,
  missing_manager_at timestamptz,
  notification_id uuid REFERENCES notifications(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolution_reason text,
  created_at timestamptz NOT NULL,
  CONSTRAINT lead_assignment_escalations_due_check CHECK (
    (due_at >= started_at) IS TRUE
  ),
  CONSTRAINT lead_assignment_escalations_contact_check CHECK (
    (
      (
        contact_receipt_at IS NULL
        AND contact_processed_at IS NULL
        AND contact_classification IS NULL
        AND contact_attempt_session_id IS NULL
      )
      OR (
        contact_receipt_at IS NOT NULL
        AND contact_processed_at IS NOT NULL
        AND contact_receipt_at >= started_at
        AND contact_processed_at >= contact_receipt_at
        AND contact_classification IN ('timely', 'timely_processed_late', 'late')
        AND contact_attempt_session_id IS NOT NULL
      )
    ) IS TRUE
  ),
  CONSTRAINT lead_assignment_escalations_escalation_check CHECK (
    (
      (escalated_at IS NULL AND notification_id IS NULL AND missing_manager = false AND missing_manager_at IS NULL)
      OR (
        escalated_at IS NOT NULL
        AND escalated_at >= started_at
        AND (
          (missing_manager = false AND escalation_manager_id IS NOT NULL AND notification_id IS NOT NULL)
          OR (missing_manager = true AND escalation_manager_id IS NULL AND notification_id IS NULL AND missing_manager_at IS NOT NULL)
        )
      )
    ) IS TRUE
  ),
  CONSTRAINT lead_assignment_escalations_resolution_check CHECK (
    (
      (resolved_at IS NULL AND resolution_reason IS NULL)
      OR (
        resolved_at IS NOT NULL
        AND resolved_at >= started_at
        AND resolution_reason IN (
          'contact_attempt',
          'reassigned',
          'unassigned',
          'archived'
        )
      )
    ) IS TRUE
  )
);

CREATE UNIQUE INDEX lead_assignment_escalations_notification_uidx
  ON lead_assignment_escalations (notification_id)
  WHERE notification_id IS NOT NULL;

CREATE INDEX lead_assignment_escalations_lead_started_idx
  ON lead_assignment_escalations (lead_id, started_at DESC);

CREATE INDEX lead_assignment_escalations_due_idx
  ON lead_assignment_escalations (due_at, assignment_episode_id)
  WHERE resolved_at IS NULL
    AND escalated_at IS NULL
    AND missing_manager = false;

CREATE INDEX lead_assignment_escalations_missing_manager_idx
  ON lead_assignment_escalations (missing_manager_at, assignment_episode_id)
  WHERE missing_manager = true
    AND resolved_at IS NULL
    AND escalated_at IS NULL;

CREATE TABLE call_attempt_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
  assignee_id uuid NOT NULL,
  assignment_episode_id uuid NOT NULL REFERENCES lead_assignment_escalations(assignment_episode_id),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  evidence_received_at timestamptz,
  verified_at timestamptz,
  consumed_at timestamptz,
  CONSTRAINT call_attempt_sessions_window_check CHECK (
    (expires_at > issued_at) IS TRUE
  ),
  CONSTRAINT call_attempt_sessions_unverified_check CHECK (
    (
      evidence_received_at IS NULL
      AND verified_at IS NULL
      AND consumed_at IS NULL
    ) IS TRUE
  )
);

CREATE INDEX call_attempt_sessions_episode_idx
  ON call_attempt_sessions (assignment_episode_id, issued_at DESC);

ALTER TABLE lead_assignment_escalations
  ADD CONSTRAINT lead_assignment_escalations_session_fk
  FOREIGN KEY (contact_attempt_session_id)
  REFERENCES call_attempt_sessions(id);
```

The unverified check is intentional. No current writer may set `verified_at`. A later migration may drop that check only after a server-side attestor exists. Approving this SQL does not approve treating `call_records` as verified evidence.

`assignee_id` and `escalation_manager_id` have no foreign key, matching `lead_follow_up_exceptions.assigned_to_at_creation`, so user delete is not blocked and history is kept. `lead_id` is `ON DELETE RESTRICT`. Leads are soft-deleted. `notification_id` uses `ON DELETE SET NULL` so a notification purge cannot delete the escalation row. The escalation check requires `notification_id` when a manager escalation is open, so a purge that nulls it would fail that check until the row is also resolved. Do not purge those notifications.

Cross-organization equality of `org_id` with the lead is application logic under the lead lock. A foreign key does not prove it.

Initial schedule, run only when an administrator saves configuration, not in the migration:

`timezone = 'Asia/Kolkata'`, `working_days = '{0,2,3,4,5,6}'` (Sunday and Tuesday–Saturday; Monday is 1 and is absent), `opens_at = '10:00'`, `closes_at = '19:00'`, `enabled = false`, `activated_at` null, `version = 1`.

## Drizzle sketch

```ts
export const escalationSchedules = pgTable(
  "escalation_schedules",
  {
    orgId: uuid("org_id").primaryKey().references(() => organizations.id),
    timezone: text("timezone").notNull(),
    workingDays: smallint("working_days").array().notNull(),
    opensAt: time("opens_at").notNull(),
    closesAt: time("closes_at").notNull(),
    version: integer("version").notNull().default(1),
    enabled: boolean("enabled").notNull().default(false),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    updatedBy: uuid("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      "escalation_schedules_timezone_check",
      sql`(char_length(${table.timezone}) between 1 and 64) is true`,
    ),
    check(
      "escalation_schedules_days_check",
      sql`(cardinality(${table.workingDays}) >= 1 and ${table.workingDays} <@ array[0,1,2,3,4,5,6]::smallint[]) is true`,
    ),
    check(
      "escalation_schedules_hours_check",
      sql`(${table.opensAt} < ${table.closesAt}) is true`,
    ),
    check(
      "escalation_schedules_activation_check",
      sql`((${table.enabled} = false and ${table.activatedAt} is null) or (${table.enabled} = true and ${table.activatedAt} is not null)) is true`,
    ),
  ],
);
```

The escalation and session tables follow the SQL column for column. Write them by hand. Do not run `drizzle-kit generate`. The journal entry and snapshot would be added in the same future change as the SQL file. This document does not add them.

## Rollback

Before any episode row or notification exists: drop the three tables in reverse dependency order. After operational rows exist: fix forward. Do not delete `notifications` or escalation rows to roll back.
