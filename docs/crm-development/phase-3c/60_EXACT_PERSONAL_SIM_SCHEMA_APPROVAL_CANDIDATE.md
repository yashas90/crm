# Exact personal SIM schema candidate

Unapplied. Migration `0074_personal_sim_calling` is not created. `packages/db` is not edited. D-3C-01 through D-3C-15 stay approved. Phase 3C.1R stays conditionally accepted for local development only.

This revision corrects the independent review of hash `fdf7378312ee3e7ae2612339a06a36b6110479aa92376599461f5af1e4c4ec11`. No management decision is reopened. No D-3C-16 is added.

## Corrections

| Review item | Correction |
|-------------|------------|
| Session link cleared before the immutability check | `call_records_session_identity` rejects a non-null to null change, and a non-null to different session, before the null return |
| Universal last-10 match | `personal_sim_destination_digits` keeps Indian 10-digit, `91`, and `+91` equivalent, and compares every other number by its full digits |
| CHECK treats UNKNOWN as success | Every CHECK in the four new tables is wrapped as `(expression) IS TRUE` |
| User and device foreign keys | Actor, assignee, manager, and device ids are not foreign keys. Insert triggers require the rows to exist. Later user delete and device cascade do not rewrite or delete history |
| Session insert | The session trigger checks lead, organization, current assignee, current episode, device owner, and installation together |
| Evidence destination | `observed_destination_digits` must equal the session's canonical digits. A mismatch is not stored |
| Disabled recovery | An unresolved missing-manager row may have `notification_retry_at` null only while the schedule is disabled |
| Session states | `authorized` may become `consumed`, `superseded`, or `expired`. Terminal rows cannot change device, state, or closure |
| Late contact then reassignment | The late resolution cannot be rewritten. The first notice still goes to the original assignee's eligible manager. It does not go to the new owner's manager |
| Call deletion reopening the unique index | `operational_link_committed` is set once on the session and is not cleared by deleting `call_records` |
| Runner | Tracking schema and table are created outside the migration transaction. Pending SQL and the hash insert are inside it. `pnpm db:migrate` does not call the safety guard |
| Rollback | Preconditions name all four new tables and session-linked call rows. The rollback transaction deletes only the 0074 tracking row |

## Identity and privacy

`personal_sim_destination_digits` is the only comparison used by these triggers. `phoneLast10Digits` in `apps/api/src/lib/leadPhone.ts` remains the lead-duplicate helper. This candidate does not change that helper or lead duplicate rules.

Indian equality is a 10-digit national number whose first digit is 6, 7, 8, or 9. `9876543210`, `919876543210`, and `+91 98765 43210` all become `9876543210`. Any other number is its full digit string, length 8 through 15, with no leading zero. Empty, invalid Indian, and mismatched country codes return no value and the insert fails. Last-10 comparison is not used.

`observed_destination_digits` stores that canonical value only when it equals the issued session. An unrelated personal number fails the insert and is not stored. The column is not a raw call-log payload. There is no bulk call-log collection and no unmatched incoming row. D-3C-15 is unchanged: previous-episode evidence uses the same destination check and stays ineligible. Positive duration does not prove a person answered. The public call log cannot prove a technical failure against duration 0.

Organization and lead foreign keys prove those two rows exist. They do not prove the actor, episode, or device. The session insert trigger joins `leads`, `users`, and `agent_devices` for that. Permission strings stay in the service. The trigger `SELECT` does not lock. The service takes the locks below.

`deleteWithLeadReassignment` deactivates the user and then `DELETE`s `users`. `agent_devices.user_id` is `ON DELETE CASCADE`. Migrations 0063 and 0066 exist so user foreign keys do not block that delete. These four tables therefore have no foreign key to `users` or `agent_devices`. A later delete leaves the stored uuid in place. It does not cascade evidence, sessions, or escalations, and it does not null the actor.

`hardDeleteLead` deletes the lead after detaching operational rows. Sessions, evidence, and escalations reference `leads` with `ON DELETE NO ACTION`. A lead that has any of those rows cannot be purged. That preserves history. The implementation batch must let that foreign-key failure stand. It must not delete the history to make the purge succeed. This is the approved immutability rule applied to an existing purge function, not a new business decision.

Product code does not delete `call_records`. `purgeExpiredLeads` sets `lead_id` null. A linked row may become lead-less and may not move to a different lead. Seed and the performance test delete call rows. That delete does not clear `operational_link_committed`, so the session cannot receive a second operational row. The partial unique index still allows only one live row. Metrics, `MIN_TALK_SECONDS`, `answeredCallFilter`, talk time, TCF, incentives, targets, and leaderboards are unchanged.

## Lifecycle

`resolved_at` finishes the contact obligation or records reassignment, unassignment, or archive. It does not finish the first notice.

The due index is `escalated_at IS NULL` and either unresolved or late `contact_attempt`. The recovery index also requires `resolved_at IS NULL`, `notification_retry_at IS NOT NULL`, and no delivery. A paused recovery row has the retry null, so it is not selected.

Disable does not resolve contact, does not change `due_at`, `escalated_at`, `missing_manager_at`, or a committed delivery, and does not send. The escalation trigger allows the retry to be cleared only while `escalation_schedules.enabled` is false, and only when contact is still unresolved. Re-enable sets the retry again, leaves `due_at` and `activated_at` unchanged, and does not create a retrospective timer. While disabled, a non-null retry is rejected.

An unresolved row that is reassigned, unassigned, or archived is removed from the due index by that resolution. A late `contact_attempt` cannot be rewritten. After that late commit, a later reassignment to E2, an archive, or an unassignment does not cancel E1's first notice and does not address it to the new owner. The scheduler sends it once to the eligible manager of the immutable `assignee_user_id`: reporting manager, then general manager, same organization, active user. E2 has its own timer. If that manager no longer exists, the row records `missing_manager_at` and no retry, because contact is already resolved. D-3C-10 recovery still requires unresolved contact. A-to-B-to-A leaves E1's evidence and E1's notice on E1. E3 does not inherit them.

A timely classification cannot gain `escalated_at`. Receipt at `due_at` is late. The evidence transaction does not insert the notice. The scheduler inserts `notifications` and sets `notification_delivered_at` in the same transaction. Do not call `createNotification`. There is no WhatsApp, SMS, email, or push.

The service checks that the recipient is the reporting manager or the general manager. The database checks that the notification user equals `escalation_manager_id`, is active, and belongs to the escalation organization. Those are different checks.

## Session clock

`expires_at = created_at + interval '15 minutes'` and `evidence_accept_until = created_at + interval '7 days'`. Both are `timestamptz` plus an interval. They are 15 minutes and 168 hours, not calendar dates in a timezone. `Asia/Kolkata` has no daylight-saving transition. A start is inside the window when `normalized_call_start >= created_at - interval '2 minutes'` and `normalized_call_start < expires_at + interval '2 minutes'`. Duration is at most 14400 seconds. Receipt is `clock_timestamp()` after the locks and must fall from `created_at` through `evidence_accept_until`. A call that starts inside the window may end after `expires_at`. Device time does not set the receipt.

`authorized` requires a device, an installation id, and no `consumed_at`. `consumed` requires `consumed_at >= created_at`. `superseded` and `expired` require `consumed_at` null. The device id cannot change on any update. A terminal state cannot return to `authorized`. `operational_link_committed` can change only from false to true.

## Schedule

The first enable sets `activated_at` once. A later enable does not clear it. Disable after activation requires `disabled_at`. The trigger rejects an unrecognized timezone by evaluating `now() AT TIME ZONE`. Working days are non-empty unique integers 0 through 6. The service stores the approved initial configuration: `Asia/Kolkata`, Tuesday through Sunday, Monday off, 10:00 through 19:00, deadline 30. The database does not hard-code that calendar. The snapshot's `version` must equal `schedule_version`. There is no holiday calendar.

## Locks

1. `escalation_schedules` when inserting or evaluating a timer.
2. Round-robin rule only inside lead creation, before the lead exists.
3. `leads` `FOR UPDATE`.
4. Follow-up exception or visit only when that transaction updates it.
5. `lead_assignment_escalations` `FOR UPDATE`.
6. `agent_devices` `FOR SHARE`.
7. `call_attempt_sessions` `FOR UPDATE`.
8. `device_call_evidence` insert.
9. `call_records` for the current eligible path.
10. `notifications` in the scheduler transaction only.

No lock is held while the dialer is open. No network call runs while locks are held. Historical evidence does not lock the current escalation and does not insert a notification or a call row.

## Runner

Installed and read, not executed: `drizzle-orm` 0.44.7, `drizzle-kit` 0.31.10, `postgres` driver. `pg` is not installed. `pnpm db:migrate` runs `drizzle-kit migrate`.

`pg-core/dialect.js` creates schema `drizzle` and table `drizzle.__drizzle_migrations` before `session.transaction`. Pending statements and the hash insert run inside `client.begin`. A statement error rolls back the pending SQL and that insert. It does not roll back the earlier `CREATE SCHEMA` or `CREATE TABLE IF NOT EXISTS`. On a database that already completed 0073, those two statements are no-ops.

`readMigrationFiles` splits on the literal `--> statement-breakpoint` and does not split on semicolons. The marker below sits only between complete statements, after each function's closing `$$;`. `migrate` does not read `0000_snapshot.json` and does not call `scripts/assert-safe-database-target.mjs`.

`SET` on another connection does not affect the runner. The first two statements of the future file run on the runner connection, inside its transaction:

```sql
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '120s';
```

Three seconds is the lock wait already used by the Phase 3B PostgreSQL tests. One hundred twenty seconds is the disposable-test statement budget so a stuck build rolls back. Neither value is a business rule.

Future journal row, not written now: idx 74, version 7, tag `0074_personal_sim_calling`, `breakpoints: true`. No snapshot file. Before `pnpm db:migrate`, the execution batch must read `inet_server_addr()`, `inet_server_port()`, `current_database()`, and `current_user` on that same URL and require `127.0.0.1`, port 5434, database `propninja_phase3c_migration_test`, and role `propninja_test_runner`. Do not reuse `propninja_phase3a_test`. Do not change ports 5432 or 5433.

## Rollback

Separately authorized. One transaction. Do not run `drizzle-kit migrate` in it. Preconditions, all required: `escalation_schedules`, `call_attempt_sessions`, `device_call_evidence`, and `lead_assignment_escalations` are empty, and no `call_records.call_attempt_session_id` is non-null. `operational_link_committed` is false on every session because the session table is empty. Do not inspect or delete `agent_call_logs`.

Lock `drizzle.__drizzle_migrations` in `SHARE ROW EXCLUSIVE MODE` before the drops so a concurrent migrate waits. Delete only the tracking row whose `hash` is the SHA-256 of the 0074 SQL file and whose `created_at` is that file's journal `when`. Do not delete any other hash. The repository `_journal.json` is a file. Deleting the database row does not edit that file. After any evidence, session, escalation, delivery, or committed operational link exists, fix forward. Do not delete history to make the rollback fit.

The hash predicate below uses the token `MIGRATION_FILE_SHA256` and the token `JOURNAL_WHEN_MS` because those values do not exist until the file is added. They are not SQL omissions. The execution batch replaces each token with the real file hash and the journal `when` before it runs the approved rollback.

## Forward SQL

```sql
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
```

`ADD COLUMN` holds `ACCESS EXCLUSIVE` until the migration transaction commits. `NOT VALID` then `VALIDATE` in that same transaction does not release it.

## Rollback SQL

```sql
BEGIN;
LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM escalation_schedules)
     OR EXISTS (SELECT 1 FROM call_attempt_sessions)
     OR EXISTS (SELECT 1 FROM device_call_evidence)
     OR EXISTS (SELECT 1 FROM lead_assignment_escalations)
     OR EXISTS (SELECT 1 FROM call_records WHERE call_attempt_session_id IS NOT NULL) THEN
    RAISE EXCEPTION 'rollback refused because history exists';
  END IF;
END $$;
DROP TRIGGER IF EXISTS call_records_session_identity_trg ON call_records;
DROP FUNCTION IF EXISTS call_records_session_identity();
DROP INDEX IF EXISTS call_records_session_uidx;
ALTER TABLE call_records DROP CONSTRAINT IF EXISTS call_records_session_fk;
ALTER TABLE call_records DROP COLUMN IF EXISTS call_attempt_session_id;
DROP TRIGGER IF EXISTS lead_assignment_escalations_guard_trg ON lead_assignment_escalations;
DROP FUNCTION IF EXISTS lead_assignment_escalations_guard();
DROP TABLE IF EXISTS lead_assignment_escalations;
DROP TRIGGER IF EXISTS device_call_evidence_guard_trg ON device_call_evidence;
DROP FUNCTION IF EXISTS device_call_evidence_guard();
DROP TABLE IF EXISTS device_call_evidence;
DROP TRIGGER IF EXISTS call_attempt_sessions_guard_trg ON call_attempt_sessions;
DROP FUNCTION IF EXISTS call_attempt_sessions_guard();
DROP TABLE IF EXISTS call_attempt_sessions;
DROP TRIGGER IF EXISTS escalation_schedules_guard_trg ON escalation_schedules;
DROP FUNCTION IF EXISTS escalation_schedules_guard();
DROP TABLE IF EXISTS escalation_schedules;
DROP FUNCTION IF EXISTS escalation_working_days_valid(smallint[]);
DROP FUNCTION IF EXISTS personal_sim_destination_digits(text);
DELETE FROM drizzle.__drizzle_migrations
WHERE hash = 'MIGRATION_FILE_SHA256'
  AND created_at = JOURNAL_WHEN_MS;
COMMIT;
```

This script is not run by `drizzle-kit migrate`, so it owns `BEGIN` and `COMMIT`. The `DO` block runs before any drop. A non-empty table or a session-linked call row raises, and the transaction aborts before a drop or a tracking delete. `JOURNAL_WHEN_MS` is the journal `when` as `bigint` and is not quoted.

## Drizzle

Triggers, `NOT VALID`, `VALIDATE CONSTRAINT`, and `SET LOCAL` stay in SQL. Do not generate this until the migration is approved.

```ts
export const escalationSchedules = pgTable(
  "escalation_schedules",
  {
    orgId: uuid("org_id").primaryKey().references(() => organizations.id),
    enabled: boolean("enabled").notNull().default(false),
    timezone: text("timezone").notNull(),
    workingDays: smallint("working_days").array().notNull(),
    opensAt: time("opens_at").notNull(),
    closesAt: time("closes_at").notNull(),
    deadlineWorkingMinutes: integer("deadline_working_minutes").notNull(),
    activatedAt: timestamp("activated_at", { withTimezone: true, mode: "date" }),
    disabledAt: timestamp("disabled_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    check("escalation_schedules_days_check", sql`((escalation_working_days_valid(${table.workingDays})) IS TRUE)`),
    check("escalation_schedules_window_check", sql`((${table.opensAt} < ${table.closesAt}) IS TRUE)`),
    check("escalation_schedules_deadline_check", sql`((${table.deadlineWorkingMinutes} = 30) IS TRUE)`),
    check(
      "escalation_schedules_activation_check",
      sql`((
        (${table.enabled} = false AND ${table.activatedAt} IS NULL AND ${table.disabledAt} IS NULL)
        OR (${table.enabled} = true AND ${table.activatedAt} IS NOT NULL)
        OR (${table.enabled} = false AND ${table.activatedAt} IS NOT NULL AND ${table.disabledAt} IS NOT NULL)
      ) IS TRUE)`,
    ),
  ],
);

export const callAttemptSessions = pgTable(
  "call_attempt_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    leadId: uuid("lead_id").notNull().references(() => leads.id),
    actorUserId: uuid("actor_user_id").notNull(),
    assignmentEpisodeId: uuid("assignment_episode_id").notNull(),
    agentDeviceId: uuid("agent_device_id").notNull(),
    installationId: text("installation_id").notNull(),
    destinationE164: text("destination_e164").notNull(),
    destinationDigits: text("destination_digits").notNull(),
    state: text("state").notNull(),
    operationalLinkCommitted: boolean("operational_link_committed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    evidenceAcceptUntil: timestamp("evidence_accept_until", { withTimezone: true, mode: "date" }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    check("call_attempt_sessions_state_check", sql`((${table.state} IN ('authorized', 'superseded', 'expired', 'consumed')) IS TRUE)`),
    check(
      "call_attempt_sessions_window_check",
      sql`((
        ${table.expiresAt} = ${table.createdAt} + interval '15 minutes'
        AND ${table.evidenceAcceptUntil} = ${table.createdAt} + interval '7 days'
        AND (${table.consumedAt} IS NULL OR ${table.consumedAt} >= ${table.createdAt})
      ) IS TRUE)`,
    ),
    check(
      "call_attempt_sessions_device_state_check",
      sql`((
        char_length(${table.installationId}) > 0
        AND (
          (${table.state} = 'authorized' AND ${table.consumedAt} IS NULL)
          OR (${table.state} = 'consumed' AND ${table.consumedAt} IS NOT NULL)
          OR (${table.state} IN ('superseded', 'expired') AND ${table.consumedAt} IS NULL)
        )
      ) IS TRUE)`,
    ),
    uniqueIndex("call_attempt_sessions_one_authorized_uidx").on(table.leadId).where(sql`${table.state} = 'authorized'`),
    index("call_attempt_sessions_device_idx").on(table.agentDeviceId, table.createdAt),
  ],
);

export const deviceCallEvidence = pgTable(
  "device_call_evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id").notNull().references(() => callAttemptSessions.id),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    leadId: uuid("lead_id").notNull().references(() => leads.id),
    actorUserId: uuid("actor_user_id").notNull(),
    assignmentEpisodeId: uuid("assignment_episode_id").notNull(),
    agentDeviceId: uuid("agent_device_id").notNull(),
    callLogId: text("call_log_id").notNull(),
    direction: text("direction").notNull(),
    durationSeconds: integer("duration_seconds").notNull(),
    deviceObservedAt: timestamp("device_observed_at", { withTimezone: true, mode: "date" }).notNull(),
    normalizedCallStart: timestamp("normalized_call_start", { withTimezone: true, mode: "date" }).notNull(),
    observedDestinationDigits: text("observed_destination_digits").notNull(),
    contactReceiptAt: timestamp("contact_receipt_at", { withTimezone: true, mode: "date" }).notNull(),
    eligible: boolean("eligible").notNull(),
    ineligibilityReason: text("ineligibility_reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    check("device_call_evidence_duration_check", sql`((${table.durationSeconds} >= 0 AND ${table.durationSeconds} <= 14400) IS TRUE)`),
    check("device_call_evidence_direction_check", sql`((${table.direction} = 'outgoing') IS TRUE)`),
    check(
      "device_call_evidence_eligible_check",
      sql`((
        (${table.eligible} = true AND ${table.direction} = 'outgoing' AND ${table.durationSeconds} > 0 AND ${table.ineligibilityReason} IS NULL)
        OR (
          ${table.eligible} = false AND ${table.direction} = 'outgoing' AND ${table.ineligibilityReason} IS NOT NULL AND (
            (${table.ineligibilityReason} = 'zero_duration' AND ${table.durationSeconds} = 0)
            OR (${table.ineligibilityReason} = 'technical_failure' AND ${table.durationSeconds} >= 0)
            OR (${table.ineligibilityReason} = 'previous_episode' AND ${table.durationSeconds} >= 0)
          )
        )
      ) IS TRUE)`,
    ),
    uniqueIndex("device_call_evidence_replay_uidx").on(table.agentDeviceId, table.callLogId),
    index("device_call_evidence_session_idx").on(table.sessionId, table.createdAt),
  ],
);

export const leadAssignmentEscalations = pgTable(
  "lead_assignment_escalations",
  {
    assignmentEpisodeId: uuid("assignment_episode_id").primaryKey(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    leadId: uuid("lead_id").notNull().references(() => leads.id),
    assigneeUserId: uuid("assignee_user_id").notNull(),
    scheduleVersion: integer("schedule_version").notNull(),
    scheduleSnapshot: jsonb("schedule_snapshot").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull(),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "date" }).notNull(),
    escalatedAt: timestamp("escalated_at", { withTimezone: true, mode: "date" }),
    missingManagerAt: timestamp("missing_manager_at", { withTimezone: true, mode: "date" }),
    notificationId: uuid("notification_id").references(() => notifications.id, { onDelete: "set null" }),
    notificationDeliveredAt: timestamp("notification_delivered_at", { withTimezone: true, mode: "date" }),
    escalationManagerId: uuid("escalation_manager_id"),
    notificationRetryAt: timestamp("notification_retry_at", { withTimezone: true, mode: "date" }),
    notificationAttemptCount: integer("notification_attempt_count").notNull().default(0),
    contactEvidenceId: uuid("contact_evidence_id").references(() => deviceCallEvidence.id),
    contactReceiptAt: timestamp("contact_receipt_at", { withTimezone: true, mode: "date" }),
    contactProcessedAt: timestamp("contact_processed_at", { withTimezone: true, mode: "date" }),
    contactClassification: text("contact_classification"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
    resolutionReason: text("resolution_reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "lead_assignment_escalations_snapshot_check",
      sql`((
        jsonb_typeof(${table.scheduleSnapshot}) = 'object'
        AND ${table.scheduleSnapshot} ? 'timezone'
        AND ${table.scheduleSnapshot} ? 'working_days'
        AND ${table.scheduleSnapshot} ? 'opens_at'
        AND ${table.scheduleSnapshot} ? 'closes_at'
        AND ${table.scheduleSnapshot} ? 'version'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'timezone') = 'string'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'working_days') = 'array'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'opens_at') = 'string'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'closes_at') = 'string'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'version') = 'number'
        AND (${table.scheduleSnapshot} ->> 'version') ~ '^[0-9]+$'
        AND (${table.scheduleSnapshot} ->> 'version')::integer = ${table.scheduleVersion}
      ) IS TRUE)`,
    ),
    check("lead_assignment_escalations_due_check", sql`((${table.dueAt} > ${table.startedAt}) IS TRUE)`),
    check("lead_assignment_escalations_attempt_check", sql`((${table.notificationAttemptCount} >= 0) IS TRUE)`),
    check(
      "lead_assignment_escalations_escalated_after_due_check",
      sql`((${table.escalatedAt} IS NULL OR ${table.escalatedAt} >= ${table.dueAt}) IS TRUE)`,
    ),
    check(
      "lead_assignment_escalations_retry_after_missing_manager_check",
      sql`((
        ${table.notificationRetryAt} IS NULL
        OR (${table.missingManagerAt} IS NOT NULL AND ${table.notificationRetryAt} >= ${table.missingManagerAt})
      ) IS TRUE)`,
    ),
    check(
      "lead_assignment_escalations_contact_check",
      sql`((
        (
          ${table.resolvedAt} IS NULL AND ${table.resolutionReason} IS NULL
          AND ${table.contactEvidenceId} IS NULL AND ${table.contactReceiptAt} IS NULL
          AND ${table.contactProcessedAt} IS NULL AND ${table.contactClassification} IS NULL
        )
        OR (
          ${table.resolvedAt} IS NOT NULL AND ${table.resolvedAt} >= ${table.startedAt}
          AND ${table.resolutionReason} IN ('reassigned', 'unassigned', 'archived')
          AND ${table.contactEvidenceId} IS NULL AND ${table.contactReceiptAt} IS NULL
          AND ${table.contactProcessedAt} IS NULL AND ${table.contactClassification} IS NULL
        )
        OR (
          ${table.resolutionReason} = 'contact_attempt'
          AND ${table.contactClassification} IS NOT NULL
          AND ${table.contactEvidenceId} IS NOT NULL
          AND ${table.contactReceiptAt} IS NOT NULL
          AND ${table.contactProcessedAt} IS NOT NULL
          AND ${table.contactProcessedAt} >= ${table.contactReceiptAt}
          AND ${table.resolvedAt} IS NOT NULL
          AND ${table.resolvedAt} >= ${table.contactReceiptAt}
          AND (
            (${table.contactClassification} = 'timely' AND ${table.contactReceiptAt} < ${table.dueAt} AND ${table.escalatedAt} IS NULL)
            OR (${table.contactClassification} = 'late' AND ${table.contactReceiptAt} >= ${table.dueAt})
          )
        )
      ) IS TRUE)`,
    ),
    check(
      "lead_assignment_escalations_evaluation_check",
      sql`((
        (
          ${table.escalatedAt} IS NULL AND ${table.missingManagerAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.notificationAttemptCount} = 0
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NOT NULL
          AND ${table.notificationDeliveredAt} >= ${table.escalatedAt}
          AND ${table.escalationManagerId} IS NOT NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.resolvedAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL
          AND ${table.notificationRetryAt} IS NOT NULL
          AND ${table.notificationRetryAt} >= ${table.missingManagerAt}
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.resolvedAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.notificationDeliveredAt} IS NOT NULL
          AND ${table.notificationDeliveredAt} >= ${table.missingManagerAt}
          AND ${table.escalationManagerId} IS NOT NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.resolvedAt} IS NOT NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
          AND (
            (${table.resolutionReason} = 'contact_attempt' AND ${table.contactClassification} = 'late')
            OR ${table.resolutionReason} IN ('reassigned', 'unassigned', 'archived')
          )
        )
      ) IS TRUE)`,
    ),
    index("lead_assignment_escalations_due_idx")
      .on(table.dueAt, table.assignmentEpisodeId)
      .where(sql`${table.escalatedAt} IS NULL AND (
        ${table.resolvedAt} IS NULL
        OR (${table.resolutionReason} = 'contact_attempt' AND ${table.contactClassification} = 'late')
      )`),
    index("lead_assignment_escalations_retry_idx")
      .on(table.notificationRetryAt, table.assignmentEpisodeId)
      .where(sql`${table.resolvedAt} IS NULL
        AND ${table.notificationDeliveredAt} IS NULL
        AND ${table.missingManagerAt} IS NOT NULL
        AND ${table.notificationRetryAt} IS NOT NULL`),
  ],
);
```

On the existing `callRecords` table only:

```ts
callAttemptSessionId: uuid("call_attempt_session_id"),
foreignKey({
  columns: [table.callAttemptSessionId],
  foreignColumns: [callAttemptSessions.id],
  name: "call_records_session_fk",
}),
uniqueIndex("call_records_session_uidx")
  .on(table.callAttemptSessionId)
  .where(sql`${table.callAttemptSessionId} is not null`),
```

SQL-only objects: `personal_sim_destination_digits`, `escalation_working_days_valid`, `escalation_schedules_guard`, `call_attempt_sessions_guard`, `device_call_evidence_guard`, `lead_assignment_escalations_guard`, `call_records_session_identity`, and their five triggers.

## Service responsibilities

The service issues the session id, normalizes the destination with the same digit rules, sets `clock_timestamp()` after the row locks, and sends the explicit session id on `POST /api/calls/log`. A body without that id stays Level 0. The service does not search for an open session. It chooses the reporting manager and then the general manager. It does not notify while the schedule is disabled. For a late row it does not require the lead's current episode. For an unresolved row it does. It does not delete linked `call_records`. It does not call `createNotification`.

## Planned tests

None are executed. Tests 1 through 40 remain the prior matrix: timely contact, exact deadline, both scheduler orders, concurrency, two workers, notification rollback and deletion, missing manager before and after late contact, recovery after resolution, reassignment, and disablement, retry order, previous-episode storage and A-to-B-to-A, superseded sessions, immutable resolution, unauthorized device, unrelated destination, window boundaries, long calls, delayed upload, device time, zero duration, technical failure, no duplicate operational row, legacy Level 0, SQL and Drizzle names, failed migration, Phase 3B regression, round-robin, and the three-day inactivity SLA.

Additional planned tests:

41. Clearing an existing session link fails.
42. Moving an existing session link fails.
43. Different country codes with the same last 10 digits do not match.
44. Indian 10-digit, `91`, and `+91` forms match.
45. An empty or invalid destination is rejected.
46. Ineligible evidence with a null reason fails.
47. Contact resolution with a null classification fails.
48. A resolved episode with a null reason fails.
49. An unresolved episode with a resolution reason fails.
50. A snapshot missing a required key fails.
51. A snapshot version that differs from `schedule_version` fails.
52. A cross-organization session insert fails.
53. A wrong actor or device binding fails.
54. An unrelated observed destination is rejected and not stored.
55. A terminal session cannot gain or replace a device.
56. A consumed session without `consumed_at` fails.
57. Missing-manager recovery pauses while disabled.
58. Re-enable preserves `due_at` and `activated_at`.
59. Late contact, then reassignment, then the scheduler notifies the original assignee's manager once.
60. Timely contact cannot gain `escalated_at`.
61. A notification whose user is not the stored manager, or is in another organization, is rejected.
62. Deleting a linked call row leaves `operational_link_committed` true, so a second operational row fails.
63. User delete and device cascade succeed without deleting evidence, sessions, or escalations.
64. Rollback refuses a non-empty `escalation_schedules` table, and the same for the other three tables.
65. An empty-history rollback deletes only the 0074 tracking row.
66. `lock_timeout` and `statement_timeout` are visible on the migration connection.
67. A failed migration leaves no 0074 hash.
68. A breakpoint after `$$;` leaves each function body intact.
69. `hardDeleteLead` fails when a session or escalation references that lead.
70. A null JSON version fails the snapshot check.
71. Lead-less purge of a linked call cannot point `lead_id` at a different lead.
