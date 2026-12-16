BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '120s';

ALTER TABLE call_attempt_sessions
  ADD COLUMN origin text NOT NULL DEFAULT 'sales_lead',
  ADD COLUMN contact_pool_id uuid REFERENCES contact_pool (contact_id),
  ADD COLUMN calling_data_record_id uuid REFERENCES agent_calling_data (record_id),
  ADD COLUMN sim_subscription_id text;

ALTER TABLE call_attempt_sessions
  ADD CONSTRAINT call_attempt_sessions_origin_check
  CHECK ((
    (origin = 'sales_lead'
      AND lead_id IS NOT NULL
      AND assignment_episode_id IS NOT NULL
      AND contact_pool_id IS NULL
      AND calling_data_record_id IS NULL)
    OR
    (origin = 'data_centre'
      AND lead_id IS NULL
      AND assignment_episode_id IS NULL
      AND contact_pool_id IS NOT NULL
      AND calling_data_record_id IS NOT NULL)
  ) IS TRUE) NOT VALID;

ALTER TABLE call_attempt_sessions
  VALIDATE CONSTRAINT call_attempt_sessions_origin_check;

ALTER TABLE call_attempt_sessions ALTER COLUMN lead_id DROP NOT NULL;
ALTER TABLE call_attempt_sessions ALTER COLUMN assignment_episode_id DROP NOT NULL;

CREATE UNIQUE INDEX call_attempt_sessions_one_authorized_contact_uidx
  ON call_attempt_sessions (contact_pool_id)
  WHERE state = 'authorized' AND contact_pool_id IS NOT NULL;

CREATE INDEX call_attempt_sessions_contact_idx
  ON call_attempt_sessions (actor_user_id, contact_pool_id, created_at);

ALTER TABLE device_call_evidence
  ADD COLUMN origin text NOT NULL DEFAULT 'sales_lead',
  ADD COLUMN contact_pool_id uuid REFERENCES contact_pool (contact_id),
  ADD COLUMN calling_data_record_id uuid REFERENCES agent_calling_data (record_id);

ALTER TABLE device_call_evidence
  ADD CONSTRAINT device_call_evidence_origin_check
  CHECK ((
    (origin = 'sales_lead'
      AND lead_id IS NOT NULL AND assignment_episode_id IS NOT NULL
      AND contact_pool_id IS NULL AND calling_data_record_id IS NULL)
    OR
    (origin = 'data_centre'
      AND lead_id IS NULL AND assignment_episode_id IS NULL
      AND contact_pool_id IS NOT NULL AND calling_data_record_id IS NOT NULL)
  ) IS TRUE) NOT VALID;

ALTER TABLE device_call_evidence VALIDATE CONSTRAINT device_call_evidence_origin_check;
ALTER TABLE device_call_evidence ALTER COLUMN lead_id DROP NOT NULL;
ALTER TABLE device_call_evidence ALTER COLUMN assignment_episode_id DROP NOT NULL;

ALTER TABLE device_call_evidence DROP CONSTRAINT device_call_evidence_direction_check;
ALTER TABLE device_call_evidence
  ADD CONSTRAINT device_call_evidence_direction_check
  CHECK ((
    (origin = 'sales_lead' AND direction = 'outgoing')
    OR (origin = 'data_centre' AND direction IN ('incoming', 'outgoing'))
  ) IS TRUE);

ALTER TABLE device_call_evidence DROP CONSTRAINT device_call_evidence_eligible_check;
ALTER TABLE device_call_evidence
  ADD CONSTRAINT device_call_evidence_eligible_check
  CHECK ((
    (eligible = true AND direction = 'outgoing' AND duration_seconds > 0
      AND ineligibility_reason IS NULL)
    OR
    (eligible = false AND ineligibility_reason IS NOT NULL AND (
      (ineligibility_reason = 'zero_duration' AND duration_seconds = 0)
      OR (ineligibility_reason = 'missed' AND direction = 'incoming' AND duration_seconds = 0)
      OR (ineligibility_reason = 'incoming' AND direction = 'incoming')
      OR (ineligibility_reason = 'technical_failure' AND duration_seconds >= 0)
      OR (ineligibility_reason = 'previous_episode' AND duration_seconds >= 0
          AND lead_id IS NOT NULL)
    ))
  ) IS TRUE);

ALTER TABLE call_records
  ADD COLUMN origin text NOT NULL DEFAULT 'sales_lead',
  ADD COLUMN contact_pool_id uuid REFERENCES contact_pool (contact_id),
  ADD COLUMN calling_data_record_id uuid REFERENCES agent_calling_data (record_id),
  ADD COLUMN contact_call_log_id uuid REFERENCES contact_call_logs (log_id);

ALTER TABLE call_records
  ADD CONSTRAINT call_records_origin_check
  CHECK ((
    (origin = 'sales_lead'
      AND contact_pool_id IS NULL
      AND calling_data_record_id IS NULL
      AND contact_call_log_id IS NULL)
    OR
    (origin = 'data_centre'
      AND lead_id IS NULL
      AND contact_pool_id IS NOT NULL
      AND calling_data_record_id IS NOT NULL)
  ) IS TRUE) NOT VALID;

ALTER TABLE call_records VALIDATE CONSTRAINT call_records_origin_check;

CREATE UNIQUE INDEX call_records_contact_log_uidx
  ON call_records (contact_call_log_id)
  WHERE contact_call_log_id IS NOT NULL;

CREATE INDEX call_records_contact_pool_idx
  ON call_records (org_id, contact_pool_id, started_at)
  WHERE contact_pool_id IS NOT NULL;

CREATE OR REPLACE FUNCTION call_attempt_sessions_guard() RETURNS trigger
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
    IF NEW.origin = 'sales_lead' THEN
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
    ELSIF NEW.origin = 'data_centre' THEN
      PERFORM 1
      FROM agent_calling_data
      WHERE record_id = NEW.calling_data_record_id
        AND org_id = NEW.org_id
      FOR UPDATE;
      IF NOT EXISTS (
        SELECT 1
        FROM agent_calling_data ac
        JOIN contact_pool cp ON cp.contact_id = ac.contact_pool_id
        JOIN users actor ON actor.id = NEW.actor_user_id
        JOIN agent_devices d ON d.id = NEW.agent_device_id
        WHERE ac.record_id = NEW.calling_data_record_id
          AND ac.org_id = NEW.org_id
          AND ac.contact_pool_id = NEW.contact_pool_id
          AND ac.agent_id = NEW.actor_user_id
          AND ac.deleted_at IS NULL
          AND ac.status IN ('pending', 'callback', 'retry')
          AND personal_sim_destination_digits(ac.phone) = NEW.destination_digits
          AND cp.contact_id = NEW.contact_pool_id
          AND cp.org_id = NEW.org_id
          AND actor.org_id = NEW.org_id
          AND actor.is_active = true
          AND actor.role = 'agent'
          AND d.user_id = NEW.actor_user_id
          AND d.installation_id IS NOT NULL
          AND d.installation_id = NEW.installation_id
      ) THEN
        RAISE EXCEPTION 'session identity does not match the Data Centre contact, actor, and device';
      END IF;
    ELSE
      RAISE EXCEPTION 'unknown call session origin';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.org_id IS DISTINCT FROM OLD.org_id
     OR NEW.origin IS DISTINCT FROM OLD.origin
     OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
     OR NEW.contact_pool_id IS DISTINCT FROM OLD.contact_pool_id
     OR NEW.calling_data_record_id IS DISTINCT FROM OLD.calling_data_record_id
     OR NEW.actor_user_id IS DISTINCT FROM OLD.actor_user_id
     OR NEW.assignment_episode_id IS DISTINCT FROM OLD.assignment_episode_id
     OR NEW.agent_device_id IS DISTINCT FROM OLD.agent_device_id
     OR NEW.installation_id IS DISTINCT FROM OLD.installation_id
     OR NEW.sim_subscription_id IS DISTINCT FROM OLD.sim_subscription_id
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

CREATE OR REPLACE FUNCTION device_call_evidence_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  session_state text;
  session_episode uuid;
  lead_episode uuid;
  session_origin text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'device evidence is append-only';
  END IF;
  IF NEW.observed_destination_digits IS NULL
     OR NEW.observed_destination_digits IS DISTINCT FROM personal_sim_destination_digits(NEW.observed_destination_digits) THEN
    RAISE EXCEPTION 'observed destination is empty or not normalized';
  END IF;
  IF NEW.direction NOT IN ('incoming', 'outgoing') THEN
    RAISE EXCEPTION 'evidence direction must be incoming or outgoing';
  END IF;
  SELECT s.state, s.assignment_episode_id, s.origin, l.assignment_episode_id
    INTO session_state, session_episode, session_origin, lead_episode
  FROM call_attempt_sessions s
  LEFT JOIN leads l ON l.id = s.lead_id
  WHERE s.id = NEW.session_id
    AND s.org_id = NEW.org_id
    AND s.actor_user_id = NEW.actor_user_id
    AND s.agent_device_id = NEW.agent_device_id
    AND s.destination_digits = NEW.observed_destination_digits
    AND s.lead_id IS NOT DISTINCT FROM NEW.lead_id
    AND s.assignment_episode_id IS NOT DISTINCT FROM NEW.assignment_episode_id
    AND s.origin = NEW.origin
    AND s.contact_pool_id IS NOT DISTINCT FROM NEW.contact_pool_id
    AND s.calling_data_record_id IS NOT DISTINCT FROM NEW.calling_data_record_id
    AND NEW.normalized_call_start >= s.created_at - interval '2 minutes'
    AND NEW.normalized_call_start < s.expires_at + interval '2 minutes'
    AND NEW.duration_seconds <= 14400
    AND NEW.contact_receipt_at >= s.created_at
    AND NEW.contact_receipt_at <= s.evidence_accept_until;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'evidence does not match the original session, destination, device, origin, or acceptance window';
  END IF;
  IF session_origin = 'data_centre' THEN
    IF NEW.ineligibility_reason = 'previous_episode' THEN
      RAISE EXCEPTION 'a Data Centre call has no lead episode';
    END IF;
    IF NEW.direction = 'incoming' AND NEW.eligible THEN
      RAISE EXCEPTION 'an incoming Data Centre call cannot satisfy the outbound contact';
    END IF;
    IF session_state IN ('authorized', 'consumed', 'expired', 'superseded') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Data Centre evidence requires the original session';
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

CREATE OR REPLACE FUNCTION call_records_session_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  linking boolean;
  session_digits text;
  record_digits text;
  session_origin text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.call_attempt_session_id IS NOT NULL THEN
    IF NEW.call_attempt_session_id IS DISTINCT FROM OLD.call_attempt_session_id
       OR NEW.origin IS DISTINCT FROM OLD.origin
       OR NEW.contact_pool_id IS DISTINCT FROM OLD.contact_pool_id
       OR NEW.calling_data_record_id IS DISTINCT FROM OLD.calling_data_record_id
       OR NEW.contact_call_log_id IS DISTINCT FROM OLD.contact_call_log_id THEN
      RAISE EXCEPTION 'call record session link is immutable';
    END IF;
    IF NEW.org_id IS DISTINCT FROM OLD.org_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.phone_number IS DISTINCT FROM OLD.phone_number
       OR (NEW.lead_id IS DISTINCT FROM OLD.lead_id AND NEW.lead_id IS NOT NULL) THEN
      RAISE EXCEPTION 'linked call identity cannot move to an unrelated value';
    END IF;
  END IF;
  IF NEW.origin = 'data_centre' AND NEW.call_attempt_session_id IS NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM contact_call_logs c
      WHERE c.log_id = NEW.contact_call_log_id
        AND c.org_id = NEW.org_id
        AND c.agent_id = NEW.user_id
        AND c.contact_id = NEW.contact_pool_id
        AND c.record_id IS NOT DISTINCT FROM NEW.calling_data_record_id
    ) THEN
      RAISE EXCEPTION 'a Data Centre call needs its original contact log';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.call_attempt_session_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    linking := true;
  ELSE
    linking := OLD.call_attempt_session_id IS NULL;
  END IF;
  SELECT s.origin, personal_sim_destination_digits(s.destination_e164)
    INTO session_origin, session_digits
  FROM call_attempt_sessions s
  WHERE s.id = NEW.call_attempt_session_id;
  record_digits := personal_sim_destination_digits(NEW.phone_number);
  IF session_digits IS NULL OR record_digits IS NULL OR session_digits IS DISTINCT FROM record_digits THEN
    RAISE EXCEPTION 'call record destination does not match the session';
  END IF;
  IF session_origin = 'data_centre' THEN
    IF NEW.origin IS DISTINCT FROM 'data_centre' OR NEW.lead_id IS NOT NULL THEN
      RAISE EXCEPTION 'a Data Centre session cannot be stored as a sales-lead call';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM call_attempt_sessions s
      JOIN agent_calling_data ac ON ac.record_id = s.calling_data_record_id
      WHERE s.id = NEW.call_attempt_session_id
        AND s.org_id = NEW.org_id
        AND s.actor_user_id = NEW.user_id
        AND s.contact_pool_id = NEW.contact_pool_id
        AND s.calling_data_record_id = NEW.calling_data_record_id
        -- The session actor remains the caller if the contact owner changes.
        AND s.destination_digits = record_digits
        AND (
          NOT linking
          OR (
            ac.deleted_at IS NULL
            AND ac.status IN ('pending', 'callback', 'retry')
            AND personal_sim_destination_digits(ac.phone) = record_digits
            AND s.state = 'authorized'
            AND s.operational_link_committed = false
          )
        )
    ) THEN
      RAISE EXCEPTION 'call record does not match the authorized Data Centre session';
    END IF;
  ELSE
    IF NEW.origin IS DISTINCT FROM 'sales_lead' THEN
      RAISE EXCEPTION 'a sales-lead session cannot be stored as a Data Centre call';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM call_attempt_sessions s
      JOIN leads l ON l.id = s.lead_id
      WHERE s.id = NEW.call_attempt_session_id
        AND s.org_id = NEW.org_id
        AND s.actor_user_id = NEW.user_id
        AND s.destination_digits = record_digits
        AND NEW.contact_pool_id IS NULL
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

DROP TRIGGER call_records_session_identity_trg ON call_records;
CREATE TRIGGER call_records_session_identity_trg
  BEFORE INSERT OR UPDATE OF call_attempt_session_id, org_id, lead_id, user_id, phone_number,
    origin, contact_pool_id, calling_data_record_id, contact_call_log_id
  ON call_records
  FOR EACH ROW EXECUTE FUNCTION call_records_session_identity();

COMMIT;
