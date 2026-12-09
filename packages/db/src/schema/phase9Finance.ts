import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations, transactionClosures } from "./index.js";
import { salesBookings } from "./salesBookings.js";

/**
 * Proposed by unapplied migration 0078. Not queried until that migration is approved.
 * Triggers in that SQL file enforce ledger, adjustment, period, and appraisal rules.
 * effective_to is exclusive. A null effective_to means the period is still open.
 * transaction_closures.collection_reconciled_at and booking_id are created by that
 * SQL only. They are not on the live closure model until the migration is applied,
 * because a select of the current model would otherwise ask for a missing column.
 */

export const commissionCollections = pgTable(
  "commission_collections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    tcfId: uuid("tcf_id")
      .notNull()
      .references(() => transactionClosures.id),
    amountRs: numeric("amount_rs", { precision: 14, scale: 2 }).notNull(),
    collectedOn: date("collected_on").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    uniqueIndex("commission_collections_org_key_uidx").on(table.orgId, table.idempotencyKey),
    index("commission_collections_tcf_idx").on(table.tcfId, table.collectedOn),
    check(
      "commission_collections_amount_check",
      sql`${table.amountRs} <> 'NaN'::numeric and ${table.amountRs} > 0`,
    ),
    check(
      "commission_collections_key_check",
      sql`char_length(btrim(${table.idempotencyKey})) between 1 and 128 and ${table.idempotencyKey} = btrim(${table.idempotencyKey})`,
    ),
  ],
);

export const financialAdjustments = pgTable(
  "financial_adjustments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    sourceTable: text("source_table").notNull(),
    sourceId: uuid("source_id").notNull(),
    amountRs: numeric("amount_rs", { precision: 14, scale: 2 }).notNull(),
    reason: text("reason").notNull(),
    actorId: uuid("actor_id").notNull(),
    status: text("status").notNull().default("pending_approval"),
    idempotencyKey: text("idempotency_key").notNull(),
    decidedBy: uuid("decided_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    uniqueIndex("financial_adjustments_org_key_uidx").on(table.orgId, table.idempotencyKey),
    index("financial_adjustments_source_idx").on(table.orgId, table.sourceTable, table.sourceId),
    check(
      "financial_adjustments_amount_check",
      sql`${table.amountRs} <> 'NaN'::numeric and ${table.amountRs} <> 0`,
    ),
    check(
      "financial_adjustments_reason_check",
      sql`char_length(btrim(${table.reason})) between 1 and 2000 and ${table.reason} = btrim(${table.reason})`,
    ),
    check(
      "financial_adjustments_key_check",
      sql`char_length(btrim(${table.idempotencyKey})) between 1 and 128 and ${table.idempotencyKey} = btrim(${table.idempotencyKey})`,
    ),
    check(
      "financial_adjustments_source_check",
      sql`${table.sourceTable} in ('transaction_closures', 'commission_collections', 'incentive_approvals')`,
    ),
    check(
      "financial_adjustments_status_check",
      sql`${table.status} in ('pending_approval', 'approved', 'rejected')`,
    ),
  ],
);

export const employeeFinancePeriods = pgTable(
  "employee_finance_periods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    monthlyGross: numeric("monthly_gross", { precision: 14, scale: 2 }).notNull(),
    designation: text("designation"),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    uniqueIndex("employee_finance_periods_start_uidx").on(table.userId, table.effectiveFrom),
    check(
      "employee_finance_periods_gross_check",
      sql`${table.monthlyGross} <> 'NaN'::numeric and ${table.monthlyGross} >= 0`,
    ),
    check(
      "employee_finance_periods_range_check",
      sql`${table.effectiveTo} is null or ${table.effectiveTo} > ${table.effectiveFrom}`,
    ),
  ],
);

export const teamMembershipPeriods = pgTable(
  "team_membership_periods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id").notNull(),
    leaderUserId: uuid("leader_user_id").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    uniqueIndex("team_membership_periods_start_uidx").on(
      table.userId,
      table.leaderUserId,
      table.effectiveFrom,
    ),
    check("team_membership_periods_self_check", sql`${table.userId} <> ${table.leaderUserId}`),
    check(
      "team_membership_periods_range_check",
      sql`${table.effectiveTo} is null or ${table.effectiveTo} > ${table.effectiveFrom}`,
    ),
  ],
);

export const appraisalSaleCredits = pgTable(
  "appraisal_sale_credits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => salesBookings.id, { onDelete: "restrict" }),
    userId: uuid("user_id").notNull(),
    quarterKey: text("quarter_key").notNull(),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    uniqueIndex("appraisal_sale_credits_booking_uidx").on(table.bookingId),
    check("appraisal_sale_credits_quarter_check", sql`char_length(btrim(${table.quarterKey})) > 0`),
  ],
);
