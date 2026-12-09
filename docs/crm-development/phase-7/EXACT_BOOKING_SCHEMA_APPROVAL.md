# Phase 7 booking snapshot — exact SQL

**Not journaled. Not applied. Not written under `packages/db/migrations`.**

D-P7-01 and D-P7-02 are approved. This file is the executable candidate. It is not applied.

Next journal entry, after exact SQL approval only: idx `77`, tag `0077_sales_bookings`, `when` `1780632546765`. Last applied entry is idx `76`, `0076_individual_target_versions`.

SQL file: `docs/crm-development/phase-7/0077_sales_bookings.sql`  
SHA-256 of that file: `2be4ecde56365886f171d1d60dbc9f3e19fc3a202b19ee8e2f0255e2bd1b04ae`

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

```ts
export const salesBookings = pgTable(
  "sales_bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
    leadId: uuid("lead_id").notNull(),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "restrict" }),
    unitId: uuid("unit_id"),
    unitReference: text("unit_reference"),
    configuration: text("configuration"),
    bookingDate: date("booking_date").notNull(),
    saleValueRs: bigint("sale_value_rs", { mode: "number" }).notNull(),
    bookingAmountRs: bigint("booking_amount_rs", { mode: "number" }),
    status: text("status").notNull().default("booked"),
    remarks: text("remarks"),
    submissionKey: text("submission_key").notNull(),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdByName: text("created_by_name").notNull(),
    salesOwnerUserId: uuid("sales_owner_user_id").notNull(),
    salesOwnerName: text("sales_owner_name").notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledByUserId: uuid("cancelled_by_user_id"),
    cancelledByName: text("cancelled_by_name"),
    cancellationReason: text("cancellation_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_bookings_submission_key_uidx").on(table.orgId, table.submissionKey),
    index("sales_bookings_owner_month_idx").on(
      table.orgId,
      table.salesOwnerUserId,
      table.bookingDate,
    ),
  ],
);
```

Partial unique indexes and `sales_bookings_guard` stay in the SQL. Drizzle does not emit those triggers. User and lead ids stay without foreign keys. `sale_value_rs` and `booking_amount_rs` are nonnegative bigint values in number mode, including zero. The guard overwrites `created_at` with `clock_timestamp()`.

## Rollback

Executable file: `docs/crm-development/phase-7/0077_sales_bookings_rollback.sql`.

It runs in one transaction. It locks `drizzle.__drizzle_migrations`, then `sales_bookings` when that table exists. It refuses when any booking row exists or when any tracked migration has `created_at` greater than `1780632546765`. It deletes only the row whose `created_at` is `1780632546765` and whose hash is the SHA-256 above, then drops only `sales_bookings` and `sales_bookings_guard()`. A failure aborts the transaction.

Fix-forward: do not update owner, creator, date, or value columns. Cancel the row and insert a new submission. Do not delete the history.
