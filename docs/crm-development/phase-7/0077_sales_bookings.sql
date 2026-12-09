-- Proposed migration 0077. Not journaled and not applied.
-- D-P7-01 and D-P7-02 are approved. Exact SQL approval is still required.
-- No historical booking is copied. Existing unit rows and booking PDFs stay unchanged.
-- Zero sale value and zero booking amount are permitted. That matches nonnegative unit prices.
-- Those amounts are property sale value, not recognized revenue.
-- A unit_reference that equals project_units.unit_number is bound to that unit.
-- Any other reference stays free text and is not treated as a unique physical unit.
-- Lock order: leads, projects, project_units, sales_bookings, then users by id.
-- Insert locks an existing submission before users. Cancellation already holds the
-- booking row and then locks the actor. Lead reassignment locks the lead first.
-- Employee removal locks referencing leads before the user. Unit booking locks
-- the lead before the unit. Confirmed achievement counts sales_bookings only.

CREATE TABLE sales_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT,
  lead_id uuid NOT NULL,
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE RESTRICT,
  unit_id uuid,
  unit_reference text,
  configuration text,
  booking_date date NOT NULL,
  sale_value_rs bigint NOT NULL,
  booking_amount_rs bigint,
  status text NOT NULL DEFAULT 'booked',
  remarks text,
  submission_key text NOT NULL,
  created_by_user_id uuid NOT NULL,
  created_by_name text NOT NULL,
  sales_owner_user_id uuid NOT NULL,
  sales_owner_name text NOT NULL,
  cancelled_at timestamptz,
  cancelled_by_user_id uuid,
  cancelled_by_name text,
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT sales_bookings_status_check CHECK (
    status IS NOT NULL AND status IN ('booked', 'sold', 'cancelled')
  ),
  CONSTRAINT sales_bookings_submission_key_check CHECK (
    submission_key IS NOT NULL
    AND submission_key = regexp_replace(submission_key, '^[[:space:]]+|[[:space:]]+$', '', 'g')
    AND char_length(submission_key) BETWEEN 1 AND 128
  ),
  CONSTRAINT sales_bookings_names_check CHECK (
    created_by_name IS NOT NULL
    AND sales_owner_name IS NOT NULL
    AND created_by_name = regexp_replace(created_by_name, '^[[:space:]]+|[[:space:]]+$', '', 'g')
    AND sales_owner_name = regexp_replace(sales_owner_name, '^[[:space:]]+|[[:space:]]+$', '', 'g')
    AND char_length(created_by_name) > 0
    AND char_length(sales_owner_name) > 0
  ),
  CONSTRAINT sales_bookings_sale_value_check CHECK (
    sale_value_rs IS NOT NULL
    AND sale_value_rs >= 0
    AND sale_value_rs <= 9007199254740991
  ),
  CONSTRAINT sales_bookings_booking_amount_check CHECK (
    booking_amount_rs IS NULL
    OR (
      booking_amount_rs >= 0
      AND booking_amount_rs <= 9007199254740991
    )
  ),
  CONSTRAINT sales_bookings_cancel_check CHECK (
    (
      status IS NOT NULL
      AND status <> 'cancelled'
      AND cancelled_at IS NULL
      AND cancelled_by_user_id IS NULL
      AND cancelled_by_name IS NULL
      AND cancellation_reason IS NULL
    )
    OR (
      status = 'cancelled'
      AND created_at IS NOT NULL
      AND cancelled_at IS NOT NULL
      AND cancelled_at >= created_at
      AND cancelled_by_user_id IS NOT NULL
      AND cancelled_by_name IS NOT NULL
      AND cancelled_by_name = regexp_replace(cancelled_by_name, '^[[:space:]]+|[[:space:]]+$', '', 'g')
      AND char_length(cancelled_by_name) > 0
      AND cancellation_reason IS NOT NULL
      AND cancellation_reason = regexp_replace(cancellation_reason, '^[[:space:]]+|[[:space:]]+$', '', 'g')
      AND char_length(cancellation_reason) > 0
    )
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX sales_bookings_submission_key_uidx
  ON sales_bookings (org_id, submission_key);
--> statement-breakpoint
CREATE UNIQUE INDEX sales_bookings_active_unit_uidx
  ON sales_bookings (unit_id)
  WHERE unit_id IS NOT NULL AND status IN ('booked', 'sold');
--> statement-breakpoint
CREATE INDEX sales_bookings_owner_month_idx
  ON sales_bookings (org_id, sales_owner_user_id, booking_date)
  WHERE status IN ('booked', 'sold');
--> statement-breakpoint
CREATE FUNCTION sales_bookings_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  lead_org uuid;
  lead_assignee uuid;
  lead_deleted timestamptz;
  project_org uuid;
  project_deleted timestamptz;
  matched_unit uuid;
  match_count integer;
  unit_project uuid;
  found_unit_number text;
  owner_org uuid;
  owner_name text;
  creator_org uuid;
  creator_name text;
  actor_org uuid;
  actor_name text;
  first_user uuid;
  second_user uuid;
  existing sales_bookings%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'sales booking history cannot be deleted';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS DISTINCT FROM 'booked' THEN
      RAISE EXCEPTION 'cancelled sales booking cannot be inserted';
    END IF;
    NEW.unit_reference := nullif(
      regexp_replace(coalesce(NEW.unit_reference, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'),
      ''
    );
    NEW.configuration := nullif(
      regexp_replace(coalesce(NEW.configuration, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'),
      ''
    );

    SELECT org_id, assigned_to, deleted_at
      INTO lead_org, lead_assignee, lead_deleted
      FROM leads
      WHERE id = NEW.lead_id
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'lead not found';
    END IF;
    IF lead_deleted IS NOT NULL OR lead_org IS DISTINCT FROM NEW.org_id THEN
      RAISE EXCEPTION 'lead is outside this organization';
    END IF;
    IF lead_assignee IS NULL THEN
      RAISE EXCEPTION 'lead has no assigned sales executive';
    END IF;
    IF NEW.sales_owner_user_id IS DISTINCT FROM lead_assignee THEN
      RAISE EXCEPTION 'sales owner must be the lead assignee';
    END IF;

    SELECT org_id, deleted_at
      INTO project_org, project_deleted
      FROM projects
      WHERE id = NEW.project_id
      FOR UPDATE;
    IF NOT FOUND OR project_deleted IS NOT NULL OR project_org IS DISTINCT FROM NEW.org_id THEN
      RAISE EXCEPTION 'project is outside this organization';
    END IF;

    IF NEW.unit_reference IS NOT NULL THEN
      SELECT count(*) INTO match_count
        FROM project_units
        WHERE project_units.project_id = NEW.project_id
          AND regexp_replace(project_units.unit_number, '^[[:space:]]+|[[:space:]]+$', '', 'g')
            = NEW.unit_reference;
      IF match_count > 1 THEN
        RAISE EXCEPTION 'unit reference is ambiguous';
      END IF;
      IF match_count = 1 THEN
        SELECT project_units.id INTO matched_unit
          FROM project_units
          WHERE project_units.project_id = NEW.project_id
            AND regexp_replace(project_units.unit_number, '^[[:space:]]+|[[:space:]]+$', '', 'g')
              = NEW.unit_reference
          FOR UPDATE;
        IF NEW.unit_id IS NOT NULL AND NEW.unit_id IS DISTINCT FROM matched_unit THEN
          RAISE EXCEPTION 'unit reference does not match the selected unit';
        END IF;
        NEW.unit_id := matched_unit;
      END IF;
    END IF;

    IF NEW.unit_id IS NOT NULL THEN
      SELECT project_units.project_id, project_units.unit_number
        INTO unit_project, found_unit_number
        FROM project_units
        WHERE project_units.id = NEW.unit_id
        FOR UPDATE;
      IF NOT FOUND OR unit_project IS DISTINCT FROM NEW.project_id THEN
        RAISE EXCEPTION 'unit is outside this project';
      END IF;
      IF NEW.unit_reference IS NOT NULL
        AND NEW.unit_reference IS DISTINCT FROM regexp_replace(
          found_unit_number, '^[[:space:]]+|[[:space:]]+$', '', 'g'
        ) THEN
        RAISE EXCEPTION 'unit reference does not match the selected unit';
      END IF;
    END IF;

    SELECT * INTO existing
      FROM sales_bookings
      WHERE org_id = NEW.org_id AND submission_key = NEW.submission_key
      FOR UPDATE;
    IF FOUND THEN
      IF existing.lead_id = NEW.lead_id
        AND existing.project_id = NEW.project_id
        AND existing.unit_id IS NOT DISTINCT FROM NEW.unit_id
        AND existing.unit_reference IS NOT DISTINCT FROM NEW.unit_reference
        AND existing.configuration IS NOT DISTINCT FROM NEW.configuration
        AND existing.booking_date = NEW.booking_date
        AND existing.sale_value_rs = NEW.sale_value_rs
        AND existing.booking_amount_rs IS NOT DISTINCT FROM NEW.booking_amount_rs
      THEN
        RAISE EXCEPTION 'sales booking submission replay';
      END IF;
      RAISE EXCEPTION 'sales booking submission conflict';
    END IF;

    IF NEW.created_by_user_id = NEW.sales_owner_user_id THEN
      first_user := NEW.sales_owner_user_id;
      second_user := NULL;
    ELSIF NEW.created_by_user_id < NEW.sales_owner_user_id THEN
      first_user := NEW.created_by_user_id;
      second_user := NEW.sales_owner_user_id;
    ELSE
      first_user := NEW.sales_owner_user_id;
      second_user := NEW.created_by_user_id;
    END IF;

    SELECT org_id, name INTO owner_org, owner_name
      FROM users WHERE id = first_user FOR UPDATE;
    IF second_user IS NOT NULL THEN
      IF second_user = NEW.sales_owner_user_id THEN
        SELECT org_id, name INTO owner_org, owner_name
          FROM users WHERE id = second_user FOR UPDATE;
        SELECT org_id, name INTO creator_org, creator_name
          FROM users WHERE id = first_user;
      ELSE
        SELECT org_id, name INTO creator_org, creator_name
          FROM users WHERE id = second_user FOR UPDATE;
        SELECT org_id, name INTO owner_org, owner_name
          FROM users WHERE id = first_user;
      END IF;
    ELSE
      creator_org := owner_org;
      creator_name := owner_name;
    END IF;

    IF owner_org IS DISTINCT FROM NEW.org_id
      OR owner_name IS NULL
      OR char_length(regexp_replace(owner_name, '^[[:space:]]+|[[:space:]]+$', '', 'g')) = 0 THEN
      RAISE EXCEPTION 'sales owner is not an employee of this organization';
    END IF;
    IF creator_org IS DISTINCT FROM NEW.org_id
      OR creator_name IS NULL
      OR char_length(regexp_replace(creator_name, '^[[:space:]]+|[[:space:]]+$', '', 'g')) = 0 THEN
      RAISE EXCEPTION 'creator is not an employee of this organization';
    END IF;
    NEW.sales_owner_name := regexp_replace(owner_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    NEW.created_by_name := regexp_replace(creator_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    NEW.created_at := clock_timestamp();
    RETURN NEW;
  END IF;

  IF NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
    OR NEW.project_id IS DISTINCT FROM OLD.project_id
    OR NEW.unit_id IS DISTINCT FROM OLD.unit_id
    OR NEW.unit_reference IS DISTINCT FROM OLD.unit_reference
    OR NEW.configuration IS DISTINCT FROM OLD.configuration
    OR NEW.booking_date IS DISTINCT FROM OLD.booking_date
    OR NEW.sale_value_rs IS DISTINCT FROM OLD.sale_value_rs
    OR NEW.booking_amount_rs IS DISTINCT FROM OLD.booking_amount_rs
    OR NEW.submission_key IS DISTINCT FROM OLD.submission_key
    OR NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id
    OR NEW.created_by_name IS DISTINCT FROM OLD.created_by_name
    OR NEW.sales_owner_user_id IS DISTINCT FROM OLD.sales_owner_user_id
    OR NEW.sales_owner_name IS DISTINCT FROM OLD.sales_owner_name
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.id IS DISTINCT FROM OLD.id
  THEN
    RAISE EXCEPTION 'sales booking attribution is immutable';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'booked' AND NEW.status IN ('sold', 'cancelled'))
    OR (OLD.status = 'sold' AND NEW.status = 'cancelled')
  ) THEN
    IF OLD.status = 'cancelled' THEN
      RAISE EXCEPTION 'cancelled sales booking cannot be reopened';
    END IF;
    RAISE EXCEPTION 'sold sales booking cannot return to booked';
  END IF;

  IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    NEW.cancellation_reason := nullif(
      regexp_replace(coalesce(NEW.cancellation_reason, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'),
      ''
    );
    IF NEW.cancellation_reason IS NULL THEN
      RAISE EXCEPTION 'cancellation reason is required';
    END IF;
    IF NEW.cancelled_by_user_id IS NULL THEN
      RAISE EXCEPTION 'cancellation actor is required';
    END IF;
    SELECT org_id, name INTO actor_org, actor_name
      FROM users WHERE id = NEW.cancelled_by_user_id FOR UPDATE;
    IF actor_org IS DISTINCT FROM NEW.org_id
      OR actor_name IS NULL
      OR char_length(regexp_replace(actor_name, '^[[:space:]]+|[[:space:]]+$', '', 'g')) = 0 THEN
      RAISE EXCEPTION 'cancellation actor is outside this organization';
    END IF;
    NEW.cancelled_by_name := regexp_replace(actor_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    NEW.cancelled_at := clock_timestamp();
  END IF;

  IF OLD.status = 'cancelled' AND (
    NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
    OR NEW.cancelled_by_user_id IS DISTINCT FROM OLD.cancelled_by_user_id
    OR NEW.cancelled_by_name IS DISTINCT FROM OLD.cancelled_by_name
    OR NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason
  ) THEN
    RAISE EXCEPTION 'cancellation history is immutable';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER sales_bookings_guard
  BEFORE INSERT OR UPDATE OR DELETE ON sales_bookings
  FOR EACH ROW EXECUTE FUNCTION sales_bookings_guard();
--> statement-breakpoint
CREATE TRIGGER sales_bookings_truncate
  BEFORE TRUNCATE ON sales_bookings
  FOR EACH STATEMENT EXECUTE FUNCTION sales_bookings_guard();
