# 03 — Database Migration Verification

| Metric | Result |
|--------|--------|
| Target DB | `propninja_phase1c_test` (newly created, empty) |
| Host | `localhost:5432` (PostgreSQL **18.4**) |
| Migration files on disk | **73** (`0000`–`0072` + journal) |
| Applied (`drizzle.__drizzle_migrations`) | **73** |
| Public tables after migrate | **92** |
| Public indexes | **349** |
| Exit code | **0** (~3.1s) |
| Seed | **OK** — demo org, 5 users, 100 leads, 300 calls |

## Notices (non-fatal)

Drizzle/Postgres NOTICE lines for `DROP CONSTRAINT IF EXISTS` / `CREATE INDEX IF NOT EXISTS` / trigger drops during historical migrations — expected idempotent SQL.

## Compatibility

Application API started against this DB (`SCHEDULER_MODE=disabled`) with successful `/health` (`db=ok`) and authenticated CRM reads/writes.

## Gaps

- Engine is PG 18 locally vs documented PG 16 target — no migration failure observed; CI remains PG 16.
- Migration **repeat** (second apply) not separately timed; journal prevents re-apply.
