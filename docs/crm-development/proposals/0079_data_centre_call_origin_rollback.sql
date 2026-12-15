BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '120s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM call_attempt_sessions WHERE origin = 'data_centre')
     OR EXISTS (SELECT 1 FROM device_call_evidence WHERE origin = 'data_centre')
     OR EXISTS (SELECT 1 FROM call_records WHERE origin = 'data_centre')
     OR EXISTS (SELECT 1 FROM device_call_evidence WHERE direction = 'incoming') THEN
    RAISE EXCEPTION 'rollback refused: data_centre or incoming evidence history exists';
  END IF;
END $$;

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

CREATE OR REPLACE FUNCTION device_call_evidence_guard() RETURNS trigger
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

CREATE OR REPLACE FUNCTION call_records_session_identity() RETURNS trigger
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

DROP TRIGGER call_records_session_identity_trg ON call_records;
CREATE TRIGGER call_records_session_identity_trg
  BEFORE INSERT OR UPDATE OF call_attempt_session_id, org_id, lead_id, user_id, phone_number
  ON call_records
  FOR EACH ROW EXECUTE FUNCTION call_records_session_identity();

ALTER TABLE device_call_evidence DROP CONSTRAINT device_call_evidence_direction_check;
ALTER TABLE device_call_evidence
  ADD CONSTRAINT device_call_evidence_direction_check
  CHECK ((direction = 'outgoing') IS TRUE);

ALTER TABLE device_call_evidence DROP CONSTRAINT device_call_evidence_eligible_check;
ALTER TABLE device_call_evidence
  ADD CONSTRAINT device_call_evidence_eligible_check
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
  ) IS TRUE);

DROP INDEX IF EXISTS call_records_contact_pool_idx;
DROP INDEX IF EXISTS call_records_contact_log_uidx;
ALTER TABLE call_records DROP CONSTRAINT IF EXISTS call_records_origin_check;
ALTER TABLE call_records DROP COLUMN IF EXISTS contact_call_log_id;
ALTER TABLE call_records DROP COLUMN IF EXISTS calling_data_record_id;
ALTER TABLE call_records DROP COLUMN IF EXISTS contact_pool_id;
ALTER TABLE call_records DROP COLUMN IF EXISTS origin;

ALTER TABLE device_call_evidence DROP CONSTRAINT IF EXISTS device_call_evidence_origin_check;
ALTER TABLE device_call_evidence DROP COLUMN IF EXISTS calling_data_record_id;
ALTER TABLE device_call_evidence DROP COLUMN IF EXISTS contact_pool_id;
ALTER TABLE device_call_evidence DROP COLUMN IF EXISTS origin;
ALTER TABLE device_call_evidence ALTER COLUMN lead_id SET NOT NULL;
ALTER TABLE device_call_evidence ALTER COLUMN assignment_episode_id SET NOT NULL;

DROP INDEX IF EXISTS call_attempt_sessions_contact_idx;
DROP INDEX IF EXISTS call_attempt_sessions_one_authorized_contact_uidx;
ALTER TABLE call_attempt_sessions DROP CONSTRAINT IF EXISTS call_attempt_sessions_origin_check;
ALTER TABLE call_attempt_sessions DROP COLUMN IF EXISTS sim_subscription_id;
ALTER TABLE call_attempt_sessions DROP COLUMN IF EXISTS calling_data_record_id;
ALTER TABLE call_attempt_sessions DROP COLUMN IF EXISTS contact_pool_id;
ALTER TABLE call_attempt_sessions DROP COLUMN IF EXISTS origin;
ALTER TABLE call_attempt_sessions ALTER COLUMN lead_id SET NOT NULL;
ALTER TABLE call_attempt_sessions ALTER COLUMN assignment_episode_id SET NOT NULL;

COMMIT;
