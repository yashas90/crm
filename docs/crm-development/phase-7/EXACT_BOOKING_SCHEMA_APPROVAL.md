# Phase 7 booking snapshot — exact SQL

**Not journaled. Not applied. Not written under `packages/db/migrations`.**

D-P7-01 and D-P7-02 are approved. This file is the executable candidate. It is not applied.

Next journal entry, after exact SQL approval only: idx `77`, tag `0077_sales_bookings`, `when` `1780632546765`. Last applied entry is idx `76`, `0076_individual_target_versions`.

SQL file: `docs/crm-development/phase-7/0077_sales_bookings.sql`  
SHA-256 of that file: `26b13b9546ad0f239fb118ddacaec85576a4d6c9c62d7910345229f8bbabd4bd`

The earlier hash `5227e19c48e87bd3b3284b65779f510a3053bd7db60eb5f4044c448e27777d19` allowed a confirmed row with no sales owner. That contradicts D-P7-01 and is withdrawn.

## Validation

| Decision | SQL |
|----------|-----|
| D-P7-01 owner is the lead assignee | The insert guard locks `leads` first and requires `sales_owner_user_id` to equal `assigned_to`. Names come from `users.name` in the same organization. An unassigned lead and a cancelled insert are rejected |
| D-P7-01 survives reassignment | The guard rejects changes to owner, creator, lead, project, date, and value |
| D-P7-01 survives employee deletion | Owner and creator user ids have no foreign key. Names are stored |
| D-P7-02 original month | `booking_date` cannot change. Confirmed achievement reads `status IN ('booked', 'sold')`, so cancellation drops the original month |
| D-P7-02 history | `DELETE` raises. Cancellation requires actor id, actor name, timestamp, and reason |
| D-P7-02 no financial reversal | The SQL does not write closures, incentives, or revenue |

No existing unit, PDF, activity, or closure row is copied. Those records stay outside confirmed-booking achievement.

## Drizzle

The synchronized definition is `packages/db/src/schema/salesBookings.ts`. It is not exported from the migrator schema, so drizzle-kit does not journal it. It includes the partial active-unit and owner-month indexes, the check constraints, and `clock_timestamp()` as the `created_at` default. `sales_bookings_guard` stays in the SQL. User and lead ids stay without foreign keys. Amounts are nonnegative bigint values in number mode, including zero, and are rejected above `9007199254740991`. The guard overwrites `created_at` on insert.

## Rollback

Executable file: `docs/crm-development/phase-7/0077_sales_bookings_rollback.sql`.

It runs in one transaction. It locks `drizzle.__drizzle_migrations`, then `sales_bookings` when that table exists. It refuses when any booking row exists or when any tracked migration has `created_at` greater than `1780632546765`. It deletes only the row whose `created_at` is `1780632546765` and whose hash is the SHA-256 above, then drops only `sales_bookings` and `sales_bookings_guard()`. A failure aborts the transaction.

Fix-forward: do not update owner, creator, date, or value columns. Cancel the row and insert a new submission. Do not delete the history.
