# Exact personal SIM schema candidate

Not applied. Not a file under `packages/db/migrations`. Journal idx 73 is `0073_lead_follow_up_exceptions`. The next hand-written tag is `0074_personal_sim_calling`. Do not run `drizzle-kit generate`. The provider-shaped SQL in `30_REVISED_EXACT_SCHEMA_APPROVAL_CANDIDATE.md` is superseded for this path.

`agent_devices` already stores `installation_id` and `device_id`. Evidence stores `agent_device_id` without a foreign key so a user-delete cascade of `agent_devices` does not erase evidence and does not block the delete. Uniqueness is `(agent_device_id, call_log_id)`. That is unique per installation, not worldwide. A reinstall is a new device row. A reused `_ID` on the same installation is rejected. This does not stop a modified client from inventing an `_ID`.

No historical backfill. `enabled` defaults false. `ADD COLUMN ... NULL` on `call_records` does not rewrite existing rows. In current PostgreSQL that metadata change still takes a brief lock on `call_records`.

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
  CONSTRAINT escalation_schedules_timezone_check CHECK ((char_length(timezone) BETWEEN 1 AND 64) IS TRUE),
  CONSTRAINT escalation_schedules_days_check CHECK (
    (cardinality(working_days) >= 1 AND working_days <@ ARRAY[0,1,2,3,4,5,6]::smallint[]) IS TRUE
  ),
  CONSTRAINT escalation_schedules_hours_check CHECK ((opens_at < closes_at) IS TRUE),
  CONSTRAINT escalation_schedules_activation_check CHECK (
    ((enabled = false AND activated_at IS NULL) OR (enabled = true AND activated_at IS NOT NULL)) IS TRUE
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
  device_call_evidence_id uuid,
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
  CONSTRAINT lead_assignment_escalations_due_check CHECK ((due_at >= started_at) IS TRUE),
  CONSTRAINT lead_assignment_escalations_contact_check CHECK (
    (
      (contact_receipt_at IS NULL AND contact_processed_at IS NULL AND contact_classification IS NULL AND device_call_evidence_id IS NULL)
      OR (
        contact_receipt_at IS NOT NULL AND contact_processed_at IS NOT NULL AND device_call_evidence_id IS NOT NULL
        AND contact_receipt_at >= started_at AND contact_processed_at >= contact_receipt_at
        AND contact_classification IN ('timely', 'timely_processed_late', 'late')
      )
    ) IS TRUE
  ),
  CONSTRAINT lead_assignment_escalations_escalation_check CHECK (
    (
      (escalated_at IS NULL AND notification_id IS NULL AND missing_manager = false AND missing_manager_at IS NULL AND escalation_manager_id IS NULL)
      OR (
        escalated_at IS NOT NULL AND escalated_at >= started_at AND (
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
        resolved_at IS NOT NULL AND resolved_at >= started_at
        AND resolution_reason IN ('contact_attempt', 'reassigned', 'unassigned', 'archived')
      )
    ) IS TRUE
  )
);

CREATE UNIQUE INDEX lead_assignment_escalations_notification_uidx
  ON lead_assignment_escalations (notification_id) WHERE notification_id IS NOT NULL;
CREATE UNIQUE INDEX lead_assignment_escalations_evidence_uidx
  ON lead_assignment_escalations (device_call_evidence_id) WHERE device_call_evidence_id IS NOT NULL;
CREATE INDEX lead_assignment_escalations_due_idx
  ON lead_assignment_escalations (due_at, assignment_episode_id)
  WHERE resolved_at IS NULL AND escalated_at IS NULL AND missing_manager = false;
CREATE INDEX lead_assignment_escalations_missing_manager_idx
  ON lead_assignment_escalations (missing_manager_at, assignment_episode_id)
  WHERE missing_manager = true AND resolved_at IS NULL AND notification_id IS NULL;

CREATE TABLE call_attempt_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  assignment_episode_id uuid,
  destination_digits text NOT NULL,
  agent_device_id uuid,
  state text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CONSTRAINT call_attempt_sessions_window_check CHECK ((expires_at > created_at) IS TRUE),
  CONSTRAINT call_attempt_sessions_state_check CHECK (
    (state IN ('authorized', 'superseded', 'expired', 'consumed')) IS TRUE
  )
);

CREATE INDEX call_attempt_sessions_episode_idx
  ON call_attempt_sessions (assignment_episode_id, created_at DESC);

CREATE TABLE device_call_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL UNIQUE REFERENCES call_attempt_sessions(id),
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  agent_device_id uuid NOT NULL,
  call_log_id text NOT NULL,
  device_observed_at timestamptz NOT NULL,
  duration_seconds integer NOT NULL,
  phone_account_id text,
  eligible_for_escalation boolean NOT NULL,
  contact_receipt_at timestamptz NOT NULL,
  call_record_id uuid,
  created_at timestamptz NOT NULL,
  CONSTRAINT device_call_evidence_duration_check CHECK ((duration_seconds >= 0) IS TRUE),
  CONSTRAINT device_call_evidence_eligible_check CHECK (
    ((eligible_for_escalation = false OR duration_seconds > 0) IS TRUE)
  ),
  UNIQUE (agent_device_id, call_log_id)
);

CREATE UNIQUE INDEX device_call_evidence_call_record_uidx
  ON device_call_evidence (call_record_id) WHERE call_record_id IS NOT NULL;

ALTER TABLE call_records
  ADD COLUMN call_attempt_session_id uuid REFERENCES call_attempt_sessions(id);
CREATE UNIQUE INDEX call_records_session_uidx
  ON call_records (call_attempt_session_id) WHERE call_attempt_session_id IS NOT NULL;

ALTER TABLE lead_assignment_escalations
  ADD CONSTRAINT lead_assignment_escalations_evidence_fk
  FOREIGN KEY (device_call_evidence_id) REFERENCES device_call_evidence(id);
```

`eligible_for_escalation` can be true only when duration is greater than 0. A zero-duration row can be stored and must stay false. A positive duration can also stay false when the submission is a known technical failure. The application sets the escalation evidence id only when the boolean is true, in the same transaction. The foreign key does not re-check the boolean. Cross-organization equality is also application logic under the lead lock.

`ON DELETE SET NULL` on `notification_id` would break the escalation check while the row is still an open manager escalation. Do not purge those notifications. Resolve the episode first. Lead delete is `RESTRICT`. Assignee and manager ids have no user foreign key.

Initial schedule values are not inserted here. An administrator later saves Asia/Kolkata, days `{0,2,3,4,5,6}`, 10:00, and 19:00, with `enabled` false. The first writer inserts that disabled row with `INSERT ... ON CONFLICT DO NOTHING` before taking `FOR SHARE`, so two creators cannot both observe a missing row.

## Drizzle sketch

```ts
export const escalationSchedules = pgTable("escalation_schedules", {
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
});

export const leadAssignmentEscalations = pgTable("lead_assignment_escalations", {
  assignmentEpisodeId: uuid("assignment_episode_id").primaryKey(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "restrict" }),
  assigneeId: uuid("assignee_id").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  scheduleVersion: integer("schedule_version").notNull(),
  scheduleSnapshot: jsonb("schedule_snapshot").notNull(),
  deviceCallEvidenceId: uuid("device_call_evidence_id"),
  contactReceiptAt: timestamp("contact_receipt_at", { withTimezone: true }),
  contactProcessedAt: timestamp("contact_processed_at", { withTimezone: true }),
  contactClassification: text("contact_classification"),
  escalatedAt: timestamp("escalated_at", { withTimezone: true }),
  escalationManagerId: uuid("escalation_manager_id"),
  missingManager: boolean("missing_manager").notNull().default(false),
  missingManagerAt: timestamp("missing_manager_at", { withTimezone: true }),
  notificationId: uuid("notification_id").references(() => notifications.id, { onDelete: "set null" }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolutionReason: text("resolution_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const callAttemptSessions = pgTable("call_attempt_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").notNull(),
  assignmentEpisodeId: uuid("assignment_episode_id"),
  destinationDigits: text("destination_digits").notNull(),
  agentDeviceId: uuid("agent_device_id"),
  state: text("state").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const deviceCallEvidence = pgTable("device_call_evidence", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id").notNull().unique().references(() => callAttemptSessions.id),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").notNull(),
  agentDeviceId: uuid("agent_device_id").notNull(),
  callLogId: text("call_log_id").notNull(),
  deviceObservedAt: timestamp("device_observed_at", { withTimezone: true }).notNull(),
  durationSeconds: integer("duration_seconds").notNull(),
  phoneAccountId: text("phone_account_id"),
  eligibleForEscalation: boolean("eligible_for_escalation").notNull(),
  contactReceiptAt: timestamp("contact_receipt_at", { withTimezone: true }).notNull(),
  callRecordId: uuid("call_record_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});
```

Add `callAttemptSessionId` on the existing `callRecords` table as a nullable uuid. Checks and partial indexes stay in the SQL above.
