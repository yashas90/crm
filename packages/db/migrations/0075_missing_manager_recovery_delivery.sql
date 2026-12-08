-- Proposed migration 0075. Not applied. Not registered in the Drizzle journal.
-- Applied migration 0074 is unchanged.
--
-- D-3C-10 requires one later internal notice when a manager appears while the
-- episode is still unresolved and escalation is enabled. The evaluation check
-- already allows that delivered row with notification_retry_at null.
-- lead_assignment_escalations_guard rejects the only update that reaches it:
-- clearing notification_retry_at while resolved_at is null and the schedule
-- is enabled. SQLSTATE P0001, message
-- "recovery retry cannot be cleared while escalation is enabled".
--
-- The added predicate keeps that rejection when no delivery is being recorded.
-- Clearing the retry without a notice, while unresolved and enabled, still fails.
-- Disable, contact resolution, reassignment, unassignment, and archive still
-- clear the retry through their existing conditions.

CREATE OR REPLACE FUNCTION lead_assignment_escalations_guard() RETURNS trigger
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
     AND NEW.notification_delivered_at IS NULL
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
