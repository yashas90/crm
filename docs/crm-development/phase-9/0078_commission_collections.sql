-- Phase 9 candidate. Not journaled. Not applied.
-- Half-open periods: effective_from is inclusive and effective_to is exclusive.
-- A null effective_to means the period is still open. Empty ranges are rejected.
-- Legacy invoice_status = collected with no installment rows stays fully
-- recognized and permanently closed to new installments. An adjustment does
-- not reopen it. Reconciliation is deferred. After any installment exists,
-- only the installment sum is collected.
-- Lock order for a collection: transaction_closures, users, then the existing
-- installment for the idempotency key.
-- Adjustments lock the source closure or approval before the actor.
-- Salary and membership changes lock users in id order and do not lock closures.

ALTER TABLE transaction_closures
  ADD COLUMN collection_reconciled_at timestamptz,
  ADD COLUMN booking_id uuid REFERENCES sales_bookings (id) ON DELETE RESTRICT,
  ADD CONSTRAINT transaction_closures_net_revenue_finite_check
    CHECK (net_revenue <> 'NaN'::numeric);
--> statement-breakpoint
ALTER TABLE transaction_closure_shares
  ADD CONSTRAINT transaction_closure_shares_percent_finite_check
    CHECK (share_percent <> 'NaN'::numeric);
--> statement-breakpoint
CREATE TABLE commission_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  tcf_id uuid NOT NULL REFERENCES transaction_closures (id),
  amount_rs numeric(14, 2) NOT NULL,
  collected_on date NOT NULL,
  idempotency_key text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT commission_collections_amount_check CHECK (
    amount_rs <> 'NaN'::numeric AND amount_rs > 0
  ),
  CONSTRAINT commission_collections_key_check CHECK (
    char_length(btrim(idempotency_key)) BETWEEN 1 AND 128
    AND idempotency_key = btrim(idempotency_key)
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX commission_collections_org_key_uidx
  ON commission_collections (org_id, idempotency_key);
--> statement-breakpoint
CREATE INDEX commission_collections_tcf_idx
  ON commission_collections (tcf_id, collected_on);
--> statement-breakpoint
CREATE TABLE financial_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  source_table text NOT NULL,
  source_id uuid NOT NULL,
  amount_rs numeric(14, 2) NOT NULL,
  reason text NOT NULL,
  actor_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval',
  idempotency_key text NOT NULL,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT financial_adjustments_amount_check CHECK (
    amount_rs <> 'NaN'::numeric AND amount_rs <> 0
  ),
  CONSTRAINT financial_adjustments_reason_check CHECK (
    char_length(btrim(reason)) BETWEEN 1 AND 2000 AND reason = btrim(reason)
  ),
  CONSTRAINT financial_adjustments_key_check CHECK (
    char_length(btrim(idempotency_key)) BETWEEN 1 AND 128
    AND idempotency_key = btrim(idempotency_key)
  ),
  CONSTRAINT financial_adjustments_source_check CHECK (
    source_table IN ('transaction_closures', 'commission_collections', 'incentive_approvals')
  ),
  CONSTRAINT financial_adjustments_status_check CHECK (
    status IN ('pending_approval', 'approved', 'rejected')
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX financial_adjustments_org_key_uidx
  ON financial_adjustments (org_id, idempotency_key);
--> statement-breakpoint
CREATE INDEX financial_adjustments_source_idx
  ON financial_adjustments (org_id, source_table, source_id);
--> statement-breakpoint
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
  CONSTRAINT employee_finance_periods_gross_check CHECK (
    monthly_gross <> 'NaN'::numeric AND monthly_gross >= 0
  ),
  CONSTRAINT employee_finance_periods_range_check CHECK (
    effective_to IS NULL OR effective_to > effective_from
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX employee_finance_periods_start_uidx
  ON employee_finance_periods (user_id, effective_from);
--> statement-breakpoint
CREATE TABLE team_membership_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  user_id uuid NOT NULL,
  leader_user_id uuid NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT team_membership_periods_self_check CHECK (user_id <> leader_user_id),
  CONSTRAINT team_membership_periods_range_check CHECK (
    effective_to IS NULL OR effective_to > effective_from
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX team_membership_periods_start_uidx
  ON team_membership_periods (user_id, leader_user_id, effective_from);
--> statement-breakpoint
CREATE TABLE appraisal_sale_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  booking_id uuid NOT NULL REFERENCES sales_bookings (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL,
  quarter_key text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT appraisal_sale_credits_quarter_check CHECK (char_length(btrim(quarter_key)) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX appraisal_sale_credits_booking_uidx
  ON appraisal_sale_credits (booking_id);
--> statement-breakpoint
CREATE FUNCTION commission_collections_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  closure_org uuid;
  closure_net numeric;
  closure_status text;
  closure_invoice text;
  collected numeric;
  existing_tcf uuid;
  existing_amount numeric;
  existing_on date;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'collection history cannot be rewritten';
  END IF;
  IF NEW.amount_rs IS NULL OR NEW.amount_rs = 'NaN'::numeric OR NEW.amount_rs <= 0 THEN
    RAISE EXCEPTION 'unsupported monetary value';
  END IF;
  IF NEW.idempotency_key IS NULL
    OR char_length(btrim(NEW.idempotency_key)) < 1
    OR char_length(btrim(NEW.idempotency_key)) > 128
    OR NEW.idempotency_key <> btrim(NEW.idempotency_key) THEN
    RAISE EXCEPTION 'collection idempotency key is invalid';
  END IF;
  NEW.created_at := clock_timestamp();
  SELECT org_id, net_revenue, status, invoice_status
    INTO closure_org, closure_net, closure_status, closure_invoice
    FROM transaction_closures
    WHERE id = NEW.tcf_id
    FOR UPDATE;
  IF NOT FOUND OR closure_org IS DISTINCT FROM NEW.org_id THEN
    RAISE EXCEPTION 'collection organization does not match the closure';
  END IF;
  IF closure_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'closure is not approved';
  END IF;
  PERFORM 1 FROM users
    WHERE id = NEW.created_by AND org_id = NEW.org_id AND is_active
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'financial actor is not in the organization';
  END IF;
  SELECT tcf_id, amount_rs, collected_on
    INTO existing_tcf, existing_amount, existing_on
    FROM commission_collections
    WHERE org_id = NEW.org_id AND idempotency_key = NEW.idempotency_key
    FOR UPDATE;
  IF FOUND THEN
    IF existing_tcf = NEW.tcf_id
      AND existing_amount = NEW.amount_rs
      AND existing_on = NEW.collected_on THEN
      RAISE EXCEPTION 'collection replay' USING ERRCODE = 'P9001';
    END IF;
    RAISE EXCEPTION 'collection conflict' USING ERRCODE = 'P9002';
  END IF;
  IF closure_invoice = 'collected' AND NOT EXISTS (
    SELECT 1 FROM commission_collections WHERE tcf_id = NEW.tcf_id
  ) THEN
    RAISE EXCEPTION 'historical collection is closed';
  END IF;
  SELECT coalesce(sum(amount_rs), 0) INTO collected
    FROM commission_collections
    WHERE tcf_id = NEW.tcf_id;
  IF collected + NEW.amount_rs > closure_net THEN
    RAISE EXCEPTION 'collection exceeds eligible net revenue';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER commission_collections_guard
  BEFORE INSERT OR UPDATE OR DELETE ON commission_collections
  FOR EACH ROW EXECUTE FUNCTION commission_collections_guard();
--> statement-breakpoint
CREATE TRIGGER commission_collections_truncate_guard
  BEFORE TRUNCATE ON commission_collections
  FOR EACH STATEMENT EXECUTE FUNCTION commission_collections_guard();
--> statement-breakpoint
CREATE FUNCTION financial_adjustments_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  closure_id uuid;
  existing_source text;
  existing_source_id uuid;
  existing_amount numeric;
  existing_reason text;
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'adjustment history cannot be deleted';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.org_id IS DISTINCT FROM OLD.org_id
      OR NEW.source_table IS DISTINCT FROM OLD.source_table
      OR NEW.source_id IS DISTINCT FROM OLD.source_id
      OR NEW.amount_rs IS DISTINCT FROM OLD.amount_rs
      OR NEW.reason IS DISTINCT FROM OLD.reason
      OR NEW.actor_id IS DISTINCT FROM OLD.actor_id
      OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'adjustment history cannot be rewritten';
    END IF;
    IF OLD.status <> 'pending_approval' THEN
      RAISE EXCEPTION 'finalized adjustment cannot be reopened';
    END IF;
    IF NEW.status = 'pending_approval' THEN
      IF NEW.decided_by IS NOT NULL OR NEW.decided_at IS NOT NULL THEN
        RAISE EXCEPTION 'unsupported adjustment transition';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.status NOT IN ('approved', 'rejected') OR NEW.decided_by IS NULL THEN
      RAISE EXCEPTION 'unsupported adjustment transition';
    END IF;
    PERFORM 1 FROM users
      WHERE id = NEW.decided_by AND org_id = NEW.org_id AND is_active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'financial actor is not in the organization';
    END IF;
    NEW.decided_at := clock_timestamp();
    RETURN NEW;
  END IF;
  IF NEW.amount_rs IS NULL OR NEW.amount_rs = 'NaN'::numeric OR NEW.amount_rs = 0 THEN
    RAISE EXCEPTION 'unsupported monetary value';
  END IF;
  IF NEW.reason IS NULL OR char_length(btrim(NEW.reason)) = 0 OR NEW.reason <> btrim(NEW.reason) THEN
    RAISE EXCEPTION 'adjustment reason is empty';
  END IF;
  IF NEW.idempotency_key IS NULL
    OR char_length(btrim(NEW.idempotency_key)) < 1
    OR char_length(btrim(NEW.idempotency_key)) > 128
    OR NEW.idempotency_key <> btrim(NEW.idempotency_key) THEN
    RAISE EXCEPTION 'adjustment idempotency key is invalid';
  END IF;
  IF NEW.status IS DISTINCT FROM 'pending_approval'
    OR NEW.decided_by IS NOT NULL
    OR NEW.decided_at IS NOT NULL THEN
    RAISE EXCEPTION 'adjustment must start pending';
  END IF;
  IF NEW.source_table = 'commission_collections' THEN
    SELECT tcf_id INTO closure_id
      FROM commission_collections
      WHERE id = NEW.source_id AND org_id = NEW.org_id;
    IF closure_id IS NULL THEN
      RAISE EXCEPTION 'adjustment source was not found';
    END IF;
    PERFORM 1 FROM transaction_closures WHERE id = closure_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'adjustment source was not found';
    END IF;
  ELSIF NEW.source_table = 'transaction_closures' THEN
    PERFORM 1 FROM transaction_closures
      WHERE id = NEW.source_id AND org_id = NEW.org_id
      FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'adjustment source was not found';
    END IF;
  ELSIF NEW.source_table = 'incentive_approvals' THEN
    PERFORM 1 FROM incentive_approvals
      WHERE id = NEW.source_id AND org_id = NEW.org_id
      FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'adjustment source was not found';
    END IF;
  ELSE
    RAISE EXCEPTION 'adjustment source is not supported';
  END IF;
  PERFORM 1 FROM users
    WHERE id = NEW.actor_id AND org_id = NEW.org_id AND is_active
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'financial actor is not in the organization';
  END IF;
  SELECT source_table, source_id, amount_rs, reason
    INTO existing_source, existing_source_id, existing_amount, existing_reason
    FROM financial_adjustments
    WHERE org_id = NEW.org_id AND idempotency_key = NEW.idempotency_key
    FOR UPDATE;
  IF FOUND THEN
    IF existing_source = NEW.source_table
      AND existing_source_id = NEW.source_id
      AND existing_amount = NEW.amount_rs
      AND existing_reason = NEW.reason THEN
      RAISE EXCEPTION 'adjustment replay' USING ERRCODE = 'P9001';
    END IF;
    RAISE EXCEPTION 'adjustment conflict' USING ERRCODE = 'P9002';
  END IF;
  NEW.created_at := clock_timestamp();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER financial_adjustments_guard
  BEFORE INSERT OR UPDATE ON financial_adjustments
  FOR EACH ROW EXECUTE FUNCTION financial_adjustments_guard();
--> statement-breakpoint
CREATE TRIGGER financial_adjustments_delete_guard
  BEFORE DELETE ON financial_adjustments
  FOR EACH ROW EXECUTE FUNCTION financial_adjustments_guard();
--> statement-breakpoint
CREATE TRIGGER financial_adjustments_truncate_guard
  BEFORE TRUNCATE ON financial_adjustments
  FOR EACH STATEMENT EXECUTE FUNCTION financial_adjustments_guard();
--> statement-breakpoint
CREATE FUNCTION employee_finance_periods_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  found_count integer;
  expected_count integer;
  creator_active boolean;
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'salary history cannot be deleted';
  END IF;
  IF NEW.monthly_gross IS NULL OR NEW.monthly_gross = 'NaN'::numeric OR NEW.monthly_gross < 0 THEN
    RAISE EXCEPTION 'unsupported monetary value';
  END IF;
  IF NEW.effective_to IS NOT NULL AND NEW.effective_to <= NEW.effective_from THEN
    RAISE EXCEPTION 'salary period range is empty';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.org_id IS DISTINCT FROM OLD.org_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.effective_from IS DISTINCT FROM OLD.effective_from
      OR NEW.monthly_gross IS DISTINCT FROM OLD.monthly_gross
      OR NEW.designation IS DISTINCT FROM OLD.designation
      OR NEW.created_by IS DISTINCT FROM OLD.created_by
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'historical salary inputs cannot be rewritten';
    END IF;
    IF OLD.effective_to IS NOT NULL AND NEW.effective_to IS DISTINCT FROM OLD.effective_to THEN
      RAISE EXCEPTION 'a closed salary period cannot be rewritten';
    END IF;
  ELSE
    expected_count := CASE WHEN NEW.user_id = NEW.created_by THEN 1 ELSE 2 END;
    SELECT count(*) INTO found_count FROM (
      SELECT id FROM users
      WHERE id IN (NEW.user_id, NEW.created_by) AND org_id = NEW.org_id
      ORDER BY id
      FOR UPDATE
    ) locked_users;
    IF found_count < expected_count THEN
      RAISE EXCEPTION 'employee is not in the organization';
    END IF;
    SELECT is_active INTO creator_active FROM users WHERE id = NEW.created_by;
    IF coalesce(creator_active, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'financial actor is not in the organization';
    END IF;
    NEW.created_at := clock_timestamp();
  END IF;
  IF EXISTS (
    SELECT 1 FROM employee_finance_periods other
    WHERE other.user_id = NEW.user_id
      AND other.id IS DISTINCT FROM NEW.id
      AND other.effective_from < coalesce(NEW.effective_to, 'infinity'::date)
      AND NEW.effective_from < coalesce(other.effective_to, 'infinity'::date)
  ) THEN
    RAISE EXCEPTION 'salary periods overlap';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER employee_finance_periods_guard
  BEFORE INSERT OR UPDATE OR DELETE ON employee_finance_periods
  FOR EACH ROW EXECUTE FUNCTION employee_finance_periods_guard();
--> statement-breakpoint
CREATE TRIGGER employee_finance_periods_truncate_guard
  BEFORE TRUNCATE ON employee_finance_periods
  FOR EACH STATEMENT EXECUTE FUNCTION employee_finance_periods_guard();
--> statement-breakpoint
CREATE FUNCTION team_membership_periods_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  found_count integer;
  expected_count integer;
  creator_active boolean;
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'membership history cannot be deleted';
  END IF;
  IF NEW.user_id = NEW.leader_user_id THEN
    RAISE EXCEPTION 'self membership is not allowed';
  END IF;
  IF NEW.effective_to IS NOT NULL AND NEW.effective_to <= NEW.effective_from THEN
    RAISE EXCEPTION 'membership period range is empty';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.org_id IS DISTINCT FROM OLD.org_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.leader_user_id IS DISTINCT FROM OLD.leader_user_id
      OR NEW.effective_from IS DISTINCT FROM OLD.effective_from
      OR NEW.created_by IS DISTINCT FROM OLD.created_by
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'historical membership cannot be rewritten';
    END IF;
    IF OLD.effective_to IS NOT NULL AND NEW.effective_to IS DISTINCT FROM OLD.effective_to THEN
      RAISE EXCEPTION 'a closed membership period cannot be rewritten';
    END IF;
  ELSE
    SELECT count(DISTINCT id) INTO expected_count
      FROM (
        VALUES (NEW.user_id), (NEW.leader_user_id), (NEW.created_by)
      ) AS ids (id);
    SELECT count(*) INTO found_count FROM (
      SELECT id FROM users
      WHERE id IN (NEW.user_id, NEW.leader_user_id, NEW.created_by) AND org_id = NEW.org_id
      ORDER BY id
      FOR UPDATE
    ) locked_users;
    IF found_count < expected_count THEN
      RAISE EXCEPTION 'employee is not in the organization';
    END IF;
    SELECT is_active INTO creator_active FROM users WHERE id = NEW.created_by;
    IF coalesce(creator_active, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'financial actor is not in the organization';
    END IF;
    NEW.created_at := clock_timestamp();
  END IF;
  IF EXISTS (
    SELECT 1 FROM team_membership_periods other
    WHERE other.user_id = NEW.user_id
      AND other.id IS DISTINCT FROM NEW.id
      AND other.effective_from < coalesce(NEW.effective_to, 'infinity'::date)
      AND NEW.effective_from < coalesce(other.effective_to, 'infinity'::date)
  ) THEN
    RAISE EXCEPTION 'team membership overlaps';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER team_membership_periods_guard
  BEFORE INSERT OR UPDATE OR DELETE ON team_membership_periods
  FOR EACH ROW EXECUTE FUNCTION team_membership_periods_guard();
--> statement-breakpoint
CREATE TRIGGER team_membership_periods_truncate_guard
  BEFORE TRUNCATE ON team_membership_periods
  FOR EACH STATEMENT EXECUTE FUNCTION team_membership_periods_guard();
--> statement-breakpoint
CREATE FUNCTION transaction_closure_finance_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  historical boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.invoice_status = 'collected' OR EXISTS (
      SELECT 1 FROM commission_collections WHERE tcf_id = OLD.id
    ) THEN
      RAISE EXCEPTION 'closure financial identity is historical';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.net_revenue = 'NaN'::numeric THEN
    RAISE EXCEPTION 'unsupported monetary value';
  END IF;
  historical := OLD.invoice_status = 'collected' OR EXISTS (
    SELECT 1 FROM commission_collections WHERE tcf_id = OLD.id
  );
  IF NEW.collection_reconciled_at IS DISTINCT FROM OLD.collection_reconciled_at THEN
    RAISE EXCEPTION 'historical collection is closed';
  END IF;
  IF historical AND (
    NEW.id IS DISTINCT FROM OLD.id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.tcf_code IS DISTINCT FROM OLD.tcf_code
    OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW.currency IS DISTINCT FROM OLD.currency
    OR NEW.net_revenue IS DISTINCT FROM OLD.net_revenue
    OR NEW.convertible IS DISTINCT FROM OLD.convertible
    OR NEW.invoice_status IS DISTINCT FROM OLD.invoice_status
    OR NEW.deal_closure_date IS DISTINCT FROM OLD.deal_closure_date
    OR NEW.booking_id IS DISTINCT FROM OLD.booking_id
  ) THEN
    RAISE EXCEPTION 'closure financial identity is historical';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER transaction_closure_finance_guard
  BEFORE UPDATE OR DELETE ON transaction_closures
  FOR EACH ROW EXECUTE FUNCTION transaction_closure_finance_guard();
--> statement-breakpoint
CREATE FUNCTION transaction_closure_share_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  left_id uuid;
  right_id uuid;
  expected integer;
  locked_id uuid;
  locked_invoice text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    left_id := OLD.tcf_id;
    right_id := OLD.tcf_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.tcf_id IS DISTINCT FROM NEW.tcf_id THEN
    IF OLD.tcf_id < NEW.tcf_id THEN
      left_id := OLD.tcf_id;
      right_id := NEW.tcf_id;
    ELSE
      left_id := NEW.tcf_id;
      right_id := OLD.tcf_id;
    END IF;
  ELSE
    left_id := coalesce(NEW.tcf_id, OLD.tcf_id);
    right_id := left_id;
  END IF;
  expected := CASE WHEN left_id = right_id THEN 1 ELSE 2 END;
  FOR locked_id, locked_invoice IN
    SELECT id, invoice_status
    FROM transaction_closures
    WHERE id IN (left_id, right_id)
    ORDER BY id
    FOR UPDATE
  LOOP
    IF locked_invoice = 'collected' OR EXISTS (
      SELECT 1 FROM commission_collections WHERE tcf_id = locked_id
    ) THEN
      RAISE EXCEPTION 'beneficiary allocation is historical';
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM transaction_closures WHERE id IN (left_id, right_id)) < expected THEN
    RAISE EXCEPTION 'beneficiary allocation closure was not found';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NEW.share_percent = 'NaN'::numeric THEN
    RAISE EXCEPTION 'unsupported monetary value';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER transaction_closure_share_guard
  BEFORE INSERT OR UPDATE OR DELETE ON transaction_closure_shares
  FOR EACH ROW EXECUTE FUNCTION transaction_closure_share_guard();
--> statement-breakpoint
CREATE FUNCTION incentive_approvals_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'incentive history cannot be deleted';
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'pending_admin_approval' THEN
      RAISE EXCEPTION 'approved incentive cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;
  PERFORM 1 FROM users
    WHERE id = NEW.user_id AND org_id = NEW.org_id AND is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'incentive organization does not match';
  END IF;
  IF NEW.monthly_salary = 'NaN'::numeric
    OR NEW.eligibility_target = 'NaN'::numeric
    OR NEW.nr_achieved = 'NaN'::numeric
    OR NEW.incentive_till_target = 'NaN'::numeric
    OR NEW.incentive_above_target = 'NaN'::numeric
    OR NEW.gross_incentive = 'NaN'::numeric
    OR NEW.cash_amount = 'NaN'::numeric
    OR NEW.esop_amount = 'NaN'::numeric
    OR NEW.n1_bonus = 'NaN'::numeric
    OR NEW.total_payable = 'NaN'::numeric THEN
    RAISE EXCEPTION 'unsupported monetary value';
  END IF;
  IF TG_OP = 'INSERT' OR OLD.status = 'pending_admin_approval' THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.month_key IS DISTINCT FROM OLD.month_key
    OR NEW.quarter_key IS DISTINCT FROM OLD.quarter_key
    OR NEW.monthly_salary IS DISTINCT FROM OLD.monthly_salary
    OR NEW.eligibility_target IS DISTINCT FROM OLD.eligibility_target
    OR NEW.nr_achieved IS DISTINCT FROM OLD.nr_achieved
    OR NEW.incentive_till_target IS DISTINCT FROM OLD.incentive_till_target
    OR NEW.incentive_above_target IS DISTINCT FROM OLD.incentive_above_target
    OR NEW.gross_incentive IS DISTINCT FROM OLD.gross_incentive
    OR NEW.cash_amount IS DISTINCT FROM OLD.cash_amount
    OR NEW.esop_amount IS DISTINCT FROM OLD.esop_amount
    OR NEW.n1_bonus IS DISTINCT FROM OLD.n1_bonus
    OR NEW.total_payable IS DISTINCT FROM OLD.total_payable
    OR NEW.details IS DISTINCT FROM OLD.details THEN
    RAISE EXCEPTION 'approved incentive inputs cannot be rewritten';
  END IF;
  IF OLD.status = 'approved' AND NEW.status = 'disbursed' THEN
    NEW.disbursed_at := clock_timestamp();
    RETURN NEW;
  END IF;
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'finalized incentive cannot be reopened';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER incentive_approvals_guard
  BEFORE INSERT OR UPDATE OR DELETE ON incentive_approvals
  FOR EACH ROW EXECUTE FUNCTION incentive_approvals_guard();
--> statement-breakpoint
CREATE TRIGGER incentive_approvals_truncate_guard
  BEFORE TRUNCATE ON incentive_approvals
  FOR EACH STATEMENT EXECUTE FUNCTION incentive_approvals_guard();
--> statement-breakpoint
CREATE FUNCTION incentive_disbursements_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  approved_total numeric;
  approved_cash numeric;
  approved_esop numeric;
  quarter_total numeric;
  quarter_cash numeric;
  quarter_esop numeric;
  already_earned numeric;
BEGIN
  IF TG_OP = 'TRUNCATE' OR TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'disbursement history cannot be deleted';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.org_id IS DISTINCT FROM OLD.org_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.quarter_key IS DISTINCT FROM OLD.quarter_key
      OR NEW.earned_amount IS DISTINCT FROM OLD.earned_amount
      OR NEW.cash_amount IS DISTINCT FROM OLD.cash_amount
      OR NEW.esop_amount IS DISTINCT FROM OLD.esop_amount THEN
      RAISE EXCEPTION 'disbursement history cannot be rewritten';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.earned_amount = 'NaN'::numeric
    OR NEW.cash_amount = 'NaN'::numeric
    OR NEW.esop_amount = 'NaN'::numeric
    OR NEW.earned_amount < 0
    OR NEW.cash_amount < 0
    OR NEW.esop_amount < 0
    OR NEW.cash_amount + NEW.esop_amount <> NEW.earned_amount THEN
    RAISE EXCEPTION 'unsupported monetary value';
  END IF;
  PERFORM 1 FROM users
    WHERE id = NEW.user_id AND org_id = NEW.org_id AND is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'incentive organization does not match';
  END IF;
  PERFORM 1 FROM incentive_approvals
    WHERE user_id = NEW.user_id
    FOR UPDATE;
  PERFORM 1 FROM incentive_disbursements
    WHERE user_id = NEW.user_id
    FOR UPDATE;
  SELECT coalesce(sum(total_payable), 0), coalesce(sum(cash_amount), 0), coalesce(sum(esop_amount), 0)
    INTO approved_total, approved_cash, approved_esop
    FROM incentive_approvals
    WHERE user_id = NEW.user_id
      AND org_id = NEW.org_id
      AND status IN ('approved', 'disbursed');
  SELECT coalesce(sum(total_payable), 0), coalesce(sum(cash_amount), 0), coalesce(sum(esop_amount), 0)
    INTO quarter_total, quarter_cash, quarter_esop
    FROM incentive_approvals
    WHERE user_id = NEW.user_id
      AND org_id = NEW.org_id
      AND quarter_key = NEW.quarter_key
      AND status IN ('approved', 'disbursed');
  SELECT coalesce(sum(earned_amount), 0)
    INTO already_earned
    FROM incentive_disbursements
    WHERE user_id = NEW.user_id AND org_id = NEW.org_id;
  IF NEW.earned_amount > quarter_total
    OR NEW.cash_amount > quarter_cash
    OR NEW.esop_amount > quarter_esop
    OR already_earned + NEW.earned_amount > approved_total THEN
    RAISE EXCEPTION 'disbursement exceeds approved incentive';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER incentive_disbursements_guard
  BEFORE INSERT OR UPDATE OR DELETE ON incentive_disbursements
  FOR EACH ROW EXECUTE FUNCTION incentive_disbursements_guard();
--> statement-breakpoint
CREATE TRIGGER incentive_disbursements_truncate_guard
  BEFORE TRUNCATE ON incentive_disbursements
  FOR EACH STATEMENT EXECUTE FUNCTION incentive_disbursements_guard();
--> statement-breakpoint
CREATE FUNCTION appraisal_approvals_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.current_salary = 'NaN'::numeric
    OR NEW.new_salary = 'NaN'::numeric
    OR NEW.increment_amount = 'NaN'::numeric THEN
    RAISE EXCEPTION 'unsupported monetary value';
  END IF;
  IF TG_OP = 'INSERT' OR OLD.status = 'pending_admin_approval' THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.quarter_key IS DISTINCT FROM OLD.quarter_key
    OR NEW.designation IS DISTINCT FROM OLD.designation
    OR NEW.required_sales IS DISTINCT FROM OLD.required_sales
    OR NEW.required_units IS DISTINCT FROM OLD.required_units
    OR NEW.achieved_sales IS DISTINCT FROM OLD.achieved_sales
    OR NEW.achieved_units IS DISTINCT FROM OLD.achieved_units
    OR NEW.eligible IS DISTINCT FROM OLD.eligible
    OR NEW.current_salary IS DISTINCT FROM OLD.current_salary
    OR NEW.hike_percent IS DISTINCT FROM OLD.hike_percent
    OR NEW.new_salary IS DISTINCT FROM OLD.new_salary
    OR NEW.increment_amount IS DISTINCT FROM OLD.increment_amount
    OR NEW.deals IS DISTINCT FROM OLD.deals THEN
    RAISE EXCEPTION 'approved appraisal inputs cannot be rewritten';
  END IF;
  IF OLD.status = 'approved' AND NEW.status = 'salary_applied' THEN
    NEW.salary_applied_at := clock_timestamp();
    RETURN NEW;
  END IF;
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'finalized appraisal cannot be reopened';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER appraisal_approvals_guard
  BEFORE INSERT OR UPDATE ON appraisal_approvals
  FOR EACH ROW EXECUTE FUNCTION appraisal_approvals_guard();
--> statement-breakpoint
CREATE FUNCTION appraisal_sale_credits_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  booking_org uuid;
  owner_id uuid;
  booking_status text;
  closure_id uuid;
  closure_count integer;
  closure_invoice text;
  closure_net numeric;
  closure_status text;
  collected numeric;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'appraisal credit cannot be rewritten';
  END IF;
  SELECT org_id, sales_owner_user_id, status
    INTO booking_org, owner_id, booking_status
    FROM sales_bookings
    WHERE id = NEW.booking_id
    FOR SHARE;
  IF NOT FOUND
    OR booking_org IS DISTINCT FROM NEW.org_id
    OR owner_id IS DISTINCT FROM NEW.user_id
    OR booking_status = 'cancelled' THEN
    RAISE EXCEPTION 'appraisal credit does not match the booking owner';
  END IF;
  SELECT count(*) INTO closure_count
    FROM transaction_closures
    WHERE booking_id = NEW.booking_id AND org_id = NEW.org_id;
  IF closure_count <> 1 THEN
    RAISE EXCEPTION 'appraisal credit relationship is not established';
  END IF;
  SELECT id, invoice_status, net_revenue, status
    INTO closure_id, closure_invoice, closure_net, closure_status
    FROM transaction_closures
    WHERE booking_id = NEW.booking_id AND org_id = NEW.org_id
    FOR SHARE;
  IF closure_status IS DISTINCT FROM 'approved'
    OR closure_invoice = 'not_raised'
    OR closure_net IS NULL
    OR closure_net = 'NaN'::numeric
    OR closure_net <= 0 THEN
    RAISE EXCEPTION 'appraisal credit requires a raised invoice';
  END IF;
  SELECT coalesce(sum(amount_rs), 0) INTO collected
    FROM commission_collections
    WHERE tcf_id = closure_id;
  IF collected > 0 THEN
    IF collected < closure_net THEN
      RAISE EXCEPTION 'appraisal credit requires full collection';
    END IF;
  ELSIF closure_invoice IS DISTINCT FROM 'collected' THEN
    RAISE EXCEPTION 'appraisal credit requires full collection';
  END IF;
  PERFORM 1 FROM users
    WHERE id = NEW.created_by AND org_id = NEW.org_id AND is_active
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'financial actor is not in the organization';
  END IF;
  NEW.created_at := clock_timestamp();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER appraisal_sale_credits_guard
  BEFORE INSERT OR UPDATE OR DELETE ON appraisal_sale_credits
  FOR EACH ROW EXECUTE FUNCTION appraisal_sale_credits_guard();
--> statement-breakpoint
CREATE TRIGGER appraisal_sale_credits_truncate_guard
  BEFORE TRUNCATE ON appraisal_sale_credits
  FOR EACH STATEMENT EXECUTE FUNCTION appraisal_sale_credits_guard();
