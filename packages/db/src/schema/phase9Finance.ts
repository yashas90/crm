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
import { organizations } from "./index.js";

/** Proposed by unapplied migration 0078. Not queried until that migration is approved. */
export const commissionCollections = pgTable(
  "commission_collections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    tcfId: uuid("tcf_id").notNull(),
    amountRs: numeric("amount_rs", { precision: 14, scale: 2 }).notNull(),
    collectedOn: date("collected_on").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("commission_collections_org_key_uidx").on(table.orgId, table.idempotencyKey),
    index("commission_collections_tcf_idx").on(table.tcfId, table.collectedOn),
    check("commission_collections_amount_check", sql`${table.amountRs} > 0`),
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("financial_adjustments_source_idx").on(table.orgId, table.sourceTable, table.sourceId),
    check("financial_adjustments_amount_check", sql`${table.amountRs} <> 0`),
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("employee_finance_periods_start_uidx").on(table.userId, table.effectiveFrom),
    check("employee_finance_periods_gross_check", sql`${table.monthlyGross} >= 0`),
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("team_membership_periods_start_uidx").on(
      table.userId,
      table.leaderUserId,
      table.effectiveFrom,
    ),
  ],
);
