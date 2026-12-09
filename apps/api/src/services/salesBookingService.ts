import { sql } from "drizzle-orm";
import { assertSafeInr, unitBookingSubmissionKey } from "../lib/bookingAttribution.js";
import { sqlRows } from "../lib/contactPool/sql.js";
import type { Database } from "../lib/db.js";
import { badRequest, conflict } from "../lib/errors.js";

function canExecute(db: Database): db is Database & {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
} {
  return typeof db.execute === "function";
}

export async function salesBookingsReady(db: Database) {
  if (!canExecute(db)) return false;
  const rows = sqlRows(
    await db.execute(sql`select to_regclass('public.sales_bookings')::text as name`),
  );
  return Boolean(rows[0]?.name);
}

export async function lockLeadAssignee(db: Database, leadId: string) {
  if (!canExecute(db)) return null;
  const rows = sqlRows(
    await db.execute(sql`
    select assigned_to
    from leads
    where id = ${leadId} and deleted_at is null
    for update
  `),
  );
  const assigned = rows[0]?.assigned_to;
  return typeof assigned === "string" ? assigned : null;
}

export async function insertConfirmedUnitSale(
  db: Database,
  input: {
    orgId: string;
    leadId: string;
    projectId: string;
    unitId: string;
    unitNumber: string;
    saleValueRs: number;
    actorUserId: string;
    ownerUserId: string;
  },
) {
  if (!assertSafeInr(input.saleValueRs).ok) {
    throw badRequest("Sale value is outside the safe integer range", undefined, "AMOUNT");
  }
  if (!canExecute(db)) return;
  try {
    await db.execute(sql`
      insert into sales_bookings (
        org_id, lead_id, project_id, unit_id, unit_reference, booking_date,
        sale_value_rs, submission_key, created_by_user_id, created_by_name,
        sales_owner_user_id, sales_owner_name
      ) values (
        ${input.orgId}, ${input.leadId}, ${input.projectId}, ${input.unitId},
        ${input.unitNumber}, current_date, ${input.saleValueRs},
        ${unitBookingSubmissionKey(input.unitId)}, ${input.actorUserId}, 'pending',
        ${input.ownerUserId}, 'pending'
      )
    `);
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    const duplicate =
      (err && typeof err === "object" && "code" in err && err.code === "23505") ||
      message.includes("sales booking submission replay") ||
      message.includes("sales booking submission conflict") ||
      message.includes("unit reference is ambiguous");
    if (duplicate) {
      throw conflict("This unit already has a confirmed booking", "DUPLICATE_BOOKING");
    }
    throw err;
  }
}
