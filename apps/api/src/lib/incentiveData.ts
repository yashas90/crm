import {
  incentiveProfiles,
  transactionClosureShares,
  transactionClosures,
  users,
} from "@propninja/db";
import { getIstDateKey } from "@propninja/types/ist";
import { and, eq, inArray, sql } from "drizzle-orm";
import { SINGLE_TENANT_ORG_ID } from "./constants.js";
import { sqlRows } from "./contactPool/sql.js";
import type { Database } from "./db.js";
import {
  type IncentiveBand,
  type IncentiveDeal,
  isIncentiveBand,
  shareOf,
} from "./incentiveMath.js";
import { type QuarterRef, dateInQuarter } from "./quarters.js";

export function num(value: string | number | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export type IncentivePerson = {
  userId: string;
  name: string;
  band: IncentiveBand | null;
  designation: string | null;
  monthlyBasic: number;
  reportingToId: string | null;
  /** Salary inclusion leader. This is not a self-membership row. */
  salaryLeaderId: string | null;
  /** True when effective-dated salary history does not cover today. */
  salaryPending: boolean;
};

async function relationExists(db: Database, name: string) {
  const rows = sqlRows(await db.execute(sql`select to_regclass(${`public.${name}`}) as rel`));
  return rows[0]?.rel != null;
}

export async function loadIncentivePeople(db: Database): Promise<IncentivePerson[]> {
  const people = await db
    .select({
      userId: users.id,
      name: users.name,
      reportingToId: users.reportingToId,
      band: incentiveProfiles.band,
      designation: incentiveProfiles.designation,
      monthlyBasic: incentiveProfiles.monthlyBasic,
    })
    .from(users)
    .leftJoin(incentiveProfiles, eq(incentiveProfiles.userId, users.id))
    .where(and(eq(users.orgId, SINGLE_TENANT_ORG_ID), eq(users.isActive, true)));
  const mapped = people.map((person) => ({
    userId: person.userId,
    name: person.name,
    reportingToId: person.reportingToId,
    salaryLeaderId: person.reportingToId,
    salaryPending: false,
    band: isIncentiveBand(person.band) ? person.band : null,
    designation: person.designation,
    monthlyBasic: num(person.monthlyBasic),
  }));
  if (await relationExists(db, "employee_finance_periods")) {
    const today = getIstDateKey();
    const periods = sqlRows(
      await db.execute(sql`
        select user_id, monthly_gross::text as monthly_gross
        from employee_finance_periods
        where effective_from <= ${today}::date
          and (effective_to is null or effective_to > ${today}::date)
      `),
    );
    const grossByUser = new Map<string, number[]>();
    for (const row of periods) {
      const userId = String(row.user_id);
      const list = grossByUser.get(userId) ?? [];
      list.push(num(row.monthly_gross as string));
      grossByUser.set(userId, list);
    }
    for (const person of mapped) {
      const gross = grossByUser.get(person.userId) ?? [];
      if (gross.length !== 1) {
        person.salaryPending = true;
        person.monthlyBasic = 0;
      } else {
        person.monthlyBasic = gross[0] ?? 0;
      }
    }
  }
  if (await relationExists(db, "team_membership_periods")) {
    const today = getIstDateKey();
    const memberships = sqlRows(
      await db.execute(sql`
        select user_id, leader_user_id
        from team_membership_periods
        where effective_from <= ${today}::date
          and (effective_to is null or effective_to > ${today}::date)
      `),
    );
    const leaders = new Map<string, string[]>();
    for (const row of memberships) {
      const userId = String(row.user_id);
      const list = leaders.get(userId) ?? [];
      list.push(String(row.leader_user_id));
      leaders.set(userId, list);
    }
    for (const person of mapped) {
      const leaderIds = leaders.get(person.userId) ?? [];
      person.salaryLeaderId = leaderIds.length === 1 ? (leaderIds[0] ?? null) : null;
      if (leaderIds.length > 1) person.salaryPending = true;
    }
  }
  return mapped;
}

export async function loadAppraisalCreditOwners(db: Database) {
  const owners = new Map<string, string>();
  if (!(await relationExists(db, "appraisal_sale_credits"))) return owners;
  const rows = sqlRows(
    await db.execute(sql`select booking_id, user_id from appraisal_sale_credits`),
  );
  for (const row of rows) owners.set(String(row.booking_id), String(row.user_id));
  return owners;
}

export function appraisalInputDeal(
  deal: IncentiveDeal,
  agentId: string,
  owners: Map<string, string>,
) {
  const owner = deal.bookingId ? owners.get(deal.bookingId) : undefined;
  return {
    agentId,
    status: deal.status,
    invoiceStatus: deal.invoiceStatus,
    sharePercent: shareOf(deal, agentId),
    ...(owner ? { bookingOwnerId: owner, credited: true as const } : {}),
  };
}

export async function loadOpeningDesignation(db: Database, userId: string, day: string) {
  if (!(await relationExists(db, "employee_finance_periods"))) return null;
  const rows = sqlRows(
    await db.execute(sql`
      select designation
      from employee_finance_periods
      where user_id = ${userId}::uuid
        and effective_from <= ${day}::date
        and (effective_to is null or effective_to > ${day}::date)
    `),
  );
  if (rows.length !== 1) return null;
  const name = String(rows[0]?.designation ?? "").trim();
  return name.length > 0 ? name : null;
}

export async function loadIncentiveDeals(db: Database): Promise<IncentiveDeal[]> {
  const rows = await db
    .select()
    .from(transactionClosures)
    .where(eq(transactionClosures.orgId, SINGLE_TENANT_ORG_ID));
  if (rows.length === 0) return [];
  const shares = await db
    .select()
    .from(transactionClosureShares)
    .where(
      inArray(
        transactionClosureShares.tcfId,
        rows.map((row) => row.id),
      ),
    );
  const ledger = await relationExists(db, "commission_collections");
  const paidByClosure = new Map<string, number>();
  if (ledger) {
    const sums = sqlRows(
      await db.execute(sql`
        select tcf_id, coalesce(sum(amount_rs), 0)::text as paid
        from commission_collections
        group by tcf_id
      `),
    );
    for (const row of sums) paidByClosure.set(String(row.tcf_id), num(row.paid as string));
  }
  return rows.map((row) => {
    const netRevenue = num(row.netRevenue);
    const paid = paidByClosure.get(row.id);
    const legacyCollected = row.invoiceStatus === "collected" && !(paid != null && paid > 0);
    return {
      id: row.id,
      tcfCode: row.tcfCode,
      status: row.status as IncentiveDeal["status"],
      invoiceStatus: row.invoiceStatus as IncentiveDeal["invoiceStatus"],
      netRevenue,
      collectedFraction:
        paid != null && paid > 0 && netRevenue > 0 ? Math.min(1, paid / netRevenue) : undefined,
      releaseBlocked: legacyCollected,
      convertible: row.convertible,
      bookingId: row.bookingId,
      closedOn: row.dealClosureDate,
      productName: row.productName,
      shares: shares
        .filter((share) => share.tcfId === row.id && share.userId)
        .map((share) => ({
          userId: share.userId as string,
          sharePercent: num(share.sharePercent),
        })),
    };
  });
}

export function dealsFor(all: IncentiveDeal[], userId: string, quarter: QuarterRef) {
  return all.filter(
    (deal) =>
      dateInQuarter(deal.closedOn, quarter) &&
      deal.shares.some((share) => share.userId === userId && share.sharePercent > 0),
  );
}

export function dealsInMonth(all: IncentiveDeal[], monthKey: string) {
  return all.filter((deal) => deal.closedOn?.slice(0, 7) === monthKey);
}
