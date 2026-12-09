-- Safe only while commission_collections has no rows and no later migration is applied.
BEGIN;
LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM commission_collections) THEN
    RAISE EXCEPTION 'commission collection history exists';
  END IF;
END $$;
DROP TABLE IF EXISTS commission_collections;
COMMIT;
