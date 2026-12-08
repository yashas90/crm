-- Proposed migration 0077. Not journaled and not applied.
-- No historical booking is copied. Existing unit rows and booking PDFs stay unchanged.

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
  created_by_user_id uuid,
  created_by_name text NOT NULL,
  sales_owner_user_id uuid,
  sales_owner_name text,
  owner_state text NOT NULL,
  cancelled_at timestamptz,
  cancelled_by_user_id uuid,
  cancelled_by_name text,
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sales_bookings_status_check CHECK (status IN ('booked', 'sold', 'cancelled')),
  CONSTRAINT sales_bookings_owner_state_check CHECK (owner_state IN ('snapshot', 'unavailable')),
  CONSTRAINT sales_bookings_sale_value_check CHECK (sale_value_rs >= 0),
  CONSTRAINT sales_bookings_booking_amount_check CHECK (
    booking_amount_rs IS NULL OR booking_amount_rs >= 0
  ),
  CONSTRAINT sales_bookings_owner_snapshot_check CHECK (
    (
      owner_state = 'snapshot'
      AND sales_owner_user_id IS NOT NULL
      AND sales_owner_name IS NOT NULL
    )
    OR (owner_state = 'unavailable' AND sales_owner_user_id IS NULL)
  ),
  CONSTRAINT sales_bookings_cancel_check CHECK (
    (
      status <> 'cancelled'
      AND cancelled_at IS NULL
      AND cancellation_reason IS NULL
    )
    OR (
      status = 'cancelled'
      AND cancelled_at IS NOT NULL
      AND cancellation_reason IS NOT NULL
      AND length(btrim(cancellation_reason)) > 0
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
CREATE UNIQUE INDEX sales_bookings_active_reference_uidx
  ON sales_bookings (org_id, lead_id, project_id, unit_reference)
  WHERE status IN ('booked', 'sold') AND unit_reference IS NOT NULL;
--> statement-breakpoint
CREATE INDEX sales_bookings_owner_month_idx
  ON sales_bookings (org_id, sales_owner_user_id, booking_date)
  WHERE status IN ('booked', 'sold') AND owner_state = 'snapshot';
--> statement-breakpoint
CREATE FUNCTION sales_bookings_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'sales booking history cannot be deleted';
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
    OR NEW.owner_state IS DISTINCT FROM OLD.owner_state
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.id IS DISTINCT FROM OLD.id
  THEN
    RAISE EXCEPTION 'sales booking attribution is immutable';
  END IF;
  IF OLD.status = 'cancelled' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'cancelled sales booking cannot be reopened';
  END IF;
  IF OLD.status = 'sold' AND NEW.status = 'booked' THEN
    RAISE EXCEPTION 'sold sales booking cannot return to booked';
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
  BEFORE UPDATE OR DELETE ON sales_bookings
  FOR EACH ROW EXECUTE FUNCTION sales_bookings_guard();
