# Exact personal SIM schema candidate

Not applied. Not a file under `packages/db/migrations`. Journal idx 73 remains `0073_lead_follow_up_exceptions`. The next hand-written tag, after a separate approval, is `0074_personal_sim_calling`. Do not run `drizzle-kit generate`. Document 30 stays historical.

D-3C-13 is the eligibility rule. A positive duration does not set `eligible_for_escalation` by itself. Duration of 0 can be stored and cannot be eligible. `timely_processed_late` is not a stored value: evidence acceptance and episode resolution commit in one transaction, and `contact_receipt_at` is taken after the locks, so a receipt cannot be earlier than a notification that already committed.

`agent_devices.id` is the installation scope. It is not a foreign key. `installation_id` on that table is mutable and is copied onto the evidence row only as text. Uniqueness is `(agent_device_id, call_log_id)`.

No backfill. `enabled` defaults false. The new `call_records` column is nullable and has no default.

## PostgreSQL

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
  CONSTRAINT escalation_schedules_version_check CHECK ((version >= 1) IS TRUE),
  CONSTRAINT escalation_schedules_activation_check CHECK (
    (
      (activated_at IS NULL AND enabled = false AND disabled_at IS NULL)
      OR (
        activated_at IS NOT NULL
        AND (disabled_at IS NULL OR disabled_at >= activated_at)
        AND (enabled = true OR disabled_at IS NOT NULL)
      )
    ) IS TRUE
  )
);

CREATE TABLE call_attempt_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  assignment_episode_id uuid,
  destination_digits text NOT NULL,
  agent_device_id uuid,
  state text NOT NULL,
  closure_reason text,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  evidence_accept_until timestamptz NOT NULL,
  CONSTRAINT call_attempt_sessions_window_check CHECK (
    ((expires_at > created_at) AND (evidence_accept_until > expires_at)) IS TRUE
  ),
  CONSTRAINT call_attempt_sessions_state_check CHECK (
    (state IN ('authorized', 'superseded', 'expired', 'consumed')) IS TRUE
  ),
  CONSTRAINT call_attempt_sessions_closure_check CHECK (
    (
      (state = 'authorized' AND closure_reason IS NULL)
      OR (
        state IN ('superseded', 'expired', 'consumed')
        AND (
          closure_reason IS NULL
          OR closure_reason IN (
            'evidence_recorded', 'zero_duration', 'technical_failure', 'no_evidence',
            'permission_denied', 'read_failed', 'module_unavailable', 'ambiguous',
            'superseded', 'initiation_expired'
          )
        )
      )
    ) IS TRUE
  ),
  UNIQUE (id, org_id, lead_id, actor_id, destination_digits)
);

CREATE INDEX call_attempt_sessions_episode_idx
  ON call_attempt_sessions (assignment_episode_id, created_at DESC);
CREATE INDEX call_attempt_sessions_open_idx
  ON call_attempt_sessions (actor_id, lead_id, created_at DESC)
  WHERE state = 'authorized';

CREATE TABLE device_call_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL UNIQUE,
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  assignment_episode_id uuid,
  agent_device_id uuid NOT NULL,
  installation_id text,
  call_log_id text NOT NULL,
  direction text NOT NULL,
  observed_destination_digits text NOT NULL,
  device_observed_at timestamptz NOT NULL,
  duration_seconds integer NOT NULL,
  phone_account_id text,
  correlation_result text NOT NULL,
  eligible_for_escalation boolean NOT NULL,
  ineligibility_reason text,
  contact_receipt_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT device_call_evidence_session_identity_fk
    FOREIGN KEY (session_id, org_id, lead_id, actor_id, observed_destination_digits)
    REFERENCES call_attempt_sessions (id, org_id, lead_id, actor_id, destination_digits),
  CONSTRAINT device_call_evidence_duration_check CHECK ((duration_seconds >= 0) IS TRUE),
  CONSTRAINT device_call_evidence_direction_check CHECK (
    (direction IN ('outgoing', 'incoming', 'missed', 'rejected', 'unknown')) IS TRUE
  ),
  CONSTRAINT device_call_evidence_correlation_check CHECK ((correlation_result = 'matched') IS TRUE),
  CONSTRAINT device_call_evidence_receipt_check CHECK ((created_at = contact_receipt_at) IS TRUE),
  CONSTRAINT device_call_evidence_eligible_check CHECK (
    (
      (
        eligible_for_escalation = true
        AND duration_seconds > 0
        AND direction = 'outgoing'
        AND ineligibility_reason IS NULL
      )
      OR (
        eligible_for_escalation = false
        AND (
          (ineligibility_reason = 'zero_duration' AND direction = 'outgoing' AND duration_seconds = 0)
          OR (ineligibility_reason = 'technical_failure')
          OR (ineligibility_reason = 'previous_episode' AND direction = 'outgoing')
          OR (ineligibility_reason = 'unauthorized_device' AND direction = 'outgoing')
          OR (ineligibility_reason = 'incoming' AND direction = 'incoming')
          OR (ineligibility_reason = 'missed' AND direction = 'missed')
          OR (ineligibility_reason = 'rejected' AND direction = 'rejected')
          OR (ineligibility_reason = 'unknown_direction' AND direction = 'unknown')
        )
      )
    ) IS TRUE
  ),
  UNIQUE (agent_device_id, call_log_id)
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
  missing_manager_at timestamptz,
  notification_delivered_at timestamptz,
  notification_id uuid REFERENCES notifications(id) ON DELETE SET NULL,
  escalation_manager_id uuid,
  notification_retry_at timestamptz,
  notification_attempt_count integer NOT NULL DEFAULT 0,
  resolved_at timestamptz,
  resolution_reason text,
  created_at timestamptz NOT NULL,
  CONSTRAINT lead_assignment_escalations_due_check CHECK ((due_at >= started_at) IS TRUE),
  CONSTRAINT lead_assignment_escalations_attempts_check CHECK ((notification_attempt_count >= 0) IS TRUE),
  CONSTRAINT lead_assignment_escalations_contact_check CHECK (
    (
      (
        contact_receipt_at IS NULL AND contact_processed_at IS NULL
        AND contact_classification IS NULL AND device_call_evidence_id IS NULL
      )
      OR (
        contact_receipt_at IS NOT NULL AND contact_processed_at IS NOT NULL
        AND device_call_evidence_id IS NOT NULL
        AND contact_receipt_at >= started_at
        AND contact_processed_at >= contact_receipt_at
        AND (
          (contact_classification = 'timely' AND contact_receipt_at < due_at)
          OR (contact_classification = 'late' AND contact_receipt_at >= due_at)
        )
      )
    ) IS TRUE
  ),
  CONSTRAINT lead_assignment_escalations_evaluation_check CHECK (
    (
      (
        escalated_at IS NULL AND missing_manager_at IS NULL
        AND notification_delivered_at IS NULL AND notification_id IS NULL
        AND escalation_manager_id IS NULL AND notification_retry_at IS NULL
        AND notification_attempt_count = 0
      )
      OR (
        escalated_at IS NOT NULL AND missing_manager_at IS NULL
        AND notification_delivered_at IS NOT NULL
        AND notification_delivered_at >= escalated_at
        AND escalation_manager_id IS NOT NULL
        AND notification_retry_at IS NULL
      )
      OR (
        escalated_at IS NOT NULL AND missing_manager_at IS NOT NULL
        AND missing_manager_at >= escalated_at
        AND notification_delivered_at IS NULL AND notification_id IS NULL
        AND escalation_manager_id IS NULL AND notification_retry_at IS NOT NULL
      )
      OR (
        escalated_at IS NOT NULL AND missing_manager_at IS NOT NULL
        AND notification_delivered_at IS NOT NULL
        AND notification_delivered_at >= missing_manager_at
        AND escalation_manager_id IS NOT NULL
        AND notification_retry_at IS NULL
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
  ),
  CONSTRAINT lead_assignment_escalations_evidence_fk
    FOREIGN KEY (device_call_evidence_id) REFERENCES device_call_evidence(id)
);

CREATE UNIQUE INDEX lead_assignment_escalations_notification_uidx
  ON lead_assignment_escalations (notification_id) WHERE notification_id IS NOT NULL;
CREATE UNIQUE INDEX lead_assignment_escalations_evidence_uidx
  ON lead_assignment_escalations (device_call_evidence_id) WHERE device_call_evidence_id IS NOT NULL;
CREATE INDEX lead_assignment_escalations_due_idx
  ON lead_assignment_escalations (due_at, assignment_episode_id)
  WHERE resolved_at IS NULL AND escalated_at IS NULL;
CREATE INDEX lead_assignment_escalations_retry_idx
  ON lead_assignment_escalations (notification_retry_at, assignment_episode_id)
  WHERE resolved_at IS NULL AND notification_delivered_at IS NULL AND missing_manager_at IS NOT NULL;

ALTER TABLE call_records ADD COLUMN call_attempt_session_id uuid;
ALTER TABLE call_records
  ADD CONSTRAINT call_records_session_fk
  FOREIGN KEY (call_attempt_session_id) REFERENCES call_attempt_sessions(id) NOT VALID;
ALTER TABLE call_records VALIDATE CONSTRAINT call_records_session_fk;
CREATE UNIQUE INDEX call_records_session_uidx
  ON call_records (call_attempt_session_id) WHERE call_attempt_session_id IS NOT NULL;

CREATE FUNCTION escalation_schedules_activation_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.activated_at IS NOT NULL AND NEW.activated_at IS DISTINCT FROM OLD.activated_at THEN
    RAISE EXCEPTION 'activated_at is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER escalation_schedules_activation_immutable_trg
  BEFORE UPDATE ON escalation_schedules
  FOR EACH ROW EXECUTE FUNCTION escalation_schedules_activation_immutable();

CREATE FUNCTION device_call_evidence_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.contact_receipt_at IS DISTINCT FROM OLD.contact_receipt_at
    OR NEW.call_log_id IS DISTINCT FROM OLD.call_log_id
    OR NEW.agent_device_id IS DISTINCT FROM OLD.agent_device_id
    OR NEW.duration_seconds IS DISTINCT FROM OLD.duration_seconds
    OR NEW.direction IS DISTINCT FROM OLD.direction
    OR NEW.eligible_for_escalation IS DISTINCT FROM OLD.eligible_for_escalation
    OR NEW.ineligibility_reason IS DISTINCT FROM OLD.ineligibility_reason
  ) THEN
    RAISE EXCEPTION 'evidence acceptance fields are immutable';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM call_attempt_sessions s
    WHERE s.id = NEW.session_id
      AND s.assignment_episode_id IS NOT DISTINCT FROM NEW.assignment_episode_id
      AND (s.agent_device_id IS NULL OR s.agent_device_id = NEW.agent_device_id)
  ) THEN
    RAISE EXCEPTION 'evidence episode or device does not match its session';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER device_call_evidence_guard_trg
  BEFORE INSERT OR UPDATE ON device_call_evidence
  FOR EACH ROW EXECUTE FUNCTION device_call_evidence_guard();

CREATE FUNCTION call_records_session_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.call_attempt_session_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM call_attempt_sessions s
    WHERE s.id = NEW.call_attempt_session_id
      AND s.org_id = NEW.org_id
      AND s.lead_id = NEW.lead_id
      AND s.actor_id = NEW.user_id
      AND (
        s.destination_digits = regexp_replace(NEW.phone_number, '\D', '', 'g')
        OR (
          length(s.destination_digits) = 10
          AND regexp_replace(NEW.phone_number, '\D', '', 'g') IN (
            s.destination_digits, '91' || s.destination_digits
          )
        )
        OR (
          length(regexp_replace(NEW.phone_number, '\D', '', 'g')) = 10
          AND s.destination_digits IN (
            regexp_replace(NEW.phone_number, '\D', '', 'g'),
            '91' || regexp_replace(NEW.phone_number, '\D', '', 'g')
          )
        )
      )
  ) THEN
    RAISE EXCEPTION 'call record does not match its session';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER call_records_session_identity_trg
  BEFORE INSERT OR UPDATE OF call_attempt_session_id, org_id, lead_id, user_id, phone_number
  ON call_records
  FOR EACH ROW EXECUTE FUNCTION call_records_session_identity();

CREATE FUNCTION lead_assignment_escalations_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.started_at IS DISTINCT FROM OLD.started_at
    OR NEW.due_at IS DISTINCT FROM OLD.due_at
    OR NEW.schedule_version IS DISTINCT FROM OLD.schedule_version
    OR NEW.schedule_snapshot IS DISTINCT FROM OLD.schedule_snapshot
    OR NEW.escalated_at IS DISTINCT FROM OLD.escalated_at
    OR NEW.missing_manager_at IS DISTINCT FROM OLD.missing_manager_at
    OR (OLD.notification_delivered_at IS NOT NULL AND NEW.notification_delivered_at IS DISTINCT FROM OLD.notification_delivered_at)
    OR (OLD.escalation_manager_id IS NOT NULL AND NEW.escalation_manager_id IS DISTINCT FROM OLD.escalation_manager_id)
    OR (OLD.contact_receipt_at IS NOT NULL AND NEW.contact_receipt_at IS DISTINCT FROM OLD.contact_receipt_at)
    OR (OLD.contact_processed_at IS NOT NULL AND NEW.contact_processed_at IS DISTINCT FROM OLD.contact_processed_at)
    OR (OLD.resolved_at IS NOT NULL AND NEW.resolved_at IS DISTINCT FROM OLD.resolved_at)
    OR (OLD.resolution_reason IS NOT NULL AND NEW.resolution_reason IS DISTINCT FROM OLD.resolution_reason)
  ) THEN
    RAISE EXCEPTION 'escalation history fields are immutable';
  END IF;
  IF NEW.device_call_evidence_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM device_call_evidence e
    JOIN call_attempt_sessions s ON s.id = e.session_id
    WHERE e.id = NEW.device_call_evidence_id
      AND e.eligible_for_escalation = true
      AND e.org_id = NEW.org_id
      AND e.lead_id = NEW.lead_id
      AND e.actor_id = NEW.assignee_id
      AND s.assignment_episode_id = NEW.assignment_episode_id
      AND e.contact_receipt_at = NEW.contact_receipt_at
  ) THEN
    RAISE EXCEPTION 'escalation contact does not match eligible evidence';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER lead_assignment_escalations_guard_trg
  BEFORE INSERT OR UPDATE ON lead_assignment_escalations
  FOR EACH ROW EXECUTE FUNCTION lead_assignment_escalations_guard();
```

## What the constraints mean

| State | enabled | activated_at | disabled_at |
|-------|---------|--------------|-------------|
| Never activated | false | null | null |
| Enabled | true | set, and never cleared | null, or the previous disable if already re-enabled |
| Disabled after use | false | unchanged | set, and `>= activated_at` |

Invalid: `enabled = true` with `activated_at` null. Invalid: `enabled = false` with `activated_at` set and `disabled_at` null. Invalid: changing `activated_at` after it is set. A later disable updates `disabled_at` only. The first activation stays. Every earlier disable instant is not a separate row.

`escalated_at` is the first evaluation after the deadline. It is not the notification time. `missing_manager_at` is that same evaluation when no manager qualified, and recovery does not clear it. `notification_delivered_at` is the one delivery. `notification_id` may become null when the inbox row is deleted. `ON DELETE SET NULL` is safe because delivery is the timestamp, not the inbox id. Current notification code marks rows read and does not delete them. `notifications.user_id` has no `ON DELETE`, so user delete is already restricted by inbox rows. A later retention delete can remove the inbox row without a second escalation delivery.

The recovery index orders by `notification_retry_at`. A pass that still finds no manager moves that timestamp forward. Technical backoff starts at 5 minutes and doubles, capped at 60 minutes. The batch bound is 100. Those numbers are defaults, not a fairness proof by themselves. Moving the retry time is what lets later episodes come to the front.

There is one link from `call_records.call_attempt_session_id` to the session. Evidence does not store a call-record id. The session unique index allows one operational row. The trigger rejects a row whose organization, lead, actor, or destination digits differ from the session. A composite foreign key cannot cover historical rows: `call_attempt_session_id` is null while `org_id` is not, and `MATCH FULL` would reject those rows.

Rows that do not match the session destination are not inserted. A missing log, a denied permission, a read error, and an ambiguous match set `closure_reason` and do not insert evidence or `call_records`.

## Drizzle

Checks, partial indexes, and triggers above are applied from SQL. The table columns are:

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
      "escalation_schedules_activation_check",
      sql`(
        (${table.activatedAt} is null and ${table.enabled} = false and ${table.disabledAt} is null)
        or (
          ${table.activatedAt} is not null
          and (${table.disabledAt} is null or ${table.disabledAt} >= ${table.activatedAt})
          and (${table.enabled} = true or ${table.disabledAt} is not null)
        )
      ) is true`,
    ),
  ],
);

export const callAttemptSessions = pgTable("call_attempt_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").notNull(),
  assignmentEpisodeId: uuid("assignment_episode_id"),
  destinationDigits: text("destination_digits").notNull(),
  agentDeviceId: uuid("agent_device_id"),
  state: text("state").notNull(),
  closureReason: text("closure_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  evidenceAcceptUntil: timestamp("evidence_accept_until", { withTimezone: true }).notNull(),
});

export const deviceCallEvidence = pgTable(
  "device_call_evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id").notNull().unique(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "restrict" }),
    actorId: uuid("actor_id").notNull(),
    assignmentEpisodeId: uuid("assignment_episode_id"),
    agentDeviceId: uuid("agent_device_id").notNull(),
    installationId: text("installation_id"),
    callLogId: text("call_log_id").notNull(),
    direction: text("direction").notNull(),
    observedDestinationDigits: text("observed_destination_digits").notNull(),
    deviceObservedAt: timestamp("device_observed_at", { withTimezone: true }).notNull(),
    durationSeconds: integer("duration_seconds").notNull(),
    phoneAccountId: text("phone_account_id"),
    correlationResult: text("correlation_result").notNull(),
    eligibleForEscalation: boolean("eligible_for_escalation").notNull(),
    ineligibilityReason: text("ineligibility_reason"),
    contactReceiptAt: timestamp("contact_receipt_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    unique("device_call_evidence_device_log_uidx").on(table.agentDeviceId, table.callLogId),
    foreignKey({
      columns: [table.sessionId, table.orgId, table.leadId, table.actorId, table.observedDestinationDigits],
      foreignColumns: [
        callAttemptSessions.id,
        callAttemptSessions.orgId,
        callAttemptSessions.leadId,
        callAttemptSessions.actorId,
        callAttemptSessions.destinationDigits,
      ],
      name: "device_call_evidence_session_identity_fk",
    }),
    check(
      "device_call_evidence_eligible_check",
      sql`(
        (
          ${table.eligibleForEscalation} = true
          and ${table.durationSeconds} > 0
          and ${table.direction} = 'outgoing'
          and ${table.ineligibilityReason} is null
        )
        or (
          ${table.eligibleForEscalation} = false
          and (
            (${table.ineligibilityReason} = 'zero_duration' and ${table.direction} = 'outgoing' and ${table.durationSeconds} = 0)
            or (${table.ineligibilityReason} = 'technical_failure')
            or (${table.ineligibilityReason} = 'previous_episode' and ${table.direction} = 'outgoing')
            or (${table.ineligibilityReason} = 'unauthorized_device' and ${table.direction} = 'outgoing')
            or (${table.ineligibilityReason} = 'incoming' and ${table.direction} = 'incoming')
            or (${table.ineligibilityReason} = 'missed' and ${table.direction} = 'missed')
            or (${table.ineligibilityReason} = 'rejected' and ${table.direction} = 'rejected')
            or (${table.ineligibilityReason} = 'unknown_direction' and ${table.direction} = 'unknown')
          )
        )
      ) is true`,
    ),
  ],
);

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
  missingManagerAt: timestamp("missing_manager_at", { withTimezone: true }),
  notificationDeliveredAt: timestamp("notification_delivered_at", { withTimezone: true }),
  notificationId: uuid("notification_id").references(() => notifications.id, { onDelete: "set null" }),
  escalationManagerId: uuid("escalation_manager_id"),
  notificationRetryAt: timestamp("notification_retry_at", { withTimezone: true }),
  notificationAttemptCount: integer("notification_attempt_count").notNull().default(0),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolutionReason: text("resolution_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
}, (table) => [
  check(
    "lead_assignment_escalations_contact_check",
    sql`(
      (
        ${table.contactReceiptAt} is null and ${table.contactProcessedAt} is null
        and ${table.contactClassification} is null and ${table.deviceCallEvidenceId} is null
      )
      or (
        ${table.contactReceiptAt} is not null and ${table.contactProcessedAt} is not null
        and ${table.deviceCallEvidenceId} is not null
        and ${table.contactReceiptAt} >= ${table.startedAt}
        and ${table.contactProcessedAt} >= ${table.contactReceiptAt}
        and (
          (${table.contactClassification} = 'timely' and ${table.contactReceiptAt} < ${table.dueAt})
          or (${table.contactClassification} = 'late' and ${table.contactReceiptAt} >= ${table.dueAt})
        )
      )
    ) is true`,
  ),
  check(
    "lead_assignment_escalations_evaluation_check",
    sql`(
      (
        ${table.escalatedAt} is null and ${table.missingManagerAt} is null
        and ${table.notificationDeliveredAt} is null and ${table.notificationId} is null
        and ${table.escalationManagerId} is null and ${table.notificationRetryAt} is null
        and ${table.notificationAttemptCount} = 0
      )
      or (
        ${table.escalatedAt} is not null and ${table.missingManagerAt} is null
        and ${table.notificationDeliveredAt} is not null
        and ${table.notificationDeliveredAt} >= ${table.escalatedAt}
        and ${table.escalationManagerId} is not null
        and ${table.notificationRetryAt} is null
      )
      or (
        ${table.escalatedAt} is not null and ${table.missingManagerAt} is not null
        and ${table.missingManagerAt} >= ${table.escalatedAt}
        and ${table.notificationDeliveredAt} is null and ${table.notificationId} is null
        and ${table.escalationManagerId} is null and ${table.notificationRetryAt} is not null
      )
      or (
        ${table.escalatedAt} is not null and ${table.missingManagerAt} is not null
        and ${table.notificationDeliveredAt} is not null
        and ${table.notificationDeliveredAt} >= ${table.missingManagerAt}
        and ${table.escalationManagerId} is not null
        and ${table.notificationRetryAt} is null
      )
    ) is true`,
  ),
]);
```

Add nullable `callAttemptSessionId` on the existing `callRecords` table. The session unique index and the identity triggers stay in the SQL above.

## Journal, locks, rollback

When later approved, append idx 74 tag `0074_personal_sim_calling` and replace the Drizzle snapshot in that same change. Hand-written SQL only.

`CREATE TABLE` takes `SHARE ROW EXCLUSIVE` on `organizations`, `leads`, and `notifications` while those foreign keys are added. That waits for existing transactions. `ADD COLUMN` of a nullable column with no default does not rewrite `call_records` on PostgreSQL 11 or later, and this project documents PostgreSQL 16. It still takes `ACCESS EXCLUSIVE` for the catalog update. The foreign key is added `NOT VALID` and then validated so the validation lock is `SHARE UPDATE EXCLUSIVE`. This is not a promise that the wait is short.

Before any new row exists, rollback in this order: drop the four triggers, drop the four functions, drop `call_records.call_attempt_session_id`, drop `lead_assignment_escalations`, drop `device_call_evidence`, drop `call_attempt_sessions`, drop `escalation_schedules`. After evidence or a delivered notification exists, fix forward. Do not delete those rows.
