-- Rollback for unapplied migration 0077. Not run by drizzle-kit migrate.
-- Refuses when sales_bookings has any row or a later migration is tracked.
-- Forward file SHA-256: 26b13b9546ad0f239fb118ddacaec85576a4d6c9c62d7910345229f8bbabd4bd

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
    WHERE created_at > 1780632546765;
  IF later_count > 0 THEN
    RAISE EXCEPTION 'a later migration is applied';
  END IF;

  SELECT count(*) INTO identity_count
    FROM drizzle.__drizzle_migrations
    WHERE created_at = 1780632546765
      AND hash = '26b13b9546ad0f239fb118ddacaec85576a4d6c9c62d7910345229f8bbabd4bd';
  IF identity_count <> 1 THEN
    RAISE EXCEPTION '0077 migration tracking identity does not match';
  END IF;

  IF to_regclass('public.sales_bookings') IS NOT NULL THEN
    LOCK TABLE sales_bookings IN SHARE ROW EXCLUSIVE MODE;
    SELECT count(*) INTO history_count FROM sales_bookings;
    IF history_count > 0 THEN
      RAISE EXCEPTION 'sales booking history exists';
    END IF;
  END IF;

  DELETE FROM drizzle.__drizzle_migrations
    WHERE created_at = 1780632546765
      AND hash = '26b13b9546ad0f239fb118ddacaec85576a4d6c9c62d7910345229f8bbabd4bd';
  GET DIAGNOSTICS removed = ROW_COUNT;
  IF removed <> 1 THEN
    RAISE EXCEPTION '0077 migration tracking identity does not match';
  END IF;
END $$;

DROP TABLE IF EXISTS sales_bookings;
DROP FUNCTION IF EXISTS sales_bookings_guard();

COMMIT;
