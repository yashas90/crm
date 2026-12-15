import { agentTargets, callRecords, leads, siteVisits } from "@propninja/db";
import { getIstDateKey, getIstDayBounds } from "@propninja/types/ist";
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  answeredCallFilter,
  connectedTalkTimeFilter,
  excludeDuplicateCallRecordSql,
} from "../lib/callTalkTime.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { sqlRows, uuidArray } from "../lib/contactPool/sql.js";
import type { Database } from "../lib/db.js";
import { sqlTimestamptz } from "../lib/sqlTimestamp.js";
import {
  ATTENTION_REASON_LABELS,
  type AttentionReason,
  dedupeAttentionQueue,
} from "../lib/workspaceQueue.js";
import type { AuthUser } from "../middleware/auth.js";
import { listDashboardTeamUserIds } from "./adminDashboardService.js";
import { loadWorkspaceTargets, presentMetric } from "./individualTargetService.js";

const TERMINAL = `('lost', 'won', 'not_interested', 'dropped')`;
const TEAM_CAP = 200;

export type WorkspaceQuery = {
  scope: "personal" | "team";
  q?: string;
  reason?: AttentionReason;
  sort: "priority" | "name" | "follow_up";
  page: number;
  pageSize: number;
};

type Progress = {
  configured: boolean;
  target: number | null;
  actual: number | null;
  remaining: number | null;
  percent: number | null;
};

function num(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

function progress(target: number | null, actual: number): Progress {
  if (target == null) {
    return { configured: false, target: null, actual, remaining: null, percent: null };
  }
  const remaining = Math.max(0, target - actual);
  const percent = target > 0 ? Math.round((actual / target) * 1000) / 10 : actual === 0 ? 0 : null;
  return { configured: true, target, actual, remaining, percent };
}

function monthWindow(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return {
    monthStart: new Date(year!, monthNumber! - 1, 1),
    monthEnd: new Date(year!, monthNumber!, 1),
  };
}

function reasonSql(
  viewerId: string,
  ids: string[],
  now: Date,
  dayStart: Date,
  dayEnd: Date,
  dateKey: string,
) {
  const people = uuidArray(ids);
  return sql`case
    when exists (
      select 1 from lead_assignment_escalations e
      where e.lead_id = l.id
        and e.org_id = l.org_id
        and e.resolved_at is null
        and e.escalated_at is not null
        and (
          e.assignee_user_id = any(${people})
          or e.escalation_manager_id = ${viewerId}::uuid
        )
    ) then 'escalation'
    when l.next_followup_at is not null
      and l.next_followup_at < ${sqlTimestamptz(dayStart)}
      and l.lead_status <> 'new'
    then 'overdue_follow_up'
    when l.lead_status = 'new' and l.last_contacted_at is null then 'unattended'
    when l.next_followup_at is not null
      and l.next_followup_at >= ${sqlTimestamptz(dayStart)}
      and l.next_followup_at <= ${sqlTimestamptz(dayEnd)}
      and l.lead_status <> 'new'
    then 'due_today'
    when l.lead_status in ('qualified', 'negotiation')
      and (l.next_followup_at is null or l.next_followup_at <= ${sqlTimestamptz(now)})
      and not exists (
        select 1 from site_visits sv
        where sv.lead_id = l.id
          and sv.status in ('scheduled', 'reminder_sent')
          and coalesce(
            sv.scheduled_at,
            ((sv.visit_date::text || ' ' || sv.visit_time)::timestamp at time zone 'Asia/Kolkata')
          ) > ${sqlTimestamptz(now)}
      )
      and not exists (
        select 1 from lead_follow_up_exceptions ex
        where ex.lead_id = l.id
          and ex.org_id = l.org_id
          and ex.resolved_at is null
          and ex.expires_at > ${sqlTimestamptz(now)}
          and ex.assignment_episode_id = l.assignment_episode_id
          and ex.assigned_to_at_creation = l.assigned_to
          and l.assignment_episode_id is not null
      )
    then 'missing_next_action'
    when exists (
      select 1 from site_visits sv
      where sv.lead_id = l.id
        and sv.visit_date = ${dateKey}::date
        and sv.status in ('scheduled', 'reminder_sent')
    ) then 'site_visit_today'
    when l.lead_status = 'new' then 'new_assigned'
    else null
  end`;
}

async function scopeUserIds(db: Database, user: AuthUser, scope: "personal" | "team") {
  if (scope === "personal") return { ids: [user.id], truncated: false };
  if (user.role === "manager") {
    const ids = await listDashboardTeamUserIds(db, user.id);
    return { ids: ids.slice(0, TEAM_CAP), truncated: ids.length > TEAM_CAP };
  }
  const result = await db.execute(sql`
    select id
    from users
    where org_id = ${SINGLE_TENANT_ORG_ID}::uuid
      and is_active = true
    order by name
    limit ${TEAM_CAP + 1}
  `);
  const ids = sqlRows(result)
    .map((row) => text(row.id))
    .filter(Boolean);
  return { ids: ids.slice(0, TEAM_CAP), truncated: ids.length > TEAM_CAP };
}

export async function getSalesWorkspace(db: Database, user: AuthUser, query: WorkspaceQuery) {
  const now = new Date();
  const day = getIstDayBounds(0, now);
  const weekEnd = getIstDayBounds(7, now).end;
  const month = getIstDateKey(now).slice(0, 7);
  const { monthStart, monthEnd } = monthWindow(month);
  const { ids, truncated } = await scopeUserIds(db, user, query.scope);
  const people = ids.length > 0 ? uuidArray(ids) : null;
  const like = query.q ? `%${query.q.replace(/[%_\\]/g, "\\$&")}%` : "";
  const reason = people ? reasonSql(user.id, ids, now, day.start, day.end, day.dateKey) : sql`null`;

  const emptyQueue = { items: [], total: 0, page: query.page, pageSize: query.pageSize };
  if (!people) {
    return emptyPayload(user, query.scope, day.dateKey, month, truncated, emptyQueue);
  }

  const search = like
    ? sql`and (
        l.first_name ilike ${like} escape '\\'
        or l.last_name ilike ${like} escape '\\'
        or coalesce(l.phone, '') ilike ${like} escape '\\'
        or coalesce(l.lead_code, '') ilike ${like} escape '\\'
        or (l.first_name || ' ' || l.last_name) ilike ${like} escape '\\'
      )`
    : sql``;
  const reasonFilter = query.reason ? sql`and reason = ${query.reason}` : sql``;
  const order =
    query.sort === "name"
      ? sql`lower(last_name), lower(first_name), rank, next_followup_at asc nulls last`
      : query.sort === "follow_up"
        ? sql`next_followup_at asc nulls last, rank, lower(last_name)`
        : sql`rank, next_followup_at asc nulls last, created_at asc`;

  const queueFrom = sql`
    select
      l.id,
      l.lead_code,
      l.first_name,
      l.last_name,
      l.phone,
      l.lead_status,
      l.project_name,
      l.next_followup_at,
      l.min_budget,
      l.max_budget,
      l.bhk,
      l.created_at,
      ${reason} as reason,
      case ${reason}
        when 'escalation' then 1
        when 'overdue_follow_up' then 2
        when 'unattended' then 3
        when 'due_today' then 4
        when 'missing_next_action' then 5
        when 'site_visit_today' then 6
        when 'new_assigned' then 7
        else 9
      end as rank
    from leads l
    where l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
      and l.deleted_at is null
      and l.assigned_to = any(${people})
      and l.lead_status not in ${sql.raw(TERMINAL)}
      ${search}
  `;

  const offset = (query.page - 1) * query.pageSize;

  const [
    countsResult,
    queueResult,
    totalResult,
    assignedTodayResult,
    callToday,
    targetRows,
    callActual,
    visitActual,
    bookingActual,
    visitsResult,
    followUpsResult,
    activityResult,
    notificationResult,
    escalationResult,
    teamResult,
    visitOpsResult,
  ] = await Promise.all([
    db.execute(sql`
      select
        count(*) filter (where l.lead_status not in ${sql.raw(TERMINAL)})::int as active,
        count(*) filter (where l.lead_status = 'new' and l.last_contacted_at is null)::int as unattended,
        count(*) filter (where l.lead_status = 'new')::int as new_leads,
        count(*) filter (
          where l.next_followup_at is not null
            and l.next_followup_at < ${sqlTimestamptz(day.start)}
            and l.lead_status not in ${sql.raw(TERMINAL)}
            and l.lead_status <> 'new'
        )::int as overdue,
        count(*) filter (
          where l.next_followup_at is not null
            and l.next_followup_at >= ${sqlTimestamptz(day.start)}
            and l.next_followup_at <= ${sqlTimestamptz(day.end)}
            and l.lead_status not in ${sql.raw(TERMINAL)}
            and l.lead_status <> 'new'
        )::int as due_today
      from leads l
      where l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and l.deleted_at is null
        and l.assigned_to = any(${people})
    `),
    db.execute(sql`
      select * from (${queueFrom}) attention
      where reason is not null
      ${reasonFilter}
      order by ${order}
      limit ${query.pageSize}
      offset ${offset}
    `),
    db.execute(sql`
      select count(*)::int as total
      from (${queueFrom}) attention
      where reason is not null
      ${reasonFilter}
    `),
    db.execute(sql`
      select count(*)::int as assigned_today
      from lead_assignments a
      where a.to_agent_id = any(${people})
        and a.assigned_at >= ${sqlTimestamptz(day.start)}
        and a.assigned_at <= ${sqlTimestamptz(day.end)}
    `),
    db
      .select({
        logged: sql<number>`count(*) filter (where ${callRecords.startedAt} >= ${sqlTimestamptz(day.start)} and ${callRecords.startedAt} <= ${sqlTimestamptz(day.end)})::int`,
        answered: sql<number>`count(*) filter (where ${callRecords.startedAt} >= ${sqlTimestamptz(day.start)} and ${callRecords.startedAt} <= ${sqlTimestamptz(day.end)} and ${answeredCallFilter()})::int`,
        talkSeconds: sql<number>`coalesce(sum(${callRecords.durationSeconds}) filter (where ${callRecords.startedAt} >= ${sqlTimestamptz(day.start)} and ${callRecords.startedAt} <= ${sqlTimestamptz(day.end)} and ${connectedTalkTimeFilter()}), 0)::int`,
      })
      .from(callRecords)
      .where(
        and(
          eq(callRecords.orgId, SINGLE_TENANT_ORG_ID),
          inArray(callRecords.userId, ids),
          excludeDuplicateCallRecordSql(),
        ),
      ),
    db
      .select()
      .from(agentTargets)
      .where(
        and(
          eq(agentTargets.orgId, SINGLE_TENANT_ORG_ID),
          eq(agentTargets.month, month),
          inArray(agentTargets.userId, ids),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(callRecords)
      .where(
        and(
          eq(callRecords.orgId, SINGLE_TENANT_ORG_ID),
          inArray(callRecords.userId, ids),
          gte(callRecords.startedAt, monthStart),
          lte(callRecords.startedAt, monthEnd),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(siteVisits)
      .where(
        and(
          eq(siteVisits.orgId, SINGLE_TENANT_ORG_ID),
          inArray(siteVisits.agentId, ids),
          gte(siteVisits.visitDate, monthStart.toISOString().slice(0, 10)),
          lte(siteVisits.visitDate, monthEnd.toISOString().slice(0, 10)),
          eq(siteVisits.status, "completed"),
        ),
      ),
    db.execute(sql`
      select
        case when to_regclass('public.sales_bookings') is null then 0
        else (
          select count(*)::int
          from sales_bookings
          where org_id = ${SINGLE_TENANT_ORG_ID}::uuid
            and status in ('booked', 'sold')
            and sales_owner_user_id = any(${uuidArray(ids)})
            and booking_date >= (${month} || '-01')::date
            and booking_date < ((${month} || '-01')::date + interval '1 month')
        )
        end as count,
        case when to_regclass('public.sales_bookings') is null then '0'
        else (
          select coalesce(sum(sale_value_rs), 0)::text
          from sales_bookings
          where org_id = ${SINGLE_TENANT_ORG_ID}::uuid
            and status in ('booked', 'sold')
            and sales_owner_user_id = any(${uuidArray(ids)})
            and booking_date >= (${month} || '-01')::date
            and booking_date < ((${month} || '-01')::date + interval '1 month')
        )
        end as value
    `),
    db.execute(sql`
      select
        sv.id,
        sv.visit_date,
        sv.visit_time,
        sv.status,
        sv.confirmed_by_client,
        sv.property_name,
        l.id as lead_id,
        l.first_name,
        l.last_name,
        l.project_name,
        u.name as agent_name
      from site_visits sv
      join leads l on l.id = sv.lead_id
      join users u on u.id = sv.agent_id
      where sv.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and sv.agent_id = any(${people})
        and sv.visit_date >= ${day.dateKey}::date
        and sv.visit_date <= ${getIstDayBounds(14, now).dateKey}::date
      order by sv.visit_date, sv.visit_time
      limit 40
    `),
    db.execute(sql`
      select l.id, l.lead_code, l.first_name, l.last_name, l.lead_status, l.next_followup_at
      from leads l
      where l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and l.deleted_at is null
        and l.assigned_to = any(${people})
        and l.lead_status not in ${sql.raw(TERMINAL)}
        and l.lead_status <> 'new'
        and l.next_followup_at is not null
        and l.next_followup_at >= ${sqlTimestamptz(day.start)}
        and l.next_followup_at <= ${sqlTimestamptz(weekEnd)}
      order by l.next_followup_at
      limit 40
    `),
    db.execute(sql`
      select a.id, a.type, a.created_at, l.id as lead_id, l.first_name, l.last_name, l.lead_code
      from lead_activities a
      join leads l on l.id = a.lead_id
      where l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and l.deleted_at is null
        and l.assigned_to = any(${people})
      order by a.created_at desc
      limit 8
    `),
    db.execute(sql`
      select id, type, created_at, is_read
      from notifications
      where user_id = ${user.id}::uuid
      order by created_at desc
      limit 8
    `),
    db.execute(sql`
      select e.lead_id, e.due_at, e.escalated_at, l.first_name, l.last_name, l.lead_code
      from lead_assignment_escalations e
      join leads l on l.id = e.lead_id
      where e.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and e.resolved_at is null
        and e.escalated_at is not null
        and (
          e.assignee_user_id = any(${people})
          or e.escalation_manager_id = ${user.id}::uuid
        )
      order by e.escalated_at desc
      limit 8
    `),
    query.scope === "team"
      ? db.execute(sql`
          select
            u.id,
            u.name,
            count(l.id) filter (
              where l.lead_status = 'new' and l.last_contacted_at is null
            )::int as unattended,
            count(l.id) filter (
              where l.next_followup_at is not null
                and l.next_followup_at < ${sqlTimestamptz(day.start)}
                and l.lead_status not in ${sql.raw(TERMINAL)}
                and l.lead_status <> 'new'
            )::int as overdue
          from users u
          left join leads l
            on l.assigned_to = u.id
            and l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
            and l.deleted_at is null
          where u.id = any(${people})
            and u.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
          group by u.id, u.name
          order by overdue desc, unattended desc, u.name
          limit 50
        `)
      : Promise.resolve([]),
    db.execute(sql`
      select
        count(*) filter (
          where sv.visit_date = ${day.dateKey}::date
            and sv.status in ('scheduled', 'reminder_sent')
        )::int as today_scheduled,
        count(*) filter (
          where sv.visit_date >= ${day.dateKey}::date
            and sv.status in ('scheduled', 'reminder_sent')
        )::int as upcoming,
        count(*) filter (
          where sv.visit_date >= ${day.dateKey}::date
            and sv.status in ('scheduled', 'reminder_sent')
            and sv.confirmed_by_client = false
        )::int as pending_confirmation,
        count(*) filter (
          where sv.status = 'completed' and sv.visit_date = ${day.dateKey}::date
        )::int as completed_today,
        count(*) filter (
          where sv.status = 'completed'
            and sv.visit_date >= ${monthStart.toISOString().slice(0, 10)}::date
            and sv.visit_date <= ${monthEnd.toISOString().slice(0, 10)}::date
        )::int as completed_month,
        count(*) filter (
          where sv.status = 'no_show'
            and sv.visit_date >= ${monthStart.toISOString().slice(0, 10)}::date
            and sv.visit_date <= ${monthEnd.toISOString().slice(0, 10)}::date
        )::int as missed,
        count(*) filter (
          where sv.status = 'cancelled'
            and sv.visit_date >= ${monthStart.toISOString().slice(0, 10)}::date
            and sv.visit_date <= ${monthEnd.toISOString().slice(0, 10)}::date
        )::int as cancelled,
        count(*) filter (
          where sv.status = 'rescheduled'
            and sv.visit_date >= ${monthStart.toISOString().slice(0, 10)}::date
            and sv.visit_date <= ${monthEnd.toISOString().slice(0, 10)}::date
        )::int as rescheduled,
        count(*) filter (
          where sv.visit_date >= ${day.dateKey}::date
            and extract(dow from sv.visit_date) in (0, 6)
            and sv.status in ('scheduled', 'reminder_sent')
        )::int as upcoming_weekend,
        count(*) filter (
          where sv.status = 'completed'
            and sv.visit_date >= ${monthStart.toISOString().slice(0, 10)}::date
            and sv.visit_date <= ${monthEnd.toISOString().slice(0, 10)}::date
            and l.next_followup_at is null
        )::int as needs_follow_up
      from site_visits sv
      join leads l on l.id = sv.lead_id
      where sv.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and sv.agent_id = any(${people})
    `),
  ]);

  const counts = sqlRows(countsResult)[0] ?? {};
  const queueRows = dedupeAttentionQueue(
    sqlRows(queueResult).map((row) => ({
      leadId: text(row.id),
      leadCode: text(row.lead_code),
      name: `${text(row.first_name)} ${text(row.last_name)}`.trim(),
      phone: user.role === "manager" ? null : text(row.phone) || null,
      status: text(row.lead_status),
      projectName: text(row.project_name) || null,
      nextFollowupAt: row.next_followup_at
        ? new Date(text(row.next_followup_at)).toISOString()
        : null,
      minBudget: row.min_budget == null ? null : num(row.min_budget),
      maxBudget: row.max_budget == null ? null : num(row.max_budget),
      bhk: text(row.bhk) || null,
      reason: text(row.reason),
      reasonLabel: ATTENTION_REASON_LABELS[text(row.reason) as AttentionReason] ?? text(row.reason),
    })),
  );

  const targetCalls = targetRows.reduce((sum, row) => sum + row.targetCalls, 0);
  const targetVisits = targetRows.reduce((sum, row) => sum + row.targetSiteVisits, 0);
  const targetBookings = targetRows.reduce((sum, row) => sum + row.targetBookings, 0);
  const targetRevenue = targetRows.reduce((sum, row) => sum + Number(row.targetRevenue ?? 0), 0);
  const configured = targetRows.length > 0;

  return {
    scope: query.scope,
    date: day.dateKey,
    month,
    truncated,
    viewerId: user.id,
    kpis: {
      assignedToday: num(sqlRows(assignedTodayResult)[0]?.assigned_today),
      activeLeads: num(counts.active),
      newLeads: num(counts.new_leads),
      unattended: num(counts.unattended),
      overdueFollowUps: num(counts.overdue),
      followUpsToday: num(counts.due_today),
      callsLoggedToday: num(callToday[0]?.logged),
      eligibleAnsweredToday: num(callToday[0]?.answered),
      eligibleTalkSecondsToday: num(callToday[0]?.talkSeconds),
      bookingsThisMonth: num(sqlRows(bookingActual)[0]?.count),
      salesValueThisMonth: num(sqlRows(bookingActual)[0]?.value),
    },
    targets: await loadWorkspaceTargets(db, ids, day.dateKey),
    legacyMonthly: {
      monthlyCalls: progress(configured ? targetCalls : null, num(callActual[0]?.count)),
      monthlySiteVisits: progress(configured ? targetVisits : null, num(visitActual[0]?.count)),
      monthlyBookings: progress(
        configured ? targetBookings : null,
        num(sqlRows(bookingActual)[0]?.count),
      ),
      monthlyRevenue: {
        configured,
        target: configured ? targetRevenue : null,
        actual: null,
        remaining: null,
        percent: null,
        actualSource: "incentives_and_tcf",
      },
      unsupported: [{ id: "daily_call", label: "Daily call target" }],
    },
    queue: {
      ...emptyQueue,
      items: queueRows,
      total: num(sqlRows(totalResult)[0]?.total),
    },
    followUps: sqlRows(followUpsResult).map((row) => ({
      leadId: text(row.id),
      leadCode: text(row.lead_code),
      name: `${text(row.first_name)} ${text(row.last_name)}`.trim(),
      status: text(row.lead_status),
      at: new Date(text(row.next_followup_at)).toISOString(),
    })),
    visitOps: {
      todayScheduled: num(sqlRows(visitOpsResult)[0]?.today_scheduled),
      upcoming: num(sqlRows(visitOpsResult)[0]?.upcoming),
      pendingConfirmation: num(sqlRows(visitOpsResult)[0]?.pending_confirmation),
      completedToday: num(sqlRows(visitOpsResult)[0]?.completed_today),
      completedMonth: num(sqlRows(visitOpsResult)[0]?.completed_month),
      missed: num(sqlRows(visitOpsResult)[0]?.missed),
      cancelled: num(sqlRows(visitOpsResult)[0]?.cancelled),
      rescheduled: num(sqlRows(visitOpsResult)[0]?.rescheduled),
      upcomingWeekend: num(sqlRows(visitOpsResult)[0]?.upcoming_weekend),
      needsFollowUp: num(sqlRows(visitOpsResult)[0]?.needs_follow_up),
    },
    visits: sqlRows(visitsResult).map((row) => ({
      id: text(row.id),
      leadId: text(row.lead_id),
      name: `${text(row.first_name)} ${text(row.last_name)}`.trim(),
      projectName: text(row.project_name) || text(row.property_name) || null,
      visitDate: text(row.visit_date),
      visitTime: text(row.visit_time),
      status: text(row.status),
      confirmed: row.confirmed_by_client === true,
      agentName: text(row.agent_name),
    })),
    activity: sqlRows(activityResult).map((row) => ({
      id: text(row.id),
      type: text(row.type),
      at: new Date(text(row.created_at)).toISOString(),
      leadId: text(row.lead_id),
      leadCode: text(row.lead_code),
      name: `${text(row.first_name)} ${text(row.last_name)}`.trim(),
    })),
    notifications: sqlRows(notificationResult).map((row) => ({
      id: text(row.id),
      type: text(row.type),
      at: new Date(text(row.created_at)).toISOString(),
      read: row.is_read === true,
    })),
    escalations: sqlRows(escalationResult).map((row) => ({
      leadId: text(row.lead_id),
      leadCode: text(row.lead_code),
      name: `${text(row.first_name)} ${text(row.last_name)}`.trim(),
      dueAt: new Date(text(row.due_at)).toISOString(),
      escalatedAt: new Date(text(row.escalated_at)).toISOString(),
    })),
    team:
      query.scope === "team"
        ? sqlRows(teamResult).map((row) => ({
            userId: text(row.id),
            name: text(row.name) || "Executive",
            unattended: num(row.unattended),
            overdueFollowUps: num(row.overdue),
          }))
        : [],
    calling: {
      mode: "personal_sim",
      webEntry: "unverified_without_device_evidence",
      predictiveDialing: false,
    },
  };
}

function emptyPayload(
  user: AuthUser,
  scope: "personal" | "team",
  date: string,
  month: string,
  truncated: boolean,
  queue: { items: never[]; total: number; page: number; pageSize: number },
) {
  return {
    scope,
    date,
    month,
    truncated,
    viewerId: user.id,
    kpis: {
      assignedToday: 0,
      activeLeads: 0,
      newLeads: 0,
      unattended: 0,
      overdueFollowUps: 0,
      followUpsToday: 0,
      callsLoggedToday: 0,
      eligibleAnsweredToday: 0,
      eligibleTalkSecondsToday: 0,
      bookingsThisMonth: 0,
      salesValueThisMonth: 0,
    },
    targets: {
      date,
      mandatoryDailyAssessment: false,
      pendingDaily: null,
      pendingMonthly: null,
      dailyCalls: presentMetric(null, 0),
      dailyTalkSeconds: presentMetric(null, 0),
      dailyFollowUps: presentMetric(null, 0),
      dailyVisits: presentMetric(null, 0),
      monthlyCalls: presentMetric(null, 0),
      monthlyVisits: presentMetric(null, 0),
      monthlyBookings: presentMetric(null, null, true),
      monthlyRevenue: presentMetric(null, 0),
    },
    queue,
    followUps: [],
    visitOps: {
      todayScheduled: 0,
      upcoming: 0,
      pendingConfirmation: 0,
      completedToday: 0,
      completedMonth: 0,
      missed: 0,
      cancelled: 0,
      rescheduled: 0,
      upcomingWeekend: 0,
      needsFollowUp: 0,
    },
    visits: [],
    activity: [],
    notifications: [],
    escalations: [],
    team: [],
    calling: {
      mode: "personal_sim",
      webEntry: "unverified_without_device_evidence",
      predictiveDialing: false,
    },
  };
}
