import {
  agentTargetVersions,
  agentTargets,
  callRecords,
  deviceCallEvidence,
  leadActivities,
  siteVisits,
  users,
} from "@propninja/db";
import { istDateKeyBounds } from "@propninja/types/ist";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { connectedTalkTimeFilter } from "../lib/callTalkTime.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import type { Database } from "../lib/db.js";
import { badRequest, conflict, forbidden } from "../lib/errors.js";
import {
  isTargetWorkingDay,
  istToday,
  nextMonthStart,
  nextWorkingDay,
  parseTargetInteger,
  parseTargetMoney,
} from "../lib/targetCalendar.js";
import type { AuthUser } from "../middleware/auth.js";
import { listDashboardTeamUserIds } from "./adminDashboardService.js";
import { confirmedBookingCount } from "./salesBookingService.js";

type Scope = "daily" | "monthly";

export type TargetMetric = {
  configured: boolean;
  target: number | null;
  actual: number | null;
  actualState: "value" | "unavailable";
  remaining: number | null;
  percent: number | null;
  state:
    | "unconfigured"
    | "explicit_zero"
    | "unavailable"
    | "actual_zero"
    | "in_progress"
    | "achieved"
    | "exceeded";
};

type VersionRow = typeof agentTargetVersions.$inferSelect;

function num(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function metric(
  target: number | null,
  actual: number | null,
  actualState: "value" | "unavailable",
): TargetMetric {
  if (actualState === "unavailable") {
    return {
      configured: target != null,
      target,
      actual: null,
      actualState,
      remaining: null,
      percent: null,
      state: "unavailable",
    };
  }
  const value = actual ?? 0;
  if (target == null) {
    return {
      configured: false,
      target: null,
      actual: value,
      actualState,
      remaining: null,
      percent: null,
      state: "unconfigured",
    };
  }
  if (target === 0) {
    return {
      configured: true,
      target: 0,
      actual: value,
      actualState,
      remaining: 0,
      percent: value === 0 ? 0 : null,
      state: value === 0 ? "explicit_zero" : "exceeded",
    };
  }
  const remaining = Math.max(0, target - value);
  const percent = Math.round((value / target) * 1000) / 10;
  const state =
    value === 0
      ? "actual_zero"
      : value > target
        ? "exceeded"
        : value === target
          ? "achieved"
          : "in_progress";
  return { configured: true, target, actual: value, actualState, remaining, percent, state };
}

function lockKey(userId: string, scope: Scope): string {
  return `${SINGLE_TENANT_ORG_ID}:${userId}:${scope}`;
}

async function lockScopes(tx: Database, userIds: string[], scopes: Scope[]) {
  const keys: string[] = [];
  for (const userId of [...userIds].sort()) {
    for (const scope of [...scopes].sort()) keys.push(lockKey(userId, scope));
  }
  for (const key of keys) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  }
}

async function istDateFromDb(tx: Database): Promise<string> {
  const result = await tx.execute(sql`
    select (clock_timestamp() at time zone 'Asia/Kolkata')::date::text as as_of
  `);
  const row = Array.isArray(result) ? result[0] : undefined;
  const value = row && typeof row === "object" ? (row as { as_of?: string }).as_of : undefined;
  return value ?? istToday();
}

export async function assertTargetActor(
  db: Database,
  actor: AuthUser,
  userId: string,
  mode: "read" | "write",
) {
  if (actor.role === "agent") {
    if (mode === "write" || actor.id !== userId) {
      throw forbidden("You can only view your own targets");
    }
    return;
  }
  const [employee] = await db
    .select({ id: users.id, orgId: users.orgId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!employee || employee.orgId !== SINGLE_TENANT_ORG_ID) {
    throw forbidden("That employee is outside your organization");
  }
  if (actor.role === "admin") return;
  const team = await listDashboardTeamUserIds(db, actor.id);
  if (!team.includes(userId)) throw forbidden("That employee is outside your reporting line");
}

export async function listTargetEmployees(db: Database, actor: AuthUser) {
  if (actor.role === "agent") {
    return db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(eq(users.id, actor.id));
  }
  if (actor.role === "admin") {
    return db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(and(eq(users.orgId, SINGLE_TENANT_ORG_ID), eq(users.isActive, true)))
      .orderBy(asc(users.name));
  }
  const team = await listDashboardTeamUserIds(db, actor.id);
  if (team.length === 0) return [];
  return db
    .select({ id: users.id, name: users.name, role: users.role })
    .from(users)
    .where(and(eq(users.orgId, SINGLE_TENANT_ORG_ID), inArray(users.id, team)));
}

function covering(rows: VersionRow[], date: string): VersionRow | null {
  return (
    rows.find(
      (row) =>
        row.effectiveOn <= date &&
        (row.supersededOn == null || row.supersededOn > date) &&
        row.supersededOn !== row.effectiveOn,
    ) ?? null
  );
}

function columnValue(
  row: VersionRow | null,
  legacy: number | null,
  column: keyof VersionRow,
): number | null {
  if (row) {
    const value = row[column];
    return value == null ? null : Number(value);
  }
  return legacy;
}

async function readVersions(tx: Database, userId: string, scope: Scope): Promise<VersionRow[]> {
  return tx
    .select()
    .from(agentTargetVersions)
    .where(
      and(
        eq(agentTargetVersions.orgId, SINGLE_TENANT_ORG_ID),
        eq(agentTargetVersions.userId, userId),
        eq(agentTargetVersions.scope, scope),
      ),
    )
    .orderBy(asc(agentTargetVersions.effectiveOn));
}

async function legacyMonth(tx: Database, userId: string, month: string) {
  const [row] = await tx
    .select()
    .from(agentTargets)
    .where(
      and(
        eq(agentTargets.orgId, SINGLE_TENANT_ORG_ID),
        eq(agentTargets.userId, userId),
        eq(agentTargets.month, month),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function resolveEmployeeTargets(db: Database, userId: string, date = istToday()) {
  return db.transaction(async (tx) => {
    const query = tx as unknown as Database;
    await query.execute(sql`select set_config('lock_timeout', '4s', true)`);
    await lockScopes(query, [userId], ["daily", "monthly"]);
    const asOf = await istDateFromDb(query);
    const day = date || asOf;
    const month = day.slice(0, 7);
    const [dailyRows, monthlyRows, legacy] = await Promise.all([
      readVersions(query, userId, "daily"),
      readVersions(query, userId, "monthly"),
      legacyMonth(query, userId, month),
    ]);
    const daily = covering(dailyRows, day);
    const monthly = covering(monthlyRows, day);
    const pendingDaily =
      dailyRows.find((row) => row.supersededOn == null && row.effectiveOn > day) ?? null;
    const pendingMonthly =
      monthlyRows.find((row) => row.supersededOn == null && row.effectiveOn > day) ?? null;
    return {
      date: day,
      mandatoryDailyAssessment: isTargetWorkingDay(day),
      nextDailyEffective: nextWorkingDay(asOf),
      nextMonthlyEffective: nextMonthStart(asOf),
      daily,
      monthly,
      pendingDaily,
      pendingMonthly,
      legacy,
      calls: columnValue(monthly, legacy ? legacy.targetCalls : null, "targetCalls"),
      siteVisits: columnValue(monthly, legacy ? legacy.targetSiteVisits : null, "targetSiteVisits"),
      bookings: columnValue(monthly, legacy ? legacy.targetBookings : null, "targetBookings"),
      revenue: columnValue(monthly, legacy ? Number(legacy.targetRevenue) : null, "targetRevenue"),
      dailyCalls: columnValue(daily, null, "dailyCallTarget"),
      dailyTalk: columnValue(daily, null, "dailyTalkMinutes"),
      dailyFollowUps: columnValue(daily, null, "dailyFollowUpTarget"),
      dailyVisits: columnValue(daily, null, "dailySiteVisitTarget"),
    };
  });
}

function rowsOf(result: unknown): Record<string, unknown>[] {
  return Array.isArray(result) ? (result as Record<string, unknown>[]) : [];
}

async function countAttempts(db: Database, userIds: string[], date: string) {
  if (userIds.length === 0) return new Map<string, number>();
  const result = await db
    .select({ userId: deviceCallEvidence.actorUserId, count: sql<number>`count(*)::int` })
    .from(deviceCallEvidence)
    .where(
      and(
        eq(deviceCallEvidence.orgId, SINGLE_TENANT_ORG_ID),
        inArray(deviceCallEvidence.actorUserId, userIds),
        eq(deviceCallEvidence.direction, "outgoing"),
        sql`(
          ${deviceCallEvidence.ineligibilityReason} is null
          or (${deviceCallEvidence.ineligibilityReason} = 'zero_duration' and ${deviceCallEvidence.durationSeconds} = 0)
        )`,
        sql`(${deviceCallEvidence.normalizedCallStart} at time zone 'Asia/Kolkata')::date = ${date}::date`,
      ),
    )
    .groupBy(deviceCallEvidence.actorUserId);
  return new Map(result.map((row) => [row.userId, num(row.count)]));
}

async function sumTalk(db: Database, userIds: string[], date: string) {
  if (userIds.length === 0) return new Map<string, number>();
  const bounds = istDateKeyBounds(date);
  const result = await db
    .select({
      userId: callRecords.userId,
      seconds: sql<number>`coalesce(sum(${callRecords.durationSeconds}), 0)::int`,
    })
    .from(callRecords)
    .where(
      and(
        eq(callRecords.orgId, SINGLE_TENANT_ORG_ID),
        inArray(callRecords.userId, userIds),
        sql`${callRecords.startedAt} >= ${bounds.start.toISOString()}::timestamptz`,
        sql`${callRecords.startedAt} <= ${bounds.end.toISOString()}::timestamptz`,
        connectedTalkTimeFilter(),
      ),
    )
    .groupBy(callRecords.userId);
  return new Map(result.map((row) => [row.userId, num(row.seconds)]));
}

async function countByActivity(
  db: Database,
  userIds: string[],
  date: string,
  monthlyVisits: boolean,
) {
  const bounds = istDateKeyBounds(date);
  const [year, monthNumber] = date.split("-").map(Number);
  const monthStart = new Date(year ?? 1970, (monthNumber ?? 1) - 1, 1).toISOString().slice(0, 10);
  const monthEnd = new Date(year ?? 1970, monthNumber ?? 1, 1).toISOString().slice(0, 10);
  const followUps =
    userIds.length === 0
      ? []
      : await db
          .select({ userId: leadActivities.userId, count: sql<number>`count(*)::int` })
          .from(leadActivities)
          .where(
            and(
              eq(leadActivities.orgId, SINGLE_TENANT_ORG_ID),
              inArray(leadActivities.userId, userIds),
              eq(leadActivities.type, "follow_up"),
              sql`${leadActivities.createdAt} >= ${bounds.start.toISOString()}::timestamptz`,
              sql`${leadActivities.createdAt} <= ${bounds.end.toISOString()}::timestamptz`,
            ),
          )
          .groupBy(leadActivities.userId);
  const visits =
    userIds.length === 0
      ? []
      : await db
          .select({ agentId: siteVisits.agentId, count: sql<number>`count(*)::int` })
          .from(siteVisits)
          .where(
            and(
              eq(siteVisits.orgId, SINGLE_TENANT_ORG_ID),
              inArray(siteVisits.agentId, userIds),
              eq(siteVisits.status, "completed"),
              monthlyVisits
                ? and(
                    sql`${siteVisits.visitDate} >= ${monthStart}`,
                    sql`${siteVisits.visitDate} <= ${monthEnd}`,
                  )
                : eq(siteVisits.visitDate, date),
            ),
          )
          .groupBy(siteVisits.agentId);
  return {
    followUps: new Map(
      followUps.flatMap((row) => (row.userId ? [[row.userId, num(row.count)] as const] : [])),
    ),
    visits: new Map(visits.map((row) => [row.agentId, num(row.count)])),
  };
}

async function recognizedRevenue(db: Database, userIds: string[], month: string) {
  if (userIds.length === 0) return new Map<string, number>();
  const result = await db.execute(sql`
    select s.user_id::text as user_id,
      coalesce(sum(tc.net_revenue * s.share_percent / 100), 0)::numeric as amount
    from transaction_closure_shares s
    join transaction_closures tc on tc.id = s.tcf_id
    where tc.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
      and tc.status = 'approved'
      and tc.invoice_status = 'collected'
      and tc.deal_closure_date is not null
      and to_char(tc.deal_closure_date, 'YYYY-MM') = ${month}
      and s.user_id in (${sql.join(
        userIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
    group by s.user_id
  `);
  return new Map(rowsOf(result).map((row) => [String(row.user_id), num(row.amount)]));
}

async function bookingAchievement(
  db: Database,
  userIds: string[],
  date: string,
  resolved: Awaited<ReturnType<typeof resolveEmployeeTargets>>[],
) {
  const month = date.slice(0, 7);
  const [year, monthNumber] = date.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(year ?? 1970, monthNumber ?? 1, 1)).toISOString().slice(0, 10);
  const counts = await confirmedBookingCount(db, userIds, `${month}-01`, monthEnd);
  const configured = resolved.filter((row) => row.bookings != null);
  const target = configured.reduce((total, row) => total + (row.bookings ?? 0), 0);
  if (!counts) {
    return {
      target: configured.length > 0 ? target : null,
      actual: null,
      actualState: "unavailable" as const,
      remaining: null,
      percent: null,
      state: "unavailable" as const,
    };
  }
  const actual = userIds.reduce((total, id) => total + (counts.get(id) ?? 0), 0);
  return presentMetric(configured.length > 0 ? target : null, actual);
}

export async function loadWorkspaceTargets(db: Database, userIds: string[], date: string) {
  const month = date.slice(0, 7);
  const [attempts, talk, activity, monthlyVisits, revenue] = await Promise.all([
    countAttempts(db, userIds, date),
    sumTalk(db, userIds, date),
    countByActivity(db, userIds, date, false),
    countByActivity(db, userIds, date, true),
    recognizedRevenue(db, userIds, month),
  ]);
  const [year, monthNumber] = date.split("-").map(Number);
  const monthStart = new Date(year ?? 1970, (monthNumber ?? 1) - 1, 1);
  const monthEnd = new Date(year ?? 1970, monthNumber ?? 1, 1);
  const callRows =
    userIds.length === 0
      ? []
      : await db
          .select({ userId: callRecords.userId, count: sql<number>`count(*)::int` })
          .from(callRecords)
          .where(
            and(
              eq(callRecords.orgId, SINGLE_TENANT_ORG_ID),
              inArray(callRecords.userId, userIds),
              sql`${callRecords.startedAt} >= ${monthStart.toISOString()}::timestamptz`,
              sql`${callRecords.startedAt} <= ${monthEnd.toISOString()}::timestamptz`,
            ),
          )
          .groupBy(callRecords.userId);
  const monthlyCallActual = new Map(callRows.map((row) => [row.userId, num(row.count)]));
  const resolved = await Promise.all(
    userIds.map((userId) => resolveEmployeeTargets(db, userId, date)),
  );
  const sum = (
    pick: (row: (typeof resolved)[number]) => number | null,
    actual: Map<string, number>,
  ) => {
    const configured = resolved.filter((row) => pick(row) != null);
    const target = configured.reduce((total, row) => total + (pick(row) ?? 0), 0);
    const value = userIds.reduce((total, id) => total + (actual.get(id) ?? 0), 0);
    return presentMetric(configured.length > 0 ? target : null, value);
  };
  return {
    date,
    mandatoryDailyAssessment: isTargetWorkingDay(date),
    pendingDaily: resolved.find((row) => row.pendingDaily)?.pendingDaily?.effectiveOn ?? null,
    pendingMonthly: resolved.find((row) => row.pendingMonthly)?.pendingMonthly?.effectiveOn ?? null,
    dailyCalls: sum((row) => row.dailyCalls, attempts),
    dailyTalkSeconds: sum((row) => (row.dailyTalk == null ? null : row.dailyTalk * 60), talk),
    dailyFollowUps: sum((row) => row.dailyFollowUps, activity.followUps),
    dailyVisits: sum((row) => row.dailyVisits, activity.visits),
    monthlyCalls: sum((row) => row.calls, monthlyCallActual),
    monthlyVisits: sum((row) => row.siteVisits, monthlyVisits.visits),
    monthlyBookings: await bookingAchievement(db, userIds, date, resolved),
    monthlyRevenue: sum((row) => row.revenue, revenue),
  };
}

export async function saveTargetRevision(
  db: Database,
  actor: AuthUser,
  input: {
    userId: string;
    scope: Scope;
    baseRevisionId: string | null;
    targetCalls?: unknown;
    targetSiteVisits?: unknown;
    targetBookings?: unknown;
    targetRevenue?: unknown;
    dailyCallTarget?: unknown;
    dailyTalkMinutes?: unknown;
    dailyFollowUpTarget?: unknown;
    dailySiteVisitTarget?: unknown;
  },
) {
  await assertTargetActor(db, actor, input.userId, "write");
  let values: Record<string, number | string | null>;
  try {
    values =
      input.scope === "daily"
        ? {
            dailyCallTarget: parseTargetInteger(input.dailyCallTarget),
            dailyTalkMinutes: parseTargetInteger(input.dailyTalkMinutes),
            dailyFollowUpTarget: parseTargetInteger(input.dailyFollowUpTarget),
            dailySiteVisitTarget: parseTargetInteger(input.dailySiteVisitTarget),
          }
        : {
            targetCalls: parseTargetInteger(input.targetCalls),
            targetSiteVisits: parseTargetInteger(input.targetSiteVisits),
            targetBookings: parseTargetInteger(input.targetBookings),
            targetRevenue: parseTargetMoney(input.targetRevenue),
          };
  } catch (error) {
    throw badRequest(error instanceof Error ? error.message : "target value is invalid");
  }

  const write = async () =>
    db.transaction(async (tx) => {
      const query = tx as unknown as Database;
      await query.execute(sql`select set_config('lock_timeout', '4s', true)`);
      await lockScopes(query, [input.userId], [input.scope]);
      const asOf = await istDateFromDb(query);
      const effectiveOn = input.scope === "daily" ? nextWorkingDay(asOf) : nextMonthStart(asOf);
      const open = (
        await tx
          .select()
          .from(agentTargetVersions)
          .where(
            and(
              eq(agentTargetVersions.orgId, SINGLE_TENANT_ORG_ID),
              eq(agentTargetVersions.userId, input.userId),
              eq(agentTargetVersions.scope, input.scope),
              sql`${agentTargetVersions.supersededOn} is null`,
            ),
          )
          .limit(1)
      )[0];
      if ((open?.id ?? null) !== input.baseRevisionId) {
        throw conflict("The pending target changed. Reload it before saving.");
      }
      if (open && open.effectiveOn > asOf) {
        await tx
          .update(agentTargetVersions)
          .set({ supersededOn: open.effectiveOn })
          .where(eq(agentTargetVersions.id, open.id));
      } else if (open) {
        await tx
          .update(agentTargetVersions)
          .set({ supersededOn: effectiveOn })
          .where(eq(agentTargetVersions.id, open.id));
      }
      const [created] = await tx
        .insert(agentTargetVersions)
        .values({
          orgId: SINGLE_TENANT_ORG_ID,
          userId: input.userId,
          scope: input.scope,
          effectiveOn,
          createdBy: actor.id,
          ...values,
        })
        .returning();
      return created;
    });

  try {
    return await write();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("next approved boundary")) return write();
    throw error;
  }
}

export function presentMetric(
  target: number | null,
  actual: number | null,
  unavailable = false,
): TargetMetric {
  return metric(target, actual, unavailable ? "unavailable" : "value");
}

export async function operationalRevenueTarget(db: Database, userId: string, date = istToday()) {
  const resolved = await resolveEmployeeTargets(db, userId, date);
  return resolved.revenue;
}
