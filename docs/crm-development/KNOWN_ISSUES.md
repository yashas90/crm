# Known Issues & Pending Decisions

Synced with Phase 0.1 errata. Prefer this list for active engineering; full risk register: `docs/crm-audit/21_RISK_REGISTER.md`.

## Active defects / gaps

| ID | Issue | Severity | Notes |
|----|-------|----------|-------|
| KI-01 | Dual / overlapping job schedulers | Mitigated | Phase 1B ownership plan. Phase 1C: Redis and Postgres share one dedicated transaction advisory lock. Durable outbox still deferred |
| KI-02 | Web middleware omits `/locations*`, `/calling-data` | Fixed | Phase 1B prefixes; **Phase 1C runtime verified** (401/403/200 matrix) |
| KI-03 | Wipe/seed against tunneled prod if misnamed disposable DB | Mitigated | Fail-closed: disposable name + live identity; cloud/prod never overridable |
| KI-03b | `reset-admin` can target any DATABASE_URL | Medium | Requires `CONFIRM_RESET_ADMIN=yes`; not disposable-bound |
| KI-04 | Call talk-time OEM variance | High | Prior fixes shipped; residual device risk |
| KI-05 | Mobile `.env` may point at remote API | Medium | Operator hygiene; do not auto-start mobile |
| KI-06 | Docs drift (`ALLOW_DEMO_AUTH` / CLAUDE) | Low | P1-3 |
| KI-07 | No dedicated staging clarity | Mitigated | Phase 1C: disposable DB + `docker-compose.phase1c.yml` (Docker not installed on workstation) |
| KI-08 | Full `pnpm check:ci` not re-proven on Node 22 workstation | Low | CI uses Node 20; `verify-engineering.yml` prepared |
| KI-09 | Repo-wide CRLF / mobile android Biome lint | Fixed | Phase 1C: ignore Expo `android`/`ios` trees; `pnpm lint` exit 0 |
| KI-10 | Windows `next build` standalone symlink `EPERM` | Medium | Still blocked locally; Linux CI workflow prepared (needs push) |
| KI-11 | Unsigned portal/webhook ingest in local dev without secret | Low | Deferred; signature verification preserved when secrets configured |
| KI-12 | Refresh endpoint has no dedicated rate limit | Medium | Existing gap. Do not invent a threshold. Production release blocker |
| KI-13 | Qualified-lead exception reason has no durable column | Isolated only | Migration 0073 stores the reason on `propninja_phase3a_test`. Phase 3B local acceptance does not change production. Do not store the reason in notes |
| KI-14 | Secondary finance, settings, and admin page bodies still use the previous layout inside the new shell | Low | Deferred for the 11 Dec 2026 release. Pages stay functional. Do not treat this as a workflow defect. Primary workspaces are the command centre, sales day, lead inbox, customer record, pipeline, visits, and bookings |
| KI-15 | Resend monthly sending quota exceeded (`monthly_quota_exceeded`) | Medium | Recorded 11 Dec 2026. Existing Resend configuration stays unchanged. Do not buy credits or add another provider for this release. Password-reset email and scheduled report email cannot be delivered until the quota is resolved separately. Security-alert rows are still stored. Login, leads, calling, visits, bookings, and finance do not depend on email |
| KI-16 | Historical manager attribution is not effective-dated | Pending approval | Live `users.reporting_to_id` is the current team only. Calls, leads, visits, bookings, and incentives stay on the employee who owned them. `team_membership_periods` already exists and is unused. Do not backfill it. A later approval can close the open period and insert `effective_from = assignment date` when a manager changes. No new migration until that approval |
| KI-17 | Data Centre handset oscillation is unverified on 1.0.53 | High | Emulator idle and outcome cycles did not oscillate. Employee phones are not proven. If scrolling returns, collect Profile → Share diagnostic report before any code change. Do not ship 1.0.54 from a guess |
| KI-18 | Mobile Jest workers stay alive after the suite | Low | `startLocationTracking` leaves `heartbeatTimer` (15 minutes), `statusReevalTimer` (5 minutes), the hours-resume timeout, and `registerLocationWatchdog` running. Screen tests mount that path and do not call `stopHeartbeatLoop`. Use `--forceExit`. Do not unref, shorten, or stop those timers in production code just to make Jest exit |

## Closed / superseded

| ID | Issue | Resolution |
|----|-------|------------|
| KI-S1 | JWT in localStorage (web) | **Superseded** — HttpOnly cookies (Phase 0.1 verified) |
| KI-S2 | Types package tsc failure | Fixed Phase 1A (`exports.test.ts` Lead fields) |
| KI-S3 | Mobile tsc / db CRLF lint | Fixed Phase 1A |

## Pending management decisions

- Personal-SIM call sessions cannot be opened for a raw Data Centre contact without a schema change. Employees keep using the existing system dialer plus outcome save. Do not create a temporary lead. The full unapplied SQL is in the section below. Do not add a migration until management approves it.
- Approve Phase 1C acceptance / authorize push for `Engineering Verification` CI
- Approve durable outbox schema (see `phase-1c/06_DURABLE_OUTBOX_DECISION.md`)
- Optional Docker Desktop for compose staging parity
- Whether to commit `docs/crm-audit/` + `docs/crm-development/` to `main`
- Product: HRMS / Exotel / recordings / marketplace (out of 1A–1C)
- **Phase 2:** answer `phase-2/19_MANAGEMENT_QUESTIONNAIRE.md` / `phase-2/16_BUSINESS_DECISION_REGISTER.md` before implementation
- **Phase 2.1:** consolidated baseline merges lock commits `9843ca3` / `e71ed77`. First lead batch still needs D-LEAD-01, D-LEAD-03, D-LEAD-08 (or an explicit no-new-rules scope). See `phase-2.1/04_PRODUCT_IMPLEMENTATION_DECISIONS.md`.
- **Product roadmap:** eleven modules registered. HRMS, payroll, and Exotel are out of the current roadmap. Proposed decisions are not approved. See `product-roadmap/`.

## Unapplied proposal: raw Data Centre personal-SIM sessions

Not applied. No file under `packages/db/migrations`. Do not code against this shape until it is approved. Replacing `call_attempt_sessions_guard`, `device_call_evidence_guard`, `call_records_session_identity`, and the evidence direction check changes applied security triggers.

### Existing limitation

`call_attempt_sessions.lead_id` and `assignment_episode_id` are NOT NULL. `call_attempt_sessions_guard` inserts only when that lead is assigned to the actor on the same episode. `device_call_evidence` repeats those NOT NULL columns and joins `leads`. `call_records_session_identity` requires the linked call's `lead_id` to equal the session lead when the link is first written. A raw Data Centre contact in `contact_pool` / `agent_calling_data` therefore cannot open an authorized native-SIM session. `contact_call_logs` can store an outcome, but it is not the session, evidence, or dual-SIM path. Creating a temporary sales lead to pass the guard would fabricate pipeline, ownership, and incentive history.

### Two origins

- `sales_lead`: today's shape. `lead_id` and `assignment_episode_id` are set. `contact_pool_id` and `calling_data_record_id` stay null.
- `data_centre`: `contact_pool_id` and `calling_data_record_id` are set. `lead_id` and `assignment_episode_id` stay null.

A call placed before conversion keeps `origin = 'data_centre'` on the session, the evidence row, and the call record, with a null `call_records.lead_id`. Conversion inserts the sales lead and may set `contact_call_logs.lead_id` / `lead_created` for the qualification pointer. It must not insert a second `call_records` row and must not update the historical row's `lead_id` or `origin`. Later calls on that lead use a new `sales_lead` session. The calling report attributes a dial to Data Centre when a Data Centre log is part of that dial, so conversion does not move it into Leads.

The handset stays `agent_device_id`. `sim_subscription_id` records which SIM placed or received the call. Incoming and outgoing evidence are both allowed. Connected evidence has duration greater than zero. A missed incoming or an unanswered outgoing is stored with duration 0 and is not eligible talk time. Post-call status stays on the existing `call_records.outcome` / `disposition` and, for Data Centre, the existing `contact_call_logs.outcome`. Offline evidence still uses `evidence_accept_until` (seven days). One authorized session per lead, and one per Data Centre contact. One operational `call_records` row per session. One evidence row per device call-log id. Managers gain no contact column; the existing manager redaction stays in the API.

Existing call records, sessions, evidence, assignment episodes, finance, incentives, and historical lead attribution are not rewritten. Incentive and target formulas are unchanged. A Data Centre call does not become a sales-lead call because the contact later qualifies.

### Proposed filename

The migration journal already contains `0075_missing_manager_recovery_delivery` through `0078_commission_collections`. Management approved production migration 0079. The next journal entry is `0079_data_centre_call_origin`, and `packages/db/migrations/0079_data_centre_call_origin.sql` is a byte copy of the approved proposal. `pnpm db:migrate` is the once-only apply path. The rollback file stays a proposal and is not a journal entry.

The SQL below is the complete forward migration. SHA-256 is of that SQL body only, UTF-8, LF line endings, with the trailing newline.

The label `315e267eaf66d517633ae3d831125c87e953aaf54ef6d63ff7640783720a9a85` is the forward body from commit `b78e648` (15,310 bytes). Commit `f01e984` revised that body and did not replace the label. The fences below are the revised bodies.

SHA-256 of the forward SQL body: `8c80053f74f5d49afdc7bdb399058c7133cd879d9026a3784ae0e6312adfefa1`. The previous label `21fa9469fce13eae4340de5774b9e7b690a6c54ba3599db5beda6aba3b2d2f9c` required the current contact owner at call-record time. Management approved keeping the original session employee after reassignment.

SHA-256 of the rollback SQL body: `8ce51f54db6fcc369db47abeaacd4f9c19f153acee5de79fc939302258e66062` (10,242 bytes).

The same bytes are in `docs/crm-development/proposals/0079_data_centre_call_origin.sql` and `docs/crm-development/proposals/0079_data_centre_call_origin_rollback.sql`. Hash is UTF-8, LF, including the trailing newline after `COMMIT`.

Journaled for the approved release. Do not apply it a second time by hand. The December 2026 calling fix records Data Centre attempts through the existing dialler, `contact_call_logs`, and allocated-contact `agent_call_logs` rows.

### Existing definitions this changes

From `packages/db/src/schema/index.ts` and migration `0074_personal_sim_calling.sql`. Not altered in the database by this proposal.

- `call_attempt_sessions`: `lead_id uuid NOT NULL REFERENCES leads(id)`, `assignment_episode_id uuid NOT NULL`, no `origin`. Checks: state, 15-minute window, device state. Unique partial index `call_attempt_sessions_one_authorized_uidx` on `lead_id` where `state = 'authorized'`. Index `call_attempt_sessions_device_idx`. Trigger `call_attempt_sessions_guard_trg` calls `call_attempt_sessions_guard()`.
- `device_call_evidence`: `lead_id` and `assignment_episode_id` NOT NULL, both referencing the sales lead. `session_id` references `call_attempt_sessions(id)`. Unique `device_call_evidence_replay_uidx` on `(agent_device_id, call_log_id)`. Direction check allows only `outgoing`. Eligible check requires outgoing. Trigger `device_call_evidence_guard_trg` is insert, update, and delete.
- `call_records`: `lead_id` is already nullable. `call_attempt_session_id` references `call_attempt_sessions(id)` (`call_records_session_fk`). Unique `call_records_session_uidx` where the session id is not null. No `origin`, `contact_pool_id`, or `contact_call_log_id`. Trigger `call_records_session_identity_trg` fires on insert and on update of `call_attempt_session_id`, `org_id`, `lead_id`, `user_id`, `phone_number`.

`sales_lead` and `data_centre` are mutually exclusive in each new check. A row cannot carry both a sales lead and a Data Centre contact.

### Exact SQL

```sql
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
```

### Transaction and locking

The forward SQL runs in one transaction. `ALTER TABLE` takes `ACCESS EXCLUSIVE`. `lock_timeout` of 3 seconds aborts that transaction instead of waiting behind live writers. Open a Data Centre session in its own later transaction: `SELECT ... FROM agent_calling_data WHERE record_id = $1 AND agent_id = $actor AND org_id = $org AND deleted_at IS NULL FOR UPDATE`, then lock the `contact_pool` row for the same org. Insert the authorized session only after those locks. The partial unique index rejects a second authorized session for the same contact. Evidence insert and the single `call_records` insert run in a later transaction that locks the session row `FOR UPDATE` and sets `operational_link_committed` through the trigger. Conversion of the contact locks the pool row and inserts the lead; it does not lock or rewrite the old session, its evidence, or its call record.

### Authorization

The actor must be an active `agent` in the same org as the session. The device row must belong to that actor and the installation id must match. Sales-lead sessions still require the lead's current assignee and the same assignment episode. A new Data Centre session locks the allocated `agent_calling_data` row and requires that row to be active (`pending`, `callback`, or `retry`), owned by that actor, in that org, and dialing that contact's number. Incoming evidence is stored and is never eligible, so it cannot satisfy the outbound contact. Evidence for an already closed Data Centre session is still accepted inside the original offline window and does not change `origin`. A later allocation change does not rewrite the historical call. A Data Centre `call_records` row needs either that session or the original `contact_call_logs` row. New foreign keys use the default `NO ACTION` delete rule, so call history is not cascaded away. A manager insert fails the agent-role check. Another employee's allocation fails the `agent_id` check. A lead, contact, or device from another org fails the `org_id` joins. Managers receive no new contact field. Existing manager response redaction stays. Finance, target, and incentive tables are not in this statement.

### Backward compatibility and impact

Existing rows receive `origin = 'sales_lead'` and null Data Centre columns. Their lead, episode, evidence, and call-record links stay. The new check is validated before the NOT NULL drops, so a sales-lead row that is missing a lead fails validation instead of being rewritten. A historical `call_records` row with a null `lead_id` stays `sales_lead` and is not relabeled Data Centre. Finance, incentive, target, and appraisal tables are not altered.

### Drizzle schema diff

Not applied. `packages/db/src/schema/index.ts` would later add:

- `callAttemptSessions.origin` text not null default `sales_lead`; `contactPoolId` uuid references `contactPool.contactId`; `callingDataRecordId` uuid references `agentCallingData.recordId`; `simSubscriptionId` text. `leadId` and `assignmentEpisodeId` become nullable. Check `call_attempt_sessions_origin_check`. Partial unique index `call_attempt_sessions_one_authorized_contact_uidx`. Index `call_attempt_sessions_contact_idx`.
- `deviceCallEvidence.origin` text not null default `sales_lead`; `contactPoolId`; `callingDataRecordId`. `leadId` and `assignmentEpisodeId` become nullable. Replace the direction check with incoming or outgoing, and replace the eligible check so a missed incoming or unanswered outgoing can be stored. Check `device_call_evidence_origin_check`.
- `callRecords.origin` text not null default `sales_lead`; `contactPoolId`; `callingDataRecordId`; `contactCallLogId` uuid references `contactCallLogs.logId`. Check `call_records_origin_check`. Unique `call_records_contact_log_uidx`. Index `call_records_contact_pool_idx`.

### Rollback

The statement below is the complete rollback. It restores `call_attempt_sessions_guard`, `device_call_evidence_guard`, and `call_records_session_identity` from migration `0074_personal_sim_calling.sql`, then restores the outgoing-only evidence checks and drops the new columns. If any `data_centre` row exists, the first statement raises and the transaction does nothing else. Restoring the outgoing-only check also fails when an incoming evidence row exists. Neither path deletes call history.

```sql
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
```

### Verification plan

On `propninja_phase9_test` only, after approval and after this SQL is applied there: an agent with an active calling-data row can insert one authorized `data_centre` session and one evidence row for outgoing connected, outgoing not connected, incoming answered, and incoming missed, including a second `sim_subscription_id`. A second authorized session for the same contact fails. A manager insert fails. Replaying the same `call_log_id` fails. Qualifying the contact creates one lead and does not add a second call record; the original row still has a null `lead_id`. The data, lead, and combined calling reports count that dial once. Existing sales-lead sessions still insert, and incentive totals for untouched leads stay the same.
