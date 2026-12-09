-- Rollback for unapplied migration 0078. Not run by drizzle-kit migrate.
-- Refuses when any Phase 9 financial history exists or a later migration is tracked.
-- The forward hash is filled after the executable file is hashed. Do not apply this file.

BEGIN;

LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  later_count integer;
  identity_count integer;
  history_count integer;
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
      AND hash = 'f0f4879e88232caf5f54847648d06e5919b82c032164210b2ccc146b86ab740d';
  IF identity_count <> 1 THEN
    RAISE EXCEPTION '0078 migration tracking identity does not match';
  END IF;

  SELECT
    coalesce((SELECT count(*) FROM commission_collections), 0)
    + coalesce((SELECT count(*) FROM financial_adjustments), 0)
    + coalesce((SELECT count(*) FROM employee_finance_periods), 0)
    + coalesce((SELECT count(*) FROM team_membership_periods), 0)
    INTO history_count;
  IF history_count > 0 THEN
    RAISE EXCEPTION 'phase 9 financial history exists';
  END IF;
END $$;

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1780632546766;

DROP TRIGGER IF EXISTS commission_collections_truncate_guard ON commission_collections;
DROP TRIGGER IF EXISTS commission_collections_guard ON commission_collections;
DROP TABLE IF EXISTS commission_collections;
DROP FUNCTION IF EXISTS commission_collections_guard();

DROP TRIGGER IF EXISTS financial_adjustments_truncate_guard ON financial_adjustments;
DROP TRIGGER IF EXISTS financial_adjustments_delete_guard ON financial_adjustments;
DROP TRIGGER IF EXISTS financial_adjustments_guard ON financial_adjustments;
DROP TABLE IF EXISTS financial_adjustments;
DROP FUNCTION IF EXISTS financial_adjustments_guard();

DROP TABLE IF EXISTS team_membership_periods;
DROP TABLE IF EXISTS employee_finance_periods;

COMMIT;
