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
