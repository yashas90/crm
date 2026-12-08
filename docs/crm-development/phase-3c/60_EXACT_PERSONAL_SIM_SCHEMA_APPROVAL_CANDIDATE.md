# Exact personal SIM schema candidate

This is the candidate for a later isolated migration. It is not applied. Migration `0074_personal_sim_calling` is not created. `packages/db` is not edited. D-3C-01 through D-3C-15 are approved. D-3C-01 through D-3C-13 are unchanged. Phase 3C.1R stays conditionally accepted for local development only.

The previous candidate hash `22aa4b37aaba809a150a604880e5df6eb56167ae8c4c2c969795be9378fc0f04` is superseded by this file. Its due index (`resolved_at IS NULL AND escalated_at IS NULL`) let a late contact leave the scheduler before the first overdue notice. D-3C-14 rejects that. Its evidence guard required the lead's current episode, so `previous_episode` could not be stored. D-3C-15 rejects that. Its migration mixed ordinary SQL with `CREATE INDEX CONCURRENTLY` across several commits. The runner used by this repository cannot do that.

## Runner

`packages/db` declares `drizzle-orm` `^0.44.2` and `drizzle-kit` `^0.31.1`. `db:migrate` and `migrate` are `drizzle-kit migrate`. `packages/db/src/seed.test.ts` imports `migrate` from `drizzle-orm/postgres-js/migrator`. `drizzle.config.ts` requires `DATABASE_URL` and writes to `./migrations`. This workspace does not contain `node_modules/drizzle-orm`, so the runner body was not re-read from disk. The published 0.44 migrator, which `drizzle-kit migrate` calls, does the following:

- It reads `packages/db/migrations/meta/_journal.json`.
- It splits each SQL file on `--> statement-breakpoint`.
- It runs every statement of one migration inside one database transaction.
- It inserts `drizzle.__drizzle_migrations` in that same transaction.
- A statement error rolls the transaction back. The journal row is not committed.
- `CREATE INDEX CONCURRENTLY` and `DROP INDEX CONCURRENTLY` fail inside that transaction.

Existing convention: one SQL file per journal idx, `breakpoints: true` on every journal entry, and no `BEGIN` or `COMMIT` inside the SQL. Journal head is idx 73, tag `0073_lead_follow_up_exceptions`. The next idx is 74. Only `0000_snapshot.json` exists. Later migrations have no snapshots. `drizzle-kit migrate` does not read snapshots. Do not run `drizzle-kit generate`. Do not rewrite `0000_snapshot.json`.

The first execution, after separate approval, is one transactional file on an isolated disposable local database. It uses ordinary `CREATE UNIQUE INDEX`. It does not use `CONCURRENTLY`. It does not contain `BEGIN` or `COMMIT`. Production migration is not this candidate.

`ADD COLUMN` takes `ACCESS EXCLUSIVE` until the migration transaction commits. Adding the foreign key `NOT VALID` and then `VALIDATE CONSTRAINT` in that same transaction does not release the lock already held. The isolated test database can accept that. It is not a production lock budget.

## Lifecycle

`resolved_at` means the contact obligation is finished, or the episode was reassigned, unassigned, or archived. It does not mean the first overdue notice is finished.

| State | Representation |
|-------|----------------|
| Contact outstanding | `resolved_at` null |
| Contact resolved before deadline | `contact_classification = timely`, `resolved_at` set, `escalated_at` stays null |
| Contact resolved after deadline | `contact_classification = late`, `resolved_at` set. Receipt at `due_at` is late |
| SLA breached | `late`, or `escalated_at` set for a still-open contact. Neither is cleared later |
| Initial evaluation outstanding | `escalated_at` null, and the row is unresolved or late `contact_attempt` |
| Initial notification delivered | `notification_delivered_at` and `escalation_manager_id` set, `missing_manager_at` null |
| Missing manager | `missing_manager_at` set with `escalated_at`. Both stay |
| Recovery pending | missing manager, `resolved_at` null, `notification_retry_at` set, no delivery |
| Recovery no longer applicable | missing manager, `resolved_at` set, `notification_retry_at` null, no delivery |
| Historical notification | `notification_delivered_at` stays after contact, reassignment, or inbox deletion |

The evidence transaction records late contact and does not insert the notice. The scheduler is the only writer of the initial notice. Both orders leave `escalated_at` null until that one transaction commits the notice. The due index keeps a late contact until `escalated_at` is set.

Due index:

```sql
WHERE escalated_at IS NULL
  AND (
    resolved_at IS NULL
    OR (
      resolution_reason = 'contact_attempt'
      AND contact_classification = 'late'
    )
  )
```

Recovery index:

```sql
WHERE resolved_at IS NULL
  AND notification_delivered_at IS NULL
  AND missing_manager_at IS NOT NULL
  AND notification_retry_at IS NOT NULL
```

A late contact is not in the recovery index. A timely contact, reassignment, unassignment, or archive is not in the due index.

Cancel the outstanding initial evaluation by writing a non-late resolution: timely contact, reassignment, unassignment, or archive. Defer it while the schedule is disabled: leave `escalated_at` null and do not insert a notice. Re-enable uses the original `due_at`. The scheduler also requires `lead.assignment_episode_id` to equal the escalation episode. Reassignment writes `reassigned` on the old row under the lead lock before commit, so a superseded episode is not selected.

D-3C-10 is unchanged. One later recovery notice is allowed only while the episode is current, contact is still unresolved, the schedule is enabled, an eligible manager exists, and no notice has committed. Reporting manager first, then general manager. Same organization, active user, existing authorization. If the first evaluation is after a late contact and no manager exists, store the breach and `missing_manager_at` with `notification_retry_at` null. Do not schedule recovery. If a missing manager was stored while contact was still open and contact then resolves, clear `notification_retry_at` and do not deliver later. Disable, reassignment, and archive do the same to recovery. They do not clear `escalated_at`, `missing_manager_at`, or a committed delivery.

## Transaction order

Assignment `10:00:00`, deadline `10:30:00`. Receipt is `clock_timestamp()` after the escalation row lock.

| Case | Order | Result |
|------|-------|--------|
| A | Eligible receipt `10:29:59` | `timely`. Contact resolved. `escalated_at` null. No notice |
| B | Eligible receipt `10:30:00` | `late`. Breach stored. Contact resolved. Initial notice still outstanding until the scheduler |
| C | Receipt `10:30:20`, scheduler `10:31:00` | Late contact commits first. Scheduler still selects the row and commits one notice |
| D | Scheduler `10:30:10`, receipt `10:30:20` | One breach, one notice, then late contact. Delivery is not rewritten |
| E | Concurrent evidence and scheduler | Both lock `lead_assignment_escalations`. The loser reads the winner. One delivery. One resolution. Late if receipt `>= due_at` |
| F | Insert or evidence statement fails before commit | Delivery timestamp, notification row, and evidence row all roll back. Retry is safe |

No external request runs while those locks are held. The notification `INSERT` and `notification_delivered_at` commit together. Do not call `createNotification`. `ON DELETE SET NULL` clears `notification_id` only. A deleted inbox row cannot be sent again. There is no WhatsApp, SMS, email, or push.

## Evidence

`device_observed_at` is the raw device time. `normalized_call_start` is the service-normalized start. They are different columns because one timestamp cannot represent both. The device clock is not server time. `contact_receipt_at` is `clock_timestamp()` after the locks. A client timestamp cannot backdate it. The database can reject a receipt outside the session window. It cannot prove which clock function the service called.

Approved session contract, kept: initiation window is 15 minutes (`expires_at = created_at + 15 minutes`), maximum duration is 4 hours, evidence acceptance is 7 days (`evidence_accept_until = created_at + 7 days`), and device skew is 2 minutes. The stricter proposal `created_at <= start < expires_at` with no skew is not adopted. Replacing the approved skew would be a new decision.

Enforced window, current and previous episode:

```text
normalized_call_start >= session.created_at - interval '2 minutes'
normalized_call_start < session.expires_at + interval '2 minutes'
duration_seconds <= 14400
session.created_at <= contact_receipt_at <= session.evidence_accept_until
```

A start exactly at `expires_at` is inside. A start exactly at `expires_at + 2 minutes` is outside. A call that starts inside the window may end after `expires_at`. An expired initiation window does not reject that call when the receipt is still inside `evidence_accept_until`.

Path A, current episode: session `authorized`, same device, same episode as the lead, window valid. Only this path may set `eligible = true` and may update the current escalation. Eligible requires outgoing, duration greater than 0, and no technical failure. Zero duration and technical failure may be stored on this path and stay ineligible. D-3C-13 is unchanged. Duration does not prove a person answered.

Path B, previous episode: the session is `superseded`, `expired`, or `consumed`. The lead's current episode differs. Identity, device, destination, window, and replay checks still pass. Store `eligible = false` and `ineligibility_reason = 'previous_episode'`. Do not reopen the session. Do not change its episode. Do not update the current escalation. Do not replace a committed resolution.

Path C is not stored: unauthorized device, unrelated personal number, wrong organization, invalid session, bad destination, missing authorization, replayed `call_log_id`, start outside the window, receipt after `evidence_accept_until`, or an unsupported correlation. `unauthorized_device`, `incoming`, `missed`, `rejected`, and `unknown_direction` are removed from the stored check. The guard already rejects a device mismatch, and personal or non-outgoing rows are not evidence.

A-to-B-to-A: evidence from E1 stays on E1, ineligible, after the lead moves to E2 and back to E3. E1's resolution, E2, and E3's timer stay unchanged. No notice is created from that insert. The same holds for an explicit same-user reassignment, a historyless reassignment, unassignment, archive, device replacement, user deletion, reinstall, and a delayed offline upload. The historical session is the row identified by `session_id`. It is not inferred from the lead's current owner.

## Operational calls

A new `call_records` link requires the issued session id, `authorized`, and the current episode. Historical evidence does not insert or update `call_records`. If E1 already has a session-linked row, the delayed evidence does not add another. The partial unique index is one operational row per session. The trigger rejects a second link and rejects clearing or moving `call_attempt_session_id`. A body without a session id stays Level 0. The server does not search for an open session. `MIN_TALK_SECONDS` stays 3. This candidate does not change `answeredCallFilter`, talk time, TCF, incentives, targets, leaderboards, or attribution. Historical retention is not extra operational counting. There is no formula change to approve.

## Responsibility

| Rule | Owner |
|------|--------|
| Organization, lead, actor, episode, device, installation | PostgreSQL foreign keys and session immutability. Service supplies the ids. Installation id is the device row the service binds |
| Destination normalization | Service before insert. Trigger compares the operational phone with the session phone |
| Initiation window, duration, acceptance deadline | PostgreSQL trigger and duration check. Service normalizes the start |
| Evidence and session immutability | PostgreSQL triggers |
| Current eligibility and previous-episode ineligibility | PostgreSQL trigger and check. Service must not update an escalation from path B |
| Replay | PostgreSQL unique `(agent_device_id, call_log_id)` |
| One operational row | PostgreSQL partial unique index and trigger |
| Server receipt and deadline class | Service sets `clock_timestamp()` after the lock. PostgreSQL checks class against `due_at` and rejects a later change |
| Breach, initial notice, recovery, at-most-once | PostgreSQL checks, indexes, and write-once trigger. Scheduler is the only initial sender. Service checks enabled, current episode, and manager eligibility |
| Historical resolution | PostgreSQL write-once trigger |
| Native dialer and OEM call type | Device-reported. Public call log cannot prove technical failure against duration 0 |
| No network under locks | Service. The database does not see that |

A trigger `SELECT` does not lock the lead or the session. The service takes the locks below before it writes.

## Lock order

Phase 3B order stays. This candidate adds the later locks only in the transaction that writes them.

1. `escalation_schedules` `FOR UPDATE` when inserting a timer or evaluating one. A Phase 3B writer that does not insert a timer does not take it.
2. Round-robin rule only inside lead creation, before the lead exists.
3. `leads` `FOR UPDATE`.
4. Follow-up exception or visit only when that transaction updates it.
5. `lead_assignment_escalations` `FOR UPDATE`.
6. `agent_devices` `FOR SHARE`.
7. `call_attempt_sessions` `FOR UPDATE`.
8. `device_call_evidence` insert.
9. `call_records` insert or link, path A only.
10. `notifications` insert, scheduler transaction only.

No lock is held while the dialer is open. `started_at`, session `created_at`, `contact_receipt_at`, and `escalated_at` are read after their row locks. Two scheduler workers cannot both commit a notice: the second waits on the escalation row, sees `notification_delivered_at`, and the trigger rejects a second id. Historical evidence does not lock the current episode's escalation row. Reassignment supersedes the session before it commits. Disable locks the schedule and does not change `due_at` or `activated_at`. A rolled-back notice insert leaves no `notification_delivered_at`.

## SQL

```sql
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
    CHECK (escalation_working_days_valid(working_days)),
  CONSTRAINT escalation_schedules_window_check
    CHECK (opens_at < closes_at),
  CONSTRAINT escalation_schedules_deadline_check
    CHECK (deadline_working_minutes = 30),
  CONSTRAINT escalation_schedules_activation_check
    CHECK (
      (enabled = false AND activated_at IS NULL AND disabled_at IS NULL)
      OR (enabled = true AND activated_at IS NOT NULL)
      OR (enabled = false AND activated_at IS NOT NULL AND disabled_at IS NOT NULL)
    )
);

CREATE FUNCTION escalation_schedules_activation_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.activated_at IS NOT NULL
     AND NEW.activated_at IS DISTINCT FROM OLD.activated_at THEN
    RAISE EXCEPTION 'activated_at is immutable once set';
  END IF;
  IF OLD.enabled = true AND NEW.enabled = false AND NEW.disabled_at IS NULL THEN
    RAISE EXCEPTION 'disabled_at is required when escalation is disabled';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER escalation_schedules_activation_immutable_trg
  BEFORE UPDATE ON escalation_schedules
  FOR EACH ROW EXECUTE FUNCTION escalation_schedules_activation_immutable();

CREATE TABLE call_attempt_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  lead_id uuid NOT NULL REFERENCES leads (id),
  actor_user_id uuid NOT NULL REFERENCES users (id),
  assignment_episode_id uuid NOT NULL,
  agent_device_id uuid REFERENCES agent_devices (id),
  destination_e164 text NOT NULL,
  state text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  evidence_accept_until timestamptz NOT NULL,
  consumed_at timestamptz,
  CONSTRAINT call_attempt_sessions_state_check
    CHECK (state IN ('authorized', 'superseded', 'expired', 'consumed')),
  CONSTRAINT call_attempt_sessions_window_check
    CHECK (
      expires_at = created_at + interval '15 minutes'
      AND evidence_accept_until = created_at + interval '7 days'
      AND (consumed_at IS NULL OR consumed_at >= created_at)
    ),
  CONSTRAINT call_attempt_sessions_device_state_check
    CHECK (
      (state = 'authorized' AND agent_device_id IS NOT NULL AND consumed_at IS NULL)
      OR (state IN ('superseded', 'expired', 'consumed'))
    )
);

CREATE UNIQUE INDEX call_attempt_sessions_one_authorized_uidx
  ON call_attempt_sessions (lead_id)
  WHERE state = 'authorized';

CREATE INDEX call_attempt_sessions_device_idx
  ON call_attempt_sessions (agent_device_id, created_at);

CREATE FUNCTION call_attempt_sessions_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.id IS DISTINCT FROM OLD.id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
    OR NEW.actor_user_id IS DISTINCT FROM OLD.actor_user_id
    OR NEW.assignment_episode_id IS DISTINCT FROM OLD.assignment_episode_id
    OR NEW.destination_e164 IS DISTINCT FROM OLD.destination_e164
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
    OR NEW.evidence_accept_until IS DISTINCT FROM OLD.evidence_accept_until
    OR (
      OLD.agent_device_id IS NOT NULL
      AND NEW.agent_device_id IS DISTINCT FROM OLD.agent_device_id
    )
    OR (
      OLD.state <> 'authorized'
      AND (NEW.state IS DISTINCT FROM OLD.state OR NEW.consumed_at IS DISTINCT FROM OLD.consumed_at)
    )
  ) THEN
    RAISE EXCEPTION 'call attempt session identity is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER call_attempt_sessions_guard_trg
  BEFORE UPDATE ON call_attempt_sessions
  FOR EACH ROW EXECUTE FUNCTION call_attempt_sessions_guard();

CREATE TABLE device_call_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES call_attempt_sessions (id),
  org_id uuid NOT NULL REFERENCES organizations (id),
  lead_id uuid NOT NULL REFERENCES leads (id),
  actor_user_id uuid NOT NULL REFERENCES users (id),
  assignment_episode_id uuid NOT NULL,
  agent_device_id uuid NOT NULL REFERENCES agent_devices (id),
  call_log_id text NOT NULL,
  direction text NOT NULL,
  duration_seconds integer NOT NULL,
  device_observed_at timestamptz NOT NULL,
  normalized_call_start timestamptz NOT NULL,
  contact_receipt_at timestamptz NOT NULL,
  eligible boolean NOT NULL,
  ineligibility_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT device_call_evidence_duration_check
    CHECK (duration_seconds >= 0 AND duration_seconds <= 14400),
  CONSTRAINT device_call_evidence_direction_check
    CHECK (direction IN ('outgoing', 'incoming', 'missed', 'rejected', 'unknown')),
  CONSTRAINT device_call_evidence_eligible_check
    CHECK (
      (
        eligible = true
        AND direction = 'outgoing'
        AND duration_seconds > 0
        AND ineligibility_reason IS NULL
      )
      OR (
        eligible = false
        AND direction = 'outgoing'
        AND (
          (ineligibility_reason = 'zero_duration' AND duration_seconds = 0)
          OR ineligibility_reason = 'technical_failure'
          OR ineligibility_reason = 'previous_episode'
        )
      )
    )
);

CREATE UNIQUE INDEX device_call_evidence_replay_uidx
  ON device_call_evidence (agent_device_id, call_log_id);

CREATE INDEX device_call_evidence_session_idx
  ON device_call_evidence (session_id, created_at);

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
    AND NEW.normalized_call_start >= s.created_at - interval '2 minutes'
    AND NEW.normalized_call_start < s.expires_at + interval '2 minutes'
    AND NEW.duration_seconds <= 14400
    AND NEW.contact_receipt_at >= s.created_at
    AND NEW.contact_receipt_at <= s.evidence_accept_until;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'evidence does not match the original session, device, episode, or acceptance window';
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

CREATE TRIGGER device_call_evidence_guard_trg
  BEFORE INSERT OR UPDATE OR DELETE ON device_call_evidence
  FOR EACH ROW EXECUTE FUNCTION device_call_evidence_guard();

CREATE TABLE lead_assignment_escalations (
  assignment_episode_id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations (id),
  lead_id uuid NOT NULL REFERENCES leads (id),
  assignee_user_id uuid NOT NULL REFERENCES users (id),
  schedule_version integer NOT NULL,
  schedule_snapshot jsonb NOT NULL,
  started_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  escalated_at timestamptz,
  missing_manager_at timestamptz,
  notification_id uuid REFERENCES notifications (id) ON DELETE SET NULL,
  notification_delivered_at timestamptz,
  escalation_manager_id uuid REFERENCES users (id),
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
    CHECK (
      jsonb_typeof(schedule_snapshot) = 'object'
      AND jsonb_typeof(schedule_snapshot -> 'timezone') = 'string'
      AND jsonb_typeof(schedule_snapshot -> 'working_days') = 'array'
      AND jsonb_typeof(schedule_snapshot -> 'opens_at') = 'string'
      AND jsonb_typeof(schedule_snapshot -> 'closes_at') = 'string'
      AND jsonb_typeof(schedule_snapshot -> 'version') = 'number'
    ),
  CONSTRAINT lead_assignment_escalations_due_check
    CHECK (due_at > started_at),
  CONSTRAINT lead_assignment_escalations_attempt_check
    CHECK (notification_attempt_count >= 0),
  CONSTRAINT lead_assignment_escalations_escalated_after_due_check
    CHECK (escalated_at IS NULL OR escalated_at >= due_at),
  CONSTRAINT lead_assignment_escalations_retry_after_missing_manager_check
    CHECK (
      notification_retry_at IS NULL
      OR (
        missing_manager_at IS NOT NULL
        AND notification_retry_at >= missing_manager_at
      )
    ),
  CONSTRAINT lead_assignment_escalations_contact_check
    CHECK (
      (
        contact_evidence_id IS NULL
        AND contact_receipt_at IS NULL
        AND contact_processed_at IS NULL
        AND contact_classification IS NULL
        AND (
          resolved_at IS NULL
          OR (
            resolution_reason IN ('reassigned', 'unassigned', 'archived')
            AND resolved_at >= started_at
          )
        )
      )
      OR (
        resolution_reason = 'contact_attempt'
        AND contact_evidence_id IS NOT NULL
        AND contact_receipt_at IS NOT NULL
        AND contact_processed_at IS NOT NULL
        AND contact_processed_at >= contact_receipt_at
        AND resolved_at IS NOT NULL
        AND resolved_at >= contact_receipt_at
        AND (
          (contact_classification = 'timely' AND contact_receipt_at < due_at)
          OR (contact_classification = 'late' AND contact_receipt_at >= due_at)
        )
      )
    ),
  CONSTRAINT lead_assignment_escalations_evaluation_check
    CHECK (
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
      )
      OR (
        escalated_at IS NOT NULL
        AND missing_manager_at IS NOT NULL
        AND missing_manager_at >= escalated_at
        AND notification_delivered_at IS NOT NULL
        AND notification_delivered_at >= missing_manager_at
        AND escalation_manager_id IS NOT NULL
        AND notification_retry_at IS NULL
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
        AND (
          (resolution_reason = 'contact_attempt' AND contact_classification = 'late')
          OR resolution_reason IN ('reassigned', 'unassigned', 'archived')
        )
      )
    )
);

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

CREATE INDEX lead_assignment_escalations_retry_idx
  ON lead_assignment_escalations (notification_retry_at, assignment_episode_id)
  WHERE resolved_at IS NULL
    AND notification_delivered_at IS NULL
    AND missing_manager_at IS NOT NULL
    AND notification_retry_at IS NOT NULL;

CREATE FUNCTION lead_assignment_escalations_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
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
  ) THEN
    RAISE EXCEPTION 'contact resolution requires eligible evidence for this episode';
  END IF;
  IF TG_OP = 'UPDATE' AND (
    NEW.org_id IS DISTINCT FROM OLD.org_id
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
        (
          NEW.notification_id IS NOT NULL
          AND NEW.notification_id IS DISTINCT FROM OLD.notification_id
        )
        OR NEW.notification_retry_at IS NOT NULL
      )
    )
    OR (
      NEW.notification_id IS NOT NULL
      AND NEW.notification_delivered_at IS NULL
    )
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
  ) THEN
    RAISE EXCEPTION 'assignment escalation history is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER lead_assignment_escalations_guard_trg
  BEFORE INSERT OR UPDATE ON lead_assignment_escalations
  FOR EACH ROW EXECUTE FUNCTION lead_assignment_escalations_guard();

ALTER TABLE call_records
  ADD COLUMN call_attempt_session_id uuid;

ALTER TABLE call_records
  ADD CONSTRAINT call_records_session_fk
  FOREIGN KEY (call_attempt_session_id) REFERENCES call_attempt_sessions (id) NOT VALID;

ALTER TABLE call_records VALIDATE CONSTRAINT call_records_session_fk;

CREATE UNIQUE INDEX call_records_session_uidx
  ON call_records (call_attempt_session_id)
  WHERE call_attempt_session_id IS NOT NULL;

CREATE FUNCTION call_records_session_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  linking boolean;
BEGIN
  IF NEW.call_attempt_session_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    linking := true;
  ELSE
    linking := OLD.call_attempt_session_id IS NULL;
    IF OLD.call_attempt_session_id IS NOT NULL
       AND NEW.call_attempt_session_id IS DISTINCT FROM OLD.call_attempt_session_id THEN
      RAISE EXCEPTION 'call record session link is immutable';
    END IF;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM call_attempt_sessions s
    JOIN leads l ON l.id = s.lead_id
    WHERE s.id = NEW.call_attempt_session_id
      AND s.org_id = NEW.org_id
      AND s.lead_id = NEW.lead_id
      AND s.actor_user_id = NEW.user_id
      AND s.agent_device_id IS NOT NULL
      AND (
        right(regexp_replace(s.destination_e164, '\D', '', 'g'), 10)
          = right(regexp_replace(NEW.phone_number, '\D', '', 'g'), 10)
        OR regexp_replace(s.destination_e164, '\D', '', 'g')
          = regexp_replace(NEW.phone_number, '\D', '', 'g')
      )
      AND (
        NOT linking
        OR (
          s.state = 'authorized'
          AND l.assignment_episode_id IS NOT DISTINCT FROM s.assignment_episode_id
        )
      )
  ) THEN
    RAISE EXCEPTION 'call record session link does not match the authorized session';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER call_records_session_identity_trg
  BEFORE INSERT OR UPDATE OF call_attempt_session_id, org_id, lead_id, user_id, phone_number
  ON call_records
  FOR EACH ROW EXECUTE FUNCTION call_records_session_identity();
```

`escalation_working_days_valid` checks non-empty unique values from 0 through 6. It does not encode Asia/Kolkata, Tuesday–Sunday, or 10:00–19:00. The service does. The schedule row is inserted disabled. The service sets `activated_at` once on first enable. Re-enable does not clear it. `deadline_working_minutes` stays 30.

Technical retry defaults, not new decisions: first retry 5 minutes, then double, cap 60 minutes, batch 100. The retry index orders by `notification_retry_at`, so one permanently missing manager does not occupy every later poll.

## Drizzle

Triggers, `NOT VALID`, and `VALIDATE CONSTRAINT` stay in SQL. Drizzle is the end state. Do not generate it from this file until the migration is approved.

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
    check("escalation_schedules_days_check", sql`escalation_working_days_valid(${table.workingDays})`),
    check("escalation_schedules_window_check", sql`${table.opensAt} < ${table.closesAt}`),
    check("escalation_schedules_deadline_check", sql`${table.deadlineWorkingMinutes} = 30`),
    check(
      "escalation_schedules_activation_check",
      sql`(
        (${table.enabled} = false AND ${table.activatedAt} IS NULL AND ${table.disabledAt} IS NULL)
        OR (${table.enabled} = true AND ${table.activatedAt} IS NOT NULL)
        OR (${table.enabled} = false AND ${table.activatedAt} IS NOT NULL AND ${table.disabledAt} IS NOT NULL)
      )`,
    ),
  ],
);

export const callAttemptSessions = pgTable(
  "call_attempt_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    leadId: uuid("lead_id").notNull().references(() => leads.id),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    assignmentEpisodeId: uuid("assignment_episode_id").notNull(),
    agentDeviceId: uuid("agent_device_id").references(() => agentDevices.id),
    destinationE164: text("destination_e164").notNull(),
    state: text("state").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    evidenceAcceptUntil: timestamp("evidence_accept_until", { withTimezone: true, mode: "date" }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    check("call_attempt_sessions_state_check", sql`${table.state} IN ('authorized', 'superseded', 'expired', 'consumed')`),
    check(
      "call_attempt_sessions_window_check",
      sql`${table.expiresAt} = ${table.createdAt} + interval '15 minutes'
        AND ${table.evidenceAcceptUntil} = ${table.createdAt} + interval '7 days'
        AND (${table.consumedAt} IS NULL OR ${table.consumedAt} >= ${table.createdAt})`,
    ),
    check(
      "call_attempt_sessions_device_state_check",
      sql`(
        (${table.state} = 'authorized' AND ${table.agentDeviceId} IS NOT NULL AND ${table.consumedAt} IS NULL)
        OR ${table.state} IN ('superseded', 'expired', 'consumed')
      )`,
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
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    assignmentEpisodeId: uuid("assignment_episode_id").notNull(),
    agentDeviceId: uuid("agent_device_id").notNull().references(() => agentDevices.id),
    callLogId: text("call_log_id").notNull(),
    direction: text("direction").notNull(),
    durationSeconds: integer("duration_seconds").notNull(),
    deviceObservedAt: timestamp("device_observed_at", { withTimezone: true, mode: "date" }).notNull(),
    normalizedCallStart: timestamp("normalized_call_start", { withTimezone: true, mode: "date" }).notNull(),
    contactReceiptAt: timestamp("contact_receipt_at", { withTimezone: true, mode: "date" }).notNull(),
    eligible: boolean("eligible").notNull(),
    ineligibilityReason: text("ineligibility_reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "device_call_evidence_duration_check",
      sql`${table.durationSeconds} >= 0 AND ${table.durationSeconds} <= 14400`,
    ),
    check(
      "device_call_evidence_direction_check",
      sql`${table.direction} IN ('outgoing', 'incoming', 'missed', 'rejected', 'unknown')`,
    ),
    check(
      "device_call_evidence_eligible_check",
      sql`(
        (${table.eligible} = true AND ${table.direction} = 'outgoing' AND ${table.durationSeconds} > 0 AND ${table.ineligibilityReason} IS NULL)
        OR (
          ${table.eligible} = false AND ${table.direction} = 'outgoing' AND (
            (${table.ineligibilityReason} = 'zero_duration' AND ${table.durationSeconds} = 0)
            OR ${table.ineligibilityReason} = 'technical_failure'
            OR ${table.ineligibilityReason} = 'previous_episode'
          )
        )
      )`,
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
    assigneeUserId: uuid("assignee_user_id").notNull().references(() => users.id),
    scheduleVersion: integer("schedule_version").notNull(),
    scheduleSnapshot: jsonb("schedule_snapshot").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull(),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "date" }).notNull(),
    escalatedAt: timestamp("escalated_at", { withTimezone: true, mode: "date" }),
    missingManagerAt: timestamp("missing_manager_at", { withTimezone: true, mode: "date" }),
    notificationId: uuid("notification_id").references(() => notifications.id, { onDelete: "set null" }),
    notificationDeliveredAt: timestamp("notification_delivered_at", { withTimezone: true, mode: "date" }),
    escalationManagerId: uuid("escalation_manager_id").references(() => users.id),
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
      sql`jsonb_typeof(${table.scheduleSnapshot}) = 'object'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'timezone') = 'string'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'working_days') = 'array'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'opens_at') = 'string'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'closes_at') = 'string'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'version') = 'number'`,
    ),
    check("lead_assignment_escalations_due_check", sql`${table.dueAt} > ${table.startedAt}`),
    check("lead_assignment_escalations_attempt_check", sql`${table.notificationAttemptCount} >= 0`),
    check(
      "lead_assignment_escalations_escalated_after_due_check",
      sql`${table.escalatedAt} IS NULL OR ${table.escalatedAt} >= ${table.dueAt}`,
    ),
    check(
      "lead_assignment_escalations_retry_after_missing_manager_check",
      sql`${table.notificationRetryAt} IS NULL
        OR (${table.missingManagerAt} IS NOT NULL AND ${table.notificationRetryAt} >= ${table.missingManagerAt})`,
    ),
    check(
      "lead_assignment_escalations_contact_check",
      sql`(
        (
          ${table.contactEvidenceId} IS NULL AND ${table.contactReceiptAt} IS NULL
          AND ${table.contactProcessedAt} IS NULL AND ${table.contactClassification} IS NULL
          AND (
            ${table.resolvedAt} IS NULL
            OR (${table.resolutionReason} IN ('reassigned', 'unassigned', 'archived') AND ${table.resolvedAt} >= ${table.startedAt})
          )
        )
        OR (
          ${table.resolutionReason} = 'contact_attempt'
          AND ${table.contactEvidenceId} IS NOT NULL
          AND ${table.contactReceiptAt} IS NOT NULL
          AND ${table.contactProcessedAt} IS NOT NULL
          AND ${table.contactProcessedAt} >= ${table.contactReceiptAt}
          AND ${table.resolvedAt} IS NOT NULL
          AND ${table.resolvedAt} >= ${table.contactReceiptAt}
          AND (
            (${table.contactClassification} = 'timely' AND ${table.contactReceiptAt} < ${table.dueAt})
            OR (${table.contactClassification} = 'late' AND ${table.contactReceiptAt} >= ${table.dueAt})
          )
        )
      )`,
    ),
    check(
      "lead_assignment_escalations_evaluation_check",
      sql`(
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
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.resolvedAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL
          AND ${table.notificationRetryAt} IS NOT NULL
          AND ${table.notificationRetryAt} >= ${table.missingManagerAt}
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.notificationDeliveredAt} IS NOT NULL
          AND ${table.notificationDeliveredAt} >= ${table.missingManagerAt}
          AND ${table.escalationManagerId} IS NOT NULL AND ${table.notificationRetryAt} IS NULL
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.resolvedAt} IS NOT NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL AND ${table.notificationRetryAt} IS NULL
          AND (
            (${table.resolutionReason} = 'contact_attempt' AND ${table.contactClassification} = 'late')
            OR ${table.resolutionReason} IN ('reassigned', 'unassigned', 'archived')
          )
        )
      )`,
    ),
    index("lead_assignment_escalations_due_idx")
      .on(table.dueAt, table.assignmentEpisodeId)
      .where(
        sql`${table.escalatedAt} IS NULL AND (
          ${table.resolvedAt} IS NULL
          OR (${table.resolutionReason} = 'contact_attempt' AND ${table.contactClassification} = 'late')
        )`,
      ),
    index("lead_assignment_escalations_retry_idx")
      .on(table.notificationRetryAt, table.assignmentEpisodeId)
      .where(
        sql`${table.resolvedAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NULL
          AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.notificationRetryAt} IS NOT NULL`,
      ),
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

## Migration and rollback

Forward file, one runner transaction, ordinary index, no `BEGIN` or `COMMIT`:

1. `escalation_working_days_valid`.
2. `escalation_schedules`, its indexes are the primary key, then its function and trigger.
3. `call_attempt_sessions`, partial unique index, device index, function, trigger.
4. `device_call_evidence`, unique replay index, session index, function, trigger.
5. `lead_assignment_escalations`, due index, retry index, function, trigger.
6. `ALTER TABLE call_records ADD COLUMN call_attempt_session_id uuid`.
7. `ADD CONSTRAINT call_records_session_fk ... NOT VALID`.
8. `VALIDATE CONSTRAINT call_records_session_fk`.
9. `CREATE UNIQUE INDEX call_records_session_uidx`.
10. `call_records_session_identity` and its trigger.

The operator sets `lock_timeout` and `statement_timeout` on the session before `drizzle-kit migrate`. Those values are not approved here. A timeout or any statement error rolls the transaction back. No new table, column, index, function, or trigger remains. `drizzle.__drizzle_migrations` does not gain a row. Journal idx stays 73. That is the runner contract above. It has not been executed.

Before any new application row exists, a separately authorized rollback uses ordinary `DROP INDEX`, not `DROP INDEX CONCURRENTLY`. Preconditions: `device_call_evidence`, `lead_assignment_escalations`, and `call_attempt_sessions` are empty, and no `call_records.call_attempt_session_id` is non-null. Do not inspect or delete `agent_call_logs`.

```sql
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
DROP TRIGGER IF EXISTS escalation_schedules_activation_immutable_trg ON escalation_schedules;
DROP FUNCTION IF EXISTS escalation_schedules_activation_immutable();
DROP TABLE IF EXISTS escalation_schedules;
DROP FUNCTION IF EXISTS escalation_working_days_valid(smallint[]);
```

After evidence, a session, an escalation, a delivery, or a session-linked call row exists, fix forward. Do not delete that history to reverse the migration.

Future journal entry, not written now: idx 74, version 7, tag `0074_personal_sim_calling`, `breakpoints: true`. No snapshot file. The SQL file is added only with later migration approval.

## Planned tests

Not executed. No database was connected. Independent PostgreSQL connections, with a lock barrier between the two workers:

1. Timely contact creates no breach.
2. Receipt exactly at `due_at` is late.
3. Late contact before the scheduler still produces one initial notice.
4. Scheduler before late contact keeps one notice and the delivery timestamp.
5. Concurrent scheduler and late evidence converge.
6. Two scheduler workers cannot deliver twice.
7. A failed notice insert leaves no delivery timestamp.
8. Deleting the notification cannot authorize another delivery.
9. Missing manager while contact is still open.
10. Missing manager on the first evaluation after late contact stores no retry.
11. Recovery after contact resolution is rejected.
12. Recovery after reassignment is rejected.
13. Recovery while disabled is rejected.
14. `notification_retry_at` before `missing_manager_at` fails.
15. A retry at or after `missing_manager_at` succeeds.
16. Previous-episode evidence can be stored.
17. That evidence cannot be eligible.
18. That evidence cannot resolve the current timer.
19. A-to-B-to-A leaves E1, E2, and E3 unchanged.
20. A superseded session cannot return to `authorized`.
21. A committed resolution cannot be replaced.
22. An unauthorized device is rejected and not stored.
23. An unrelated destination is rejected and not stored.
24. A start before the skew window is rejected.
25. A start exactly at `expires_at + 2 minutes` is rejected. A start exactly at `expires_at` is accepted.
26. A call longer than the initiation window, started inside it, and submitted inside 7 days is accepted.
27. Duration above 14400 is rejected.
28. Receipt after `evidence_accept_until` is rejected.
29. A delayed upload inside the 7 days is accepted.
30. A device timestamp cannot set `contact_receipt_at`.
31. Zero duration cannot resolve the escalation.
32. A positive-duration technical failure cannot resolve it.
33. Historical evidence cannot insert a second operational row.
34. A legacy body without a session id stays Level 0.
35. SQL names match the Drizzle names above.
36. A failed transactional migration leaves none of the new objects.
37. That failure does not advance the journal.
38. Existing Phase 3B PostgreSQL regression.
39. Existing round-robin and duplicate behavior.
40. Existing three-day inactivity SLA regression.
