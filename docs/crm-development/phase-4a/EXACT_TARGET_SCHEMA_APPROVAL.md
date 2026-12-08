# Phase 4A — Final individual target schema

Classification: **PHASE 4A SQL REVIEW CORRECTIONS COMPLETE — FINAL MIGRATION APPROVAL REQUIRED**

D-4A-01 through D-4A-11 and the versioned architecture stay approved. This correction replaces SQL hash `19df1cd964e5db2249b0bd12fea6a8e254cea23839772000e0d7e31874cc9e81`. The earlier independent hash `71e9eefdfce8dd37a998289a6b2af02edada6c33dd284e94b5f38e914acfd648` is that same SQL plus the trailing newline. The SQL is not journaled, not applied, and not written as a migration file.

## Repository

| Item | Value |
| --- | --- |
| HEAD | `57a4d728d25f31a967a32e701e3e83a6fecf2bbf` |
| Branch | `phase-3c-accelerated-implementation` |
| Last journal entry | idx 75, `0075_missing_manager_recovery_delivery`, `when` `1780632546763` |
| Proposed file | `packages/db/migrations/0076_individual_target_versions.sql` |
| Journal | Absent. A later approval would use idx 76 and `when` `1780632546764`. |

Phase 5 has not started. `agent_targets` is still the monthly row from `0041_new_features.sql`: non-null calls, site visits, bookings, and `numeric(16,2)` revenue, default `0`, unique `(org_id, user_id, month)`, overwrite on save, no actor and no effective date.

## Approved targets

Optional presets for a later screen. They are not column defaults and this migration inserts nothing.

| Period | Metric | Preset |
| --- | --- | --- |
| Daily | Genuine outbound attempts | 200 |
| Daily | Eligible talk time | 180 minutes |
| Daily | Completed follow-ups | 20 |
| Daily | Completed site visits | 2 |
| Monthly | Completed site visits | 20 |
| Monthly | Confirmed bookings | 4 |
| Monthly | Recognized revenue | INR 500000 |

The existing monthly call target stays on `agent_targets` and on the monthly version column `target_calls`. No new preset is defined for it.

## Architecture

One table, `agent_target_versions`, with `scope` of `daily` or `monthly`. A daily revision and a monthly revision are different rows with different effective dates. `agent_targets` is not altered.

A row applies on the half-open date range `[effective_on, superseded_on)`. Null `superseded_on` is the single open row for that employee and scope. `superseded_on = effective_on` is a voided pending row: it never applied, it is kept, and it is excluded from overlap checks. Historical numbers, `id`, identity, scope, and `effective_on` cannot be updated. The only live update is setting `superseded_on` once.

`user_id` and `created_by` are uuid values without foreign keys. User deletion today deletes `agent_targets` through `userDeleteReferences` and then removes the user. A cascade or a restrict rule would either destroy target history or block that workflow. No name, email, or phone is stored. The uuid is the historical identity. There is no purge statement in this migration. Deleting a user must not delete these rows. An authorized purge is a separate later operation.

Null means unconfigured. Zero is a configured target. Each integer `CHECK` is written `col IS NULL OR col >= 0`. Revenue is `numeric(16,2)`, null or `>= 0`, and not `NaN`, because PostgreSQL treats `NaN` as greater than every finite value. A value that does not fit precision 16 raises a numeric overflow. Stored scale is 2.

Overlap protection does not use an extension:

1. `pg_advisory_xact_lock` on `hashtextextended(org_id || ':' || user_id || ':' || scope)` before any version read or user lock. The same employee and scope always take the same key, including the first insert. A hash collision only serializes unrelated employees.
2. One open row per `(org_id, user_id, scope)`.
3. One non-void row per `(org_id, user_id, scope, effective_on)`.
4. The same trigger then locks existing version rows and rejects an overlapping non-void range.

User-row locks come after that advisory lock, in UUID order. A direct insert still runs the trigger. The open index alone does not stop overlapping closed ranges.

### Effective dates

Computed after the advisory lock from `clock_timestamp()` in `Asia/Kolkata`. A wait that crosses midnight uses the later date. A normal insert must be open and must use that boundary. A closed or voided row cannot be inserted. A normal close must use that same boundary. A void is only the pending row before its effective date, and only a later update can create it. The caller cannot choose another date.

Daily next working day, with Monday off and Sunday working:

| Edited on | Effective |
| --- | --- |
| Tuesday–Saturday | The next calendar day |
| Sunday | Tuesday |
| Monday | Tuesday |

Monthly: the first day of the next calendar month, including the January boundary after December.

The current working day and the current calendar month stay on the version that already covers them, or on the legacy fallback when no version covers them. The first version for an employee is not backdated onto today or this month.

A second edit before the pending row starts voids that row (`superseded_on = effective_on`) and inserts one replacement on the same boundary. Both statements are one transaction. A deferred constraint rejects a committed void or close that has no successor, so a failed insert cannot leave a gap. Void is allowed only while `effective_on` is still after the post-lock date. A started row cannot be voided. `DELETE` and `TRUNCATE` are rejected. `user_id` and `created_by` are checked against `users.org_id` on insert and are not foreign keys, so a later user delete leaves the version. The API sets `created_by` from the authenticated user and still limits writes to an admin or a reporting manager.

### Resolver

Used by the targets screen, executive workspace, manager workspace, mobile, and the morning-brief target amount.

For one employee, one scope, and one IST date:

1. If a non-void version covers that date, each metric on that version is authoritative. Null stays unconfigured and does not read `agent_targets`.
2. If no version covers that date, a monthly metric reads `agent_targets` for that `YYYY-MM` when a row exists. Daily metrics have no legacy column and are unconfigured.
3. No covering version and no legacy row means unconfigured.
4. A future version does not cover today. Explicit zero is configured.

Morning brief still prefers the incentive-band eligibility amount when a band exists. The operational revenue target is used only in that existing fallback path, and only through this resolver. It is not an incentive threshold.

Legacy `PUT /api/agent-targets` must not overwrite a covered month or apply a change today. It writes a monthly version effective on the first of next month. The current `agent_targets` row remains the fallback for months with no version. Implementation also stops the current behavior that lets any signed-in user list every target and lets any manager write any employee. Reads and writes use the actor’s organization, the admin organization scope, or `listDashboardTeamUserIds`. An agent reads only their own rows. A direct call with another user id is rejected.

### Metrics the table does not calculate

| Metric | Read |
| --- | --- |
| Daily attempts | `device_call_evidence` predicate below. Not `call_records` alone, and not the answered-call filter. |
| Answered calls and talk time | Existing `answeredCallFilter` and `connectedTalkTimeFilter`. Talk target is minutes; compare `daily_talk_minutes * 60` with `duration_seconds`. Do not round a partial minute up. |
| Phase 3C contact evidence | `device_call_evidence.eligible = true`. Unchanged. |
| Daily follow-ups | `lead_activities.type = 'follow_up'`, which is written only after an accepted completion. Date is `created_at` in the IST day. Actor is `user_id`. |
| Daily and monthly site visits | `site_visits.status = 'completed'`. Daily uses `visit_date` as the IST date. Monthly keeps the current targets-screen window until a separate approval changes it. |
| Confirmed bookings | The monthly target value is configurable. Achievement is unavailable until Phase 7. It is not shown as zero. |
| Recognized revenue | Approved and collected closure, `net_revenue * share_percent / 100`, month from `deal_closure_date`. Formulas stay in incentive and TCF code. |

D-4A-05: new daily reads use IST calendar days, including time outside 10:00–19:00. Existing monthly call, visit, and legacy won-lead windows stay as they are. D-4A-06: Monday actuals are shown and the mandatory daily comparison is omitted. The working week is fixed here. It does not follow a later escalation-schedule edit.

### Outbound attempt

Phase 3C already persists a genuine zero-duration outgoing attempt without a schema change. Android `matchOutgoing` keeps a single `OUTGOING_TYPE` row, including duration 0, and returns `ambiguous` when more than one row matches. The mobile client submits that row only when the read is `outgoing` and `callLogId` is present. The API inserts `device_call_evidence` with `direction = 'outgoing'`, `duration_seconds = 0`, `eligible = false`, and `ineligibility_reason = 'zero_duration'`. It does not insert `call_records`, does not consume the session, and does not resolve the escalation. `previous_episode` and `technical_failure` take precedence over `zero_duration`. Replay of the same device and call-log id returns the existing evidence row. `device_call_evidence_replay_uidx` blocks a second insert.

Count one `device_call_evidence` row when all of these are true:

- `direction = 'outgoing'`.
- `ineligibility_reason` is null, or `ineligibility_reason = 'zero_duration'` and `duration_seconds = 0`.
- The row is the stored evidence for its `(agent_device_id, call_log_id)`.

`ineligibility_reason` null is the existing eligible row: current episode, duration greater than 0, and not a technical failure. It counts as an attempt even when talk time is below 3 seconds. `zero_duration` counts as an unsuccessful attempt. Neither reason is an answered call or eligible talk time. Only `eligible = true` remains Phase 3C contact evidence and escalation resolution.

Excluded: a session with no evidence row, incoming and non-outgoing native reads, `no_match`, `ambiguous`, `permission_denied`, `read_failed`, `technical_failure`, `previous_episode`, a repeated call-log id, and any `call_records` row that has no such evidence, including `web-manual` and `mobile-manual`. A typed disposition is not an attempt. Talk time, TCF, and incentive filters stay on the existing answered-call rules.

### Confirmed booking

No existing record is an immutable booking-time sales owner. `unit_booked` stores the acting user, and that actor is not defined as the sales owner. `project_units.assigned_lead_id` points at the lead. `leads.assigned_to` can change later. Closure rows and commission shares are later financial attribution, not a snapshot taken when the unit was booked. Cancellation only changes unit status. It does not retain an owner.

The monthly `target_bookings` value remains configurable. Achievement is unavailable until Phase 7 stores an immutable sales owner at booking time. The screen must not show that unavailable achievement as zero, must not count won leads, and must not use the current assignee or the activity actor. This migration adds no booking column. Phase 7 owns that attribution record. Won-lead status remains a separate metric.

### Financial policy

Existing `INCENTIVE_BANDS` already encode NE/N0/N1 at 5x, 5%, and 15%, N2 at 4x, 3%, and 7%, and N3 at 3x, 1.5%, and 5%. Mentoring, quarterly disbursement, ESOP, convertible deals, and collected-invoice rules stay in that code. Appraisal eligibility stays quarterly and designation-based. This table does not feed those formulas. Employee band or grade does not grant permission. Phase 9 owns further financial work.

### Proposed Drizzle shape

Not applied:

```ts
export const agentTargetVersions = pgTable("agent_target_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
  userId: uuid("user_id").notNull(),
  scope: text("scope").notNull(),
  effectiveOn: date("effective_on").notNull(),
  supersededOn: date("superseded_on"),
  targetCalls: integer("target_calls"),
  targetSiteVisits: integer("target_site_visits"),
  targetBookings: integer("target_bookings"),
  targetRevenue: numeric("target_revenue", { precision: 16, scale: 2 }),
  dailyCallTarget: integer("daily_call_target"),
  dailyTalkMinutes: integer("daily_talk_minutes"),
  dailyFollowUpTarget: integer("daily_follow_up_target"),
  dailySiteVisitTarget: integer("daily_site_visit_target"),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
```

Checks, partial unique indexes, triggers, and `--> statement-breakpoint` stay in the SQL file. `userId` and `createdBy` intentionally have no `.references()`.

## Migration 0076

The runner applies one journaled file in one transaction and stores the SHA-256 of that file in `drizzle.__drizzle_migrations`. This file is not journaled, so the runner will not execute it. `--> statement-breakpoint` separates statements and is part of the file bytes. There is no generated down migration.

Rollback is a separate transaction. It is not part of the hashed migration file. It locks `drizzle.__drizzle_migrations` and then `agent_target_versions`, refuses when any version row exists, drops only these objects, and deletes only the tracking row whose `hash` is the canonical migration SHA-256 and whose `created_at` is `1780632546764`. `agent_targets` is not locked or changed. After any version exists, fix forward. Do not edit 0076 after it has been applied.

```sql
BEGIN;
LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE agent_target_versions IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
  IF (
    SELECT count(*) FROM drizzle.__drizzle_migrations
    WHERE hash = '6991480acdd084035e21c5e491c86b02ea06b33989c3863cc4f285a813687068'
      AND created_at = 1780632546764
  ) <> 1 THEN
    RAISE EXCEPTION 'migration 0076 tracking row was not found';
  END IF;
  IF EXISTS (
    SELECT 1 FROM drizzle.__drizzle_migrations WHERE created_at > 1780632546764
  ) THEN
    RAISE EXCEPTION 'rollback refused because a later migration exists';
  END IF;
  IF EXISTS (SELECT 1 FROM agent_target_versions) THEN
    RAISE EXCEPTION 'rollback refused because target history exists';
  END IF;
END $$;
DROP TRIGGER IF EXISTS agent_target_versions_commit ON agent_target_versions;
DROP FUNCTION IF EXISTS agent_target_versions_commit();
DROP TRIGGER IF EXISTS agent_target_versions_no_truncate ON agent_target_versions;
DROP TRIGGER IF EXISTS agent_target_versions_no_delete ON agent_target_versions;
DROP FUNCTION IF EXISTS agent_target_versions_block_delete();
DROP TRIGGER IF EXISTS agent_target_versions_guard ON agent_target_versions;
DROP FUNCTION IF EXISTS agent_target_versions_guard();
DROP FUNCTION IF EXISTS agent_target_next_working_day(date);
DROP TABLE IF EXISTS agent_target_versions;
DELETE FROM drizzle.__drizzle_migrations
WHERE hash = '6991480acdd084035e21c5e491c86b02ea06b33989c3863cc4f285a813687068'
  AND created_at = 1780632546764;
COMMIT;
```

```sql
-- Proposed migration 0076. Not journaled and not applied.
-- agent_targets is unchanged. No employee receives a target from this statement.

CREATE FUNCTION agent_target_next_working_day(as_of date) RETURNS date
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE EXTRACT(DOW FROM as_of)
    WHEN 0 THEN as_of + 2
    WHEN 1 THEN as_of + 1
    WHEN 6 THEN as_of + 1
    ELSE as_of + 1
  END;
$$;
--> statement-breakpoint
CREATE TABLE agent_target_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL,
  scope text NOT NULL,
  effective_on date NOT NULL,
  superseded_on date,
  target_calls integer,
  target_site_visits integer,
  target_bookings integer,
  target_revenue numeric(16, 2),
  daily_call_target integer,
  daily_talk_minutes integer,
  daily_follow_up_target integer,
  daily_site_visit_target integer,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_target_versions_scope_check CHECK (scope IN ('daily', 'monthly')),
  CONSTRAINT agent_target_versions_range_check CHECK (
    superseded_on IS NULL OR superseded_on >= effective_on
  ),
  CONSTRAINT agent_target_versions_daily_scope_check CHECK (
    scope <> 'daily'
    OR (
      target_calls IS NULL
      AND target_site_visits IS NULL
      AND target_bookings IS NULL
      AND target_revenue IS NULL
    )
  ),
  CONSTRAINT agent_target_versions_monthly_scope_check CHECK (
    scope <> 'monthly'
    OR (
      daily_call_target IS NULL
      AND daily_talk_minutes IS NULL
      AND daily_follow_up_target IS NULL
      AND daily_site_visit_target IS NULL
    )
  ),
  CONSTRAINT agent_target_versions_target_calls_check CHECK (
    target_calls IS NULL OR target_calls >= 0
  ),
  CONSTRAINT agent_target_versions_target_site_visits_check CHECK (
    target_site_visits IS NULL OR target_site_visits >= 0
  ),
  CONSTRAINT agent_target_versions_target_bookings_check CHECK (
    target_bookings IS NULL OR target_bookings >= 0
  ),
  CONSTRAINT agent_target_versions_target_revenue_check CHECK (
    target_revenue IS NULL
    OR (target_revenue >= 0 AND target_revenue <> 'NaN'::numeric)
  ),
  CONSTRAINT agent_target_versions_daily_call_target_check CHECK (
    daily_call_target IS NULL OR daily_call_target >= 0
  ),
  CONSTRAINT agent_target_versions_daily_talk_minutes_check CHECK (
    daily_talk_minutes IS NULL OR daily_talk_minutes >= 0
  ),
  CONSTRAINT agent_target_versions_daily_follow_up_target_check CHECK (
    daily_follow_up_target IS NULL OR daily_follow_up_target >= 0
  ),
  CONSTRAINT agent_target_versions_daily_site_visit_target_check CHECK (
    daily_site_visit_target IS NULL OR daily_site_visit_target >= 0
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX agent_target_versions_one_open_uidx
  ON agent_target_versions (org_id, user_id, scope)
  WHERE superseded_on IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX agent_target_versions_one_live_start_uidx
  ON agent_target_versions (org_id, user_id, scope, effective_on)
  WHERE superseded_on IS NULL OR superseded_on > effective_on;
--> statement-breakpoint
CREATE INDEX agent_target_versions_lookup_idx
  ON agent_target_versions (org_id, user_id, scope, effective_on);
--> statement-breakpoint
CREATE FUNCTION agent_target_versions_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  as_of date;
  expected date;
  conflict_id uuid;
  employee_ok boolean;
  actor_ok boolean;
BEGIN
  PERFORM set_config('lock_timeout', '4s', true);
  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.org_id::text || ':' || NEW.user_id::text || ':' || NEW.scope, 0)
  );
  as_of := (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
  IF NEW.scope = 'daily' THEN
    expected := agent_target_next_working_day(as_of);
  ELSE
    expected := (date_trunc('month', as_of)::date + interval '1 month')::date;
  END IF;

  IF NEW.superseded_on IS NOT NULL AND NEW.superseded_on < NEW.effective_on THEN
    RAISE EXCEPTION 'target version end is before its effective date'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.superseded_on IS NOT NULL THEN
      RAISE EXCEPTION 'target versions must be inserted open'
        USING ERRCODE = 'P0001';
    END IF;
    IF NEW.user_id <= NEW.created_by THEN
      PERFORM 1 FROM users WHERE id = NEW.user_id FOR SHARE;
      IF NEW.created_by <> NEW.user_id THEN
        PERFORM 1 FROM users WHERE id = NEW.created_by FOR SHARE;
      END IF;
    ELSE
      PERFORM 1 FROM users WHERE id = NEW.created_by FOR SHARE;
      PERFORM 1 FROM users WHERE id = NEW.user_id FOR SHARE;
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM users WHERE id = NEW.user_id AND org_id = NEW.org_id
    ) INTO employee_ok;
    SELECT EXISTS (
      SELECT 1 FROM users WHERE id = NEW.created_by AND org_id = NEW.org_id
    ) INTO actor_ok;
    IF NOT employee_ok THEN
      RAISE EXCEPTION 'target employee is not in the organization'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT actor_ok THEN
      RAISE EXCEPTION 'target actor is not in the organization'
        USING ERRCODE = 'P0001';
    END IF;
    IF NEW.effective_on IS DISTINCT FROM expected THEN
      RAISE EXCEPTION 'target effective date must be the next approved boundary'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.org_id IS DISTINCT FROM OLD.org_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.scope IS DISTINCT FROM OLD.scope
      OR NEW.effective_on IS DISTINCT FROM OLD.effective_on
      OR NEW.target_calls IS DISTINCT FROM OLD.target_calls
      OR NEW.target_site_visits IS DISTINCT FROM OLD.target_site_visits
      OR NEW.target_bookings IS DISTINCT FROM OLD.target_bookings
      OR NEW.target_revenue IS DISTINCT FROM OLD.target_revenue
      OR NEW.daily_call_target IS DISTINCT FROM OLD.daily_call_target
      OR NEW.daily_talk_minutes IS DISTINCT FROM OLD.daily_talk_minutes
      OR NEW.daily_follow_up_target IS DISTINCT FROM OLD.daily_follow_up_target
      OR NEW.daily_site_visit_target IS DISTINCT FROM OLD.daily_site_visit_target
      OR NEW.created_by IS DISTINCT FROM OLD.created_by
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'target version history is immutable'
        USING ERRCODE = 'P0001';
    END IF;
    IF OLD.superseded_on IS NOT NULL
      AND NEW.superseded_on IS DISTINCT FROM OLD.superseded_on
    THEN
      RAISE EXCEPTION 'closed target version cannot be changed'
        USING ERRCODE = 'P0001';
    END IF;
    IF NEW.superseded_on IS DISTINCT FROM OLD.superseded_on
      AND NEW.superseded_on = OLD.effective_on
      AND NOT (OLD.effective_on > as_of)
    THEN
      RAISE EXCEPTION 'a started target version cannot be voided'
        USING ERRCODE = 'P0001';
    END IF;
    IF NEW.superseded_on IS DISTINCT FROM OLD.superseded_on
      AND NEW.superseded_on IS DISTINCT FROM OLD.effective_on
      AND (
        NEW.superseded_on IS DISTINCT FROM expected
        OR NEW.superseded_on <= as_of
        OR NEW.superseded_on <= OLD.effective_on
      )
    THEN
      RAISE EXCEPTION 'target close date must be the next approved boundary'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  PERFORM 1
  FROM agent_target_versions
  WHERE org_id = NEW.org_id
    AND user_id = NEW.user_id
    AND scope = NEW.scope
    AND id IS DISTINCT FROM NEW.id
  FOR UPDATE;

  SELECT existing.id
  INTO conflict_id
  FROM agent_target_versions existing
  WHERE existing.org_id = NEW.org_id
    AND existing.user_id = NEW.user_id
    AND existing.scope = NEW.scope
    AND existing.id IS DISTINCT FROM NEW.id
    AND (existing.superseded_on IS NULL OR existing.superseded_on > existing.effective_on)
    AND (NEW.superseded_on IS NULL OR NEW.superseded_on > NEW.effective_on)
    AND existing.effective_on < COALESCE(NEW.superseded_on, 'infinity'::date)
    AND NEW.effective_on < COALESCE(existing.superseded_on, 'infinity'::date)
  LIMIT 1;

  IF conflict_id IS NOT NULL THEN
    RAISE EXCEPTION 'target versions overlap'
      USING ERRCODE = '23P01';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER agent_target_versions_guard
  BEFORE INSERT OR UPDATE ON agent_target_versions
  FOR EACH ROW
  EXECUTE FUNCTION agent_target_versions_guard();
--> statement-breakpoint
CREATE FUNCTION agent_target_versions_block_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'target version history cannot be deleted'
    USING ERRCODE = 'P0001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER agent_target_versions_no_delete
  BEFORE DELETE ON agent_target_versions
  FOR EACH ROW
  EXECUTE FUNCTION agent_target_versions_block_delete();
--> statement-breakpoint
CREATE TRIGGER agent_target_versions_no_truncate
  BEFORE TRUNCATE ON agent_target_versions
  FOR EACH STATEMENT
  EXECUTE FUNCTION agent_target_versions_block_delete();
--> statement-breakpoint
CREATE FUNCTION agent_target_versions_commit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.superseded_on IS NOT NULL
    AND NEW.superseded_on > NEW.effective_on
    AND NOT EXISTS (
      SELECT 1
      FROM agent_target_versions successor
      WHERE successor.org_id = NEW.org_id
        AND successor.user_id = NEW.user_id
        AND successor.scope = NEW.scope
        AND successor.effective_on = NEW.superseded_on
        AND (
          successor.superseded_on IS NULL
          OR successor.superseded_on > successor.effective_on
        )
    )
  THEN
    RAISE EXCEPTION 'a closed target version requires its replacement'
      USING ERRCODE = 'P0001';
  END IF;
  IF NEW.superseded_on IS NOT NULL
    AND NEW.superseded_on = NEW.effective_on
    AND NOT EXISTS (
      SELECT 1
      FROM agent_target_versions successor
      WHERE successor.org_id = NEW.org_id
        AND successor.user_id = NEW.user_id
        AND successor.scope = NEW.scope
        AND successor.id IS DISTINCT FROM NEW.id
        AND successor.effective_on = NEW.effective_on
        AND (
          successor.superseded_on IS NULL
          OR successor.superseded_on > successor.effective_on
        )
    )
  THEN
    RAISE EXCEPTION 'a voided pending version requires its replacement'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER agent_target_versions_commit
  AFTER INSERT OR UPDATE ON agent_target_versions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION agent_target_versions_commit();
```

`agent_targets`, call evidence, closures, and incentive functions are not modified. Existing API statements that do not mention the new table remain valid until the later authorization change.

## Acceptance scenarios

Run only after SQL approval, on the isolated database, and only once 0076 is journaled.

1. Migration leaves every `agent_targets` value unchanged.
2. Migration inserts no preset of 200, 180, 20, 2, 4, or 500000.
3. One employee can receive a daily version without receiving a monthly version.
4. A daily version and a monthly version for the same employee have independent effective dates.
5. A Tuesday insert is effective Wednesday, and Tuesday’s covering target is unchanged.
6. A Sunday insert is effective Tuesday.
7. A Monday insert is effective Tuesday.
8. A December monthly insert is effective 1 January.
9. A 31 January monthly insert is effective 1 February.
10. A second edit on the same day voids the pending row and leaves one open replacement.
11. Two concurrent open inserts for the same employee and scope produce one commit and one rejection.
12. A new range that overlaps a closed live range fails with `23P01`.
13. An update of any numeric column fails with `P0001`.
14. Voiding a row whose `effective_on` is today or earlier fails.
15. Closing a started row with an end on or before today fails.
16. After the user-delete workflow, the version row and its `user_id` remain, and the legacy `agent_targets` row is still removed.
17. An agent listing every target is rejected. The same agent can read their own target.
18. A manager can write a reporting-line employee and is rejected for an employee outside that line, including a direct API user id.
19. A version whose `org_id` is not the actor’s organization is rejected.
20. Eligible outgoing evidence counts as an attempt, including talk below 3 seconds. Stored `zero_duration` evidence also counts. That zero-duration row creates no `call_records` row, no answered call, no talk time, and no Phase 3C escalation resolution.
21. `technical_failure`, `previous_episode`, a repeated `(agent_device_id, call_log_id)`, a session with no evidence, an incoming or ambiguous native read, and a manual `call_records` row without this evidence do not count as attempts.
22. A monthly booking target can be saved. Its achievement stays unavailable, including after a lead reassignment, a unit cancellation, and a won lead with no owner snapshot. The unavailable result is not zero and does not use `assigned_to`, the activity actor, or a closure share.
23. Recognized revenue for the operational target equals the existing approved collected share amount. `estimated_value` and the 500000 preset do not enter the incentive formula.
24. A covering version with null does not inherit a legacy number. Zero on that version remains zero. A date with no version uses the legacy monthly row when one exists, and is unconfigured when it does not.
25. Monday returns actuals and omits the mandatory daily comparison. Sunday remains a mandatory day.
26. Incentive band rates, TCF collection status, and the answered-call filter remain unchanged by the migration.
27. A forced failure inside the migration transaction leaves neither the table nor the functions behind.
28. An insert with `superseded_on` in the past is rejected.
29. An insert with `superseded_on = effective_on` is rejected.
30. An update of `id` is rejected.
31. Two first inserts for an empty employee and scope: one commits, the other waits, and the ranges do not overlap.
32. Two pending replacements: one void plus insert commits, and the other transaction leaves the prior open row in place.
33. Writes for different employees or different scopes take the advisory key and then user locks in UUID order, and both can finish without a deadlock.
34. A close date that is not the post-lock next boundary is rejected.
35. A close or void that commits without its successor is rejected.
36. A void followed by a failed insert rolls back, and the pending row stays open.
37. The effective date is read after the advisory lock, so an IST date change during the wait uses the later boundary.
38. `DELETE` and `TRUNCATE` of a version are rejected. Deleting the employee does not delete the version.
39. An unknown employee UUID is rejected.
40. An employee whose `users.org_id` differs from the version is rejected.
41. A missing or other-organization `created_by` is rejected. The API still supplies that value from the session.
42. A user delete that commits before the insert makes the insert fail. A delete that waits for the insert leaves the version after the user is gone.
43. `target_revenue` of `NaN` is rejected. Null and zero are accepted.
44. Rollback raises when any version exists, and it drops nothing.
45. With an empty version table, rollback removes only the tracking row for this file hash and `created_at` `1780632546764`, and every `agent_targets` row stays.

Overlapping closed ranges remain scenario 12.

## Canonical bytes

The migration hash covers the fenced SQL from `-- Proposed migration 0076` through `EXECUTE FUNCTION agent_target_versions_commit();`, encoded as UTF-8 without a BOM, with LF endings and exactly one newline after that statement. `--> statement-breakpoint` lines are included. The previous hash omitted that final newline and used the older function ending. The rollback script is outside this hash. The document hash uses the same encoding of the whole file, with one final newline, after removing the `Document SHA-256` line so that line can record the result.

## Readiness

Booking achievement stays unavailable until Phase 7 adds an immutable sales-owner snapshot taken when the unit is booked. That column is not part of 0076. Implementation waits on migration approval.

Migration SHA-256: `6991480acdd084035e21c5e491c86b02ea06b33989c3863cc4f285a813687068`.

Document SHA-256: `9d0639b49469eaf6944581b800b8f558ea179cf9a86492f1658f12e14a04abed`.
