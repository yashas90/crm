# Exact personal SIM schema candidate

Not applied. Not a file under `packages/db`. Journal idx 73 remains `0073_lead_follow_up_exceptions`. The next hand-written tag, after a separate approval, is `0074_personal_sim_calling`. Do not run `drizzle-kit generate`. The previous candidate hash `a491bfdb0eb440bd26410316da30f057d69b26d170d457aea4ac8589015793ec` is superseded by this correction. D-3C-01 through D-3C-13 are unchanged.

D-3C-13 is the eligibility rule. A positive duration does not set `eligible_for_escalation` by itself. Duration of 0 can be stored and cannot be eligible. `timely_processed_late` is not stored. Acceptance and resolution of an escalation episode commit in one transaction. `contact_receipt_at` is taken after the locks.

`agent_devices.id` is the installation scope. It is not a foreign key. `installation_id` is copied as text. Evidence uniqueness is `(agent_device_id, call_log_id)`.

No backfill. `enabled` defaults false. `call_records.call_attempt_session_id` is nullable and has no default.

Evidence is append-only after insert. A retry returns the committed row. It does not update one. No evidence column has an approved later mutation. A separately authorized retention policy may delete or redact history later. This candidate does not.

## PostgreSQL

```sql
CREATE FUNCTION escalation_working_days_valid(days smallint[]) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT days IS NOT NULL
    AND cardinality(days) >= 1
    AND cardinality(days) = (SELECT count(DISTINCT d) FROM unnest(days) AS d)
    AND NOT EXISTS (
      SELECT 1 FROM unnest(days) AS d
      WHERE d IS NULL OR d < 0 OR d > 6
    );
$$;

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
  CONSTRAINT escalation_schedules_days_check CHECK ((escalation_working_days_valid(working_days)) IS TRUE),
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
  CONSTRAINT call_attempt_sessions_identity_uidx UNIQUE (id, org_id, lead_id, actor_id, destination_digits),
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
  )
);

CREATE INDEX call_attempt_sessions_episode_idx
  ON call_attempt_sessions (assignment_episode_id, created_at DESC);
CREATE INDEX call_attempt_sessions_open_idx
  ON call_attempt_sessions (actor_id, lead_id, created_at DESC)
  WHERE state = 'authorized';

CREATE TABLE device_call_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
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
  CONSTRAINT device_call_evidence_session_uidx UNIQUE (session_id),
  CONSTRAINT device_call_evidence_device_log_uidx UNIQUE (agent_device_id, call_log_id),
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
  CONSTRAINT lead_assignment_escalations_escalated_after_due_check CHECK (
    ((escalated_at IS NULL OR escalated_at >= due_at) IS TRUE)
  ),
  CONSTRAINT lead_assignment_escalations_snapshot_check CHECK (
    (
      jsonb_typeof(schedule_snapshot) = 'object'
      AND schedule_snapshot ? 'timezone'
      AND schedule_snapshot ? 'working_days'
      AND schedule_snapshot ? 'opens_at'
      AND schedule_snapshot ? 'closes_at'
      AND schedule_snapshot ? 'version'
      AND jsonb_typeof(schedule_snapshot -> 'timezone') = 'string'
      AND jsonb_typeof(schedule_snapshot -> 'working_days') = 'array'
      AND jsonb_typeof(schedule_snapshot -> 'opens_at') = 'string'
      AND jsonb_typeof(schedule_snapshot -> 'closes_at') = 'string'
      AND jsonb_typeof(schedule_snapshot -> 'version') = 'number'
    ) IS TRUE
  ),
  CONSTRAINT lead_assignment_escalations_contact_resolution_check CHECK (
    (
      (
        resolved_at IS NULL AND resolution_reason IS NULL
        AND contact_receipt_at IS NULL AND contact_processed_at IS NULL
        AND contact_classification IS NULL AND device_call_evidence_id IS NULL
      )
      OR (
        resolved_at IS NOT NULL AND resolved_at >= started_at
        AND resolution_reason IN ('reassigned', 'unassigned', 'archived')
        AND contact_receipt_at IS NULL AND contact_processed_at IS NULL
        AND contact_classification IS NULL AND device_call_evidence_id IS NULL
      )
      OR (
        resolved_at IS NOT NULL AND resolution_reason = 'contact_attempt'
        AND device_call_evidence_id IS NOT NULL
        AND contact_receipt_at IS NOT NULL AND contact_processed_at IS NOT NULL
        AND contact_receipt_at >= started_at
        AND contact_processed_at >= contact_receipt_at
        AND resolved_at >= contact_receipt_at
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
  IF TG_OP = 'UPDATE' AND OLD.activated_at IS NOT NULL
     AND NEW.activated_at IS DISTINCT FROM OLD.activated_at THEN
    RAISE EXCEPTION 'activated_at is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER escalation_schedules_activation_immutable_trg
  BEFORE UPDATE ON escalation_schedules
  FOR EACH ROW EXECUTE FUNCTION escalation_schedules_activation_immutable();

CREATE FUNCTION call_attempt_sessions_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.id IS DISTINCT FROM OLD.id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
    OR NEW.actor_id IS DISTINCT FROM OLD.actor_id
    OR NEW.assignment_episode_id IS DISTINCT FROM OLD.assignment_episode_id
    OR NEW.destination_digits IS DISTINCT FROM OLD.destination_digits
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
    OR NEW.evidence_accept_until IS DISTINCT FROM OLD.evidence_accept_until
    OR (OLD.agent_device_id IS NOT NULL AND NEW.agent_device_id IS DISTINCT FROM OLD.agent_device_id)
    OR (OLD.state <> 'authorized' AND (
      NEW.state IS DISTINCT FROM OLD.state
      OR NEW.closure_reason IS DISTINCT FROM OLD.closure_reason
    ))
    OR (OLD.state = 'authorized' AND NEW.state NOT IN ('authorized', 'superseded', 'expired', 'consumed'))
  ) THEN
    RAISE EXCEPTION 'session authorization fields are immutable or the transition is not allowed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER call_attempt_sessions_guard_trg
  BEFORE UPDATE ON call_attempt_sessions
  FOR EACH ROW EXECUTE FUNCTION call_attempt_sessions_guard();

CREATE FUNCTION device_call_evidence_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'device call evidence is append-only';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM call_attempt_sessions s
    JOIN leads l ON l.id = s.lead_id
    WHERE s.id = NEW.session_id
      AND s.state = 'authorized'
      AND s.agent_device_id = NEW.agent_device_id
      AND s.assignment_episode_id IS NOT DISTINCT FROM NEW.assignment_episode_id
      AND l.assignment_episode_id IS NOT DISTINCT FROM s.assignment_episode_id
  ) THEN
    RAISE EXCEPTION 'evidence requires an authorized session bound to the same device and episode';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER device_call_evidence_guard_trg
  BEFORE INSERT OR UPDATE ON device_call_evidence
  FOR EACH ROW EXECUTE FUNCTION device_call_evidence_guard();

CREATE FUNCTION call_records_session_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  linking boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    linking := true;
  ELSE
    linking := OLD.call_attempt_session_id IS NULL;
    IF OLD.call_attempt_session_id IS NOT NULL
       AND NEW.call_attempt_session_id IS DISTINCT FROM OLD.call_attempt_session_id THEN
      RAISE EXCEPTION 'call record session link is immutable';
    END IF;
  END IF;
  IF NEW.call_attempt_session_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM call_attempt_sessions s
    JOIN leads l ON l.id = NEW.lead_id
    WHERE s.id = NEW.call_attempt_session_id
      AND s.org_id = NEW.org_id
      AND s.lead_id = NEW.lead_id
      AND s.actor_id = NEW.user_id
      AND s.agent_device_id IS NOT NULL
      AND (NOT linking OR s.state = 'authorized')
      AND (NOT linking OR l.assignment_episode_id IS NOT DISTINCT FROM s.assignment_episode_id)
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
    NEW.assignment_episode_id IS DISTINCT FROM OLD.assignment_episode_id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
    OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id
    OR NEW.started_at IS DISTINCT FROM OLD.started_at
    OR NEW.due_at IS DISTINCT FROM OLD.due_at
    OR NEW.schedule_version IS DISTINCT FROM OLD.schedule_version
    OR NEW.schedule_snapshot IS DISTINCT FROM OLD.schedule_snapshot
    OR (OLD.escalated_at IS NOT NULL AND NEW.escalated_at IS DISTINCT FROM OLD.escalated_at)
    OR (OLD.missing_manager_at IS NOT NULL AND NEW.missing_manager_at IS DISTINCT FROM OLD.missing_manager_at)
    OR (OLD.notification_delivered_at IS NOT NULL AND NEW.notification_delivered_at IS DISTINCT FROM OLD.notification_delivered_at)
    OR (OLD.escalation_manager_id IS NOT NULL AND NEW.escalation_manager_id IS DISTINCT FROM OLD.escalation_manager_id)
    OR (OLD.contact_receipt_at IS NOT NULL AND NEW.contact_receipt_at IS DISTINCT FROM OLD.contact_receipt_at)
    OR (OLD.contact_processed_at IS NOT NULL AND NEW.contact_processed_at IS DISTINCT FROM OLD.contact_processed_at)
    OR (OLD.contact_classification IS NOT NULL AND NEW.contact_classification IS DISTINCT FROM OLD.contact_classification)
    OR (OLD.device_call_evidence_id IS NOT NULL AND NEW.device_call_evidence_id IS DISTINCT FROM OLD.device_call_evidence_id)
    OR (OLD.resolved_at IS NOT NULL AND NEW.resolved_at IS DISTINCT FROM OLD.resolved_at)
    OR (OLD.resolution_reason IS NOT NULL AND NEW.resolution_reason IS DISTINCT FROM OLD.resolution_reason)
    OR NEW.notification_attempt_count < OLD.notification_attempt_count
    OR (
      NEW.notification_id IS NOT NULL
      AND (
        NEW.notification_delivered_at IS NULL
        OR (
          OLD.notification_delivered_at IS NOT NULL
          AND NEW.notification_id IS DISTINCT FROM OLD.notification_id
        )
      )
    )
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

## Escalation transitions

`escalated_at` and `missing_manager_at` may change from null to a timestamp once. After that value is committed, it cannot change. The same write-once rule covers delivery time, manager id, contact receipt, contact processing, classification, evidence id, resolution time, and resolution reason. `notification_id` may be set with the first delivery and may become null when the inbox row is deleted. It cannot be replaced, and it cannot be set again after delivery. `notification_retry_at` may be set, moved later, and cleared when delivery commits. `notification_attempt_count` may stay or increase. It cannot fall.

| From | To | Allowed |
|------|----|---------|
| Insert, no evaluation, no contact | First row | Yes |
| `escalated_at` null | First timestamp at or after `due_at`, with delivery and manager, retry null | Yes |
| `escalated_at` null and `missing_manager_at` null | Both timestamps, retry set, no delivery | Yes |
| Missing-manager row | Later `notification_retry_at`, attempt count not lower | Yes |
| Missing-manager row | Delivery, manager, retry cleared, `missing_manager_at` unchanged | Yes |
| Delivered row | Inbox delete sets `notification_id` null and leaves the delivery timestamp | Yes |
| Delivered row | A different `notification_id` | No |
| Any committed timestamp | A different timestamp | No |
| `escalated_at` before `due_at` | Any | No |
| No contact | `reassigned`, `unassigned`, or `archived` | Yes |
| Those resolutions | `contact_attempt` | No |
| No contact | `contact_attempt` with eligible evidence, receipt, and class | Yes, in that same update |
| `contact_attempt` without evidence, or evidence without `contact_attempt` | Any | No |
| `resolved_at` before `contact_receipt_at` | Any | No |
| Receipt equal to `due_at` | Class `timely` | No. Equality is `late` |
| Already resolved episode | A later evidence id | No. The evidence row may still be inserted on its own session |

Valid contact row: `resolution_reason = contact_attempt`, evidence id set, receipt `10:29:00`, due `10:30:00`, class `timely`, `resolved_at >= receipt`.

Valid late row: receipt `10:30:00` or `10:30:20`, class `late`, same evidence link.

Valid reassignment: reason `reassigned`, evidence and contact columns null.

Invalid: `contact_attempt` with a null evidence id. Invalid: evidence id set while `resolved_at` is null. Invalid: reason changed from `reassigned` to `contact_attempt`.

## Session transitions

`id`, `org_id`, `lead_id`, `actor_id`, `assignment_episode_id`, `destination_digits`, `created_at`, `expires_at`, and `evidence_accept_until` do not change after insert. `agent_device_id` may be set once from null. It then does not change. Eligible or ineligible evidence requires that bound device and an `authorized` session whose episode is still the lead's episode. A later session update cannot move those fields, so it cannot break an evidence row that already committed.

| From | To | Allowed |
|------|----|---------|
| `authorized`, closure null | `authorized`, closure null | Yes |
| `authorized` | `superseded`, `expired`, or `consumed` | Yes |
| `superseded`, `expired`, or `consumed` | `authorized` or another terminal state | No |
| Bound device | A different device | No |

Insert evidence and the session-linked call row while the session is `authorized`. Mark the session consumed after those inserts in the same transaction.

## Late contact and the scheduler

D-3C-10 requires one notification only while the episode is still unresolved and no notification exists. A late contact is still a contact resolution. It does not create a new notification obligation.

Evidence at `10:30:20` for a `10:30:00` deadline commits `contact_classification = late`, the evidence id, and `resolved_at` in one transaction. The due index requires `resolved_at IS NULL AND escalated_at IS NULL`, so the `10:31:00` poll does not select the row and does not notify. The overdue fact remains on the row. It is not dropped.

If the scheduler commits first, it sets `escalated_at` and at most one delivery. A later contact resolution does not clear that delivery and cannot set a second `notification_id`. If evidence commits first, the poll finds a resolved row and sends nothing.

No pending-notification flag is added. That would notify a resolved late contact, which D-3C-10 does not authorize.

## Service invariant for call logs

An evidence-aware `POST /api/calls/log` must include the server-issued session id. The server accepts it only when that session is `authorized` and matches the caller organization, actor, lead, current assignment episode, bound device, and destination. The database trigger repeats those checks at the moment the link is written and then rejects any clear or transfer of `call_attempt_session_id`.

A submission with no session id stays Level 0. The server does not look up an open session and fill the id. `excludeDuplicateCallRecordSql` hides a two-second duplicate in reports. It is not identity and it does not merge rows.

A manual or automatic submit that repeats the same session id updates or conflicts on `call_records_session_uidx`. It cannot move the row to another session. A Level 0 insert and a later session-linked insert can both remain. That is two rows. Before session-aware rows are counted in production, the deployed clients that dial from this CRM must be the build that sends the issued session id. Until that cutover, do not enable session-linked counting on top of the old automatic insert.

## Schedule validation

The database rejects an empty day array, a null element, a duplicate day, a day outside 0 through 6, a timezone shorter than 1 or longer than 64 characters, `opens_at >= closes_at`, `version < 1`, and a snapshot that is not an object with string `timezone`, array `working_days`, string `opens_at`, string `closes_at`, and numeric `version`.

The database does not prove that the timezone string is a real zone, and it does not hard-code Tuesday through Sunday or 10:00–19:00. The service rejects any timezone other than `Asia/Kolkata`, any day set other than Tuesday through Sunday with Monday absent, and any hours other than 10:00 inclusive through 19:00 exclusive. Thirty working minutes, frozen `due_at`, no retrospective timers, and the original `activated_at` stay service rules. There is no holiday table.

The schedule primary key is `org_id`. Two transactions that both try to insert the missing disabled row: one commits, the other gets the unique violation and reads the committed row. The approved lock order inserts that disabled row and then locks it before the lead.

## Drizzle

Trigger functions, `NOT VALID`, `VALIDATE CONSTRAINT`, and `CREATE INDEX CONCURRENTLY` stay in SQL. Drizzle below is the committed end state. A `.references()` call cannot express `NOT VALID`. That is a Drizzle limitation. The migration must use the SQL statement order in the lock section, not `drizzle-kit generate`.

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
      sql`(escalation_working_days_valid(${table.workingDays})) is true`,
    ),
    check("escalation_schedules_hours_check", sql`(${table.opensAt} < ${table.closesAt}) is true`),
    check("escalation_schedules_version_check", sql`(${table.version} >= 1) is true`),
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

export const callAttemptSessions = pgTable(
  "call_attempt_sessions",
  {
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
  },
  (table) => [
    unique("call_attempt_sessions_identity_uidx").on(
      table.id,
      table.orgId,
      table.leadId,
      table.actorId,
      table.destinationDigits,
    ),
    check(
      "call_attempt_sessions_window_check",
      sql`((${table.expiresAt} > ${table.createdAt}) and (${table.evidenceAcceptUntil} > ${table.expiresAt})) is true`,
    ),
    check(
      "call_attempt_sessions_state_check",
      sql`(${table.state} in ('authorized', 'superseded', 'expired', 'consumed')) is true`,
    ),
    check(
      "call_attempt_sessions_closure_check",
      sql`(
        (${table.state} = 'authorized' and ${table.closureReason} is null)
        or (
          ${table.state} in ('superseded', 'expired', 'consumed')
          and (
            ${table.closureReason} is null
            or ${table.closureReason} in (
              'evidence_recorded', 'zero_duration', 'technical_failure', 'no_evidence',
              'permission_denied', 'read_failed', 'module_unavailable', 'ambiguous',
              'superseded', 'initiation_expired'
            )
          )
        )
      ) is true`,
    ),
    index("call_attempt_sessions_episode_idx").on(table.assignmentEpisodeId, table.createdAt.desc()),
    index("call_attempt_sessions_open_idx")
      .on(table.actorId, table.leadId, table.createdAt.desc())
      .where(sql`${table.state} = 'authorized'`),
  ],
);

export const deviceCallEvidence = pgTable(
  "device_call_evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id").notNull(),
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
    unique("device_call_evidence_session_uidx").on(table.sessionId),
    unique("device_call_evidence_device_log_uidx").on(table.agentDeviceId, table.callLogId),
    foreignKey({
      columns: [
        table.sessionId,
        table.orgId,
        table.leadId,
        table.actorId,
        table.observedDestinationDigits,
      ],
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
      "device_call_evidence_duration_check",
      sql`(${table.durationSeconds} >= 0) is true`,
    ),
    check(
      "device_call_evidence_direction_check",
      sql`(${table.direction} in ('outgoing', 'incoming', 'missed', 'rejected', 'unknown')) is true`,
    ),
    check(
      "device_call_evidence_correlation_check",
      sql`(${table.correlationResult} = 'matched') is true`,
    ),
    check(
      "device_call_evidence_receipt_check",
      sql`(${table.createdAt} = ${table.contactReceiptAt}) is true`,
    ),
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

export const leadAssignmentEscalations = pgTable(
  "lead_assignment_escalations",
  {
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
    notificationId: uuid("notification_id").references(() => notifications.id, {
      onDelete: "set null",
    }),
    escalationManagerId: uuid("escalation_manager_id"),
    notificationRetryAt: timestamp("notification_retry_at", { withTimezone: true }),
    notificationAttemptCount: integer("notification_attempt_count").notNull().default(0),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolutionReason: text("resolution_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.deviceCallEvidenceId],
      foreignColumns: [deviceCallEvidence.id],
      name: "lead_assignment_escalations_evidence_fk",
    }),
    check(
      "lead_assignment_escalations_due_check",
      sql`(${table.dueAt} >= ${table.startedAt}) is true`,
    ),
    check(
      "lead_assignment_escalations_attempts_check",
      sql`(${table.notificationAttemptCount} >= 0) is true`,
    ),
    check(
      "lead_assignment_escalations_escalated_after_due_check",
      sql`((${table.escalatedAt} is null or ${table.escalatedAt} >= ${table.dueAt}) is true)`,
    ),
    check(
      "lead_assignment_escalations_snapshot_check",
      sql`(
        jsonb_typeof(${table.scheduleSnapshot}) = 'object'
        and ${table.scheduleSnapshot} ? 'timezone'
        and ${table.scheduleSnapshot} ? 'working_days'
        and ${table.scheduleSnapshot} ? 'opens_at'
        and ${table.scheduleSnapshot} ? 'closes_at'
        and ${table.scheduleSnapshot} ? 'version'
        and jsonb_typeof(${table.scheduleSnapshot} -> 'timezone') = 'string'
        and jsonb_typeof(${table.scheduleSnapshot} -> 'working_days') = 'array'
        and jsonb_typeof(${table.scheduleSnapshot} -> 'opens_at') = 'string'
        and jsonb_typeof(${table.scheduleSnapshot} -> 'closes_at') = 'string'
        and jsonb_typeof(${table.scheduleSnapshot} -> 'version') = 'number'
      ) is true`,
    ),
    check(
      "lead_assignment_escalations_contact_resolution_check",
      sql`(
        (
          ${table.resolvedAt} is null and ${table.resolutionReason} is null
          and ${table.contactReceiptAt} is null and ${table.contactProcessedAt} is null
          and ${table.contactClassification} is null and ${table.deviceCallEvidenceId} is null
        )
        or (
          ${table.resolvedAt} is not null and ${table.resolvedAt} >= ${table.startedAt}
          and ${table.resolutionReason} in ('reassigned', 'unassigned', 'archived')
          and ${table.contactReceiptAt} is null and ${table.contactProcessedAt} is null
          and ${table.contactClassification} is null and ${table.deviceCallEvidenceId} is null
        )
        or (
          ${table.resolvedAt} is not null and ${table.resolutionReason} = 'contact_attempt'
          and ${table.deviceCallEvidenceId} is not null
          and ${table.contactReceiptAt} is not null and ${table.contactProcessedAt} is not null
          and ${table.contactReceiptAt} >= ${table.startedAt}
          and ${table.contactProcessedAt} >= ${table.contactReceiptAt}
          and ${table.resolvedAt} >= ${table.contactReceiptAt}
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
    uniqueIndex("lead_assignment_escalations_notification_uidx")
      .on(table.notificationId)
      .where(sql`${table.notificationId} is not null`),
    uniqueIndex("lead_assignment_escalations_evidence_uidx")
      .on(table.deviceCallEvidenceId)
      .where(sql`${table.deviceCallEvidenceId} is not null`),
    index("lead_assignment_escalations_due_idx")
      .on(table.dueAt, table.assignmentEpisodeId)
      .where(sql`${table.resolvedAt} is null and ${table.escalatedAt} is null`),
    index("lead_assignment_escalations_retry_idx")
      .on(table.notificationRetryAt, table.assignmentEpisodeId)
      .where(
        sql`${table.resolvedAt} is null and ${table.notificationDeliveredAt} is null and ${table.missingManagerAt} is not null`,
      ),
  ],
);
```

On the existing `callRecords` table, add only:

```ts
callAttemptSessionId: uuid("call_attempt_session_id"),
```

and these table extras:

```ts
foreignKey({
  columns: [table.callAttemptSessionId],
  foreignColumns: [callAttemptSessions.id],
  name: "call_records_session_fk",
}),
uniqueIndex("call_records_session_uidx")
  .on(table.callAttemptSessionId)
  .where(sql`${table.callAttemptSessionId} is not null`),
```

The existing `call_records` columns and checks stay as they are. The foreign key in Drizzle is the validated end state. The migration adds it `NOT VALID` and validates it in a later transaction.

## Journal, locks, rollback

When later approved, append idx 74 tag `0074_personal_sim_calling` and replace the Drizzle snapshot in that same change. Hand-written SQL only. The journal row is recorded only after every step below has committed. A failure before that leaves idx 73. Objects committed by an earlier step are removed with the rollback SQL before a retry.

Do not run the steps as one transaction. A lock taken by an earlier statement stays until that transaction commits, so `VALIDATE CONSTRAINT` does not weaken an `ACCESS EXCLUSIVE` lock taken by `ADD COLUMN` in the same transaction.

Set `lock_timeout` and `statement_timeout` at the start of each transaction. The durations are an operations choice and are not approved here. On timeout, that transaction rolls back.

1. Transaction: create `escalation_working_days_valid`, the four tables, their indexes, the five trigger functions, and the five triggers. `CREATE TABLE` takes `SHARE ROW EXCLUSIVE` on `organizations`, `leads`, and `notifications` while those foreign keys are added. Commit.
2. Transaction: `ALTER TABLE call_records ADD COLUMN call_attempt_session_id uuid`. This takes `ACCESS EXCLUSIVE`. A nullable column with no default does not rewrite `call_records` on PostgreSQL 16. The catalog lock is still exclusive until this transaction commits. Commit before the foreign key.
3. Outside a transaction block: `CREATE UNIQUE INDEX CONCURRENTLY call_records_session_uidx ON call_records (call_attempt_session_id) WHERE call_attempt_session_id IS NOT NULL`. This takes `SHARE` while it builds. A failed concurrent build can leave an invalid index. Drop that invalid index before retry. This is not a promise that the build is short.
4. Transaction: `ADD CONSTRAINT call_records_session_fk ... NOT VALID`. This takes `SHARE ROW EXCLUSIVE` on `call_records`. Commit.
5. Transaction: `VALIDATE CONSTRAINT call_records_session_fk`. This takes `SHARE UPDATE EXCLUSIVE` on `call_records` and `SHARE ROW EXCLUSIVE` on `call_attempt_sessions` while it checks existing rows. Commit.

No existing `call_records` row is rewritten or backfilled. The new column is null on those rows. The feature flag stays false. This sequence does not prove a short production wait.

Before any evidence row or delivered notification exists:

```sql
DROP TRIGGER IF EXISTS call_records_session_identity_trg ON call_records;
DROP TRIGGER IF EXISTS lead_assignment_escalations_guard_trg ON lead_assignment_escalations;
DROP TRIGGER IF EXISTS device_call_evidence_guard_trg ON device_call_evidence;
DROP TRIGGER IF EXISTS call_attempt_sessions_guard_trg ON call_attempt_sessions;
DROP TRIGGER IF EXISTS escalation_schedules_activation_immutable_trg ON escalation_schedules;
DROP INDEX CONCURRENTLY IF EXISTS call_records_session_uidx;
ALTER TABLE call_records DROP CONSTRAINT IF EXISTS call_records_session_fk;
ALTER TABLE call_records DROP COLUMN IF EXISTS call_attempt_session_id;
DROP TABLE IF EXISTS lead_assignment_escalations;
DROP TABLE IF EXISTS device_call_evidence;
DROP TABLE IF EXISTS call_attempt_sessions;
DROP TABLE IF EXISTS escalation_schedules;
DROP FUNCTION IF EXISTS lead_assignment_escalations_guard();
DROP FUNCTION IF EXISTS call_records_session_identity();
DROP FUNCTION IF EXISTS device_call_evidence_guard();
DROP FUNCTION IF EXISTS call_attempt_sessions_guard();
DROP FUNCTION IF EXISTS escalation_schedules_activation_immutable();
DROP FUNCTION IF EXISTS escalation_working_days_valid(smallint[]);
```

`DROP INDEX CONCURRENTLY` cannot run inside a transaction block. After evidence or a delivered notification exists, fix forward. Do not delete those rows.

## Planned database tests

Not executed in this documentation change: first escalation and missing-manager timestamps from null succeed; later changes to those timestamps fail; escalation before `due_at` fails; contact resolution without evidence fails; evidence without contact resolution fails; resolution before receipt fails; evidence replacement fails; evidence session, actor, lead, or observed-time changes fail; session episode or destination changes fail; an unbound device fails; a terminal session cannot reopen; a linked call row cannot be detached or moved; a legacy log without a session id stays Level 0; two submits with the same session id leave one operational row; inbox delete keeps the delivery timestamp; missing-manager recovery sends at most one notification; late contact and the scheduler in both orders; receipt equal to `due_at` is late; zero duration and a positive-duration technical failure do not resolve; assignment A to B to A stays isolated; SQL names match Drizzle; a failed migration leaves journal idx 73; existing Phase 3B PostgreSQL regression.
