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

## Reconfirmed this verification pass

Read-only catalog of `propninja_phase1c_test` on loopback port 5432. The connection string was not printed. The local database named `propninja` was not queried.

| Metric | Result |
|--------|--------|
| Server | PostgreSQL 18.4 |
| `drizzle.__drizzle_migrations` | **73** (matches 73 SQL files on disk) |
| Public tables | **92** |
| Public indexes | **349** |
| Foreign keys | **198** |
| Unique constraints | **8** (additional uniqueness lives in unique indexes) |
| Repeat `drizzle-kit migrate` | **exit 0**, 1817 ms, notices only (`schema drizzle already exists`, `__drizzle_migrations already exists`) |
| Journal after repeat | still **73** |

`packages/db/drizzle.config.ts` no longer falls back to a database named `propninja` when `DATABASE_URL` is missing.

## Gaps

- Engine is PG 18 locally vs documented PG 16 target. CI workflow uses Postgres 16. This pass did not drop and recreate the database, so clean-init was not replayed from empty.
- Unique constraints counted above are table constraints only.
