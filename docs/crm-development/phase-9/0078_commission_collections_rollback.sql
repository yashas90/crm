-- Rollback for unapplied migration 0078. Not run by drizzle-kit migrate.
-- Refuses when Phase 9 financial history exists or a later migration is tracked.
-- Forward file SHA-256: 175dfbe07a5ef59c9bd8ffc864b7a740cea7eb73be3d5a9cd7fcd2baf63b5e5d

BEGIN;

LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  later_count integer;
  identity_count integer;
  history_count integer;
  removed integer;
BEGIN
  IF to_regclass('drizzle.__drizzle_migrations') IS NULL THEN
    RAISE EXCEPTION 'drizzle migration tracking is missing';
  END IF;

  SELECT count(*) INTO later_count
    FROM drizzle.__drizzle_migrations
    WHERE created_at > 1780632546766;
  IF later_count > 0 THEN
    RAISE EXCEPTION 'a later migration is applied';
  END IF;

  SELECT count(*) INTO identity_count
    FROM drizzle.__drizzle_migrations
    WHERE created_at = 1780632546766
      AND hash = '175dfbe07a5ef59c9bd8ffc864b7a740cea7eb73be3d5a9cd7fcd2baf63b5e5d';
  IF identity_count <> 1 THEN
    RAISE EXCEPTION '0078 migration tracking identity does not match';
  END IF;

  LOCK TABLE commission_collections, financial_adjustments, employee_finance_periods,
    team_membership_periods, appraisal_sale_credits, transaction_closures,
    transaction_closure_shares, incentive_approvals, incentive_disbursements,
    appraisal_approvals
    IN SHARE ROW EXCLUSIVE MODE;

  SELECT
    coalesce((SELECT count(*) FROM commission_collections), 0)
    + coalesce((SELECT count(*) FROM financial_adjustments), 0)
    + coalesce((SELECT count(*) FROM employee_finance_periods), 0)
    + coalesce((SELECT count(*) FROM team_membership_periods), 0)
    + coalesce((SELECT count(*) FROM appraisal_sale_credits), 0)
    + coalesce((SELECT count(*) FROM transaction_closures), 0)
    + coalesce((SELECT count(*) FROM transaction_closure_shares), 0)
    + coalesce((SELECT count(*) FROM incentive_approvals), 0)
    + coalesce((SELECT count(*) FROM incentive_disbursements), 0)
    + coalesce((SELECT count(*) FROM appraisal_approvals), 0)
    INTO history_count;
  IF history_count > 0 THEN
    RAISE EXCEPTION 'phase 9 financial history exists';
  END IF;

  DELETE FROM drizzle.__drizzle_migrations
    WHERE created_at = 1780632546766
      AND hash = '175dfbe07a5ef59c9bd8ffc864b7a740cea7eb73be3d5a9cd7fcd2baf63b5e5d';
  GET DIAGNOSTICS removed = ROW_COUNT;
  IF removed <> 1 THEN
    RAISE EXCEPTION '0078 migration tracking identity does not match';
  END IF;
END $$;

DROP TRIGGER IF EXISTS appraisal_sale_credits_truncate_guard ON appraisal_sale_credits;
DROP TRIGGER IF EXISTS appraisal_sale_credits_guard ON appraisal_sale_credits;
DROP TRIGGER IF EXISTS appraisal_approvals_guard ON appraisal_approvals;
DROP TRIGGER IF EXISTS incentive_disbursements_truncate_guard ON incentive_disbursements;
DROP TRIGGER IF EXISTS incentive_disbursements_guard ON incentive_disbursements;
DROP TRIGGER IF EXISTS incentive_approvals_truncate_guard ON incentive_approvals;
DROP TRIGGER IF EXISTS incentive_approvals_guard ON incentive_approvals;
DROP TRIGGER IF EXISTS transaction_closure_share_guard ON transaction_closure_shares;
DROP TRIGGER IF EXISTS transaction_closure_finance_guard ON transaction_closures;
DROP TRIGGER IF EXISTS team_membership_periods_truncate_guard ON team_membership_periods;
DROP TRIGGER IF EXISTS team_membership_periods_guard ON team_membership_periods;
DROP TRIGGER IF EXISTS employee_finance_periods_truncate_guard ON employee_finance_periods;
DROP TRIGGER IF EXISTS employee_finance_periods_guard ON employee_finance_periods;
DROP TRIGGER IF EXISTS financial_adjustments_truncate_guard ON financial_adjustments;
DROP TRIGGER IF EXISTS financial_adjustments_delete_guard ON financial_adjustments;
DROP TRIGGER IF EXISTS financial_adjustments_guard ON financial_adjustments;
DROP TRIGGER IF EXISTS commission_collections_truncate_guard ON commission_collections;
DROP TRIGGER IF EXISTS commission_collections_guard ON commission_collections;

DROP TABLE IF EXISTS appraisal_sale_credits;
DROP TABLE IF EXISTS team_membership_periods;
DROP TABLE IF EXISTS employee_finance_periods;
DROP TABLE IF EXISTS financial_adjustments;
DROP TABLE IF EXISTS commission_collections;

ALTER TABLE transaction_closure_shares
  DROP CONSTRAINT IF EXISTS transaction_closure_shares_percent_finite_check;
ALTER TABLE transaction_closures
  DROP CONSTRAINT IF EXISTS transaction_closures_net_revenue_finite_check;
ALTER TABLE transaction_closures
  DROP COLUMN IF EXISTS collection_reconciled_at;
ALTER TABLE transaction_closures
  DROP COLUMN IF EXISTS booking_id;

DROP FUNCTION IF EXISTS appraisal_sale_credits_guard();
DROP FUNCTION IF EXISTS appraisal_approvals_guard();
DROP FUNCTION IF EXISTS incentive_disbursements_guard();
DROP FUNCTION IF EXISTS incentive_approvals_guard();
DROP FUNCTION IF EXISTS transaction_closure_share_guard();
DROP FUNCTION IF EXISTS transaction_closure_finance_guard();
DROP FUNCTION IF EXISTS team_membership_periods_guard();
DROP FUNCTION IF EXISTS employee_finance_periods_guard();
DROP FUNCTION IF EXISTS financial_adjustments_guard();
DROP FUNCTION IF EXISTS commission_collections_guard();

COMMIT;
