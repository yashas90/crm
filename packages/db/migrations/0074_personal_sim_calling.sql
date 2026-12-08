SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
SET LOCAL statement_timeout = '120s';
--> statement-breakpoint
CREATE FUNCTION personal_sim_destination_digits(raw text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN digits ~ '^[6-9][0-9]{9}$' THEN digits
    WHEN digits ~ '^91[6-9][0-9]{9}$' THEN substring(digits FROM 3)
    WHEN length(digits) BETWEEN 8 AND 15
      AND digits ~ '^[1-9][0-9]+$'
      AND length(digits) <> 10
      AND NOT (length(digits) = 12 AND left(digits, 2) = '91')
      THEN digits
    ELSE NULL
  END
  FROM (
    SELECT regexp_replace(COALESCE(raw, ''), '\D', '', 'g') AS digits
  ) AS normalized;
$$;
--> statement-breakpoint
CREATE FUNCTION escalation_working_days_valid(days smallint[]) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT days IS NOT NULL
    AND cardinality(days) > 0
    AND NOT EXISTS (
      SELECT 1 FROM unnest(days) AS d
      WHERE d IS NULL OR d < 0 OR d > 6
    )
    AND cardinality(days) = (SELECT count(DISTINCT d) FROM unnest(days) AS d);
$$;
--> statement-breakpoint
CREATE TABLE escalation_schedules (
  org_id uuid PRIMARY KEY REFERENCES organizations (id),
  enabled boolean NOT NULL DEFAULT false,
  timezone text NOT NULL,
  working_days smallint[] NOT NULL,
  opens_at time NOT NULL,
  closes_at time NOT NULL,
  deadline_working_minutes integer NOT NULL,
  activated_at timestamptz,
  disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT escalation_schedules_days_check
    CHECK ((escalation_working_days_valid(working_days)) IS TRUE),
  CONSTRAINT escalation_schedules_window_check
    CHECK ((opens_at < closes_at) IS TRUE),
  CONSTRAINT escalation_schedules_deadline_check
    CHECK ((deadline_working_minutes = 30) IS TRUE),
  CONSTRAINT escalation_schedules_activation_check
    CHECK ((
      (enabled = false AND activated_at IS NULL AND disabled_at IS NULL)
      OR (enabled = true AND activated_at IS NOT NULL)
      OR (enabled = false AND activated_at IS NOT NULL AND disabled_at IS NOT NULL)
    ) IS TRUE)
);
--> statement-breakpoint
CREATE FUNCTION escalation_schedules_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    PERFORM (now() AT TIME ZONE NEW.timezone);
  EXCEPTION WHEN invalid_parameter_value THEN
    RAISE EXCEPTION 'timezone is not recognized';
  END;
  IF TG_OP = 'UPDATE' AND OLD.activated_at IS NOT NULL
     AND NEW.activated_at IS DISTINCT FROM OLD.activated_at THEN
    RAISE EXCEPTION 'activated_at is immutable once set';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.enabled = true AND NEW.enabled = false
     AND NEW.disabled_at IS NULL THEN
    RAISE EXCEPTION 'disabled_at is required when escalation is disabled';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER escalation_schedules_guard_trg
  BEFORE INSERT OR UPDATE ON escalation_schedules
  FOR EACH ROW EXECUTE FUNCTION escalation_schedules_guard();
--> statement-breakpoint
CREATE TABLE call_attempt_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  lead_id uuid NOT NULL REFERENCES leads (id),
  actor_user_id uuid NOT NULL,
  assignment_episode_id uuid NOT NULL,
  agent_device_id uuid NOT NULL,
  installation_id text NOT NULL,
  destination_e164 text NOT NULL,
  destination_digits text NOT NULL,
  state text NOT NULL,
  operational_link_committed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  evidence_accept_until timestamptz NOT NULL,
  consumed_at timestamptz,
  CONSTRAINT call_attempt_sessions_state_check
    CHECK ((state IN ('authorized', 'superseded', 'expired', 'consumed')) IS TRUE),
  CONSTRAINT call_attempt_sessions_window_check
    CHECK ((
      expires_at = created_at + interval '15 minutes'
      AND evidence_accept_until = created_at + interval '7 days'
      AND (consumed_at IS NULL OR consumed_at >= created_at)
    ) IS TRUE),
  CONSTRAINT call_attempt_sessions_device_state_check
    CHECK ((
      char_length(installation_id) > 0
      AND (
        (state = 'authorized' AND consumed_at IS NULL)
        OR (state = 'consumed' AND consumed_at IS NOT NULL)
        OR (state IN ('superseded', 'expired') AND consumed_at IS NULL)
      )
    ) IS TRUE)
);
--> statement-breakpoint
CREATE UNIQUE INDEX call_attempt_sessions_one_authorized_uidx
  ON call_attempt_sessions (lead_id)
  WHERE state = 'authorized';
--> statement-breakpoint
CREATE INDEX call_attempt_sessions_device_idx
  ON call_attempt_sessions (agent_device_id, created_at);
--> statement-breakpoint
CREATE FUNCTION call_attempt_sessions_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.destination_digits IS NULL
     OR NEW.destination_digits IS DISTINCT FROM personal_sim_destination_digits(NEW.destination_e164) THEN
    RAISE EXCEPTION 'session destination is empty or not a valid normalized number';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'authorized' OR NEW.consumed_at IS NOT NULL OR NEW.operational_link_committed THEN
      RAISE EXCEPTION 'a session starts authorized and without an operational call';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM leads l
      JOIN users actor ON actor.id = NEW.actor_user_id
      JOIN agent_devices d ON d.id = NEW.agent_device_id
      WHERE l.id = NEW.lead_id
        AND l.org_id = NEW.org_id
        AND actor.org_id = NEW.org_id
        AND actor.is_active = true
        AND l.assigned_to = NEW.actor_user_id
        AND l.assignment_episode_id IS NOT DISTINCT FROM NEW.assignment_episode_id
        AND d.user_id = NEW.actor_user_id
        AND d.installation_id IS NOT NULL
        AND d.installation_id = NEW.installation_id
    ) THEN
      RAISE EXCEPTION 'session identity does not match the lead, actor, episode, and device';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.org_id IS DISTINCT FROM OLD.org_id
     OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
     OR NEW.actor_user_id IS DISTINCT FROM OLD.actor_user_id
     OR NEW.assignment_episode_id IS DISTINCT FROM OLD.assignment_episode_id
     OR NEW.agent_device_id IS DISTINCT FROM OLD.agent_device_id
     OR NEW.installation_id IS DISTINCT FROM OLD.installation_id
     OR NEW.destination_e164 IS DISTINCT FROM OLD.destination_e164
     OR NEW.destination_digits IS DISTINCT FROM OLD.destination_digits
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.evidence_accept_until IS DISTINCT FROM OLD.evidence_accept_until
     OR (OLD.operational_link_committed = true AND NEW.operational_link_committed = false)
     OR (OLD.state <> 'authorized' AND (
       NEW.state IS DISTINCT FROM OLD.state
       OR NEW.consumed_at IS DISTINCT FROM OLD.consumed_at
     ))
     OR (OLD.state = 'authorized' AND NEW.state NOT IN ('authorized', 'consumed', 'superseded', 'expired'))
  THEN
    RAISE EXCEPTION 'call attempt session identity is immutable';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER call_attempt_sessions_guard_trg
  BEFORE INSERT OR UPDATE ON call_attempt_sessions
  FOR EACH ROW EXECUTE FUNCTION call_attempt_sessions_guard();
--> statement-breakpoint
CREATE TABLE device_call_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES call_attempt_sessions (id),
  org_id uuid NOT NULL REFERENCES organizations (id),
  lead_id uuid NOT NULL REFERENCES leads (id),
  actor_user_id uuid NOT NULL,
  assignment_episode_id uuid NOT NULL,
  agent_device_id uuid NOT NULL,
  call_log_id text NOT NULL,
  direction text NOT NULL,
  duration_seconds integer NOT NULL,
  device_observed_at timestamptz NOT NULL,
  normalized_call_start timestamptz NOT NULL,
  observed_destination_digits text NOT NULL,
  contact_receipt_at timestamptz NOT NULL,
  eligible boolean NOT NULL,
  ineligibility_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT device_call_evidence_duration_check
    CHECK ((duration_seconds >= 0 AND duration_seconds <= 14400) IS TRUE),
  CONSTRAINT device_call_evidence_direction_check
    CHECK ((direction = 'outgoing') IS TRUE),
  CONSTRAINT device_call_evidence_eligible_check
    CHECK ((
      (
        eligible = true
        AND direction = 'outgoing'
        AND duration_seconds > 0
        AND ineligibility_reason IS NULL
      )
      OR (
        eligible = false
        AND direction = 'outgoing'
        AND ineligibility_reason IS NOT NULL
        AND (
          (ineligibility_reason = 'zero_duration' AND duration_seconds = 0)
          OR (ineligibility_reason = 'technical_failure' AND duration_seconds >= 0)
          OR (ineligibility_reason = 'previous_episode' AND duration_seconds >= 0)
        )
      )
    ) IS TRUE)
);
--> statement-breakpoint
CREATE UNIQUE INDEX device_call_evidence_replay_uidx
  ON device_call_evidence (agent_device_id, call_log_id);
--> statement-breakpoint
CREATE INDEX device_call_evidence_session_idx
  ON device_call_evidence (session_id, created_at);
--> statement-breakpoint
CREATE FUNCTION device_call_evidence_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  session_state text;
  session_episode uuid;
  lead_episode uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'device evidence is append-only';
  END IF;
  IF NEW.observed_destination_digits IS NULL
     OR NEW.observed_destination_digits IS DISTINCT FROM personal_sim_destination_digits(NEW.observed_destination_digits) THEN
    RAISE EXCEPTION 'observed destination is empty or not normalized';
  END IF;
  SELECT s.state, s.assignment_episode_id, l.assignment_episode_id
    INTO session_state, session_episode, lead_episode
  FROM call_attempt_sessions s
  JOIN leads l ON l.id = s.lead_id
  WHERE s.id = NEW.session_id
    AND s.org_id = NEW.org_id
    AND s.lead_id = NEW.lead_id
    AND s.actor_user_id = NEW.actor_user_id
    AND s.agent_device_id = NEW.agent_device_id
    AND s.assignment_episode_id IS NOT DISTINCT FROM NEW.assignment_episode_id
    AND s.destination_digits = NEW.observed_destination_digits
    AND NEW.normalized_call_start >= s.created_at - interval '2 minutes'
    AND NEW.normalized_call_start < s.expires_at + interval '2 minutes'
    AND NEW.duration_seconds <= 14400
    AND NEW.contact_receipt_at >= s.created_at
    AND NEW.contact_receipt_at <= s.evidence_accept_until;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'evidence does not match the original session, destination, device, episode, or acceptance window';
  END IF;
  IF session_state = 'authorized'
     AND lead_episode IS NOT DISTINCT FROM session_episode THEN
    IF NEW.ineligibility_reason = 'previous_episode' THEN
      RAISE EXCEPTION 'current episode cannot be stored as previous episode';
    END IF;
    RETURN NEW;
  END IF;
  IF lead_episode IS DISTINCT FROM session_episode
     AND session_state IN ('superseded', 'expired', 'consumed')
     AND NEW.eligible = false
     AND NEW.ineligibility_reason = 'previous_episode' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'evidence is not current authorized evidence or retained previous-episode history';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER device_call_evidence_guard_trg
  BEFORE INSERT OR UPDATE OR DELETE ON device_call_evidence
  FOR EACH ROW EXECUTE FUNCTION device_call_evidence_guard();
--> statement-breakpoint
CREATE TABLE lead_assignment_escalations (
  assignment_episode_id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations (id),
  lead_id uuid NOT NULL REFERENCES leads (id),
  assignee_user_id uuid NOT NULL,
  schedule_version integer NOT NULL,
  schedule_snapshot jsonb NOT NULL,
  started_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  escalated_at timestamptz,
  missing_manager_at timestamptz,
  notification_id uuid REFERENCES notifications (id) ON DELETE SET NULL,
  notification_delivered_at timestamptz,
  escalation_manager_id uuid,
  notification_retry_at timestamptz,
  notification_attempt_count integer NOT NULL DEFAULT 0,
  contact_evidence_id uuid REFERENCES device_call_evidence (id),
  contact_receipt_at timestamptz,
  contact_processed_at timestamptz,
  contact_classification text,
  resolved_at timestamptz,
  resolution_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lead_assignment_escalations_snapshot_check
    CHECK ((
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
      AND (schedule_snapshot ->> 'version') ~ '^[0-9]+$'
      AND (schedule_snapshot ->> 'version')::integer = schedule_version
    ) IS TRUE),
  CONSTRAINT lead_assignment_escalations_due_check
    CHECK ((due_at > started_at) IS TRUE),
  CONSTRAINT lead_assignment_escalations_attempt_check
    CHECK ((notification_attempt_count >= 0) IS TRUE),
  CONSTRAINT lead_assignment_escalations_escalated_after_due_check
    CHECK ((escalated_at IS NULL OR escalated_at >= due_at) IS TRUE),
  CONSTRAINT lead_assignment_escalations_retry_after_missing_manager_check
    CHECK ((
      notification_retry_at IS NULL
      OR (
        missing_manager_at IS NOT NULL
        AND notification_retry_at >= missing_manager_at
      )
    ) IS TRUE),
  CONSTRAINT lead_assignment_escalations_contact_check
    CHECK ((
      (
        resolved_at IS NULL
        AND resolution_reason IS NULL
        AND contact_evidence_id IS NULL
        AND contact_receipt_at IS NULL
        AND contact_processed_at IS NULL
        AND contact_classification IS NULL
      )
      OR (
        resolved_at IS NOT NULL
        AND resolved_at >= started_at
        AND resolution_reason IN ('reassigned', 'unassigned', 'archived')
        AND contact_evidence_id IS NULL
        AND contact_receipt_at IS NULL
        AND contact_processed_at IS NULL
        AND contact_classification IS NULL
      )
      OR (
        resolution_reason = 'contact_attempt'
        AND contact_classification IS NOT NULL
        AND contact_evidence_id IS NOT NULL
        AND contact_receipt_at IS NOT NULL
        AND contact_processed_at IS NOT NULL
        AND contact_processed_at >= contact_receipt_at
        AND resolved_at IS NOT NULL
        AND resolved_at >= contact_receipt_at
        AND (
          (contact_classification = 'timely' AND contact_receipt_at < due_at AND escalated_at IS NULL)
          OR (contact_classification = 'late' AND contact_receipt_at >= due_at)
        )
      )
    ) IS TRUE),
  CONSTRAINT lead_assignment_escalations_evaluation_check
    CHECK ((
      (
        escalated_at IS NULL
        AND missing_manager_at IS NULL
        AND notification_delivered_at IS NULL
        AND notification_id IS NULL
        AND escalation_manager_id IS NULL
        AND notification_retry_at IS NULL
        AND notification_attempt_count = 0
      )
      OR (
        escalated_at IS NOT NULL
        AND missing_manager_at IS NULL
        AND notification_delivered_at IS NOT NULL
        AND notification_delivered_at >= escalated_at
        AND escalation_manager_id IS NOT NULL
        AND notification_retry_at IS NULL
        AND contact_classification IS DISTINCT FROM 'timely'
      )
      OR (
        escalated_at IS NOT NULL
        AND missing_manager_at IS NOT NULL
        AND missing_manager_at >= escalated_at
        AND resolved_at IS NULL
        AND notification_delivered_at IS NULL
        AND notification_id IS NULL
        AND escalation_manager_id IS NULL
        AND notification_retry_at IS NOT NULL
        AND notification_retry_at >= missing_manager_at
        AND contact_classification IS DISTINCT FROM 'timely'
      )
      OR (
        escalated_at IS NOT NULL
        AND missing_manager_at IS NOT NULL
        AND missing_manager_at >= escalated_at
        AND resolved_at IS NULL
        AND notification_delivered_at IS NULL
        AND notification_id IS NULL
        AND escalation_manager_id IS NULL
        AND notification_retry_at IS NULL
        AND contact_classification IS DISTINCT FROM 'timely'
      )
      OR (
        escalated_at IS NOT NULL
        AND missing_manager_at IS NOT NULL
        AND missing_manager_at >= escalated_at
        AND notification_delivered_at IS NOT NULL
        AND notification_delivered_at >= missing_manager_at
        AND escalation_manager_id IS NOT NULL
        AND notification_retry_at IS NULL
        AND contact_classification IS DISTINCT FROM 'timely'
      )
      OR (
        escalated_at IS NOT NULL
        AND missing_manager_at IS NOT NULL
        AND missing_manager_at >= escalated_at
        AND resolved_at IS NOT NULL
        AND notification_delivered_at IS NULL
        AND notification_id IS NULL
        AND escalation_manager_id IS NULL
        AND notification_retry_at IS NULL
        AND contact_classification IS DISTINCT FROM 'timely'
        AND (
          (resolution_reason = 'contact_attempt' AND contact_classification = 'late')
          OR resolution_reason IN ('reassigned', 'unassigned', 'archived')
        )
      )
    ) IS TRUE)
);
--> statement-breakpoint
CREATE INDEX lead_assignment_escalations_due_idx
  ON lead_assignment_escalations (due_at, assignment_episode_id)
  WHERE escalated_at IS NULL
    AND (
      resolved_at IS NULL
      OR (
        resolution_reason = 'contact_attempt'
        AND contact_classification = 'late'
      )
    );
--> statement-breakpoint
CREATE INDEX lead_assignment_escalations_retry_idx
  ON lead_assignment_escalations (notification_retry_at, assignment_episode_id)
  WHERE resolved_at IS NULL
    AND notification_delivered_at IS NULL
    AND missing_manager_at IS NOT NULL
    AND notification_retry_at IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION lead_assignment_escalations_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  schedule_enabled boolean;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM escalation_schedules s WHERE s.org_id = NEW.org_id
  ) THEN
    RAISE EXCEPTION 'escalation schedule is missing';
  END IF;
  SELECT s.enabled INTO schedule_enabled
  FROM escalation_schedules s
  WHERE s.org_id = NEW.org_id;
  IF NEW.notification_retry_at IS NOT NULL AND schedule_enabled = false THEN
    RAISE EXCEPTION 'recovery cannot be scheduled while escalation is disabled';
  END IF;
  IF NEW.missing_manager_at IS NOT NULL
     AND NEW.resolved_at IS NULL
     AND NEW.notification_delivered_at IS NULL
     AND NEW.notification_retry_at IS NULL
     AND schedule_enabled = true THEN
    RAISE EXCEPTION 'missing-manager recovery requires a retry while escalation is enabled';
  END IF;
  IF NEW.contact_classification = 'timely' AND NEW.escalated_at IS NOT NULL THEN
    RAISE EXCEPTION 'timely contact cannot become an overdue breach';
  END IF;
  IF NEW.resolution_reason = 'contact_attempt' AND NOT EXISTS (
    SELECT 1
    FROM device_call_evidence e
    WHERE e.id = NEW.contact_evidence_id
      AND e.eligible = true
      AND e.org_id = NEW.org_id
      AND e.lead_id = NEW.lead_id
      AND e.actor_user_id = NEW.assignee_user_id
      AND e.assignment_episode_id = NEW.assignment_episode_id
      AND e.contact_receipt_at = NEW.contact_receipt_at
      AND e.observed_destination_digits IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'contact resolution requires eligible evidence for this episode';
  END IF;
  IF NEW.notification_delivered_at IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.notification_delivered_at IS NULL) THEN
    IF NEW.notification_id IS NULL OR NEW.escalation_manager_id IS NULL THEN
      RAISE EXCEPTION 'delivery requires the notification row and manager';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM notifications n
      JOIN users manager ON manager.id = n.user_id
      WHERE n.id = NEW.notification_id
        AND n.user_id = NEW.escalation_manager_id
        AND manager.org_id = NEW.org_id
        AND manager.is_active = true
    ) THEN
      RAISE EXCEPTION 'notification identity does not match the organization and recipient';
    END IF;
  END IF;
  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;
  IF OLD.notification_retry_at IS NOT NULL
     AND NEW.notification_retry_at IS NULL
     AND NEW.resolved_at IS NULL
     AND schedule_enabled = true THEN
    RAISE EXCEPTION 'recovery retry cannot be cleared while escalation is enabled';
  END IF;
  IF OLD.notification_retry_at IS NOT NULL
     AND NEW.notification_retry_at IS NOT NULL
     AND NEW.notification_retry_at < OLD.notification_retry_at THEN
    RAISE EXCEPTION 'notification retry cannot move backward';
  END IF;
  IF NEW.org_id IS DISTINCT FROM OLD.org_id
     OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
     OR NEW.assignee_user_id IS DISTINCT FROM OLD.assignee_user_id
     OR NEW.assignment_episode_id IS DISTINCT FROM OLD.assignment_episode_id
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
     OR (OLD.contact_evidence_id IS NOT NULL AND NEW.contact_evidence_id IS DISTINCT FROM OLD.contact_evidence_id)
     OR (OLD.resolved_at IS NOT NULL AND NEW.resolved_at IS DISTINCT FROM OLD.resolved_at)
     OR (OLD.resolution_reason IS NOT NULL AND NEW.resolution_reason IS DISTINCT FROM OLD.resolution_reason)
     OR NEW.notification_attempt_count < OLD.notification_attempt_count
     OR (
       OLD.notification_delivered_at IS NOT NULL
       AND (
         (NEW.notification_id IS NOT NULL AND NEW.notification_id IS DISTINCT FROM OLD.notification_id)
         OR NEW.notification_retry_at IS NOT NULL
       )
     )
     OR (NEW.notification_id IS NOT NULL AND NEW.notification_delivered_at IS NULL)
     OR (
       OLD.escalated_at IS NOT NULL
       AND OLD.notification_delivered_at IS NULL
       AND OLD.resolved_at IS NOT NULL
       AND (
         NEW.notification_delivered_at IS DISTINCT FROM OLD.notification_delivered_at
         OR NEW.notification_id IS DISTINCT FROM OLD.notification_id
         OR NEW.escalation_manager_id IS DISTINCT FROM OLD.escalation_manager_id
         OR NEW.notification_retry_at IS DISTINCT FROM OLD.notification_retry_at
       )
     )
  THEN
    RAISE EXCEPTION 'assignment escalation history is immutable';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER lead_assignment_escalations_guard_trg
  BEFORE INSERT OR UPDATE ON lead_assignment_escalations
  FOR EACH ROW EXECUTE FUNCTION lead_assignment_escalations_guard();
--> statement-breakpoint
ALTER TABLE call_records
  ADD COLUMN call_attempt_session_id uuid;
--> statement-breakpoint
ALTER TABLE call_records
  ADD CONSTRAINT call_records_session_fk
  FOREIGN KEY (call_attempt_session_id) REFERENCES call_attempt_sessions (id) NOT VALID;
--> statement-breakpoint
ALTER TABLE call_records VALIDATE CONSTRAINT call_records_session_fk;
--> statement-breakpoint
CREATE UNIQUE INDEX call_records_session_uidx
  ON call_records (call_attempt_session_id)
  WHERE call_attempt_session_id IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION call_records_session_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  linking boolean;
  session_digits text;
  record_digits text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.call_attempt_session_id IS NOT NULL THEN
    IF NEW.call_attempt_session_id IS DISTINCT FROM OLD.call_attempt_session_id THEN
      RAISE EXCEPTION 'call record session link is immutable';
    END IF;
    IF NEW.org_id IS DISTINCT FROM OLD.org_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.phone_number IS DISTINCT FROM OLD.phone_number
       OR (NEW.lead_id IS DISTINCT FROM OLD.lead_id AND NEW.lead_id IS NOT NULL) THEN
      RAISE EXCEPTION 'linked call identity cannot move to an unrelated value';
    END IF;
  END IF;
  IF NEW.call_attempt_session_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    linking := true;
  ELSE
    linking := OLD.call_attempt_session_id IS NULL;
  END IF;
  SELECT personal_sim_destination_digits(s.destination_e164)
    INTO session_digits
  FROM call_attempt_sessions s
  WHERE s.id = NEW.call_attempt_session_id;
  record_digits := personal_sim_destination_digits(NEW.phone_number);
  IF session_digits IS NULL OR record_digits IS NULL OR session_digits IS DISTINCT FROM record_digits THEN
    RAISE EXCEPTION 'call record destination does not match the session';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM call_attempt_sessions s
    JOIN leads l ON l.id = s.lead_id
    WHERE s.id = NEW.call_attempt_session_id
      AND s.org_id = NEW.org_id
      AND s.actor_user_id = NEW.user_id
      AND s.destination_digits = record_digits
      AND (NEW.lead_id IS NULL OR s.lead_id = NEW.lead_id)
      AND (
        NOT linking
        OR (
          s.state = 'authorized'
          AND s.operational_link_committed = false
          AND l.assignment_episode_id IS NOT DISTINCT FROM s.assignment_episode_id
          AND NEW.lead_id = s.lead_id
        )
      )
  ) THEN
    RAISE EXCEPTION 'call record session link does not match the authorized session';
  END IF;
  IF linking THEN
    UPDATE call_attempt_sessions
    SET operational_link_committed = true
    WHERE id = NEW.call_attempt_session_id
      AND operational_link_committed = false;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'session already has an operational call record';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER call_records_session_identity_trg
  BEFORE INSERT OR UPDATE OF call_attempt_session_id, org_id, lead_id, user_id, phone_number
  ON call_records
  FOR EACH ROW EXECUTE FUNCTION call_records_session_identity();
