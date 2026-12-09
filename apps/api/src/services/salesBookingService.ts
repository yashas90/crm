import { sql } from "drizzle-orm";
import {
  type BookingSubmission,
  type StoredSalesBooking,
  assertSafeInr,
  canReadSalesBooking,
  normalizeUnitReference,
  resolveSubmissionRetry,
  stripEdgeSpace,
  unitBookingSubmissionKey,
  validateSubmissionKey,
} from "../lib/bookingAttribution.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { sqlRows } from "../lib/contactPool/sql.js";
import type { Database } from "../lib/db.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";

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
  const prior = sqlRows(
    await db.execute(
      sql`select count(*)::int as total from sales_bookings where unit_id = ${input.unitId}`,
    ),
  );
  const sequence = Number(prior[0]?.total ?? 0) + 1;
  try {
    await db.execute(sql`
      insert into sales_bookings (
        org_id, lead_id, project_id, unit_id, unit_reference, booking_date,
        sale_value_rs, submission_key, created_by_user_id, created_by_name,
        sales_owner_user_id, sales_owner_name
      ) values (
        ${input.orgId}, ${input.leadId}, ${input.projectId}, ${input.unitId},
        ${input.unitNumber}, current_date, ${input.saleValueRs},
        ${unitBookingSubmissionKey(input.unitId, sequence)}, ${input.actorUserId}, 'pending',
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

export type SalesActor = { id: string; role: "admin" | "manager" | "agent" };

export type CreateSalesBookingInput = {
  leadId: string;
  projectId: string;
  unitId?: string | null;
  unitReference?: string | null;
  configuration?: string | null;
  bookingDate: string;
  saleValueRs: number;
  bookingAmountRs?: number | null;
  remarks?: string | null;
  submissionKey: string;
};

const ORG = SINGLE_TENANT_ORG_ID;

function messageOf(error: unknown) {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    parts.push(current.message);
    current = current.cause;
  }
  return parts.join(" ");
}

function istMonth(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

function monthBounds(month: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw badRequest("Month must be YYYY-MM");
  const year = Number(match[1]);
  const index = Number(match[2]);
  if (index < 1 || index > 12) throw badRequest("Month must be YYYY-MM");
  const start = `${match[1]}-${match[2]}-01`;
  const next = new Date(Date.UTC(year, index, 1));
  const end = next.toISOString().slice(0, 10);
  return { start, end };
}

function asStored(row: Record<string, unknown>): StoredSalesBooking {
  return {
    id: String(row.id),
    leadId: String(row.lead_id),
    projectId: String(row.project_id),
    unitId: row.unit_id ? String(row.unit_id) : null,
    unitReference: row.unit_reference ? String(row.unit_reference) : null,
    configuration: row.configuration ? String(row.configuration) : null,
    bookingDate: String(row.booking_date).slice(0, 10),
    saleValueRs: Number(row.sale_value_rs),
    bookingAmountRs: row.booking_amount_rs == null ? null : Number(row.booking_amount_rs),
    salesOwnerUserId: String(row.sales_owner_user_id),
    salesOwnerName: String(row.sales_owner_name ?? ""),
    createdByUserId: String(row.created_by_user_id),
  };
}

function asBooking(row: Record<string, unknown>) {
  return {
    ...asStored(row),
    status: String(row.status),
    salesOwnerName: String(row.sales_owner_name),
    createdByName: String(row.created_by_name),
    remarks: row.remarks ? String(row.remarks) : null,
    cancellationReason: row.cancellation_reason ? String(row.cancellation_reason) : null,
    customerName: row.customer_name ? String(row.customer_name) : null,
    projectName: row.project_name ? String(row.project_name) : null,
    developerName: row.developer_name ? String(row.developer_name) : null,
    recognizedRevenueRs: null,
  };
}

async function teamIds(db: Pick<Database, "execute">, managerId: string) {
  const rows = sqlRows(
    await db.execute(sql`
      select id from users
      where org_id = ${ORG} and (id = ${managerId} or reporting_to_id = ${managerId})
    `),
  );
  return rows.map((row) => String(row.id));
}

async function visibleOwnerIds(db: Database, actor: SalesActor, scope: "mine" | "team" | "all") {
  if (actor.role === "agent" || scope === "mine") return [actor.id];
  if (actor.role === "manager" || scope === "team") return teamIds(db, actor.id);
  return null;
}

function submissionFrom(input: CreateSalesBookingInput): BookingSubmission {
  return {
    leadId: input.leadId,
    projectId: input.projectId,
    unitId: input.unitId ?? null,
    unitReference: normalizeUnitReference(input.unitReference),
    configuration: input.configuration ? stripEdgeSpace(input.configuration) || null : null,
    bookingDate: input.bookingDate,
    saleValueRs: input.saleValueRs,
    bookingAmountRs: input.bookingAmountRs ?? null,
  };
}

async function findByKey(db: Database, submissionKey: string) {
  const rows = sqlRows(
    await db.execute(sql`
      select b.*,
        trim(both ' ' from l.first_name || ' ' || l.last_name) as customer_name,
        p.name as project_name,
        p.builder_name as developer_name
      from sales_bookings b
      left join leads l on l.id = b.lead_id
      left join projects p on p.id = b.project_id
      where b.org_id = ${ORG} and b.submission_key = ${submissionKey}
      limit 1
    `),
  );
  return rows[0] ?? null;
}

async function assertMayCreate(
  db: Pick<Database, "execute">,
  actor: SalesActor,
  ownerUserId: string,
) {
  if (actor.role === "admin") return;
  if (actor.role === "agent") {
    if (ownerUserId !== actor.id) {
      throw forbidden("You can only confirm bookings for leads assigned to you");
    }
    return;
  }
  const team = await teamIds(db, actor.id);
  if (!team.includes(ownerUserId)) {
    throw forbidden("You can only confirm bookings for your team");
  }
}

function replayResult(
  actor: SalesActor,
  team: string[],
  stored: StoredSalesBooking,
  input: CreateSalesBookingInput,
  row: Record<string, unknown>,
) {
  const incoming = submissionFrom(input);
  if (input.unitId == null) incoming.unitId = stored.unitId;
  const decision = resolveSubmissionRetry({
    actor: { userId: actor.id, role: actor.role, teamUserIds: team },
    existing: stored,
    incoming,
  });
  if (decision.code === "REPLAY") return asBooking(row);
  if (decision.code === "FORBIDDEN") {
    throw forbidden("You cannot retry this booking");
  }
  throw conflict(
    "This submission key was already used for a different booking",
    "SUBMISSION_CONFLICT",
  );
}

export async function createSalesBooking(
  db: Database,
  actor: SalesActor,
  input: CreateSalesBookingInput,
) {
  if (!validateSubmissionKey(input.submissionKey).ok) {
    throw badRequest("A submission key is required", undefined, "SUBMISSION_KEY");
  }
  const submissionKey = input.submissionKey;
  if (!assertSafeInr(input.saleValueRs).ok) {
    throw badRequest("Property sale value is outside the safe integer range", undefined, "AMOUNT");
  }
  if (input.bookingAmountRs != null && !assertSafeInr(input.bookingAmountRs).ok) {
    throw badRequest("Booking amount is outside the safe integer range", undefined, "AMOUNT");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.bookingDate)) {
    throw badRequest("Booking date must be YYYY-MM-DD");
  }
  const existing = await findByKey(db, submissionKey);
  if (existing) {
    const team = actor.role === "agent" ? [] : await teamIds(db, actor.id);
    return replayResult(actor, team, asStored(existing), input, existing);
  }

  const insert = async () =>
    db.transaction(async (tx) => {
      const leadRows = sqlRows(
        await tx.execute(sql`
          select id, org_id, assigned_to, deleted_at
          from leads
          where id = ${input.leadId}
          for update
        `),
      );
      const lead = leadRows[0];
      if (!lead || lead.deleted_at || String(lead.org_id) !== ORG) {
        throw notFound("Lead not found");
      }
      const ownerUserId = lead.assigned_to ? String(lead.assigned_to) : "";
      if (!ownerUserId) {
        throw badRequest(
          "Assign a sales executive before confirming this booking",
          undefined,
          "LEAD_UNASSIGNED",
        );
      }
      await assertMayCreate(tx, actor, ownerUserId);
      await tx.execute(sql`select id from projects where id = ${input.projectId} for update`);
      const unitReference = normalizeUnitReference(input.unitReference);
      const configuration = input.configuration
        ? stripEdgeSpace(input.configuration) || null
        : null;
      const remarks = input.remarks ? stripEdgeSpace(input.remarks) || null : null;
      await tx.execute(sql`
        insert into sales_bookings (
          org_id, lead_id, project_id, unit_id, unit_reference, configuration, booking_date,
          sale_value_rs, booking_amount_rs, submission_key, remarks,
          created_by_user_id, created_by_name, sales_owner_user_id, sales_owner_name
        ) values (
          ${ORG}, ${input.leadId}, ${input.projectId}, ${input.unitId ?? null},
          ${unitReference}, ${configuration}, ${input.bookingDate},
          ${input.saleValueRs}, ${input.bookingAmountRs ?? null}, ${submissionKey}, ${remarks},
          ${actor.id}, 'pending', ${ownerUserId}, 'pending'
        )
      `);
      return submissionKey;
    });

  try {
    await insert();
  } catch (error) {
    const message = messageOf(error);
    const retryable =
      message.includes("sales booking submission replay") ||
      message.includes("sales booking submission conflict") ||
      message.includes("sales_bookings_submission_key") ||
      message.includes("duplicate key") ||
      message.includes("lead has no assigned sales executive") ||
      message.includes("sales owner must be the lead assignee");
    if (!retryable) throw error;
    const raced = await findByKey(db, submissionKey);
    if (!raced) throw error;
    const team = actor.role === "agent" ? [] : await teamIds(db, actor.id);
    return replayResult(actor, team, asStored(raced), input, raced);
  }

  const created = await findByKey(db, submissionKey);
  if (!created) throw conflict("Booking was not saved");
  return asBooking(created);
}

export async function listSalesBookings(
  db: Database,
  actor: SalesActor,
  query: {
    page: number;
    pageSize: number;
    scope?: "mine" | "team" | "all";
    status?: string;
    projectId?: string;
    ownerId?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
  },
) {
  const scope =
    actor.role === "agent" ? "mine" : (query.scope ?? (actor.role === "admin" ? "all" : "team"));
  if (scope === "all" && actor.role !== "admin")
    throw forbidden("Only admins can view every booking");
  if (scope === "team" && actor.role === "agent")
    throw forbidden("Team bookings are limited to managers");
  const owners = await visibleOwnerIds(db, actor, scope);
  const filters = [sql`b.org_id = ${ORG}`];
  if (owners) {
    filters.push(
      sql`b.sales_owner_user_id in (${sql.join(
        owners.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  }
  if (query.ownerId) filters.push(sql`b.sales_owner_user_id = ${query.ownerId}`);
  if (query.status) filters.push(sql`b.status = ${query.status}`);
  if (query.projectId) filters.push(sql`b.project_id = ${query.projectId}`);
  if (query.dateFrom) filters.push(sql`b.booking_date >= ${query.dateFrom}`);
  if (query.dateTo) filters.push(sql`b.booking_date <= ${query.dateTo}`);
  if (query.search) {
    const term = `%${query.search.trim()}%`;
    filters.push(sql`(
      l.first_name ilike ${term} or l.last_name ilike ${term}
      or p.name ilike ${term} or coalesce(p.builder_name, '') ilike ${term}
      or coalesce(b.unit_reference, '') ilike ${term}
      or b.sales_owner_name ilike ${term}
    )`);
  }
  const where = sql.join(filters, sql` and `);
  const totalRows = sqlRows(
    await db.execute(sql`
      select count(*)::int as total
      from sales_bookings b
      left join leads l on l.id = b.lead_id
      left join projects p on p.id = b.project_id
      where ${where}
    `),
  );
  const offset = (query.page - 1) * query.pageSize;
  const rows = sqlRows(
    await db.execute(sql`
      select b.*,
        trim(both ' ' from l.first_name || ' ' || l.last_name) as customer_name,
        p.name as project_name,
        p.builder_name as developer_name
      from sales_bookings b
      left join leads l on l.id = b.lead_id
      left join projects p on p.id = b.project_id
      where ${where}
      order by b.booking_date desc, b.created_at desc
      limit ${query.pageSize} offset ${offset}
    `),
  );
  return {
    items: rows.map(asBooking),
    page: query.page,
    pageSize: query.pageSize,
    total: Number(totalRows[0]?.total ?? 0),
  };
}

export async function getSalesBooking(db: Database, actor: SalesActor, id: string) {
  const rows = sqlRows(
    await db.execute(sql`
      select b.*,
        trim(both ' ' from l.first_name || ' ' || l.last_name) as customer_name,
        p.name as project_name,
        p.builder_name as developer_name
      from sales_bookings b
      left join leads l on l.id = b.lead_id
      left join projects p on p.id = b.project_id
      where b.org_id = ${ORG} and b.id = ${id}
      limit 1
    `),
  );
  const row = rows[0];
  if (!row) throw notFound("Booking not found");
  const team = actor.role === "agent" ? [] : await teamIds(db, actor.id);
  if (
    !canReadSalesBooking(
      { userId: actor.id, role: actor.role, teamUserIds: team },
      {
        salesOwnerUserId: String(row.sales_owner_user_id),
        createdByUserId: String(row.created_by_user_id),
      },
    )
  ) {
    throw notFound("Booking not found");
  }
  return asBooking(row);
}

async function changeBooking(
  db: Database,
  actor: SalesActor,
  id: string,
  change: { status?: "sold" | "cancelled"; reason?: string; remarks?: string | null },
) {
  const current = await getSalesBooking(db, actor, id);
  const team = actor.role === "agent" ? [] : await teamIds(db, actor.id);
  const allowed =
    actor.role === "admin" ||
    current.salesOwnerUserId === actor.id ||
    current.createdByUserId === actor.id ||
    (actor.role === "manager" && team.includes(current.salesOwnerUserId));
  if (!allowed) throw forbidden("You cannot change this booking");
  try {
    if (change.status === "cancelled") {
      const reason = stripEdgeSpace(change.reason ?? "");
      if (!reason)
        throw badRequest("A cancellation reason is required", undefined, "REASON_REQUIRED");
      await db.execute(sql`
        update sales_bookings
        set status = 'cancelled', cancellation_reason = ${reason}, cancelled_by_user_id = ${actor.id}
        where id = ${id} and org_id = ${ORG}
      `);
    } else if (change.status === "sold") {
      await db.execute(sql`
        update sales_bookings
        set status = 'sold'
        where id = ${id} and org_id = ${ORG} and status = 'booked'
      `);
    }
  } catch (error) {
    const message = messageOf(error);
    if (
      message.includes("cannot be reopened") ||
      message.includes("cancellation history is immutable")
    ) {
      throw conflict("Cancelled booking cannot be changed again", "BOOKING_LOCKED");
    }
    if (message.includes("cannot return to booked")) {
      throw conflict("Sold booking cannot return to booked", "BOOKING_LOCKED");
    }
    throw error;
  }
  if (change.remarks !== undefined) {
    await db.execute(sql`
      update sales_bookings
      set remarks = ${change.remarks ? stripEdgeSpace(change.remarks) || null : null}
      where id = ${id} and org_id = ${ORG}
    `);
  }
  return getSalesBooking(db, actor, id);
}

export function progressSalesBooking(
  db: Database,
  actor: SalesActor,
  id: string,
  input: { status: "sold" | "cancelled"; reason?: string; remarks?: string | null },
) {
  return changeBooking(db, actor, id, input);
}

export async function salesBookingReport(
  db: Database,
  actor: SalesActor,
  query: { month: string; scope?: "mine" | "team" | "all" },
) {
  const scope =
    actor.role === "agent" ? "mine" : (query.scope ?? (actor.role === "admin" ? "all" : "team"));
  if (scope === "all" && actor.role !== "admin")
    throw forbidden("Only admins can view every booking");
  const { start, end } = monthBounds(query.month);
  const ready = await salesBookingsReady(db);
  if (!ready) {
    return {
      month: query.month,
      attribution: "unavailable" as const,
      confirmed: null,
      cancelled: null,
      propertySaleValueRs: null,
      recognizedRevenueRs: null,
      owners: [],
    };
  }
  const firstRows = sqlRows(
    await db.execute(
      sql`select min(booking_date)::text as first_date from sales_bookings where org_id = ${ORG}`,
    ),
  );
  const firstDate = firstRows[0]?.first_date ? String(firstRows[0].first_date).slice(0, 10) : null;
  const currentMonth = istMonth();
  const historical = firstDate ? end <= firstDate : query.month < currentMonth;
  if (historical) {
    return {
      month: query.month,
      attribution: "unavailable" as const,
      confirmed: null,
      cancelled: null,
      propertySaleValueRs: null,
      recognizedRevenueRs: null,
      owners: [],
    };
  }
  const owners = await visibleOwnerIds(db, actor, scope);
  const ownerFilter = owners
    ? sql`and sales_owner_user_id in (${sql.join(
        owners.map((id) => sql`${id}`),
        sql`, `,
      )})`
    : sql``;
  const totals = sqlRows(
    await db.execute(sql`
      select status, count(*)::int as total, coalesce(sum(sale_value_rs), 0)::text as sale_value
      from sales_bookings
      where org_id = ${ORG}
        and booking_date >= ${start}
        and booking_date < ${end}
        ${ownerFilter}
      group by status
    `),
  );
  const confirmed = totals
    .filter((row) => row.status === "booked" || row.status === "sold")
    .reduce((sum, row) => sum + Number(row.total ?? 0), 0);
  const cancelled = totals
    .filter((row) => row.status === "cancelled")
    .reduce((sum, row) => sum + Number(row.total ?? 0), 0);
  const propertySaleValueRs = totals
    .filter((row) => row.status === "booked" || row.status === "sold")
    .reduce((sum, row) => sum + BigInt(String(row.sale_value ?? "0")), 0n)
    .toString();
  const people = sqlRows(
    await db.execute(sql`
      select sales_owner_user_id as owner_id, sales_owner_name as owner_name,
        count(*) filter (where status in ('booked', 'sold'))::int as confirmed,
        count(*) filter (where status = 'cancelled')::int as cancelled,
        coalesce(sum(sale_value_rs) filter (where status in ('booked', 'sold')), 0)::text as sale_value
      from sales_bookings
      where org_id = ${ORG}
        and booking_date >= ${start}
        and booking_date < ${end}
        ${ownerFilter}
      group by sales_owner_user_id, sales_owner_name
      order by sales_owner_name
    `),
  );
  return {
    month: query.month,
    attribution: "tracked" as const,
    confirmed,
    cancelled,
    propertySaleValueRs,
    recognizedRevenueRs: null,
    owners: people.map((row) => ({
      ownerId: String(row.owner_id),
      ownerName: String(row.owner_name),
      confirmed: Number(row.confirmed ?? 0),
      cancelled: Number(row.cancelled ?? 0),
      propertySaleValueRs: String(row.sale_value),
    })),
  };
}

export async function confirmedBookingCount(
  db: Database,
  ownerIds: string[],
  monthStart: string,
  monthEnd: string,
) {
  if (!(await salesBookingsReady(db))) return null;
  const firstRows = sqlRows(
    await db.execute(
      sql`select min(booking_date)::text as first_date from sales_bookings where org_id = ${ORG}`,
    ),
  );
  const firstDate = firstRows[0]?.first_date ? String(firstRows[0].first_date).slice(0, 10) : null;
  if (!firstDate && monthStart < `${istMonth()}-01`) return null;
  if (firstDate && monthEnd <= firstDate) return null;
  if (ownerIds.length === 0) return new Map<string, number>();
  const rows = sqlRows(
    await db.execute(sql`
      select sales_owner_user_id as owner_id, count(*)::int as confirmed
      from sales_bookings
      where org_id = ${ORG}
        and status in ('booked', 'sold')
        and booking_date >= ${monthStart}
        and booking_date < ${monthEnd}
        and sales_owner_user_id in (${sql.join(
          ownerIds.map((id) => sql`${id}`),
          sql`, `,
        )})
      group by sales_owner_user_id
    `),
  );
  const counts = new Map<string, number>();
  for (const id of ownerIds) counts.set(id, 0);
  for (const row of rows) counts.set(String(row.owner_id), Number(row.confirmed ?? 0));
  return counts;
}
