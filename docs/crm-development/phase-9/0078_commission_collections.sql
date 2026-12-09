-- Phase 9 candidate. Not journaled. Not applied.
-- Installments, adjustment history, and effective-dated inputs.
-- Legacy invoice_status is not copied and is not added to installment totals.

CREATE TABLE commission_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  tcf_id uuid NOT NULL REFERENCES transaction_closures (id),
  amount_rs numeric(14, 2) NOT NULL,
  collected_on date NOT NULL,
  idempotency_key text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT commission_collections_amount_check CHECK (amount_rs > 0),
  CONSTRAINT commission_collections_key_check CHECK (length(btrim(idempotency_key)) > 0)
);

CREATE UNIQUE INDEX commission_collections_org_key_uidx
  ON commission_collections (org_id, idempotency_key);

CREATE INDEX commission_collections_tcf_idx
  ON commission_collections (tcf_id, collected_on);

CREATE FUNCTION commission_collections_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  closure_org uuid;
  closure_net numeric(14, 2);
  collected numeric(14, 2);
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'collection history cannot be rewritten';
  END IF;
  SELECT org_id, net_revenue INTO closure_org, closure_net
    FROM transaction_closures WHERE id = NEW.tcf_id FOR UPDATE;
  IF closure_org IS NULL OR closure_org <> NEW.org_id THEN
    RAISE EXCEPTION 'collection organization does not match the closure';
  END IF;
  SELECT coalesce(sum(amount_rs), 0) INTO collected
    FROM commission_collections WHERE tcf_id = NEW.tcf_id;
  IF collected + NEW.amount_rs > closure_net THEN
    RAISE EXCEPTION 'collection exceeds eligible net revenue';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER commission_collections_guard
  BEFORE INSERT OR UPDATE OR DELETE ON commission_collections
  FOR EACH ROW EXECUTE FUNCTION commission_collections_guard();

CREATE TRIGGER commission_collections_truncate_guard
  BEFORE TRUNCATE ON commission_collections
  FOR EACH STATEMENT EXECUTE FUNCTION commission_collections_guard();

CREATE TABLE financial_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  source_table text NOT NULL,
  source_id uuid NOT NULL,
  amount_rs numeric(14, 2) NOT NULL,
  reason text NOT NULL,
  actor_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT financial_adjustments_amount_check CHECK (amount_rs <> 0),
  CONSTRAINT financial_adjustments_reason_check CHECK (length(btrim(reason)) > 0),
  CONSTRAINT financial_adjustments_source_check CHECK (
    source_table IN ('transaction_closures', 'commission_collections', 'incentive_approvals')
  ),
  CONSTRAINT financial_adjustments_status_check CHECK (
    status IN ('pending_approval', 'approved', 'rejected')
  )
);

CREATE INDEX financial_adjustments_source_idx
  ON financial_adjustments (org_id, source_table, source_id);

CREATE FUNCTION financial_adjustments_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'adjustment history cannot be deleted';
  END IF;
  IF NEW.amount_rs IS DISTINCT FROM OLD.amount_rs
    OR NEW.reason IS DISTINCT FROM OLD.reason
    OR NEW.actor_id IS DISTINCT FROM OLD.actor_id
    OR NEW.source_id IS DISTINCT FROM OLD.source_id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id THEN
    RAISE EXCEPTION 'adjustment history cannot be rewritten';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER financial_adjustments_guard
  BEFORE UPDATE ON financial_adjustments
  FOR EACH ROW EXECUTE FUNCTION financial_adjustments_guard();

CREATE TRIGGER financial_adjustments_delete_guard
  BEFORE DELETE ON financial_adjustments
  FOR EACH ROW EXECUTE FUNCTION financial_adjustments_guard();

CREATE TRIGGER financial_adjustments_truncate_guard
  BEFORE TRUNCATE ON financial_adjustments
  FOR EACH STATEMENT EXECUTE FUNCTION financial_adjustments_guard();

CREATE TABLE employee_finance_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  user_id uuid NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  monthly_gross numeric(14, 2) NOT NULL,
  designation text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT employee_finance_periods_gross_check CHECK (monthly_gross >= 0),
  CONSTRAINT employee_finance_periods_range_check CHECK (
    effective_to IS NULL OR effective_to >= effective_from
  )
);

CREATE UNIQUE INDEX employee_finance_periods_start_uidx
  ON employee_finance_periods (user_id, effective_from);

CREATE TABLE team_membership_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  user_id uuid NOT NULL,
  leader_user_id uuid NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT team_membership_periods_range_check CHECK (
    effective_to IS NULL OR effective_to >= effective_from
  )
);

CREATE UNIQUE INDEX team_membership_periods_start_uidx
  ON team_membership_periods (user_id, leader_user_id, effective_from);
