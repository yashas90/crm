# Phase 7 booking snapshot — exact SQL

**Not journaled. Not applied. Not written under `packages/db/migrations`.**

Next journal entry, after approval only: idx `77`, tag `0077_sales_bookings`, `when` `1780632546765`. Last applied entry is idx `76`, `0076_individual_target_versions`.

SQL file: `docs/crm-development/phase-7/0077_sales_bookings.sql`  
SHA-256 of that file: `5227e19c48e87bd3b3284b65779f510a3053bd7db60eb5f4044c448e27777d19`

## Why a table is required

`project_units` stores inventory status and the current lead. `booking_documents.agent_id` is the PDF preparer and is cleared if that user is deleted. `lead_activities.metadata.kind = unit_booked` stores the acting user. `transaction_closure_shares` is later financial attribution. None of these is an immutable booking-time sales owner. Phase 4A left monthly booking achievement unavailable until this record exists.

No existing row is backfilled. A booked unit without this snapshot stays unavailable for achievement.

## Owner rule proposed for approval

At the authorized booking commit, copy `leads.assigned_to` and that user's name into `sales_owner_user_id` and `sales_owner_name`. Store the authenticated actor separately as `created_by_user_id` and `created_by_name`. User ids have no foreign key, so employee deletion leaves the uuid and the name.

If the lead has no assignee or no name, `owner_state` is `unavailable` and the row is not counted for any employee. Later lead reassignment does not change the snapshot. Closure shares stay on `transaction_closure_shares`.

D-SALE-01 is visit-credit evidence. It does not select this owner. Do not apply the SQL if the sales owner should instead be the visit-credit agent.

## Cancellation rule proposed for approval

`booked` may become `sold` or `cancelled`. `sold` may become `cancelled`. `cancelled` cannot reopen. A cancellation requires `cancelled_at` and a non-empty reason. The actor name is stored without a user foreign key. A cancelled row remains, and it is excluded from confirmed achievement in every month, including its booking month. No TCF, incentive, or collected-revenue row is reversed.

If a closed month must keep the original confirmed count after a later cancellation, do not apply this SQL until that exception is written.

## Counts

Confirmed achievement is rows with `owner_state = snapshot`, status `booked` or `sold`, and `booking_date` inside the month, grouped by `sales_owner_user_id`. The optional preset of 4 is not inserted. Property sale value is `sale_value_rs`. It is not recognized revenue.

Duplicate protection is `UNIQUE (org_id, submission_key)` plus partial unique indexes for one active booking per inventory unit and per lead, project, and unit reference. The application takes a transaction advisory lock on that lead and project before insert. `DELETE` is rejected.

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
    createdByUserId: uuid("created_by_user_id"),
    createdByName: text("created_by_name").notNull(),
    salesOwnerUserId: uuid("sales_owner_user_id"),
    salesOwnerName: text("sales_owner_name"),
    ownerState: text("owner_state").notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledByUserId: uuid("cancelled_by_user_id"),
    cancelledByName: text("cancelled_by_name"),
    cancellationReason: text("cancellation_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_bookings_submission_key_uidx").on(table.orgId, table.submissionKey),
    index("sales_bookings_owner_month_idx").on(table.orgId, table.salesOwnerUserId, table.bookingDate),
  ],
);
```

Partial unique indexes and `sales_bookings_guard` stay in the SQL. Drizzle does not emit those triggers.

## Rollback

`DROP TRIGGER sales_bookings_guard ON sales_bookings; DROP FUNCTION sales_bookings_guard(); DROP TABLE sales_bookings;`

Fix-forward: do not update owner, creator, date, or value columns. Cancel the row and insert a new submission. Do not delete the history.
