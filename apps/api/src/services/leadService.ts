import {
  callRecords,
  facebookLeads,
  leadActivities,
  leadImportBatchItems,
  leads,
  projects,
  siteVisits,
  users,
} from "@propninja/db";
import { getIstDayBounds } from "@propninja/types/ist";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { adLeadsOnlyFilter } from "../lib/adLeadFilters.js";
import { freshNewLeadWhere, pendingLeadWhere } from "../lib/ageOutNewLeads.js";
import { applyAdvancedLeadFilters, assignedToFilterIds } from "../lib/applyAdvancedLeadFilters.js";
import {
  buildApplyNewStatusFields,
  shouldApplyNewStatusOnAssign,
} from "../lib/applyNewStatusOnAssign.js";
import { decideAssignmentEpisode } from "../lib/assignmentEpisode.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { toCsv } from "../lib/csv.js";
import { db } from "../lib/db.js";
import { openEmployeeEscalationIfEligible } from "../lib/employeeEscalationGate.js";
import { AppError, notFound } from "../lib/errors.js";
import { coldCutoffDate, daysOverdue, daysSinceContact } from "../lib/followUp.js";
import { inferFollowupType } from "../lib/followupType.js";
import type { LeadAdvancedListQuery } from "../lib/leadAdvancedListQuery.js";
import { isLeadCodeUniqueViolation, withAllocatedLeadCode } from "../lib/leadCode.js";
import {
  LATEST_CAMPAIGN_NAME_SQL,
  LATEST_CRM_RECEIVED_AT_SQL,
  LATEST_ENQUIRY_AT_SQL,
} from "../lib/leadEnquiryTime.js";
import { orderRowsByIds } from "../lib/leadListRows.js";
import { normalizeStoredPhone, phoneLast10Digits, phoneMatchVariants } from "../lib/leadPhone.js";
import { canonicalizeLeadSource, expandLeadSourceFilter } from "../lib/leadSourceAliases.js";
import { logger } from "../lib/logger.js";
import {
  type VisitCandidate,
  assertNextAction,
  decideFollowUpCompletion,
  decideNonCompleteFollowUpUpdate,
  decideQualification,
  isCoveredLeadStatus,
} from "../lib/nextActionRequirement.js";
import {
  promoteNewLeadToContacted,
  resolvedStatusForNewLeadUpdate,
} from "../lib/promoteNewLead.js";
import { planReshuffle } from "../lib/reshuffleLeads.js";
import { resolveBulkImportLeadStatus } from "../lib/resolveBulkImportLeadStatus.js";
import { sqlTimestamptz } from "../lib/sqlTimestamp.js";
import { type CreateLeadBody, createLeadBodySchema } from "../lib/validators/leads.js";
import {
  applyEpisodeChange,
  closeForReason,
  createFollowUpException,
  exceptionIsEffective,
  listFollowUpExceptions,
  lockLead,
  lockUnresolvedException,
  readAuthoritativeClock,
} from "./followUpExceptionService.js";
import { materializeInboundAssignee } from "./inboundLeadAssignment.js";
import { recordLeadAssignment } from "./leadAssignmentService.js";
import { recordReEnquiryActivity } from "./leadReEnquiry.js";
import { recalculateLeadScore } from "./leadScoringService.js";
import { resolveAssignmentEpisode } from "./personalSimCallingService.js";
import { SLA_DEFAULT_INACTIVE_DAYS, lastEngagementAtSql, slaInactiveSql } from "./slaService.js";

type LeadStatus =
  | "new"
  | "contacted"
  | "qualified"
  | "negotiation"
  | "won"
  | "lost"
  | "not_interested"
  | "dropped";

const NA_STATUSES: LeadStatus[] = ["not_interested", "dropped"];

/** Status changes that should clear any scheduled follow-up. */
const FOLLOW_UP_CLEARING_STATUSES: LeadStatus[] = ["won", "lost", "not_interested", "dropped"];
type Temperature = "cold" | "warm" | "hot";

export type ListLeadsParams = {
  status?: LeadStatus;
  search?: string;
  page?: number;
  pageSize?: number;
  assignedTo?: string | string[];
  projectId?: string;
  importBatchId?: string;
  temperature?: Temperature;
  source?: string;
  dateFrom?: string;
  dateTo?: string;
  followUpDueBefore?: string;
  followUpDueAfter?: string;
  orderByFollowUp?: boolean;
  unassigned?: boolean;
  teamLeadsExcludingUser?: string;
  /** Manager scope: assigned to these people, plus leads that have no owner. */
  teamAssigneeIds?: string[];
  duplicatesOnly?: boolean;
  excludeDuplicates?: boolean;
  reEnquiredOnly?: boolean;
  naLeadsOnly?: boolean;
  /** Inactive active-pipeline leads (Lead SLA). */
  slaOnly?: boolean;
  /** Inactivity threshold in days when `slaOnly` is set (default 3). */
  slaInactiveDays?: number;
  activeOnly?: boolean;
  /** Qualified leads with no future follow-up and no upcoming scheduled visit. */
  missingNextAction?: boolean;
  /** Active Leads stage: open pipeline excluding untouched `new` leads. */
  excludeNew?: boolean;
  /**
   * Web New/Pending use the stored status. Without this flag, `new` stays the
   * 24-hour window so the installed mobile app keeps its current New list.
   */
  exactStatus?: boolean;
  deletedOnly?: boolean;
  adLeadsOnly?: boolean;
  /** Return leads whose tags share at least one value with this list. */
  tags?: string[];
} & Partial<LeadAdvancedListQuery>;

/** Another lead in the org shares this indexed phone key (same deleted/active bucket). */
function duplicatePhoneExistsSql(deletedOnly: boolean) {
  const peerDeletedClause = deletedOnly
    ? sql`l2.deleted_at IS NOT NULL`
    : sql`l2.deleted_at IS NULL`;

  return sql`EXISTS (
    SELECT 1 FROM leads l2
    WHERE l2.org_id = ${leads.orgId}
      AND l2.id <> ${leads.id}
      AND l2.phone_key = ${leads.phoneKey}
      AND ${peerDeletedClause}
  )`;
}

export type CreateLeadInput = CreateLeadBody;

export interface UpdateLeadInput {
  leadId: string;
  actingUserId: string;
  payload: Partial<{
    firstName: string;
    lastName: string | null;
    email: string | null;
    phone: string | null;
    secondaryPhone: string | null;
    city: string | null;
    state: string | null;
    leadSource: string;
    leadStatus: LeadStatus;
    temperature: Temperature;
    notes: string | null;
    tags: string[];
    nextFollowupAt: string | null;
    estimatedValue: number | null;
    projectName: string;
    projectId: string | null;
    assignedTo: string | null;
    reason: string;
    closeReason: string;
    closeReasonNote: string;
    subStatus: string | null;
    exceptionReason?: string | null;
    exceptionDurationHours?: number | null;
  }>;
}

export interface AssignLeadInput {
  leadId: string;
  userId: string;
  actingUserId: string;
  /**
   * When false, skip recording assignment history (lead assignment row + assignment
   * timeline entry) but still update `assignedTo`.
   */
  assignWithHistory?: boolean;
  /**
   * When true, and the lead is currently in NA status (not_interested/dropped),
   * move it back to active status ("new").
   */
  applyNewStatus?: boolean;
}

export class LeadDuplicatePhoneError extends Error {
  code = "LEAD_DUPLICATE_PHONE";

  constructor(readonly existingLeadId?: string) {
    super("Lead with this phone already exists");
    this.name = "LeadDuplicatePhoneError";
  }
}

function bulkImportFailureMessage(err: unknown): string {
  if (err instanceof LeadDuplicatePhoneError || err instanceof AppError) {
    return err.message;
  }
  if (isLeadCodeUniqueViolation(err)) {
    return "Could not allocate a unique lead ID. Retry the import.";
  }
  return err instanceof Error ? err.message : "Import failed";
}

/** Prefer the stored label, then the linked project name, so Meta leads that only have projectId still display. */
export function enquiryProjectName(
  storedName: string | null | undefined,
  linkedName: string | null | undefined,
): string | null {
  const stored = storedName?.trim();
  if (stored) return stored;
  const linked = linkedName?.trim();
  return linked || null;
}

async function resolveProjectFields(input: {
  projectId?: string | null;
  projectName?: string;
}) {
  if (input.projectId) {
    const [project] = await db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(
        and(
          eq(projects.id, input.projectId),
          eq(projects.orgId, SINGLE_TENANT_ORG_ID),
          isNull(projects.deletedAt),
        ),
      )
      .limit(1);

    if (!project) {
      throw notFound("Project not found");
    }

    return { projectId: project.id, projectName: project.name };
  }

  if (input.projectId === null) {
    return { projectId: null, projectName: input.projectName ?? null };
  }

  return { projectId: null, projectName: input.projectName ?? null };
}

async function findLeadByPhone(phone: string) {
  const key = phoneLast10Digits(phone);
  if (!key) {
    return null;
  }

  const [row] = await db
    .select()
    .from(leads)
    .where(
      and(
        eq(leads.orgId, SINGLE_TENANT_ORG_ID),
        isNull(leads.deletedAt),
        or(
          eq(leads.phoneKey, key),
          sql`right(regexp_replace(coalesce(${leads.secondaryPhone}, ''), '[^0-9]', '', 'g'), 10) = ${key}`,
        ),
      ),
    )
    .orderBy(asc(leads.createdAt), asc(leads.id))
    .limit(1);

  return row ?? null;
}

/** Lead returned after prior engagement: reopened from won/lost, repeat ad inquiry, or bulk import re-entry. */
function reEnquiredLeadSql() {
  return sql`(
    EXISTS (
      SELECT 1 FROM ${leadActivities} la
      WHERE la.lead_id = ${leads.id}
        AND la.org_id = ${leads.orgId}
        AND (
          (
            la.type = 'status_change'
            AND la.metadata->>'from' IN ('lost', 'won')
            AND la.metadata->>'to' IN ('new', 'contacted', 'qualified', 'negotiation')
          )
          OR la.metadata->>'kind' = 're_enquiry'
        )
    )
    OR (
      SELECT COUNT(*)::int FROM ${leadActivities} la2
      WHERE la2.lead_id = ${leads.id}
        AND la2.org_id = ${leads.orgId}
        AND la2.metadata->>'kind' = 'ad_lead'
    ) >= 2
    OR EXISTS (
      SELECT 1 FROM ${leadActivities} la3
      WHERE la3.lead_id = ${leads.id}
        AND la3.org_id = ${leads.orgId}
        AND la3.metadata->>'kind' = 'ad_lead'
        AND la3.created_at > ${leads.createdAt} + interval '1 day'
    )
  )`;
}

function missingQualifiedNextActionSql(nowIso: string) {
  return sql`${leads.leadStatus} in ('qualified', 'negotiation')
    and (${leads.nextFollowupAt} is null or ${leads.nextFollowupAt} <= ${nowIso}::timestamptz)
    and not exists (
      select 1 from site_visits sv
      where sv.lead_id = ${leads.id}
        and sv.status in ('scheduled', 'reminder_sent')
        and coalesce(
          sv.scheduled_at,
          ((sv.visit_date::text || ' ' || sv.visit_time)::timestamp at time zone 'Asia/Kolkata')
        ) > ${nowIso}::timestamptz
    )
    and not exists (
      select 1 from lead_follow_up_exceptions e
      where e.lead_id = ${leads.id}
        and e.org_id = ${leads.orgId}
        and e.resolved_at is null
        and e.expires_at > ${nowIso}::timestamptz
        and e.assignment_episode_id = ${leads.assignmentEpisodeId}
        and e.assigned_to_at_creation = ${leads.assignedTo}
        and ${leads.assignmentEpisodeId} is not null
    )`;
}

async function countMissingNextActions(
  whereClause: ReturnType<typeof and>,
  nowIso: string,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(leads)
    .where(and(whereClause, missingQualifiedNextActionSql(nowIso)));
  return Number(row?.count ?? 0);
}

async function visitsForLead(leadId: string): Promise<VisitCandidate[]> {
  const rows = await db
    .select({
      id: siteVisits.id,
      leadId: siteVisits.leadId,
      status: siteVisits.status,
      visitDate: siteVisits.visitDate,
      visitTime: siteVisits.visitTime,
      scheduledAt: siteVisits.scheduledAt,
    })
    .from(siteVisits)
    .where(eq(siteVisits.leadId, leadId));

  return rows.map((row) => ({
    id: row.id,
    leadId: row.leadId,
    status: row.status,
    visitDate: row.visitDate,
    visitTime: row.visitTime,
    scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null,
  }));
}

function buildListWhere(params: ListLeadsParams) {
  const whereClauses = [eq(leads.orgId, SINGLE_TENANT_ORG_ID)];

  if (params.deletedOnly) {
    whereClauses.push(isNotNull(leads.deletedAt));
  } else {
    whereClauses.push(isNull(leads.deletedAt));
  }

  if (params.status === "new") {
    whereClauses.push(params.exactStatus ? eq(leads.leadStatus, "new") : freshNewLeadWhere()!);
  } else if (params.status === "contacted") {
    whereClauses.push(
      params.exactStatus
        ? and(eq(leads.leadStatus, "contacted"), isNull(leads.nextFollowupAt))!
        : pendingLeadWhere()!,
    );
  } else if (params.status) {
    whereClauses.push(eq(leads.leadStatus, params.status));
  }

  const assigneeIds = assignedToFilterIds(params.assignedTo);
  if (assigneeIds.length > 0 && !params.assignWithHistory) {
    whereClauses.push(inArray(leads.assignedTo, assigneeIds));
  } else if (params.unassigned) {
    // Pipeline unassigned only — NA pool lives under naLeadsOnly (often also unassigned).
    whereClauses.push(isNull(leads.assignedTo));
    if (!params.naLeadsOnly) {
      whereClauses.push(sql`${leads.leadStatus} not in ('not_interested', 'dropped')`);
    }
  } else if (params.teamLeadsExcludingUser) {
    whereClauses.push(isNotNull(leads.assignedTo));
    whereClauses.push(ne(leads.assignedTo, params.teamLeadsExcludingUser));
  } else if (params.teamAssigneeIds?.length) {
    whereClauses.push(
      or(isNull(leads.assignedTo), inArray(leads.assignedTo, params.teamAssigneeIds))!,
    );
  }

  if (params.naLeadsOnly) {
    whereClauses.push(inArray(leads.leadStatus, NA_STATUSES));
  }

  if (params.slaOnly) {
    whereClauses.push(slaInactiveSql(params.slaInactiveDays ?? SLA_DEFAULT_INACTIVE_DAYS));
  }

  if (params.activeOnly) {
    whereClauses.push(sql`${leads.leadStatus} not in ('lost', 'won', 'not_interested', 'dropped')`);
  }

  if (params.missingNextAction) {
    whereClauses.push(missingQualifiedNextActionSql(new Date().toISOString()));
  }

  if (params.excludeNew) {
    whereClauses.push(ne(leads.leadStatus, "new"));
  }

  if (params.projectId) {
    whereClauses.push(eq(leads.projectId, params.projectId));
  }

  if (params.importBatchId) {
    whereClauses.push(
      sql`EXISTS (
        SELECT 1 FROM ${leadImportBatchItems} libi
        WHERE libi.lead_id = ${leads.id}
          AND libi.batch_id = ${params.importBatchId}
          AND libi.outcome IN ('created', 'updated')
      )`,
    );
  }

  if (params.temperature) {
    whereClauses.push(eq(leads.temperature, params.temperature));
  }

  if (params.tags?.length) {
    whereClauses.push(
      or(...params.tags.map((tag) => sql`${tag} = ANY(COALESCE(${leads.tags}, ARRAY[]::text[]))`))!,
    );
  }

  if (params.adLeadsOnly) {
    whereClauses.push(adLeadsOnlyFilter());
  } else if (params.source) {
    const sourceVariants = expandLeadSourceFilter(params.source);
    const lowerVariants = [...new Set(sourceVariants.map((v) => v.toLowerCase()))];
    whereClauses.push(
      sql`lower(${leads.leadSource}) in (${sql.join(
        lowerVariants.map((v) => sql`${v}`),
        sql`, `,
      )})`,
    );
  }

  if (params.dateFrom) {
    whereClauses.push(sql`${leads.createdAt} >= ${sqlTimestamptz(params.dateFrom)}`);
  }

  if (params.dateTo) {
    whereClauses.push(sql`${leads.createdAt} <= ${sqlTimestamptz(params.dateTo)}`);
  }

  if (params.followUpDueBefore) {
    whereClauses.push(isNotNull(leads.nextFollowupAt));
    whereClauses.push(sql`${leads.nextFollowupAt} <= ${sqlTimestamptz(params.followUpDueBefore)}`);
    // Untouched New leads keep auto/task follow-ups off the Overdue chip.
    whereClauses.push(sql`${leads.leadStatus} <> 'new'`);
  }

  if (params.followUpDueAfter) {
    whereClauses.push(isNotNull(leads.nextFollowupAt));
    whereClauses.push(sql`${leads.nextFollowupAt} > ${sqlTimestamptz(params.followUpDueAfter)}`);
    whereClauses.push(sql`${leads.leadStatus} <> 'new'`);
  }

  if (params.search?.trim()) {
    const trimmed = params.search.trim();
    const term = `%${trimmed}%`;
    const phoneTerms = new Set<string>([term]);
    for (const variant of phoneMatchVariants(trimmed)) {
      phoneTerms.add(`%${variant}%`);
    }

    const phoneClauses = [...phoneTerms].flatMap((phoneTerm) => [
      ilike(leads.phone, phoneTerm),
      ilike(leads.secondaryPhone, phoneTerm),
    ]);
    const last10 = phoneLast10Digits(trimmed);
    const digitClauses = last10
      ? [
          eq(leads.phoneKey, last10),
          sql`RIGHT(regexp_replace(COALESCE(${leads.secondaryPhone}, ''), '[^0-9]', '', 'g'), 10) = ${last10}`,
        ]
      : [];

    whereClauses.push(
      or(
        ilike(leads.firstName, term),
        ilike(leads.lastName, term),
        ilike(leads.email, term),
        ilike(leads.leadCode, term),
        ...phoneClauses,
        ...digitClauses,
      )!,
    );
  }

  const deletedBucket = Boolean(params.deletedOnly);
  if (params.duplicatesOnly) {
    whereClauses.push(isNotNull(leads.phoneKey));
    whereClauses.push(duplicatePhoneExistsSql(deletedBucket));
  } else if (params.excludeDuplicates) {
    whereClauses.push(eq(leads.isPrimaryPhone, true));
  }

  if (params.reEnquiredOnly) {
    whereClauses.push(reEnquiredLeadSql());
  }

  applyAdvancedLeadFilters(params, whereClauses);

  return and(...whereClauses);
}

const EMPTY_STAGE_COUNTS = {
  active: 0,
  new: 0,
  pending: 0,
  scheduled: 0,
  overdue: 0,
  eoi: 0,
  needsFollowUpReview: 0,
};

const EMPTY_SCOPE_COUNTS = {
  all: 0,
  my: 0,
  teams: 0,
  unassigned: 0,
  deleted: 0,
  duplicate: 0,
  "re-enquired": 0,
  naleads: 0,
  sla: 0,
};

function asCount(value: number | null | undefined): number {
  return value ?? 0;
}

/** Shared list filters without assignment / stage / duplicate-bucket flags. */
function stripBucketOverrides(params: ListLeadsParams): ListLeadsParams {
  return {
    ...params,
    assignedTo: undefined,
    unassigned: undefined,
    teamLeadsExcludingUser: undefined,
    duplicatesOnly: undefined,
    excludeDuplicates: undefined,
    reEnquiredOnly: undefined,
    naLeadsOnly: undefined,
    slaOnly: undefined,
    slaInactiveDays: undefined,
    status: undefined,
    activeOnly: undefined,
    excludeNew: undefined,
    followUpDueBefore: undefined,
    followUpDueAfter: undefined,
    deletedOnly: false,
  };
}

function activePipelineLeadSql() {
  return sql`${leads.leadStatus} not in ('lost', 'won', 'not_interested', 'dropped')`;
}

/** Worked open leads — Active Leads chip (excludes untouched New). */
function activeWorkedLeadSql() {
  return sql`${leads.leadStatus} not in ('new', 'lost', 'won', 'not_interested', 'dropped')`;
}

function isoTimestamp(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export const leadService = {
  async getStageCounts(baseParams: ListLeadsParams) {
    const sharedBase: ListLeadsParams = {
      ...baseParams,
      // Badge counts skip phone-dedupe EXISTS — list queries still dedupe.
      excludeDuplicates: false,
      status: undefined,
      activeOnly: undefined,
      excludeNew: undefined,
      followUpDueBefore: undefined,
      followUpDueAfter: undefined,
      deletedOnly: false,
    };

    const whereClause = buildListWhere(sharedBase);
    const now = new Date();
    const nowIso = now.toISOString();

    try {
      const [row] = await db
        .select({
          active: sql<number>`count(*) filter (where ${
            baseParams.unassigned ? activePipelineLeadSql() : activeWorkedLeadSql()
          })::int`,
          new: sql<number>`count(*) filter (where ${leads.leadStatus} = 'new')::int`,
          pending: sql<number>`count(*) filter (
            where ${leads.leadStatus} = 'contacted'
              and ${leads.nextFollowupAt} is null
          )::int`,
          scheduled: sql<number>`count(*) filter (
            where ${activePipelineLeadSql()}
              and ${leads.leadStatus} <> 'new'
              and ${leads.nextFollowupAt} is not null
              and ${leads.nextFollowupAt} > ${nowIso}::timestamptz
          )::int`,
          overdue: sql<number>`count(*) filter (
            where ${activePipelineLeadSql()}
              and ${leads.leadStatus} <> 'new'
              and ${leads.nextFollowupAt} is not null
              and ${leads.nextFollowupAt} <= ${nowIso}::timestamptz
          )::int`,
          eoi: sql<number>`count(*) filter (where ${leads.leadStatus} = 'qualified')::int`,
        })
        .from(leads)
        .where(whereClause);

      return {
        active: asCount(row?.active),
        new: asCount(row?.new),
        pending: asCount(row?.pending),
        scheduled: asCount(row?.scheduled),
        overdue: asCount(row?.overdue),
        eoi: asCount(row?.eoi),
        needsFollowUpReview: await countMissingNextActions(whereClause, nowIso),
      };
    } catch (err) {
      logger.error("Lead stage count query failed", {
        message: err instanceof Error ? err.message : String(err),
      });
      return { ...EMPTY_STAGE_COUNTS };
    }
  },

  async getTabCounts(
    scopeParams: ListLeadsParams,
    stageParams: ListLeadsParams,
    options?: { userId?: string; isAgent?: boolean; isAdmin?: boolean },
  ) {
    const [rawScope, stage] = await Promise.all([
      this.getScopeCounts(scopeParams, options),
      this.getStageCounts(stageParams),
    ]);
    const scope = options?.isAdmin ? rawScope : { ...rawScope, naleads: undefined };
    return { scope, stage };
  },

  async getScopeCounts(
    baseParams: ListLeadsParams,
    options?: { userId?: string; isAgent?: boolean },
  ) {
    const isAgent = options?.isAgent ?? false;
    const userId = options?.userId;
    const agentBookSql = isAgent && userId ? sql`${leads.assignedTo} = ${userId}` : sql`true`;
    const mySql = userId ? sql`${leads.assignedTo} = ${userId}` : sql`false`;
    const teamsSql =
      userId && !isAgent
        ? sql`${leads.assignedTo} is not null and ${leads.assignedTo} <> ${userId}`
        : sql`false`;
    const unassignedSql = isAgent
      ? sql`false`
      : sql`${leads.assignedTo} is null and ${leads.leadStatus} not in ('not_interested', 'dropped')`;
    const naSql = isAgent ? sql`false` : sql`${leads.leadStatus} in ('not_interested', 'dropped')`;
    const slaSql = slaInactiveSql(SLA_DEFAULT_INACTIVE_DAYS);

    const base = stripBucketOverrides(baseParams);
    // Fast path: no correlated phone-dedupe / re-enquiry EXISTS in FILTER clauses.
    const activeWhere = buildListWhere({ ...base, excludeDuplicates: false });
    const deletedWhere = buildListWhere({
      ...base,
      deletedOnly: true,
      excludeDuplicates: false,
      ...(isAgent && userId ? { assignedTo: userId } : {}),
    });

    try {
      const heavyFallback = [{ count: 0 }];
      const withTimeout = async <T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          return await Promise.race([
            promise,
            new Promise<T>((resolve) => {
              timer = setTimeout(() => resolve(fallback), ms);
            }),
          ]);
        } finally {
          if (timer) clearTimeout(timer);
        }
      };

      const [[activeRow], [deletedRow], [duplicateRow], [reEnquiredRow]] = await Promise.all([
        db
          .select({
            all: sql<number>`count(*) filter (where ${agentBookSql})::int`,
            my: sql<number>`count(*) filter (where ${mySql})::int`,
            teams: sql<number>`count(*) filter (where ${teamsSql})::int`,
            unassigned: sql<number>`count(*) filter (where ${unassignedSql})::int`,
            naleads: sql<number>`count(*) filter (where ${naSql})::int`,
            sla: sql<number>`count(*) filter (where ${agentBookSql} and ${slaSql})::int`,
          })
          .from(leads)
          .where(activeWhere),
        db.select({ count: sql<number>`count(*)::int` }).from(leads).where(deletedWhere),
        // Heavy EXISTS queries — short timeout so tab badges stay snappy.
        withTimeout(
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(leads)
            .where(
              buildListWhere({
                ...base,
                duplicatesOnly: true,
                excludeDuplicates: false,
                ...(isAgent && userId ? { assignedTo: userId } : {}),
              }),
            ),
          800,
          heavyFallback,
        ),
        withTimeout(
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(leads)
            .where(
              buildListWhere({
                ...base,
                reEnquiredOnly: true,
                excludeDuplicates: false,
                ...(isAgent && userId ? { assignedTo: userId } : {}),
              }),
            ),
          800,
          heavyFallback,
        ),
      ]);

      return {
        all: asCount(activeRow?.all),
        my: asCount(activeRow?.my),
        teams: asCount(activeRow?.teams),
        unassigned: asCount(activeRow?.unassigned),
        deleted: asCount(deletedRow?.count),
        duplicate: asCount(duplicateRow?.count),
        "re-enquired": asCount(reEnquiredRow?.count),
        naleads: asCount(activeRow?.naleads),
        sla: asCount(activeRow?.sla),
      };
    } catch (err) {
      logger.error("Lead scope count query failed", {
        message: err instanceof Error ? err.message : String(err),
      });
      return { ...EMPTY_SCOPE_COUNTS };
    }
  },

  async listLeads(params: ListLeadsParams) {
    const { page = 1, pageSize = 20 } = params;
    const offset = (page - 1) * pageSize;
    const whereClause = buildListWhere(params);

    // Page by lead id before joining assignee/project. A join match must not
    // turn one lead into many rows or shift OFFSET onto the same id again.
    // Newest Meta submission is max(facebook_leads.created_time), which is the
    // same timestamp the per-row enquiry expression returns. One grouped join
    // avoids running that lookup once per lead before LIMIT.
    const idQuery = db.select({ id: leads.id }).from(leads).where(whereClause);
    const orderedIdQuery = params.slaOnly
      ? idQuery.orderBy(sql`${lastEngagementAtSql()} asc`, asc(leads.id))
      : params.orderByFollowUp
        ? idQuery.orderBy(asc(leads.nextFollowupAt), asc(leads.id))
        : (() => {
            const latestEnquiry = db
              .select({
                leadId: facebookLeads.leadId,
                createdTime: sql<Date | null>`max(${facebookLeads.createdTime})`.as("created_time"),
              })
              .from(facebookLeads)
              .where(isNotNull(facebookLeads.createdTime))
              .groupBy(facebookLeads.leadId)
              .as("latest_enquiry");
            return db
              .select({ id: leads.id })
              .from(leads)
              .leftJoin(latestEnquiry, eq(latestEnquiry.leadId, leads.id))
              .where(whereClause)
              .orderBy(
                sql`coalesce(${latestEnquiry.createdTime}, ${leads.createdAt}) desc`,
                asc(leads.id),
              );
          })();

    const [idRows, [{ count }]] = await Promise.all([
      orderedIdQuery.limit(pageSize).offset(offset),
      db.select({ count: sql<number>`count(*)::int` }).from(leads).where(whereClause),
    ]);

    const orderedIds: string[] = [];
    const seenIds = new Set<string>();
    for (const row of idRows) {
      if (!row.id || seenIds.has(row.id)) continue;
      seenIds.add(row.id);
      orderedIds.push(row.id);
    }

    if (orderedIds.length === 0) {
      return { items: [], page, pageSize, total: Number(count) };
    }

    const rows = await db
      .select({
        id: leads.id,
        leadCode: leads.leadCode,
        assignedTo: leads.assignedTo,
        firstName: leads.firstName,
        lastName: leads.lastName,
        email: leads.email,
        phone: leads.phone,
        secondaryPhone: leads.secondaryPhone,
        city: leads.city,
        state: leads.state,
        leadStatus: leads.leadStatus,
        subStatus: leads.subStatus,
        temperature: leads.temperature,
        leadSource: leads.leadSource,
        projectName: leads.projectName,
        projectId: leads.projectId,
        estimatedValue: leads.estimatedValue,
        notes: leads.notes,
        tags: leads.tags,
        score: leads.score,
        customFields: leads.customFields,
        lastContactedAt: leads.lastContactedAt,
        lastActivityAt: leads.lastActivityAt,
        slaBreachedAt: leads.slaBreachedAt,
        nextFollowupAt: leads.nextFollowupAt,
        followUpCount: leads.followUpCount,
        createdAt: leads.createdAt,
        updatedAt: leads.updatedAt,
        enquiryAt: sql<Date | string | null>`${sql.raw(LATEST_ENQUIRY_AT_SQL)}`,
        crmReceivedAt: sql<Date | string | null>`${sql.raw(LATEST_CRM_RECEIVED_AT_SQL)}`,
        campaignName: sql<string | null>`${sql.raw(LATEST_CAMPAIGN_NAME_SQL)}`,
        linkedProjectName: projects.name,
        assigneeId: users.id,
        assigneeName: users.name,
        assigneeEmail: users.email,
      })
      .from(leads)
      .leftJoin(users, eq(leads.assignedTo, users.id))
      .leftJoin(projects, eq(leads.projectId, projects.id))
      .where(and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), inArray(leads.id, orderedIds)));

    const items = orderRowsByIds(
      orderedIds,
      rows.map((row) => ({
        id: row.id,
        leadCode: row.leadCode,
        assignedTo: row.assignedTo,
        firstName: row.firstName,
        lastName: row.lastName,
        email: row.email,
        phone: row.phone,
        secondaryPhone: row.secondaryPhone,
        city: row.city,
        state: row.state,
        leadStatus: row.leadStatus,
        subStatus: row.subStatus,
        temperature: row.temperature,
        leadSource: row.leadSource,
        projectId: row.projectId,
        estimatedValue: row.estimatedValue,
        notes: row.notes,
        tags: row.tags,
        score: row.score,
        customFields: row.customFields,
        lastContactedAt: row.lastContactedAt,
        lastActivityAt: row.lastActivityAt,
        slaBreachedAt: row.slaBreachedAt,
        nextFollowupAt: row.nextFollowupAt,
        followUpCount: row.followUpCount,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        enquiryAt: isoTimestamp(row.enquiryAt) ?? isoTimestamp(row.createdAt),
        crmReceivedAt: isoTimestamp(row.crmReceivedAt) ?? isoTimestamp(row.createdAt),
        campaignName: row.campaignName?.trim() || null,
        projectName: enquiryProjectName(row.projectName, row.linkedProjectName),
        assignedUser: row.assigneeId
          ? { id: row.assigneeId, name: row.assigneeName ?? "", email: row.assigneeEmail ?? "" }
          : null,
      })),
    );

    return {
      items,
      page,
      pageSize,
      total: Number(count),
    };
  },

  async createLead(
    input: CreateLeadInput,
    options?: { assignedTo?: string; allocate?: boolean; actingUserId?: string },
  ) {
    const {
      firstName,
      lastName,
      email,
      phone,
      secondaryPhone,
      city,
      state,
      leadSource,
      leadStatus,
      temperature,
      notes,
      tags,
      nextFollowupAt,
      estimatedValue,
      projectName,
      projectId,
    } = input;

    const resolvedProject = await resolveProjectFields({ projectId, projectName });
    const storedPhone = normalizeStoredPhone(phone);

    const existing = await findLeadByPhone(storedPhone);
    if (existing) {
      throw new LeadDuplicatePhoneError(existing.id);
    }

    const resolvedStatus = leadStatus ?? "new";
    const now = new Date();
    const qualification = decideQualification({
      resultingStatus: resolvedStatus,
      followUpAt: nextFollowupAt,
      visits: [],
      leadId: "pending",
      exceptionReason: input.exceptionReason,
      exceptionDurationHours: input.exceptionDurationHours,
      now,
    });
    assertNextAction(qualification);
    const isNaStatus = (NA_STATUSES as string[]).includes(resolvedStatus);

    return withAllocatedLeadCode(async (leadCode) => {
      return db.transaction(async (tx) => {
        const duplicate = await findLeadByPhone(storedPhone);
        if (duplicate) throw new LeadDuplicatePhoneError(duplicate.id);

        let assignedTo = options?.assignedTo ?? null;
        if (!assignedTo && options?.allocate) {
          const resolved = await materializeInboundAssignee(tx, {
            ownership: { kind: "new_enquiry" },
            leadSource: canonicalizeLeadSource(leadSource),
            city: city ?? null,
          });
          assignedTo = resolved.assignedTo;
        }
        const episode = decideAssignmentEpisode({
          assignedTo: null,
          assignmentEpisodeId: null,
          nextAssignedTo: assignedTo,
          mode: assignedTo ? "explicit_assign" : "touch",
        });

        const [created] = await tx
          .insert(leads)
          .values({
            orgId: SINGLE_TENANT_ORG_ID,
            leadCode,
            assignedTo: episode.assignedTo,
            assignmentEpisodeId: episode.assignmentEpisodeId,
            firstName,
            lastName: lastName ?? "",
            email: email ?? null,
            phone: storedPhone,
            secondaryPhone: secondaryPhone ?? null,
            city: city ?? null,
            state: state ?? null,
            leadSource: canonicalizeLeadSource(leadSource) ?? null,
            leadStatus: resolvedStatus,
            temperature: temperature ?? null,
            notes: notes ?? null,
            tags: tags ?? null,
            nextFollowupAt: nextFollowupAt ? new Date(nextFollowupAt) : null,
            estimatedValue: estimatedValue != null ? String(estimatedValue) : null,
            projectName: resolvedProject.projectName,
            projectId: resolvedProject.projectId,
            naSinceAt: isNaStatus ? now : null,
          })
          .returning();

        if (
          created &&
          qualification?.ok &&
          qualification.satisfiedBy === "exception" &&
          qualification.exception &&
          options?.actingUserId
        ) {
          const at = await readAuthoritativeClock(tx);
          await createFollowUpException(tx, {
            leadId: created.id,
            createdBy: options.actingUserId,
            reason: qualification.exception.reason,
            durationHours: qualification.exception.durationHours,
            at,
          });
        }
        if (created?.assignedTo && created.assignmentEpisodeId) {
          await openEmployeeEscalationIfEligible(
            tx,
            {
              id: created.id,
              orgId: created.orgId,
              assignedTo: created.assignedTo,
              assignmentEpisodeId: created.assignmentEpisodeId,
            },
            null,
          );
        }
        return created!;
      });
    });
  },

  async bulkCreateLeads(input: {
    rows: Record<string, unknown>[];
    skipDuplicates: boolean;
    /** keep_assignee (default) or reassign duplicates to assignedToAgents. */
    onDuplicate?: "keep_assignee" | "reassign";
    /** Record assignment history when reassigning (default true). */
    assignWithHistory?: boolean;
    /** Move dropped/not_interested duplicates to new (default false). */
    applyNewStatus?: boolean;
    assignedToAgents: string[];
    actingUserId: string;
    batchId?: string;
  }) {
    const created: { row: number; id: string; phone: string }[] = [];
    const updated: { row: number; id: string; phone: string }[] = [];
    const skipped: { row: number; phone: string; reason: string }[] = [];
    const failed: { row: number; phone?: string; message: string }[] = [];
    const batchItems: {
      rowNumber: number;
      outcome: "created" | "updated" | "skipped" | "failed";
      leadId?: string | null;
      phone?: string | null;
      message?: string | null;
    }[] = [];

    const assignmentCounts: Record<string, number> = {};
    const assignWithHistory = input.assignWithHistory ?? true;
    const applyNewStatus = input.applyNewStatus ?? false;

    const trackAssignment = (assigneeId: string | null | undefined) => {
      if (!assigneeId || assigneeId === input.actingUserId) return;
      assignmentCounts[assigneeId] = (assignmentCounts[assigneeId] ?? 0) + 1;
    };

    for (let index = 0; index < input.rows.length; index++) {
      const rowNumber = index + 1;
      const parsed = createLeadBodySchema.safeParse(input.rows[index]);
      const rawPhone = input.rows[index]?.phone;
      const rawPhoneText = typeof rawPhone === "string" ? rawPhone : undefined;

      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        const message = firstIssue?.message ?? "Invalid row";
        failed.push({
          row: rowNumber,
          phone: rawPhoneText,
          message,
        });
        batchItems.push({
          rowNumber,
          outcome: "failed",
          phone: rawPhoneText ?? null,
          message,
        });
        continue;
      }

      const assignedTo = input.assignedToAgents[index % input.assignedToAgents.length]!;

      try {
        const storedPhone = normalizeStoredPhone(parsed.data.phone);
        const existing = await findLeadByPhone(storedPhone);

        if (existing) {
          const previousAssignee = existing.assignedTo;
          const merged = await this.mergeImportRow({
            leadId: existing.id,
            data: parsed.data,
            storedPhone,
            assignedTo,
            onDuplicate: input.onDuplicate ?? "keep_assignee",
            assignWithHistory,
            applyNewStatus,
            actingUserId: input.actingUserId,
            source: "bulk_import",
          });

          if (merged) {
            if (
              (input.onDuplicate ?? "keep_assignee") === "reassign" &&
              assignedTo &&
              assignedTo !== previousAssignee
            ) {
              trackAssignment(assignedTo);
            }
            updated.push({ row: rowNumber, id: merged.id, phone: merged.phone ?? storedPhone });
            batchItems.push({
              rowNumber,
              outcome: "updated",
              leadId: merged.id,
              phone: merged.phone ?? storedPhone,
            });
          } else if (input.skipDuplicates) {
            skipped.push({
              row: rowNumber,
              phone: parsed.data.phone,
              reason: "duplicate_phone",
            });
            batchItems.push({
              rowNumber,
              outcome: "skipped",
              phone: parsed.data.phone,
              message: "duplicate_phone",
            });
          } else {
            const message = "Phone number already exists for this org";
            failed.push({ row: rowNumber, phone: parsed.data.phone, message });
            batchItems.push({
              rowNumber,
              outcome: "failed",
              phone: parsed.data.phone,
              message,
            });
          }
          continue;
        }

        const lead = await this.createLead(parsed.data, { assignedTo });
        trackAssignment(assignedTo);
        created.push({ row: rowNumber, id: lead.id, phone: lead.phone ?? "" });
        batchItems.push({
          rowNumber,
          outcome: "created",
          leadId: lead.id,
          phone: lead.phone ?? storedPhone,
        });
      } catch (err) {
        const message = bulkImportFailureMessage(err);
        failed.push({
          row: rowNumber,
          phone: parsed.data.phone,
          message,
        });
        batchItems.push({
          rowNumber,
          outcome: "failed",
          phone: parsed.data.phone,
          message,
        });
      }
    }

    if (input.batchId && batchItems.length > 0) {
      const { leadImportService } = await import("./leadImportService.js");
      await leadImportService.insertBatchItems(input.batchId, batchItems);
    }

    return {
      createdCount: created.length,
      updatedCount: updated.length,
      skippedCount: skipped.length,
      failedCount: failed.length,
      created,
      updated,
      skipped,
      failed,
      assignmentCounts,
    };
  },

  async mergeImportRow(input: {
    leadId: string;
    data: CreateLeadInput;
    storedPhone: string;
    assignedTo?: string;
    /** Default keep_assignee — only bulk import passes reassign. */
    onDuplicate?: "keep_assignee" | "reassign";
    assignWithHistory?: boolean;
    applyNewStatus?: boolean;
    actingUserId: string;
    source?: string;
  }) {
    const [existing] = await db
      .select()
      .from(leads)
      .where(
        and(
          eq(leads.orgId, SINGLE_TENANT_ORG_ID),
          eq(leads.id, input.leadId),
          isNull(leads.deletedAt),
        ),
      )
      .limit(1);

    if (!existing) {
      return null;
    }

    const assignWithHistory = input.assignWithHistory ?? true;
    const applyNewStatus = input.applyNewStatus ?? false;

    const resolvedProject = await resolveProjectFields({
      projectId: input.data.projectId,
      projectName: input.data.projectName,
    });

    const update: Record<string, unknown> = {
      updatedAt: new Date(),
      firstName: input.data.firstName,
      lastName: input.data.lastName ?? "",
      phone: input.storedPhone,
    };

    if (input.data.email !== undefined) update.email = input.data.email ?? null;
    if (input.data.city !== undefined) update.city = input.data.city ?? null;
    if (input.data.state !== undefined) update.state = input.data.state ?? null;
    if (input.data.leadSource !== undefined) {
      update.leadSource = canonicalizeLeadSource(input.data.leadSource) ?? null;
    }
    if (input.data.temperature !== undefined) update.temperature = input.data.temperature ?? null;
    if (input.data.notes !== undefined) update.notes = input.data.notes ?? null;
    if (input.data.tags !== undefined) update.tags = input.data.tags ?? null;

    const shouldApplyNewStatus =
      applyNewStatus && shouldApplyNewStatusOnAssign(existing.leadStatus);

    const statusUpdate = resolveBulkImportLeadStatus({
      existingStatus: existing.leadStatus,
      csvStatus: input.data.leadStatus,
      applyNewStatus,
    });
    if (statusUpdate.leadStatus !== undefined) {
      update.leadStatus = statusUpdate.leadStatus;
    }
    if (statusUpdate.clearNaFields) {
      update.naSinceAt = null;
      update.nextFollowupAt = null;
    }
    if (statusUpdate.refreshNewWindow) {
      update.createdAt = new Date();
    }

    if (input.data.projectId !== undefined || input.data.projectName !== undefined) {
      update.projectName = resolvedProject.projectName;
      update.projectId = resolvedProject.projectId;
    }

    const shouldReassign =
      input.onDuplicate === "reassign" &&
      Boolean(input.assignedTo) &&
      input.assignedTo !== existing.assignedTo;

    const merged = await db.transaction(async (tx) => {
      const locked = await lockLead(tx, input.leadId);
      if (!locked || locked.deletedAt) return null;
      await lockUnresolvedException(tx, input.leadId);
      const at = await readAuthoritativeClock(tx);
      if (shouldReassign && input.assignedTo) {
        const row = await applyEpisodeChange(tx, locked, {
          nextAssignedTo: input.assignedTo,
          mode: "patch",
          actor: "user",
          userId: input.actingUserId,
          at,
          extra: update,
        });
        if (row && assignWithHistory) {
          await recordLeadAssignment(tx, {
            leadId: input.leadId,
            fromAgentId: existing.assignedTo,
            toAgentId: input.assignedTo,
            assignedBy: input.actingUserId,
            reason: "bulk_import_reassign",
          });
        }
        return row;
      }
      const episode = decideAssignmentEpisode({
        assignedTo: locked.assignedTo,
        assignmentEpisodeId: locked.assignmentEpisodeId,
        nextAssignedTo: locked.assignedTo,
        mode: "touch",
      });
      const [row] = await tx
        .update(leads)
        .set({ ...update, assignmentEpisodeId: episode.assignmentEpisodeId })
        .where(eq(leads.id, input.leadId))
        .returning();
      return row ?? null;
    });

    if (!merged) {
      return null;
    }

    if (shouldReassign && input.assignedTo && assignWithHistory) {
      await db.insert(leadActivities).values({
        orgId: SINGLE_TENANT_ORG_ID,
        leadId: input.leadId,
        userId: input.actingUserId,
        type: "status_change",
        metadata: {
          kind: "assignment",
          assignedTo: input.assignedTo,
          source: input.source ?? "bulk_import",
        },
      });
    }

    if (shouldApplyNewStatus && existing.leadStatus !== "new") {
      await db.insert(leadActivities).values({
        orgId: SINGLE_TENANT_ORG_ID,
        leadId: input.leadId,
        userId: input.actingUserId,
        type: "status_change",
        metadata: { from: existing.leadStatus, to: "new", source: input.source ?? "bulk_import" },
      });
    }

    const reopenedFromTerminal =
      (existing.leadStatus === "lost" || existing.leadStatus === "won") &&
      merged.leadStatus !== existing.leadStatus &&
      merged.leadStatus !== "lost" &&
      merged.leadStatus !== "won";

    await recordReEnquiryActivity({
      leadId: input.leadId,
      actingUserId: input.actingUserId,
      source: input.source ?? "bulk_import",
      ...(reopenedFromTerminal
        ? { fromStatus: existing.leadStatus, toStatus: merged.leadStatus }
        : {}),
    });

    return merged;
  },

  async getLeadById(leadId: string) {
    const [leadRow] = await db
      .select()
      .from(leads)
      .leftJoin(users, eq(leads.assignedTo, users.id))
      .leftJoin(projects, eq(leads.projectId, projects.id))
      .where(
        and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), eq(leads.id, leadId), isNull(leads.deletedAt)),
      )
      .limit(1);

    if (!leadRow) {
      return null;
    }

    const lead = leadRow.leads;

    const [adRow] = await db
      .select({
        campaignName: facebookLeads.campaignName,
        adsetName: facebookLeads.adsetName,
        adName: facebookLeads.adName,
        formName: facebookLeads.formName,
        pageName: facebookLeads.pageName,
      })
      .from(facebookLeads)
      .where(eq(facebookLeads.leadId, leadId))
      .limit(1);

    const activityRows = await db
      .select({
        activity: leadActivities,
        userName: users.name,
      })
      .from(leadActivities)
      .leftJoin(users, eq(leadActivities.userId, users.id))
      .where(and(eq(leadActivities.orgId, SINGLE_TENANT_ORG_ID), eq(leadActivities.leadId, leadId)))
      .orderBy(desc(leadActivities.createdAt))
      .limit(50);

    const [callAgg] = await db
      .select({
        totalCalls: sql<number>`count(*)::int`,
        completedCalls: sql<number>`count(*) filter (where ${callRecords.status} = 'completed')::int`,
        missedCalls: sql<number>`count(*) filter (where ${callRecords.status} = 'missed')::int`,
        firstCallAt: sql<Date | null>`min(${callRecords.startedAt})`,
      })
      .from(callRecords)
      .where(and(eq(callRecords.orgId, SINGLE_TENANT_ORG_ID), eq(callRecords.leadId, leadId)));

    const firstCallAt = callAgg?.firstCallAt ?? null;
    const daysToFirstCall =
      firstCallAt && lead.createdAt
        ? Math.max(
            0,
            Math.floor(
              (new Date(firstCallAt).getTime() - new Date(lead.createdAt).getTime()) / 86_400_000,
            ),
          )
        : undefined;

    return {
      ...lead,
      projectName: enquiryProjectName(lead.projectName, leadRow.projects?.name),
      assignedUser: leadRow.users
        ? { id: leadRow.users.id, name: leadRow.users.name, email: leadRow.users.email }
        : null,
      activities: activityRows.map((row) => ({
        ...row.activity,
        userName: row.userName ?? null,
      })),
      leadSummary: {
        firstSeenAt: lead.createdAt,
        firstCallAt,
        totalCalls: callAgg?.totalCalls ?? 0,
        completedCalls: callAgg?.completedCalls ?? 0,
        missedCalls: callAgg?.missedCalls ?? 0,
        daysToFirstCall,
        currentStage: lead.leadStatus,
      },
      adAttribution: adRow ?? null,
    };
  },

  async updateLead(input: UpdateLeadInput) {
    const { leadId, payload, actingUserId } = input;

    const [existing] = await db
      .select()
      .from(leads)
      .where(
        and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), eq(leads.id, leadId), isNull(leads.deletedAt)),
      )
      .limit(1);

    if (!existing) {
      return null;
    }

    if (payload.phone && payload.phone !== existing.phone) {
      const duplicate = await db
        .select({ id: leads.id })
        .from(leads)
        .where(
          and(
            eq(leads.orgId, SINGLE_TENANT_ORG_ID),
            eq(leads.phone, payload.phone),
            isNull(leads.deletedAt),
            ne(leads.id, leadId),
          ),
        )
        .limit(1);

      if (duplicate.length > 0) {
        throw new LeadDuplicatePhoneError(duplicate[0]?.id);
      }
    }

    const update: Record<string, unknown> = { updatedAt: new Date() };

    if (payload.firstName !== undefined) update.firstName = payload.firstName;
    if (payload.lastName !== undefined) update.lastName = payload.lastName ?? "";
    if (payload.email !== undefined) update.email = payload.email;
    if (payload.phone !== undefined) update.phone = payload.phone;
    if (payload.secondaryPhone !== undefined) update.secondaryPhone = payload.secondaryPhone;
    if (payload.city !== undefined) update.city = payload.city;
    if (payload.state !== undefined) update.state = payload.state;
    if (payload.leadSource !== undefined) {
      update.leadSource = canonicalizeLeadSource(payload.leadSource) ?? null;
    }
    const resolvedStatus = resolvedStatusForNewLeadUpdate(
      existing.leadStatus,
      payload.leadStatus,
      payload.nextFollowupAt,
    );

    if (resolvedStatus !== undefined) update.leadStatus = resolvedStatus;
    if (payload.subStatus !== undefined) {
      update.subStatus = payload.subStatus;
    } else if (resolvedStatus !== undefined && resolvedStatus !== existing.leadStatus) {
      update.subStatus = null;
    }
    if (resolvedStatus !== undefined && resolvedStatus !== existing.leadStatus) {
      if ((NA_STATUSES as string[]).includes(resolvedStatus)) {
        update.naSinceAt = new Date();
      } else if ((NA_STATUSES as string[]).includes(existing.leadStatus)) {
        update.naSinceAt = null;
      }
    }
    if (payload.temperature !== undefined) update.temperature = payload.temperature;
    if (payload.notes !== undefined) update.notes = payload.notes;
    if (payload.tags !== undefined) update.tags = payload.tags;
    if (payload.nextFollowupAt !== undefined) {
      update.nextFollowupAt =
        payload.nextFollowupAt == null ? null : new Date(payload.nextFollowupAt);
    }
    if (payload.estimatedValue !== undefined) {
      update.estimatedValue =
        payload.estimatedValue == null ? null : String(payload.estimatedValue);
    }
    if (payload.projectId !== undefined) {
      const resolvedProject = await resolveProjectFields({
        projectId: payload.projectId,
        projectName: payload.projectName,
      });
      update.projectName = resolvedProject.projectName;
      update.projectId = resolvedProject.projectId;
    } else if (payload.projectName !== undefined) {
      update.projectName = payload.projectName;
      update.projectId = null;
    }
    if (payload.assignedTo !== undefined) {
      update.assignedTo = payload.assignedTo;
    }
    if (payload.closeReason !== undefined) update.closeReason = payload.closeReason;
    if (payload.closeReasonNote !== undefined) update.closeReasonNote = payload.closeReasonNote;

    // Track last activity time on every update
    update.lastActivityAt = new Date();

    const statusClearsFollowUp =
      payload.leadStatus !== undefined &&
      payload.leadStatus !== existing.leadStatus &&
      FOLLOW_UP_CLEARING_STATUSES.includes(payload.leadStatus);
    if (statusClearsFollowUp && existing.nextFollowupAt) {
      update.nextFollowupAt = null;
    }

    const proposedFollowUp =
      payload.nextFollowupAt === undefined
        ? existing.nextFollowupAt
        : payload.nextFollowupAt == null
          ? null
          : new Date(payload.nextFollowupAt);
    const statusChanging = resolvedStatus !== undefined && resolvedStatus !== existing.leadStatus;
    const visits =
      statusChanging && isCoveredLeadStatus(resolvedStatus) ? await visitsForLead(existing.id) : [];

    const assignmentChanged =
      payload.assignedTo !== undefined && payload.assignedTo !== existing.assignedTo;

    const [updated] = await db.transaction(async (tx) => {
      const locked = await lockLead(tx, leadId);
      if (!locked || locked.deletedAt) return [undefined];
      const open = await lockUnresolvedException(tx, leadId);
      const at = await readAuthoritativeClock(tx);
      const effective = open ? exceptionIsEffective(open, locked, at) : false;
      const decision =
        statusChanging && isCoveredLeadStatus(resolvedStatus)
          ? decideQualification({
              resultingStatus: resolvedStatus,
              previousStatus: locked.leadStatus,
              followUpAt: proposedFollowUp,
              visits,
              leadId,
              exceptionReason: payload.exceptionReason,
              exceptionDurationHours: payload.exceptionDurationHours,
              hasEffectiveException: effective,
              now: at,
            })
          : null;
      assertNextAction(decision);

      const nextOwner = payload.assignedTo !== undefined ? payload.assignedTo : locked.assignedTo;
      const episode = decideAssignmentEpisode({
        assignedTo: locked.assignedTo,
        assignmentEpisodeId: locked.assignmentEpisodeId,
        nextAssignedTo: nextOwner,
        mode: assignmentChanged ? "patch" : "touch",
      });
      if (episode.episodeReplaced) {
        await closeForReason(tx, leadId, {
          reason: "reassigned",
          actor: "user",
          userId: actingUserId,
          at,
        });
      } else if (
        statusChanging &&
        isCoveredLeadStatus(locked.leadStatus) &&
        !isCoveredLeadStatus(resolvedStatus)
      ) {
        await closeForReason(tx, leadId, {
          reason: "status_changed",
          actor: "user",
          userId: actingUserId,
          at,
        });
      } else if (proposedFollowUp && proposedFollowUp.getTime() > at.getTime()) {
        await closeForReason(tx, leadId, {
          reason: "follow_up_scheduled",
          actor: "user",
          userId: actingUserId,
          at,
        });
      }

      update.assignedTo = episode.assignedTo;
      update.assignmentEpisodeId = episode.assignmentEpisodeId;
      const [row] = await tx
        .update(leads)
        .set(update)
        .where(
          and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), eq(leads.id, leadId), isNull(leads.deletedAt)),
        )
        .returning();

      if (row && episode.episodeReplaced) {
        await openEmployeeEscalationIfEligible(
          tx,
          {
            id: row.id,
            orgId: row.orgId,
            assignedTo: row.assignedTo,
            assignmentEpisodeId: row.assignmentEpisodeId,
          },
          locked.assignmentEpisodeId,
          nextOwner ? "reassigned" : "unassigned",
        );
      }
      if (row && assignmentChanged && payload.assignedTo) {
        await recordLeadAssignment(tx, {
          leadId,
          fromAgentId: existing.assignedTo,
          toAgentId: payload.assignedTo,
          assignedBy: actingUserId,
          reason: payload.reason,
        });
      }
      if (row && decision?.ok && decision.satisfiedBy === "exception" && decision.exception) {
        await createFollowUpException(tx, {
          leadId,
          createdBy: actingUserId,
          reason: decision.exception.reason,
          durationHours: decision.exception.durationHours,
          at,
        });
      }

      return [row];
    });

    if (updated && payload.leadStatus !== undefined && payload.leadStatus !== existing.leadStatus) {
      await db.insert(leadActivities).values({
        orgId: SINGLE_TENANT_ORG_ID,
        leadId,
        userId: actingUserId,
        type: "status_change",
        metadata: { from: existing.leadStatus, to: payload.leadStatus },
      });

      void import("./metaConversionService.js")
        .then(({ enqueueConversionForLeadStatusChange }) =>
          enqueueConversionForLeadStatusChange(leadId, payload.leadStatus!),
        )
        .catch(() => undefined);
    } else if (
      updated &&
      existing.leadStatus === "new" &&
      payload.leadStatus === undefined &&
      (payload.nextFollowupAt !== undefined || payload.notes !== undefined)
    ) {
      // Touched (follow-up / note) without status change → Pending.
      await promoteNewLeadToContacted(leadId, {
        userId: actingUserId,
        reason: "follow_up_set",
      });
    }

    if (updated) {
      void Promise.resolve(recalculateLeadScore(leadId)).catch(() => undefined);
    }

    return updated ?? null;
  },

  /** Unassign a lead that has been in NA status past the grace window. */
  async releaseLeadToNaPool(leadId: string): Promise<boolean> {
    const [existing] = await db
      .select()
      .from(leads)
      .where(
        and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), eq(leads.id, leadId), isNull(leads.deletedAt)),
      )
      .limit(1);

    if (!existing?.assignedTo) return false;
    if (!(NA_STATUSES as string[]).includes(existing.leadStatus)) return false;

    const fromAgentId = existing.assignedTo;

    const [updated] = await db.transaction(async (tx) => {
      const locked = await lockLead(tx, leadId);
      if (!locked?.assignedTo) return [undefined];
      await lockUnresolvedException(tx, leadId);
      const at = await readAuthoritativeClock(tx);
      const row = await applyEpisodeChange(tx, locked, {
        nextAssignedTo: null,
        mode: "release",
        actor: "system",
        userId: null,
        at,
      });

      if (row) {
        await tx.insert(leadActivities).values({
          orgId: SINGLE_TENANT_ORG_ID,
          leadId,
          userId: fromAgentId,
          type: "assignment_change",
          metadata: { kind: "na_pool_release", fromAgentId },
        });
      }

      return [row];
    });

    return Boolean(updated);
  },

  async assignLead(input: AssignLeadInput) {
    const { leadId, userId, actingUserId } = input;
    const assignWithHistory = input.assignWithHistory ?? true;
    const applyNewStatus = input.applyNewStatus ?? false;

    const [existing] = await db
      .select()
      .from(leads)
      .where(
        and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), eq(leads.id, leadId), isNull(leads.deletedAt)),
      )
      .limit(1);

    if (!existing) {
      return null;
    }

    const [assignee] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(users.id, userId), eq(users.orgId, SINGLE_TENANT_ORG_ID), eq(users.isActive, true)),
      )
      .limit(1);

    if (!assignee) {
      return null;
    }

    const [updated] = await db.transaction(async (tx) => {
      const locked = await lockLead(tx, leadId);
      if (!locked || locked.deletedAt) return [undefined];
      await lockUnresolvedException(tx, leadId);
      const at = await readAuthoritativeClock(tx);
      const applyFields =
        applyNewStatus && shouldApplyNewStatusOnAssign(locked.leadStatus)
          ? buildApplyNewStatusFields()
          : {};

      const row = await applyEpisodeChange(tx, locked, {
        nextAssignedTo: userId,
        mode: "explicit_assign",
        actor: "user",
        userId: actingUserId,
        at,
        extra: applyFields,
      });

      if (row && assignWithHistory) {
        await recordLeadAssignment(tx, {
          leadId,
          fromAgentId: existing.assignedTo,
          toAgentId: userId,
          assignedBy: actingUserId,
        });
      }

      return [row];
    });

    if (!updated) {
      return null;
    }

    if (assignWithHistory) {
      await db.insert(leadActivities).values({
        orgId: SINGLE_TENANT_ORG_ID,
        leadId,
        userId: actingUserId,
        type: "status_change",
        metadata: {
          kind: "assignment",
          assignedTo: userId,
        },
      });
    }

    // Record status change when we moved Pending/NA → New (or refreshed stale New).
    if (
      applyNewStatus &&
      shouldApplyNewStatusOnAssign(existing.leadStatus) &&
      existing.leadStatus !== "new"
    ) {
      await db.insert(leadActivities).values({
        orgId: SINGLE_TENANT_ORG_ID,
        leadId,
        userId: actingUserId,
        type: "status_change",
        metadata: { from: existing.leadStatus, to: "new" },
      });
    }

    return updated;
  },

  async bulkAssignLeads(input: {
    leadIds: string[];
    userIds: string[];
    actingUserId: string;
    assignWithHistory?: boolean;
    applyNewStatus?: boolean;
  }) {
    const assignWithHistory = input.assignWithHistory ?? true;
    const applyNewStatus = input.applyNewStatus ?? false;
    const succeeded: string[] = [];
    const failed: { id: string; message: string }[] = [];
    const assignmentCounts: Record<string, number> = {};

    for (let index = 0; index < input.leadIds.length; index++) {
      const leadId = input.leadIds[index]!;
      const userId = input.userIds[index % input.userIds.length]!;

      try {
        const updated = await this.assignLead({
          leadId,
          userId,
          actingUserId: input.actingUserId,
          assignWithHistory,
          applyNewStatus,
        });

        if (!updated) {
          failed.push({ id: leadId, message: "Lead or assignee not found" });
          continue;
        }

        succeeded.push(leadId);
        if (userId !== input.actingUserId) {
          assignmentCounts[userId] = (assignmentCounts[userId] ?? 0) + 1;
        }
      } catch (err) {
        failed.push({
          id: leadId,
          message: err instanceof Error ? err.message : "Assign failed",
        });
      }
    }

    return { succeeded, failed, assignmentCounts };
  },

  async bulkReshuffleLeads(input: {
    leadIds: string[];
    userIds: string[];
    actingUserId: string;
    assignWithHistory?: boolean;
    applyNewStatus?: boolean;
  }) {
    const assignWithHistory = input.assignWithHistory ?? true;
    const applyNewStatus = input.applyNewStatus ?? false;
    const uniqueIds = [...new Set(input.leadIds)];

    const rows =
      uniqueIds.length === 0
        ? []
        : await db
            .select({ id: leads.id, assignedTo: leads.assignedTo })
            .from(leads)
            .where(
              and(
                eq(leads.orgId, SINGLE_TENANT_ORG_ID),
                inArray(leads.id, uniqueIds),
                isNull(leads.deletedAt),
              ),
            );

    const current = new Map(rows.map((row) => [row.id, row.assignedTo]));
    const known = uniqueIds
      .filter((id) => current.has(id))
      .map((id) => ({ id, assignedTo: current.get(id) ?? null }));
    const plan = planReshuffle(known, input.userIds);

    const succeeded: string[] = [];
    const failed: { id: string; message: string }[] = uniqueIds
      .filter((id) => !current.has(id))
      .map((id) => ({ id, message: "Lead not found" }));
    failed.push(...plan.skipped);
    const assignmentCounts: Record<string, number> = {};

    for (const assignment of plan.assignments) {
      try {
        const updated = await this.assignLead({
          leadId: assignment.leadId,
          userId: assignment.userId,
          actingUserId: input.actingUserId,
          assignWithHistory,
          applyNewStatus,
        });

        if (!updated) {
          failed.push({ id: assignment.leadId, message: "Lead or assignee not found" });
          continue;
        }

        succeeded.push(assignment.leadId);
        if (assignment.userId !== input.actingUserId) {
          assignmentCounts[assignment.userId] = (assignmentCounts[assignment.userId] ?? 0) + 1;
        }
      } catch (err) {
        failed.push({
          id: assignment.leadId,
          message: err instanceof Error ? err.message : "Reshuffle failed",
        });
      }
    }

    return { succeeded, failed, assignmentCounts };
  },

  async addNote(input: { leadId: string; userId: string; text: string }) {
    const { leadId, userId, text } = input;

    const [lead] = await db
      .select({ id: leads.id })
      .from(leads)
      .where(
        and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), eq(leads.id, leadId), isNull(leads.deletedAt)),
      )
      .limit(1);

    if (!lead) {
      return null;
    }

    const [activity] = await db
      .insert(leadActivities)
      .values({
        orgId: SINGLE_TENANT_ORG_ID,
        leadId,
        userId,
        type: "note",
        metadata: { text },
      })
      .returning();

    if (activity) {
      await db
        .update(leads)
        .set({ lastActivityAt: new Date(), updatedAt: new Date() })
        .where(and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), eq(leads.id, leadId)));
      void recalculateLeadScore(leadId).catch(() => undefined);
    }

    return activity ?? null;
  },

  async softDeleteLead(leadId: string, actingUserId?: string) {
    const deleted = await db.transaction(async (tx) => {
      const locked = await lockLead(tx, leadId);
      if (!locked || locked.deletedAt) return null;
      await lockUnresolvedException(tx, leadId);
      const at = await readAuthoritativeClock(tx);
      await closeForReason(tx, leadId, {
        reason: "lead_archived",
        actor: actingUserId ? "user" : "system",
        userId: actingUserId ?? null,
        at,
      });
      if (locked.assignmentEpisodeId) {
        await resolveAssignmentEpisode(tx, leadId, locked.assignmentEpisodeId, "archived");
      }
      const [row] = await tx
        .update(leads)
        .set({ deletedAt: at, updatedAt: at })
        .where(eq(leads.id, leadId))
        .returning();
      return row ?? null;
    });
    return deleted;
  },

  async getUpcomingFollowups(days: number, assignedTo?: string) {
    const { start: todayStart } = getIstDayBounds(0);
    const horizonEnd = getIstDayBounds(days).end;

    const filters = [
      eq(leads.orgId, SINGLE_TENANT_ORG_ID),
      isNull(leads.deletedAt),
      isNotNull(leads.nextFollowupAt),
      gte(leads.nextFollowupAt, todayStart),
      lte(leads.nextFollowupAt, horizonEnd),
    ];

    if (assignedTo) {
      filters.push(eq(leads.assignedTo, assignedTo));
    }

    const rows = await db
      .select({
        id: leads.id,
        firstName: leads.firstName,
        lastName: leads.lastName,
        leadStatus: leads.leadStatus,
        nextFollowupAt: leads.nextFollowupAt,
        tags: leads.tags,
        customFields: leads.customFields,
      })
      .from(leads)
      .where(and(...filters))
      .orderBy(asc(leads.nextFollowupAt));

    return rows.map((row) => ({
      id: row.id,
      leadName: `${row.firstName} ${row.lastName}`.trim(),
      nextFollowupAt: row.nextFollowupAt!.toISOString(),
      type: inferFollowupType({ tags: row.tags, customFields: row.customFields }),
      status: row.leadStatus,
    }));
  },

  async getRecentActivities(limit = 10, options?: { assignedTo?: string }) {
    const filters = [eq(leadActivities.orgId, SINGLE_TENANT_ORG_ID)];
    if (options?.assignedTo) {
      filters.push(eq(leads.assignedTo, options.assignedTo));
    }

    const rows = await db
      .select({
        activity: leadActivities,
        userName: users.name,
        leadFirstName: leads.firstName,
        leadLastName: leads.lastName,
        leadId: leads.id,
      })
      .from(leadActivities)
      .innerJoin(leads, eq(leadActivities.leadId, leads.id))
      .leftJoin(users, eq(leadActivities.userId, users.id))
      .where(and(...filters))
      .orderBy(desc(leadActivities.createdAt))
      .limit(limit);

    return rows.map((row) => ({
      id: row.activity.id,
      type: row.activity.type,
      metadata: row.activity.metadata,
      createdAt: row.activity.createdAt,
      userName: row.userName ?? null,
      leadId: row.leadId,
      leadName: `${row.leadFirstName} ${row.leadLastName}`.trim(),
    }));
  },

  async listOverdueLeads(assignedTo?: string) {
    const now = new Date();
    const filters = [
      eq(leads.orgId, SINGLE_TENANT_ORG_ID),
      isNull(leads.deletedAt),
      isNotNull(leads.nextFollowupAt),
      lt(leads.nextFollowupAt, now),
    ];
    if (assignedTo) {
      filters.push(eq(leads.assignedTo, assignedTo));
    }

    const rows = await db
      .select({
        id: leads.id,
        firstName: leads.firstName,
        lastName: leads.lastName,
        phone: leads.phone,
        email: leads.email,
        leadStatus: leads.leadStatus,
        temperature: leads.temperature,
        assignedTo: leads.assignedTo,
        nextFollowupAt: leads.nextFollowupAt,
        lastContactedAt: leads.lastContactedAt,
        createdAt: leads.createdAt,
        followUpCount: leads.followUpCount,
        userName: users.name,
        userId: users.id,
        userEmail: users.email,
      })
      .from(leads)
      .leftJoin(users, eq(leads.assignedTo, users.id))
      .where(and(...filters))
      .orderBy(asc(leads.nextFollowupAt))
      .limit(100);

    return rows.map((row) => ({
      id: row.id,
      firstName: row.firstName,
      lastName: row.lastName,
      phone: row.phone,
      email: row.email,
      leadStatus: row.leadStatus,
      temperature: row.temperature,
      assignedTo: row.assignedTo,
      nextFollowupAt: row.nextFollowupAt,
      lastContactedAt: row.lastContactedAt,
      createdAt: row.createdAt,
      assignedUser: row.userId
        ? { id: row.userId, name: row.userName ?? "", email: row.userEmail ?? "" }
        : null,
      daysOverdue: daysOverdue(row.nextFollowupAt!.toISOString(), now),
      daysSinceContact: daysSinceContact(row.lastContactedAt, row.createdAt, now),
      followUpCount: row.followUpCount ?? 0,
    }));
  },

  async listColdLeads(assignedTo?: string) {
    const cutoff = coldCutoffDate();
    const filters = [
      eq(leads.orgId, SINGLE_TENANT_ORG_ID),
      isNull(leads.deletedAt),
      sql`${leads.leadStatus} not in ('won', 'lost')`,
      lte(sql`COALESCE(${leads.lastContactedAt}, ${leads.createdAt})`, cutoff.toISOString()),
    ];
    if (assignedTo) {
      filters.push(eq(leads.assignedTo, assignedTo));
    }

    const now = new Date();
    const rows = await db
      .select({
        id: leads.id,
        firstName: leads.firstName,
        lastName: leads.lastName,
        phone: leads.phone,
        email: leads.email,
        leadStatus: leads.leadStatus,
        temperature: leads.temperature,
        assignedTo: leads.assignedTo,
        nextFollowupAt: leads.nextFollowupAt,
        lastContactedAt: leads.lastContactedAt,
        createdAt: leads.createdAt,
        followUpCount: leads.followUpCount,
        userName: users.name,
        userId: users.id,
        userEmail: users.email,
      })
      .from(leads)
      .leftJoin(users, eq(leads.assignedTo, users.id))
      .where(and(...filters))
      .orderBy(asc(sql`COALESCE(${leads.lastContactedAt}, ${leads.createdAt})`))
      .limit(100);

    return rows.map((row) => ({
      id: row.id,
      firstName: row.firstName,
      lastName: row.lastName,
      phone: row.phone,
      email: row.email,
      leadStatus: row.leadStatus,
      temperature: row.temperature,
      assignedTo: row.assignedTo,
      nextFollowupAt: row.nextFollowupAt,
      lastContactedAt: row.lastContactedAt,
      createdAt: row.createdAt,
      assignedUser: row.userId
        ? { id: row.userId, name: row.userName ?? "", email: row.userEmail ?? "" }
        : null,
      daysSinceContact: daysSinceContact(row.lastContactedAt, row.createdAt, now),
      daysOverdue: row.nextFollowupAt ? daysOverdue(row.nextFollowupAt.toISOString(), now) : 0,
      followUpCount: row.followUpCount ?? 0,
    }));
  },

  async markColdLeads(now = new Date()) {
    const cutoff = coldCutoffDate(now);

    const coldFilter = and(
      eq(leads.orgId, SINGLE_TENANT_ORG_ID),
      isNull(leads.deletedAt),
      sql`${leads.leadStatus} not in ('won', 'lost')`,
      lte(sql`COALESCE(${leads.lastContactedAt}, ${leads.createdAt})`, cutoff.toISOString()),
    );

    const [totalRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(leads)
      .where(coldFilter);

    const markedRows = await db
      .update(leads)
      .set({ coldSince: now, updatedAt: now })
      .where(and(coldFilter, isNull(leads.coldSince)))
      .returning({ id: leads.id });

    return { marked: markedRows.length, totalCold: totalRow?.count ?? 0 };
  },

  async updateFollowUp(input: {
    leadId: string;
    actingUserId: string;
    nextFollowupAt: string;
    markComplete?: boolean;
    exceptionReason?: string | null;
    exceptionDurationHours?: number | null;
  }) {
    const [existing] = await db
      .select()
      .from(leads)
      .where(
        and(
          eq(leads.orgId, SINGLE_TENANT_ORG_ID),
          eq(leads.id, input.leadId),
          isNull(leads.deletedAt),
        ),
      )
      .limit(1);

    if (!existing) {
      return null;
    }

    const requestedFollowUpAt = new Date(input.nextFollowupAt);
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const locked = await lockLead(tx, input.leadId);
      if (!locked) return null;
      const open = await lockUnresolvedException(tx, input.leadId);
      const at = await readAuthoritativeClock(tx);
      const effective = open ? exceptionIsEffective(open, locked, at) : false;

      const [latest] = await tx
        .select({ metadata: leadActivities.metadata })
        .from(leadActivities)
        .where(and(eq(leadActivities.leadId, input.leadId), eq(leadActivities.type, "follow_up")))
        .orderBy(desc(leadActivities.createdAt))
        .limit(1);
      const latestFollowUpAt =
        latest?.metadata &&
        typeof latest.metadata === "object" &&
        "nextFollowupAt" in latest.metadata &&
        typeof latest.metadata.nextFollowupAt === "string"
          ? latest.metadata.nextFollowupAt
          : null;

      const visits = input.markComplete ? await visitsForLead(input.leadId) : [];
      const decision = input.markComplete
        ? decideFollowUpCompletion({
            leadStatus: locked.leadStatus,
            requestedFollowUpAt,
            visits,
            leadId: input.leadId,
            exceptionReason: input.exceptionReason,
            exceptionDurationHours: input.exceptionDurationHours,
            hasEffectiveException: effective,
            latestCompletedFollowUpAt: latestFollowUpAt,
            now: at,
          })
        : decideNonCompleteFollowUpUpdate({
            requestedFollowUpAt,
            exceptionReason: input.exceptionReason,
            exceptionDurationHours: input.exceptionDurationHours,
            now: at,
          });
      assertNextAction(decision);

      const episode = decideAssignmentEpisode({
        assignedTo: locked.assignedTo,
        assignmentEpisodeId: locked.assignmentEpisodeId,
        nextAssignedTo: locked.assignedTo,
        mode: "touch",
      });
      const persistFollowUp =
        !decision || decision.ok === false || decision.persistRequestedFollowUp;
      const update: Record<string, unknown> = {
        updatedAt: at,
        assignmentEpisodeId: episode.assignmentEpisodeId,
      };
      if (persistFollowUp) update.nextFollowupAt = requestedFollowUpAt;
      if (input.markComplete) update.followUpCount = (locked.followUpCount ?? 0) + 1;
      if (
        decision?.ok &&
        (decision.satisfiedBy === "follow_up" || decision.satisfiedBy === "site_visit")
      ) {
        await closeForReason(tx, input.leadId, {
          reason:
            decision.satisfiedBy === "site_visit" ? "site_visit_scheduled" : "follow_up_scheduled",
          actor: "user",
          userId: input.actingUserId,
          at,
        });
      }

      const [row] = await tx
        .update(leads)
        .set(update)
        .where(eq(leads.id, input.leadId))
        .returning();

      if (row && decision?.ok && decision.satisfiedBy === "exception" && decision.exception) {
        await createFollowUpException(tx, {
          leadId: input.leadId,
          createdBy: input.actingUserId,
          reason: decision.exception.reason,
          durationHours: decision.exception.durationHours,
          at,
        });
      }
      // A saved future follow-up closes an existing exception. An exception opened
      // by this request is not closed, because that request did not save a follow-up.
      if (
        row &&
        !input.markComplete &&
        !(decision?.ok && decision.satisfiedBy === "exception") &&
        requestedFollowUpAt.getTime() > at.getTime()
      ) {
        await closeForReason(tx, input.leadId, {
          reason: "follow_up_scheduled",
          actor: "user",
          userId: input.actingUserId,
          at,
        });
      }

      if (row && input.markComplete && decision?.ok) {
        await tx.insert(leadActivities).values({
          orgId: SINGLE_TENANT_ORG_ID,
          leadId: input.leadId,
          userId: input.actingUserId,
          type: "follow_up",
          metadata: {
            nextFollowupAt: requestedFollowUpAt.toISOString(),
            completedAt: now.toISOString(),
            satisfiedBy: decision.satisfiedBy,
            ...(decision.visitId ? { siteVisitId: decision.visitId } : {}),
          },
        });
      }

      return row ?? null;
    });

    return updated ?? null;
  },

  async getFollowUpExceptions(leadId: string, page = 1, pageSize = 25) {
    const [lead] = await db
      .select()
      .from(leads)
      .where(
        and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), eq(leads.id, leadId), isNull(leads.deletedAt)),
      )
      .limit(1);
    if (!lead) return null;
    const clock = await db.execute(sql`select clock_timestamp() as ts`);
    const rows = "rows" in clock ? clock.rows : clock;
    const raw = (rows as Array<{ ts: Date | string }>)[0]?.ts;
    const at = raw instanceof Date ? raw : new Date(String(raw));
    const listed = await listFollowUpExceptions(db, leadId, page, pageSize);
    const { leadFollowUpExceptions } = await import("@propninja/db");
    const [open] = await db
      .select()
      .from(leadFollowUpExceptions)
      .where(
        and(eq(leadFollowUpExceptions.leadId, leadId), isNull(leadFollowUpExceptions.resolvedAt)),
      )
      .limit(1);
    const current = open && exceptionIsEffective(open, lead, at) ? open : null;
    return { ...listed, current, evaluationAt: at.toISOString() };
  },

  async getAgentDigestCounts(agentId: string, now = new Date()) {
    const { start, end } = getIstDayBounds(0, now);
    const cutoff = coldCutoffDate(now);

    const agentFilter = eq(leads.assignedTo, agentId);
    const base = and(eq(leads.orgId, SINGLE_TENANT_ORG_ID), isNull(leads.deletedAt), agentFilter);

    const [[followUpsDueToday], [overdueFollowUps], [coldLeads]] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(leads)
        .where(
          and(
            base,
            isNotNull(leads.nextFollowupAt),
            gte(leads.nextFollowupAt, start),
            lte(leads.nextFollowupAt, end),
          ),
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(leads)
        .where(and(base, isNotNull(leads.nextFollowupAt), lt(leads.nextFollowupAt, now))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(leads)
        .where(
          and(
            base,
            sql`${leads.leadStatus} not in ('won', 'lost')`,
            lte(sql`COALESCE(${leads.lastContactedAt}, ${leads.createdAt})`, cutoff.toISOString()),
          ),
        ),
    ]);

    return {
      followUpsDueToday: followUpsDueToday?.count ?? 0,
      overdueFollowUps: overdueFollowUps?.count ?? 0,
      coldLeads: coldLeads?.count ?? 0,
    };
  },

  async exportCsv(params: ListLeadsParams & { maxRows?: number }) {
    const whereClause = buildListWhere({
      ...params,
      excludeDuplicates: params.excludeDuplicates ?? true,
    });
    const limit = params.maxRows ?? 10_000;
    const rows = await db
      .select({
        id: leads.id,
        firstName: leads.firstName,
        lastName: leads.lastName,
        phone: leads.phone,
        email: leads.email,
        leadStatus: leads.leadStatus,
        temperature: leads.temperature,
        leadSource: leads.leadSource,
        city: leads.city,
        assignedTo: leads.assignedTo,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .where(whereClause)
      .orderBy(
        params.slaOnly
          ? sql`${lastEngagementAtSql()} asc`
          : params.orderByFollowUp
            ? asc(leads.nextFollowupAt)
            : sql`${sql.raw(LATEST_ENQUIRY_AT_SQL)} desc`,
        asc(leads.id),
      )
      .limit(limit);

    const csv = toCsv(
      [
        "ID",
        "First Name",
        "Last Name",
        "Phone",
        "Email",
        "Status",
        "Temperature",
        "Source",
        "City",
        "Assigned To",
        "Created At",
      ],
      rows.map((row) => [
        row.id,
        row.firstName,
        row.lastName ?? "",
        row.phone,
        row.email ?? "",
        row.leadStatus,
        row.temperature ?? "",
        row.leadSource ?? "",
        row.city ?? "",
        row.assignedTo ?? "",
        row.createdAt.toISOString(),
      ]),
    );

    return { csv, rowCount: rows.length };
  },

  async lookupByPhone(phone: string) {
    return findLeadByPhone(phone);
  },
};
