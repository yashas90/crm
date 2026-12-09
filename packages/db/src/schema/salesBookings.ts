import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations, projects } from "./index.js";

const edgeSpace = sql`'^[[:space:]]+|[[:space:]]+$'`;

/** Drizzle shape of unapplied migration 0077. Not exported from the migrator schema. */
export const salesBookings = pgTable(
  "sales_bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    leadId: uuid("lead_id").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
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
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    check(
      "sales_bookings_status_check",
      sql`${table.status} is not null and ${table.status} in ('booked', 'sold', 'cancelled')`,
    ),
    check(
      "sales_bookings_submission_key_check",
      sql`${table.submissionKey} is not null
        and ${table.submissionKey} = regexp_replace(${table.submissionKey}, ${edgeSpace}, '', 'g')
        and char_length(${table.submissionKey}) between 1 and 128`,
    ),
    check(
      "sales_bookings_names_check",
      sql`${table.createdByName} is not null
        and ${table.salesOwnerName} is not null
        and ${table.createdByName} = regexp_replace(${table.createdByName}, ${edgeSpace}, '', 'g')
        and ${table.salesOwnerName} = regexp_replace(${table.salesOwnerName}, ${edgeSpace}, '', 'g')
        and char_length(${table.createdByName}) > 0
        and char_length(${table.salesOwnerName}) > 0`,
    ),
    check(
      "sales_bookings_sale_value_check",
      sql`${table.saleValueRs} is not null
        and ${table.saleValueRs} >= 0
        and ${table.saleValueRs} <= 9007199254740991`,
    ),
    check(
      "sales_bookings_booking_amount_check",
      sql`${table.bookingAmountRs} is null
        or (${table.bookingAmountRs} >= 0 and ${table.bookingAmountRs} <= 9007199254740991)`,
    ),
    check(
      "sales_bookings_cancel_check",
      sql`(
        ${table.status} is not null
        and ${table.status} <> 'cancelled'
        and ${table.cancelledAt} is null
        and ${table.cancelledByUserId} is null
        and ${table.cancelledByName} is null
        and ${table.cancellationReason} is null
      ) or (
        ${table.status} = 'cancelled'
        and ${table.createdAt} is not null
        and ${table.cancelledAt} is not null
        and ${table.cancelledAt} >= ${table.createdAt}
        and ${table.cancelledByUserId} is not null
        and ${table.cancelledByName} is not null
        and ${table.cancelledByName} = regexp_replace(${table.cancelledByName}, '^[[:space:]]+|[[:space:]]+$', '', 'g')
        and char_length(${table.cancelledByName}) > 0
        and ${table.cancellationReason} is not null
        and ${table.cancellationReason} = regexp_replace(${table.cancellationReason}, '^[[:space:]]+|[[:space:]]+$', '', 'g')
        and char_length(${table.cancellationReason}) > 0
      )`,
    ),
    uniqueIndex("sales_bookings_submission_key_uidx").on(table.orgId, table.submissionKey),
    uniqueIndex("sales_bookings_active_unit_uidx")
      .on(table.unitId)
      .where(sql`${table.unitId} is not null and ${table.status} in ('booked', 'sold')`),
    index("sales_bookings_owner_month_idx")
      .on(table.orgId, table.salesOwnerUserId, table.bookingDate)
      .where(sql`${table.status} in ('booked', 'sold')`),
  ],
);
