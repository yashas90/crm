import {
  agentCallingData,
  agentDailyLimits,
  auditLogs,
  contactCallLogs,
  contactPool,
  dncPhones,
  leadActivities,
  leads,
  users,
} from "@propninja/db";
import { getIstDateKey, getIstDayBounds } from "@propninja/types/ist";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { decideAssignmentEpisode } from "../lib/assignmentEpisode.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import {
  type CallOutcome,
  type PipelineStage,
  decideCallOutcome,
  pipelineStageToLeadStatus,
} from "../lib/contactPool/outcomeRules.js";
import { phoneHash, sanitizeText, splitPersonName } from "../lib/contactPool/sanitize.js";
import { sqlRows, toCsv } from "../lib/contactPool/sql.js";
import type { Database } from "../lib/db.js";
import { getDb } from "../lib/db.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { formatLeadCode, isLeadCodeUniqueViolation } from "../lib/leadCode.js";
import { normalizeStoredPhone, phoneLast10Digits } from "../lib/leadPhone.js";
import {
  ACTIVE_QUALIFIED_STATUS,
  NextActionRequiredError,
  assertNextAction,
  decideQualification,
} from "../lib/nextActionRequirement.js";
import { sqlTimestamptz } from "../lib/sqlTimestamp.js";
import { countEligibleCallingData, getDailyStatus } from "./contactPoolService.js";
import { dataCentreCallOriginReady } from "./dataCentreCallingService.js";
import { openAssignmentEscalation } from "./personalSimCallingService.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function listCallingData(input: {
  agentId: string;
  search?: string;
  asAdmin?: boolean;
}) {
  const db = getDb();
  const clauses = [
    sql`ac.org_id = ${SINGLE_TENANT_ORG_ID}::uuid`,
    sql`ac.deleted_at IS NULL`,
    sql`ac.agent_id = ${input.agentId}::uuid`,
  ];
  if (input.search) {
    const term = `%${input.search}%`;
    clauses.push(sql`(ac.name ILIKE ${term} OR ac.phone ILIKE ${term} OR ac.city ILIKE ${term})`);
  }
  const { start, end } = getIstDayBounds(0);
  const rows = sqlRows(
    await db.execute(sql`
      SELECT ac.record_id, ac.contact_pool_id, ac.agent_id, ac.name, ac.phone, ac.city,
             ac.budget, ac.property_type, ac.bedrooms, ac.status, ac.call_attempts,
             ac.last_called_at, ac.callback_scheduled_at, ac.call_notes, ac.assigned_at
      FROM agent_calling_data ac
      WHERE ${sql.join(clauses, sql` AND `)}
      ORDER BY
        CASE
          WHEN ac.status = 'callback' AND ac.callback_scheduled_at < ${sqlTimestamptz(start)} THEN 0
          WHEN ac.status = 'callback' AND ac.callback_scheduled_at <= ${sqlTimestamptz(end)} THEN 1
          WHEN ac.status = 'callback' THEN 2
          WHEN ac.status = 'pending' THEN 3
          WHEN ac.status = 'retry' THEN 4
          ELSE 5
        END,
        ac.callback_scheduled_at ASC NULLS LAST,
        ac.assigned_at ASC
    `),
  );
  return rows.map(mapCallingRow);
}

export async function callingStats(agentId: string) {
  const db = getDb();
  const dateKey = getIstDateKey();
  const { start } = getIstDayBounds(0);
  const [row] = sqlRows(
    await db.execute(sql`
      SELECT
        COALESCE((
          SELECT contacts_requested_today FROM agent_daily_limits
          WHERE agent_id = ${agentId}::uuid AND date = ${dateKey}::date
        ), 0)::int AS assigned_today,
        COALESCE((
          SELECT count(*) FROM contact_call_logs
          WHERE agent_id = ${agentId}::uuid AND called_at >= ${sqlTimestamptz(start)}
        ), 0)::int AS called_today,
        COALESCE((
          SELECT count(*) FROM agent_calling_data
          WHERE agent_id = ${agentId}::uuid AND deleted_at IS NULL AND status = 'pending'
        ), 0)::int AS pending,
        COALESCE((
          SELECT count(*) FROM agent_calling_data
          WHERE agent_id = ${agentId}::uuid AND deleted_at IS NULL AND status = 'retry'
        ), 0)::int AS retry,
        COALESCE((
          SELECT count(*) FROM agent_calling_data
          WHERE agent_id = ${agentId}::uuid AND deleted_at IS NULL AND status = 'callback'
        ), 0)::int AS callbacks,
        COALESCE((
          SELECT count(*) FROM agent_calling_data
          WHERE agent_id = ${agentId}::uuid AND deleted_at >= ${sqlTimestamptz(start)}
        ), 0)::int AS deleted_today,
        COALESCE((
          SELECT count(*) FROM agent_calling_data
          WHERE agent_id = ${agentId}::uuid
            AND deleted_reason = 'converted_to_lead'
            AND deleted_at >= ${sqlTimestamptz(start)}
        ), 0)::int AS converted_today,
        COALESCE((
          SELECT count(*) FROM agent_calling_data
          WHERE agent_id = ${agentId}::uuid AND deleted_at IS NULL
        ), 0)::int AS remaining,
        COALESCE((
          SELECT count(*) FROM contact_call_logs
          WHERE agent_id = ${agentId}::uuid AND called_at >= ${sqlTimestamptz(start)}
            AND outcome IN ('interested', 'not_interested', 'callback')
        ), 0)::int AS connected,
        COALESCE((
          SELECT count(*) FROM contact_call_logs
          WHERE agent_id = ${agentId}::uuid AND called_at >= ${sqlTimestamptz(start)}
            AND outcome IN ('no_answer', 'busy', 'invalid')
        ), 0)::int AS not_connected,
        COALESCE((
          SELECT count(*) FROM contact_call_logs
          WHERE agent_id = ${agentId}::uuid AND called_at >= ${sqlTimestamptz(start)}
            AND outcome = 'interested'
        ), 0)::int AS interested,
        COALESCE((
          SELECT count(*) FROM leads
          WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
            AND deleted_at IS NULL
            AND source_agent_id = ${agentId}::uuid
            AND source_contact_pool_id IS NOT NULL
            AND qualified_at >= ${sqlTimestamptz(start)}
        ), 0)::int AS converted_leads
    `),
  );
  const [daily, available] = await Promise.all([
    getDailyStatus(agentId),
    countEligibleCallingData(),
  ]);
  return {
    assignedToday: Number(row?.assigned_today ?? 0),
    calledToday: Number(row?.called_today ?? 0),
    pending: Number(row?.pending ?? 0),
    retry: Number(row?.retry ?? 0),
    callbacks: Number(row?.callbacks ?? 0),
    deletedToday: Number(row?.deleted_today ?? 0),
    convertedToday: Number(row?.converted_today ?? 0),
    remaining: Number(row?.remaining ?? 0),
    badge: Number(row?.pending ?? 0) + Number(row?.callbacks ?? 0),
    available,
    dailyLimit: daily.maxDailyLimit,
    allocatedToday: daily.contactsRequestedToday,
    remainingQuota: daily.remaining,
    attempted: Number(row?.called_today ?? 0),
    connected: Number(row?.connected ?? 0),
    notConnected: Number(row?.not_connected ?? 0),
    interested: Number(row?.interested ?? 0),
    convertedLeads: Number(row?.converted_leads ?? 0),
  };
}

export async function logOutcome(input: {
  agentId: string;
  recordId: string;
  outcome: CallOutcome;
  notes?: string | null;
  callbackTime?: string | null;
  followUpAt?: string | null;
  durationSeconds?: number;
  projectId?: string | null;
}) {
  const db = getDb();
  const notes = sanitizeText(input.notes, 2000) || null;
  const callbackAt = input.callbackTime ? new Date(input.callbackTime) : null;
  const followUpAt = input.followUpAt ? new Date(input.followUpAt) : null;
  if (input.outcome === "callback" && (!callbackAt || Number.isNaN(callbackAt.getTime()))) {
    throw badRequest("Callback time is required");
  }
  if (followUpAt && Number.isNaN(followUpAt.getTime())) {
    throw badRequest("Follow-up time is not valid");
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await db.transaction(async (tx) =>
        applyOutcome(tx, input, notes, callbackAt, followUpAt, attempt),
      );
    } catch (error) {
      lastError = error;
      if (!isLeadCodeUniqueViolation(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : badRequest("Could not save the outcome");
}

async function applyOutcome(
  tx: Tx,
  input: {
    agentId: string;
    recordId: string;
    outcome: CallOutcome;
    durationSeconds?: number;
    projectId?: string | null;
  },
  notes: string | null,
  callbackAt: Date | null,
  followUpAt: Date | null,
  codeOffset: number,
) {
  const locked = sqlRows(
    await tx.execute(sql`
      SELECT *
      FROM agent_calling_data
      WHERE record_id = ${input.recordId}::uuid
      FOR UPDATE
    `),
  );
  const row = locked[0];
  if (!row) throw notFound("Calling contact not found");
  if (!(await actorMaySaveCallingOutcome(tx, row, input.agentId))) {
    throw forbidden("You can only update your own calling data");
  }
  if (row.deleted_at) {
    if (String(row.deleted_reason) === "converted_to_lead") {
      return replayConversion(tx, row, input.agentId);
    }
    throw badRequest("This contact already has a saved outcome.");
  }

  const now = new Date();
  const recent = sqlRows(
    await tx.execute(sql`
      SELECT outcome, lead_id, called_at
      FROM contact_call_logs
      WHERE record_id = ${input.recordId}::uuid
        AND agent_id = ${input.agentId}::uuid
      ORDER BY called_at DESC
      LIMIT 1
    `),
  );
  const previous = recent[0];
  if (previous && String(previous.outcome) === input.outcome) {
    const age = now.getTime() - new Date(String(previous.called_at)).getTime();
    if (age >= 0 && age < 120_000) {
      return replayRecentOutcome(
        tx,
        row,
        input.agentId,
        previous.lead_id ? String(previous.lead_id) : null,
      );
    }
  }

  const plan = decideCallOutcome(input.outcome, Number(row.call_attempts ?? 0));
  let leadId: string | null = null;
  let leadCode: string | null = null;
  let createdNewLead = false;
  let message = plan.message;
  const phone = normalizeStoredPhone(String(row.phone));
  let existingLead: { id: string; leadCode: string; assignedTo: string | null } | null = null;

  if (plan.createLead) {
    if (!phoneLast10Digits(phone)) {
      throw badRequest("This number cannot be saved as a sales lead.");
    }
    existingLead = await findOpenLead(tx, phone);
    if (!existingLead) {
      try {
        assertNextAction(
          decideQualification({
            resultingStatus: ACTIVE_QUALIFIED_STATUS,
            followUpAt,
            visits: [],
            leadId: "pending",
            now,
          }),
        );
      } catch (error) {
        if (error instanceof NextActionRequiredError) throw badRequest(error.message);
        throw error;
      }
    }
  }

  // Soft-delete calling data before inserting the lead so the phone is never in both buckets.
  await tx
    .update(agentCallingData)
    .set({
      status: plan.callingStatus,
      callAttempts: plan.nextAttempts,
      lastCalledAt: now,
      callbackScheduledAt:
        input.outcome === "callback"
          ? callbackAt
          : row.callback_scheduled_at
            ? new Date(String(row.callback_scheduled_at))
            : null,
      callbackNotifiedAt: input.outcome === "callback" ? null : undefined,
      callNotes: notes,
      deletedAt: plan.softDelete ? now : null,
      deletedReason: plan.deletedReason,
    })
    .where(eq(agentCallingData.recordId, input.recordId));

  await tx
    .update(contactPool)
    .set({
      status: plan.poolStatus,
      calledAt: now,
      callOutcome: plan.poolCallOutcome,
    })
    .where(eq(contactPool.contactId, String(row.contact_pool_id)));

  if (plan.createLead && existingLead) {
    await tx.insert(leadActivities).values({
      leadId: existingLead.id,
      orgId: SINGLE_TENANT_ORG_ID,
      userId: input.agentId,
      type: "status_change",
      metadata: { kind: "re_enquiry", source: "calling_data" },
    });
    const ownsLead = existingLead.assignedTo === input.agentId;
    leadId = ownsLead ? existingLead.id : null;
    leadCode = ownsLead ? existingLead.leadCode : null;
    message = ownsLead
      ? `This number is already your lead ${existingLead.leadCode}.`
      : "This customer is already in the CRM.";
  } else if (plan.createLead) {
    const created = await insertQualifiedLead(
      tx,
      row,
      input.agentId,
      phone,
      followUpAt,
      notes,
      codeOffset,
      input.projectId ?? null,
    );
    leadId = created.id;
    leadCode = created.leadCode;
    createdNewLead = true;
    message = `Lead ${created.leadCode} created`;
  }

  if (input.outcome === "dnc" || input.outcome === "invalid") {
    await tx
      .insert(dncPhones)
      .values({
        orgId: SINGLE_TENANT_ORG_ID,
        phone: String(row.phone),
        phoneHash: phoneHash(String(row.phone)),
        reason: input.outcome === "dnc" ? "Agent marked DNC" : "Invalid number",
        createdBy: input.agentId,
      })
      .onConflictDoNothing({ target: [dncPhones.orgId, dncPhones.phone] });
  }

  const dateKey = getIstDateKey(now);
  const { start } = getIstDayBounds(0, now);
  const prior = sqlRows(
    await tx.execute(sql`
      SELECT 1 FROM contact_call_logs
      WHERE contact_id = ${String(row.contact_pool_id)}::uuid
        AND agent_id = ${input.agentId}::uuid
        AND called_at >= ${sqlTimestamptz(start)}
      LIMIT 1
    `),
  );
  await tx.insert(contactCallLogs).values({
    orgId: SINGLE_TENANT_ORG_ID,
    contactId: String(row.contact_pool_id),
    agentId: input.agentId,
    recordId: input.recordId,
    calledAt: now,
    durationSeconds: input.durationSeconds ?? 0,
    outcome: input.outcome,
    callbackScheduledAt: input.outcome === "callback" ? callbackAt : null,
    notes,
    leadCreated: createdNewLead,
    leadId,
  });
  await stampDataCentreCallDisposition(tx, input.recordId, input.agentId, input.outcome, notes);
  if (prior.length === 0) {
    await tx.execute(sql`
      UPDATE agent_daily_limits
      SET contacts_called_today = contacts_called_today + 1
      WHERE agent_id = ${input.agentId}::uuid AND date = ${dateKey}::date
    `);
  }

  if (plan.softDelete && plan.deletedReason) {
    await tx.insert(auditLogs).values({
      userId: input.agentId,
      action: "CALLING_DATA_DELETED",
      entityType: "agent_calling_data",
      entityId: input.recordId,
      entityName: String(row.name),
      metadata: { reason: plan.deletedReason, outcome: input.outcome, leadId, leadCode },
    });
  }

  return {
    removed: plan.softDelete,
    keepVisible: plan.keepVisible,
    callingStatus: plan.callingStatus,
    deletedReason: plan.deletedReason,
    callAttempts: plan.nextAttempts,
    leadId,
    leadCode,
    message,
    bucketsAfter: plan.bucketsAfter,
  };
}

/** The current owner, or the employee who still has this contact's authorized call. */
async function actorMaySaveCallingOutcome(tx: Tx, row: Record<string, unknown>, actorId: string) {
  if (String(row.agent_id) === actorId) return true;
  if (!(await dataCentreCallOriginReady())) return false;
  const open = sqlRows(
    await tx.execute(sql`
      SELECT 1
      FROM call_attempt_sessions
      WHERE calling_data_record_id = ${String(row.record_id)}::uuid
        AND actor_user_id = ${actorId}::uuid
        AND origin = 'data_centre'
        AND state IN ('authorized', 'consumed')
        AND evidence_accept_until > clock_timestamp()
      LIMIT 1
    `),
  );
  return open.length > 0;
}

/** The calls report reads call_records. Evidence stores a placeholder before the employee chooses. */
async function stampDataCentreCallDisposition(
  tx: Tx,
  recordId: string,
  actorId: string,
  outcome: string,
  notes: string | null,
) {
  if (!(await dataCentreCallOriginReady())) return;
  await tx.execute(sql`
    UPDATE call_records
    SET outcome = ${outcome},
        disposition = ${outcome},
        notes = COALESCE(${notes}, notes)
    WHERE id = (
      SELECT id
      FROM call_records
      WHERE calling_data_record_id = ${recordId}::uuid
        AND origin = 'data_centre'
        AND user_id = ${actorId}::uuid
      ORDER BY started_at DESC
      LIMIT 1
    )
  `);
}

async function findOpenLead(tx: Tx, phone: string) {
  const key = phoneLast10Digits(phone);
  if (!key) return null;
  const rows = sqlRows(
    await tx.execute(sql`
      SELECT id, lead_code, assigned_to
      FROM leads
      WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        AND deleted_at IS NULL
        AND (
          phone_key = ${key}
          OR right(regexp_replace(coalesce(secondary_phone, ''), '\\D', '', 'g'), 10) = ${key}
        )
      ORDER BY created_at ASC, id ASC
      LIMIT 1
      FOR UPDATE
    `),
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    leadCode: String(row.lead_code),
    assignedTo: row.assigned_to ? String(row.assigned_to) : null,
  };
}

function visibleLead(
  agentId: string,
  lead: { id: string; leadCode: string; assignedTo: string | null } | null,
) {
  if (!lead || lead.assignedTo !== agentId) {
    return {
      leadId: null as string | null,
      leadCode: null as string | null,
      message: "This customer is already in the CRM.",
    };
  }
  return {
    leadId: lead.id,
    leadCode: lead.leadCode,
    message: `This number is already your lead ${lead.leadCode}.`,
  };
}

async function replayConversion(tx: Tx, row: Record<string, unknown>, agentId: string) {
  const phoneKey = phoneLast10Digits(normalizeStoredPhone(String(row.phone)));
  const phoneClause = phoneKey ? sql`OR phone_key = ${phoneKey}` : sql`OR false`;
  const linked = sqlRows(
    await tx.execute(sql`
      SELECT id, lead_code, assigned_to
      FROM leads
      WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        AND deleted_at IS NULL
        AND (
          source_contact_pool_id = ${String(row.contact_pool_id)}::uuid
          ${phoneClause}
        )
      ORDER BY (source_contact_pool_id = ${String(row.contact_pool_id)}::uuid) DESC, created_at ASC
      LIMIT 1
    `),
  );
  const lead = linked[0]
    ? {
        id: String(linked[0].id),
        leadCode: String(linked[0].lead_code),
        assignedTo: linked[0].assigned_to ? String(linked[0].assigned_to) : null,
      }
    : null;
  const visible = lead
    ? visibleLead(agentId, lead)
    : { leadId: null, leadCode: null, message: "This contact was already converted." };
  return {
    removed: true,
    keepVisible: false,
    callingStatus: "interested",
    deletedReason: "converted_to_lead",
    callAttempts: Number(row.call_attempts ?? 0),
    leadId: visible.leadId,
    leadCode: visible.leadCode,
    message: visible.message,
    bucketsAfter: { inCallingData: false, isLead: Boolean(lead) },
  };
}

async function replayRecentOutcome(
  tx: Tx,
  row: Record<string, unknown>,
  agentId: string,
  leadId: string | null,
) {
  const lead = leadId
    ? sqlRows(
        await tx.execute(sql`
          SELECT id, lead_code, assigned_to
          FROM leads
          WHERE id = ${leadId}::uuid AND deleted_at IS NULL
          LIMIT 1
        `),
      )[0]
    : null;
  const visible = lead
    ? visibleLead(agentId, {
        id: String(lead.id),
        leadCode: String(lead.lead_code),
        assignedTo: lead.assigned_to ? String(lead.assigned_to) : null,
      })
    : { leadId: null, leadCode: null, message: "Outcome already saved." };
  return {
    removed: Boolean(row.deleted_at),
    keepVisible: !row.deleted_at,
    callingStatus: String(row.status),
    deletedReason: row.deleted_reason ? String(row.deleted_reason) : null,
    callAttempts: Number(row.call_attempts ?? 0),
    leadId: visible.leadId,
    leadCode: visible.leadCode,
    message: visible.message,
    bucketsAfter: {
      inCallingData: !row.deleted_at,
      isLead: Boolean(lead),
    },
  };
}

async function insertQualifiedLead(
  tx: Tx,
  row: Record<string, unknown>,
  agentId: string,
  phone: string,
  followUpAt: Date | null,
  notes: string | null,
  codeOffset: number,
  projectId: string | null,
) {
  if (projectId) {
    const project = sqlRows(
      await tx.execute(sql`
        SELECT id FROM projects
        WHERE id = ${projectId}::uuid
          AND org_id = ${SINGLE_TENANT_ORG_ID}::uuid
          AND deleted_at IS NULL
      `),
    );
    if (!project[0]) throw badRequest("Choose a project that is still available");
  }
  const codeRows = sqlRows(
    await tx.execute(sql`
      SELECT COALESCE(MAX(
        CASE WHEN lead_code ~ '^PROP-[0-9]+$'
          THEN cast(substring(lead_code from 6) as integer)
          ELSE NULL END
      ), 0)::int AS max_seq
      FROM leads
      WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
    `),
  );
  const leadCode = formatLeadCode(Number(codeRows[0]?.max_seq ?? 0) + 1 + codeOffset);
  const { firstName, lastName } = splitPersonName(String(row.name ?? ""));
  const pool = sqlRows(
    await tx.execute(sql`
      SELECT email, locality, notes, budget, source
      FROM contact_pool
      WHERE contact_id = ${String(row.contact_pool_id)}::uuid
    `),
  );
  const source = pool[0] ?? {};
  const now = new Date();
  const episode = decideAssignmentEpisode({
    assignedTo: null,
    assignmentEpisodeId: null,
    nextAssignedTo: agentId,
    mode: "explicit_assign",
  });
  const [created] = await tx
    .insert(leads)
    .values({
      orgId: SINGLE_TENANT_ORG_ID,
      leadCode,
      firstName,
      lastName,
      email: source.email ? String(source.email) : null,
      phone,
      city: row.city ? String(row.city) : null,
      locality: source.locality ? String(source.locality) : null,
      propertyType: row.property_type ? String(row.property_type) : null,
      bhk: row.bedrooms ? String(row.bedrooms) : null,
      minBudget: source.budget != null ? String(source.budget) : null,
      maxBudget: source.budget != null ? String(source.budget) : null,
      leadSource: "calling_data",
      notes: [source.notes ? String(source.notes) : null, notes].filter(Boolean).join("\n") || null,
      leadStatus: ACTIVE_QUALIFIED_STATUS,
      temperature: "hot",
      nextFollowupAt: followUpAt,
      qualifiedAt: now,
      sourceContactPoolId: String(row.contact_pool_id),
      sourceAgentId: agentId,
      projectId,
      assignedTo: episode.assignedTo,
      assignmentEpisodeId: episode.assignmentEpisodeId,
      lastActivityAt: now,
    })
    .returning({ id: leads.id, leadCode: leads.leadCode });
  if (!created) throw badRequest("Could not create lead");
  await tx.insert(leadActivities).values({
    leadId: created.id,
    orgId: SINGLE_TENANT_ORG_ID,
    userId: agentId,
    type: "status_change",
    metadata: {
      from: null,
      to: ACTIVE_QUALIFIED_STATUS,
      source: "calling_data",
      message: "Qualified from calling data",
    },
  });
  if (episode.assignedTo && episode.assignmentEpisodeId) {
    await openAssignmentEscalation(
      tx,
      {
        id: created.id,
        orgId: SINGLE_TENANT_ORG_ID,
        assignedTo: episode.assignedTo,
        assignmentEpisodeId: episode.assignmentEpisodeId,
      },
      null,
    );
  }
  return created;
}

function mapCallingRow(row: Record<string, unknown>) {
  return {
    recordId: String(row.record_id),
    contactPoolId: String(row.contact_pool_id),
    agentId: String(row.agent_id),
    name: String(row.name),
    phone: String(row.phone),
    city: row.city ? String(row.city) : null,
    budget: row.budget ? String(row.budget) : null,
    propertyType: row.property_type ? String(row.property_type) : null,
    bedrooms: row.bedrooms ? String(row.bedrooms) : null,
    status: String(row.status),
    callAttempts: Number(row.call_attempts ?? 0),
    lastCalledAt: row.last_called_at ? new Date(String(row.last_called_at)).toISOString() : null,
    callbackScheduledAt: row.callback_scheduled_at
      ? new Date(String(row.callback_scheduled_at)).toISOString()
      : null,
    callNotes: row.call_notes ? String(row.call_notes) : null,
    assignedAt: new Date(String(row.assigned_at)).toISOString(),
  };
}

const CALLING_LEAD = sql`${leads.leadSource} = 'calling_data' OR ${leads.sourceContactPoolId} IS NOT NULL`;

export async function listAgentLeads(input: {
  agentId: string;
  stage?: string;
  priority?: string;
  search?: string;
  anyAgent?: boolean;
  limit?: number;
  offset?: number;
}) {
  const db = getDb();
  const filters = [
    eq(leads.orgId, SINGLE_TENANT_ORG_ID),
    sql`${leads.deletedAt} IS NULL`,
    CALLING_LEAD,
  ];
  if (!input.anyAgent) filters.push(eq(leads.assignedTo, input.agentId));
  else if (input.agentId) filters.push(eq(leads.assignedTo, input.agentId));
  if (input.stage) filters.push(eq(leads.pipelineStage, input.stage));
  if (input.priority) filters.push(eq(leads.temperature, input.priority));
  if (input.search) {
    const term = `%${input.search}%`;
    const search = or(
      ilike(leads.firstName, term),
      ilike(leads.lastName, term),
      ilike(leads.phone, term),
      ilike(leads.leadCode, term),
    );
    if (search) filters.push(search);
  }
  const base = db
    .select({ lead: leads, agentName: users.name })
    .from(leads)
    .leftJoin(users, eq(leads.assignedTo, users.id))
    .where(and(...filters))
    .orderBy(desc(leads.qualifiedAt));
  const rows =
    input.limit != null ? await base.limit(input.limit).offset(input.offset ?? 0) : await base;
  return rows.map((row) => ({ ...mapLead(row.lead), agentName: row.agentName }));
}

export async function getAgentLead(agentId: string, leadId: string, asAdmin = false) {
  const db = getDb();
  const [lead] = await db
    .select()
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.orgId, SINGLE_TENANT_ORG_ID)))
    .limit(1);
  if (!lead || lead.deletedAt) throw notFound("Lead not found");
  if (!asAdmin && lead.assignedTo !== agentId) throw forbidden("You can only open your own leads");
  const activity = await db
    .select()
    .from(leadActivities)
    .where(eq(leadActivities.leadId, leadId))
    .orderBy(desc(leadActivities.createdAt));
  return {
    ...mapLead(lead),
    notes: lead.notes,
    email: lead.email,
    locality: lead.locality,
    activities: activity.map((item) => ({
      id: item.id,
      type: item.type,
      metadata: item.metadata ?? {},
      createdAt: item.createdAt.toISOString(),
    })),
  };
}

export async function updateLeadStage(input: {
  agentId: string;
  leadId: string;
  stage: PipelineStage;
  priority?: "hot" | "warm" | "cold";
  asAdmin?: boolean;
}) {
  const db = getDb();
  const lead = await assertLeadAccess(input.agentId, input.leadId, input.asAdmin ?? false);
  const leadStatus = pipelineStageToLeadStatus(input.stage);
  const [updated] = await db
    .update(leads)
    .set({
      pipelineStage: input.stage,
      leadStatus,
      temperature: input.priority ?? lead.temperature,
      updatedAt: new Date(),
      lastActivityAt: new Date(),
    })
    .where(eq(leads.id, input.leadId))
    .returning();
  await db.insert(leadActivities).values({
    leadId: input.leadId,
    orgId: SINGLE_TENANT_ORG_ID,
    userId: input.agentId,
    type: "status_change",
    metadata: { from: lead.pipelineStage, to: input.stage, leadStatus },
  });
  return mapLead(updated!);
}

export async function addLeadActivity(input: {
  agentId: string;
  leadId: string;
  type: "call" | "note" | "meeting" | "site_visit" | "follow_up";
  notes?: string;
  asAdmin?: boolean;
}) {
  const db = getDb();
  await assertLeadAccess(input.agentId, input.leadId, input.asAdmin ?? false);
  const [row] = await db
    .insert(leadActivities)
    .values({
      leadId: input.leadId,
      orgId: SINGLE_TENANT_ORG_ID,
      userId: input.agentId,
      type: input.type,
      metadata: { notes: sanitizeText(input.notes, 2000) },
    })
    .returning();
  await db
    .update(leads)
    .set({ lastActivityAt: new Date(), updatedAt: new Date() })
    .where(eq(leads.id, input.leadId));
  return {
    id: row!.id,
    type: row!.type,
    metadata: row!.metadata ?? {},
    createdAt: row!.createdAt.toISOString(),
  };
}

async function assertLeadAccess(agentId: string, leadId: string, asAdmin: boolean) {
  const db = getDb();
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead || lead.deletedAt) throw notFound("Lead not found");
  if (!asAdmin && lead.assignedTo !== agentId)
    throw forbidden("You can only update your own leads");
  return lead;
}

export async function agentLeadStats(agentId: string) {
  const db = getDb();
  const rows = sqlRows(
    await db.execute(sql`
      SELECT pipeline_stage, temperature, count(*)::int AS count
      FROM leads
      WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        AND deleted_at IS NULL
        AND assigned_to = ${agentId}::uuid
        AND (lead_source = 'calling_data' OR source_contact_pool_id IS NOT NULL)
      GROUP BY pipeline_stage, temperature
    `),
  );
  let total = 0;
  let hot = 0;
  const byStage: Record<string, number> = {};
  for (const row of rows) {
    const count = Number(row.count);
    total += count;
    if (row.temperature === "hot") hot += count;
    const stage = String(row.pipeline_stage ?? "new");
    byStage[stage] = (byStage[stage] ?? 0) + count;
  }
  return { total, hot, byStage };
}

const DELETION_REASON_LABELS: { reason: string; label: string }[] = [
  { reason: "not_interested", label: "Not interested" },
  { reason: "invalid_number", label: "Invalid" },
  { reason: "dnc", label: "DNC" },
  { reason: "max_attempts_reached", label: "Max attempts reached" },
  { reason: "converted_to_lead", label: "Converted to lead" },
];

function countOf(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function adminCallingOverview() {
  const db = getDb();
  const callingLead = sql.raw(
    "(lead_source = 'calling_data' OR source_contact_pool_id IS NOT NULL)",
  );
  const agents = sqlRows(
    await db.execute(sql`
      SELECT u.id AS agent_id, u.name AS agent_name,
        COALESCE(ac.active, 0)::int AS active,
        COALESCE(ac.pending, 0)::int AS pending,
        COALESCE(ac.callbacks, 0)::int AS callbacks,
        COALESCE(ac.removed, 0)::int AS removed,
        COALESCE(calls.attempts, 0)::int AS attempts,
        COALESCE(calls.called_contacts, 0)::int AS called_contacts,
        COALESCE(calls.interested, 0)::int AS interested,
        COALESCE(q.qualified, 0)::int AS qualified
      FROM users u
      LEFT JOIN (
        SELECT agent_id,
          count(*) FILTER (WHERE deleted_at IS NULL)::int AS active,
          count(*) FILTER (WHERE deleted_at IS NULL AND status = 'pending')::int AS pending,
          count(*) FILTER (WHERE deleted_at IS NULL AND status = 'callback')::int AS callbacks,
          count(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS removed
        FROM agent_calling_data
        WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        GROUP BY agent_id
      ) ac ON ac.agent_id = u.id
      LEFT JOIN (
        SELECT agent_id,
          count(*)::int AS attempts,
          count(DISTINCT contact_id)::int AS called_contacts,
          count(*) FILTER (WHERE outcome = 'interested')::int AS interested
        FROM contact_call_logs
        WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        GROUP BY agent_id
      ) calls ON calls.agent_id = u.id
      LEFT JOIN (
        SELECT assigned_to AS agent_id, count(*)::int AS qualified
        FROM leads
        WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
          AND deleted_at IS NULL
          AND ${callingLead}
        GROUP BY assigned_to
      ) q ON q.agent_id = u.id
      WHERE u.org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND u.role = 'agent' AND u.is_active = true
      ORDER BY u.name
    `),
  );
  const [totals] = sqlRows(
    await db.execute(sql`
      SELECT
        COALESCE((SELECT count(*) FROM contact_call_logs WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid), 0)::int AS attempts,
        COALESCE((SELECT count(DISTINCT contact_id) FROM contact_call_logs WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid), 0)::int AS called_contacts,
        COALESCE((SELECT count(*) FROM agent_calling_data WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND deleted_at IS NULL AND status = 'pending'), 0)::int AS pending,
        COALESCE((SELECT count(*) FROM agent_calling_data WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND deleted_at IS NULL AND status = 'callback'), 0)::int AS callbacks,
        COALESCE((SELECT count(*) FROM agent_calling_data WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND deleted_at IS NULL), 0)::int AS active,
        COALESCE((SELECT count(*) FROM agent_calling_data WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND deleted_at IS NOT NULL), 0)::int AS removed,
        COALESCE((SELECT count(*) FROM contact_call_logs WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND outcome = 'interested'), 0)::int AS interested,
        COALESCE((
          SELECT count(*) FROM leads
          WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND deleted_at IS NULL AND ${callingLead}
        ), 0)::int AS qualified,
        COALESCE((SELECT count(*) FROM contact_call_logs WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND outcome = 'not_interested'), 0)::int AS not_interested,
        COALESCE((SELECT count(*) FROM contact_call_logs WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND outcome = 'callback'), 0)::int AS outcome_callback,
        COALESCE((SELECT count(*) FROM contact_call_logs WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND outcome = 'no_answer'), 0)::int AS no_answer,
        COALESCE((SELECT count(*) FROM contact_call_logs WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND outcome = 'busy'), 0)::int AS busy,
        COALESCE((SELECT count(*) FROM contact_call_logs WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND outcome = 'invalid'), 0)::int AS invalid,
        COALESCE((SELECT count(*) FROM contact_call_logs WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND outcome = 'dnc'), 0)::int AS dnc
    `),
  );
  const reasonRows = sqlRows(
    await db.execute(sql`
      SELECT COALESCE(deleted_reason, 'unknown') AS reason, count(*)::int AS count
      FROM agent_calling_data
      WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND deleted_at IS NOT NULL
      GROUP BY deleted_reason
    `),
  );
  const reasonCounts = new Map(reasonRows.map((row) => [String(row.reason), countOf(row.count)]));
  const deletionReasons = DELETION_REASON_LABELS.map((item) => ({
    reason: item.reason,
    label: item.label,
    count: reasonCounts.get(item.reason) ?? 0,
  }));
  for (const [reason, count] of reasonCounts) {
    if (!DELETION_REASON_LABELS.some((item) => item.reason === reason)) {
      deletionReasons.push({ reason, label: reason, count });
    }
  }
  const row = totals ?? {};
  return {
    totals: {
      attempts: countOf(row.attempts),
      calledContacts: countOf(row.called_contacts),
      pending: countOf(row.pending),
      callbacks: countOf(row.callbacks),
      active: countOf(row.active),
      removed: countOf(row.removed),
      interested: countOf(row.interested),
      qualified: countOf(row.qualified),
      outcomes: {
        interested: countOf(row.interested),
        not_interested: countOf(row.not_interested),
        callback: countOf(row.outcome_callback),
        no_answer: countOf(row.no_answer),
        busy: countOf(row.busy),
        invalid: countOf(row.invalid),
        dnc: countOf(row.dnc),
      },
    },
    agents: agents.map((agent) => ({
      agentId: String(agent.agent_id),
      agentName: String(agent.agent_name),
      active: countOf(agent.active),
      pending: countOf(agent.pending),
      callbacks: countOf(agent.callbacks),
      removed: countOf(agent.removed),
      attempts: countOf(agent.attempts),
      calledContacts: countOf(agent.called_contacts),
      interested: countOf(agent.interested),
      qualified: countOf(agent.qualified),
    })),
    deletionReasons,
  };
}

export async function adminLeadsOverview() {
  const db = getDb();
  const stages = sqlRows(
    await db.execute(sql`
      SELECT COALESCE(pipeline_stage, 'new') AS stage, count(*)::int AS count
      FROM leads
      WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        AND deleted_at IS NULL
        AND (lead_source = 'calling_data' OR source_contact_pool_id IS NOT NULL)
      GROUP BY pipeline_stage
    `),
  );
  const [hot] = sqlRows(
    await db.execute(sql`
      SELECT count(*)::int AS count
      FROM leads
      WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        AND deleted_at IS NULL
        AND temperature = 'hot'
        AND (lead_source = 'calling_data' OR source_contact_pool_id IS NOT NULL)
    `),
  );
  const [assigned] = sqlRows(
    await db.execute(sql`
      SELECT count(*)::int AS count FROM contact_pool
      WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid AND status <> 'unassigned'
    `),
  );
  const items = sqlRows(
    await db.execute(sql`
      SELECT l.lead_code, l.first_name, l.last_name, l.phone, l.qualified_at, u.name AS agent_name
      FROM leads l
      LEFT JOIN users u ON u.id = l.assigned_to
      WHERE l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        AND l.deleted_at IS NULL
        AND (l.lead_source = 'calling_data' OR l.source_contact_pool_id IS NOT NULL)
      ORDER BY l.qualified_at DESC NULLS LAST, l.created_at DESC
      LIMIT 100
    `),
  );
  const leadCount = stages.reduce((sum, row) => sum + Number(row.count), 0);
  const assignedCount = Number(assigned?.count ?? 0);
  return {
    stages,
    hot: Number(hot?.count ?? 0),
    leads: leadCount,
    assignedContacts: assignedCount,
    conversionPercent:
      assignedCount === 0 ? 0 : Math.round((1000 * leadCount) / assignedCount) / 10,
    items: items.map((row) => ({
      leadCode: String(row.lead_code),
      name: `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim() || "Unknown",
      phone: row.phone ? String(row.phone) : null,
      agentName: row.agent_name ? String(row.agent_name) : null,
      qualifiedAt: row.qualified_at ? new Date(String(row.qualified_at)).toISOString() : null,
    })),
  };
}

export async function reassignLead(adminId: string, leadId: string, agentId: string) {
  const db = getDb();
  const [agent] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, agentId), eq(users.role, "agent")))
    .limit(1);
  if (!agent) throw notFound("Agent not found");
  const lead = await db.transaction(async (tx) => {
    const { lockLead, lockUnresolvedException, readAuthoritativeClock, applyEpisodeChange } =
      await import("./followUpExceptionService.js");
    const locked = await lockLead(tx, leadId);
    if (!locked || locked.orgId !== SINGLE_TENANT_ORG_ID) return null;
    await lockUnresolvedException(tx, leadId);
    const at = await readAuthoritativeClock(tx);
    return applyEpisodeChange(tx, locked, {
      nextAssignedTo: agentId,
      mode: "explicit_assign",
      actor: "user",
      userId: adminId,
      at,
    });
  });
  if (!lead) throw notFound("Lead not found");
  await db.insert(leadActivities).values({
    leadId,
    orgId: SINGLE_TENANT_ORG_ID,
    userId: adminId,
    type: "assignment_change",
    metadata: { assignedTo: agentId },
  });
  await db.insert(auditLogs).values({
    userId: adminId,
    action: "LEAD_ASSIGNED",
    entityType: "lead",
    entityId: leadId,
    entityName: lead.leadCode,
    metadata: { agentId },
  });
  return mapLead(lead);
}

export async function exportLeadsCsv(agentId?: string) {
  const rows = await listAgentLeads({
    agentId: agentId ?? "",
    anyAgent: !agentId,
  });
  return toCsv(
    ["lead_code", "name", "phone", "city", "stage", "priority", "budget", "qualified_at"],
    rows.map((row) => [
      row.leadCode,
      row.name,
      row.phone,
      row.city,
      row.pipelineStage,
      row.priority,
      row.budget,
      row.qualifiedAt,
    ]),
  );
}

function mapLead(lead: typeof leads.$inferSelect) {
  const qualifiedAt = lead.qualifiedAt?.toISOString() ?? null;
  const days = lead.qualifiedAt
    ? Math.max(0, Math.floor((Date.now() - lead.qualifiedAt.getTime()) / 86_400_000))
    : null;
  return {
    id: lead.id,
    leadCode: lead.leadCode,
    name: `${lead.firstName} ${lead.lastName}`.trim(),
    firstName: lead.firstName,
    lastName: lead.lastName,
    phone: lead.phone,
    city: lead.city,
    budget: lead.maxBudget ?? lead.minBudget,
    propertyType: lead.propertyType,
    bedrooms: lead.bhk,
    pipelineStage: lead.pipelineStage ?? lead.leadStatus ?? "new",
    leadStatus: lead.leadStatus,
    priority: lead.temperature ?? "hot",
    qualifiedAt,
    qualifiedDaysAgo: days,
    assignedTo: lead.assignedTo,
    sourceContactPoolId: lead.sourceContactPoolId,
  };
}

export async function listCallbacks(agentId: string) {
  const items = await listCallingData({ agentId });
  return items.filter((item) => item.status === "callback");
}
