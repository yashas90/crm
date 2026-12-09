import { sql } from "drizzle-orm";
import { sqlRows } from "../lib/contactPool/sql.js";
import type { Database } from "../lib/db.js";
import { badRequest, conflict, forbidden } from "../lib/errors.js";
import type { AuthUser } from "../middleware/auth.js";

function causes(error: unknown) {
  const seen = new Set<unknown>();
  const chain: object[] = [];
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return chain;
}

function stateOf(error: unknown) {
  for (const item of causes(error)) {
    if ("code" in item && typeof item.code === "string") return item.code;
  }
  return "";
}

function errorText(error: unknown) {
  return causes(error)
    .map((item) => ("message" in item && typeof item.message === "string" ? item.message : ""))
    .join("\n");
}

const phrases = [
  "salary periods overlap",
  "historical salary inputs cannot be rewritten",
  "team membership overlaps",
  "self membership is not allowed",
  "historical membership cannot be rewritten",
  "employee is not in the organization",
  "financial actor is not in the organization",
  "adjustment source was not found",
  "adjustment reason is empty",
  "adjustment must start pending",
  "appraisal credit does not match the booking owner",
  "appraisal credit relationship is not established",
  "appraisal credit requires a raised invoice",
  "appraisal credit requires full collection",
  "unsupported monetary value",
];

function raiseKnown(error: unknown): never {
  const code = stateOf(error);
  const message = errorText(error);
  if (code === "P9002" || message.includes("conflict"))
    throw conflict("Financial change conflicts");
  if (code === "P9001" || message.includes("replay")) {
    throw conflict("Financial change was already recorded");
  }
  const phrase = phrases.find((item) => message.includes(item));
  if (phrase) throw badRequest(phrase);
  throw badRequest("Financial change was not recorded");
}

function adminOnly(actor: AuthUser) {
  if (actor.role !== "admin") throw forbidden("Only an admin can record financial history");
}

export async function financeTablesReady(db: Database) {
  const rows = sqlRows(
    await db.execute(sql`select to_regclass('public.employee_finance_periods') as rel`),
  );
  return rows[0]?.rel != null;
}

export async function openEmployeeFinancePeriod(
  db: Database,
  actor: AuthUser,
  input: {
    userId: string;
    effectiveFrom: string;
    monthlyGross: number;
    designation?: string | null;
  },
) {
  adminOnly(actor);
  if (!Number.isFinite(input.monthlyGross) || input.monthlyGross < 0) {
    throw badRequest("unsupported monetary value");
  }
  try {
    const inserted = sqlRows(
      await db.execute(sql`
        insert into employee_finance_periods (
          org_id, user_id, effective_from, monthly_gross, designation, created_by
        ) values (
          ${actor.orgId}::uuid, ${input.userId}::uuid, ${input.effectiveFrom}::date,
          ${input.monthlyGross}, ${input.designation ?? null}, ${actor.id}::uuid
        )
        returning id
      `),
    );
    return { id: String(inserted[0]?.id) };
  } catch (error) {
    raiseKnown(error);
  }
}

export async function openTeamMembershipPeriod(
  db: Database,
  actor: AuthUser,
  input: { userId: string; leaderUserId: string; effectiveFrom: string },
) {
  adminOnly(actor);
  if (input.userId === input.leaderUserId) throw badRequest("self membership is not allowed");
  try {
    const inserted = sqlRows(
      await db.execute(sql`
        insert into team_membership_periods (
          org_id, user_id, leader_user_id, effective_from, created_by
        ) values (
          ${actor.orgId}::uuid, ${input.userId}::uuid, ${input.leaderUserId}::uuid,
          ${input.effectiveFrom}::date, ${actor.id}::uuid
        )
        returning id
      `),
    );
    return { id: String(inserted[0]?.id) };
  } catch (error) {
    raiseKnown(error);
  }
}

export async function recordFinancialAdjustment(
  db: Database,
  actor: AuthUser,
  input: {
    sourceTable: "transaction_closures" | "commission_collections" | "incentive_approvals";
    sourceId: string;
    amountRs: number;
    reason: string;
    idempotencyKey: string;
  },
) {
  adminOnly(actor);
  if (!Number.isFinite(input.amountRs) || input.amountRs === 0) {
    throw badRequest("unsupported monetary value");
  }
  try {
    const inserted = sqlRows(
      await db.execute(sql`
        insert into financial_adjustments (
          org_id, source_table, source_id, amount_rs, reason, actor_id, idempotency_key
        ) values (
          ${actor.orgId}::uuid, ${input.sourceTable}, ${input.sourceId}::uuid,
          ${input.amountRs}, ${input.reason}, ${actor.id}::uuid, ${input.idempotencyKey}
        )
        returning id, status
      `),
    );
    return { id: String(inserted[0]?.id), status: String(inserted[0]?.status) };
  } catch (error) {
    raiseKnown(error);
  }
}

export async function recordAppraisalCredit(
  db: Database,
  actor: AuthUser,
  input: { bookingId: string; quarterKey: string },
) {
  adminOnly(actor);
  const bookings = sqlRows(
    await db.execute(sql`
      select sales_owner_user_id
      from sales_bookings
      where id = ${input.bookingId}::uuid and org_id = ${actor.orgId}::uuid
    `),
  );
  const ownerId = bookings[0]?.sales_owner_user_id;
  if (!ownerId) throw badRequest("appraisal credit relationship is not established");
  try {
    const inserted = sqlRows(
      await db.execute(sql`
        insert into appraisal_sale_credits (
          org_id, booking_id, user_id, quarter_key, created_by
        ) values (
          ${actor.orgId}::uuid, ${input.bookingId}::uuid, ${String(ownerId)}::uuid,
          ${input.quarterKey}, ${actor.id}::uuid
        )
        returning id
      `),
    );
    return { id: String(inserted[0]?.id), userId: String(ownerId) };
  } catch (error) {
    raiseKnown(error);
  }
}
