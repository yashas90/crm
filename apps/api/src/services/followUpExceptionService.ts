import { leadFollowUpExceptions, leads, siteVisits, users } from "@propninja/db";
import { isEligibleUpcomingVisit } from "@propninja/types/site-visit-tracking";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { type EpisodeMode, decideAssignmentEpisode } from "../lib/assignmentEpisode.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import type { Database } from "../lib/db.js";
import { openEmployeeEscalationIfEligible } from "../lib/employeeEscalationGate.js";
import { NextActionRequiredError } from "../lib/nextActionRequirement.js";
import { extractPostgresErrorMeta } from "../lib/postgresErrorMeta.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Test-only pause after the lead row lock. Unset in production. */
export const assignmentLockProbe: { afterLock?: (leadId: string) => Promise<void> } = {};

export type ResolutionReason =
  | "reassigned"
  | "follow_up_scheduled"
  | "site_visit_scheduled"
  | "expired"
  | "status_changed"
  | "lead_archived";

export type ResolutionActor = "user" | "system";

const COVERED = new Set(["qualified", "negotiation"]);

export function isCoveredStatus(status: string | null | undefined): boolean {
  return status != null && COVERED.has(status);
}

export async function readAuthoritativeClock(tx: Tx): Promise<Date> {
  const result = await tx.execute(sql`select clock_timestamp() as ts`);
  const rows = "rows" in result ? result.rows : result;
  const raw = (rows as Array<{ ts: Date | string }>)[0]?.ts;
  const at = raw instanceof Date ? raw : new Date(String(raw));
  if (!Number.isFinite(at.getTime())) {
    throw new Error("clock_timestamp() did not return a time");
  }
  return at;
}

export async function lockLead(tx: Tx, leadId: string) {
  await tx.execute(sql`select id from leads where id = ${leadId} for update`);
  if (assignmentLockProbe.afterLock) await assignmentLockProbe.afterLock(leadId);
  const [row] = await tx.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  return row ?? null;
}

export async function lockUnresolvedException(tx: Tx, leadId: string) {
  await tx.execute(sql`
    select id from lead_follow_up_exceptions
    where lead_id = ${leadId} and resolved_at is null
    for update
  `);
  const [row] = await tx
    .select()
    .from(leadFollowUpExceptions)
    .where(
      and(eq(leadFollowUpExceptions.leadId, leadId), isNull(leadFollowUpExceptions.resolvedAt)),
    )
    .limit(1);
  return row ?? null;
}

export async function closeUnresolvedException(
  tx: Tx,
  leadId: string,
  input: {
    reason: ResolutionReason;
    actor: ResolutionActor;
    userId: string | null;
    at: Date;
  },
) {
  const open = await lockUnresolvedException(tx, leadId);
  if (!open) return null;
  const [row] = await tx
    .update(leadFollowUpExceptions)
    .set({
      resolvedAt: input.at,
      resolutionActor: input.actor,
      resolvedBy: input.actor === "user" ? input.userId : null,
      resolutionReason: input.reason,
    })
    .where(eq(leadFollowUpExceptions.id, open.id))
    .returning();
  return row ?? null;
}

function isUniqueViolation(err: unknown): boolean {
  const nodes: unknown[] = [];
  let current: unknown = err;
  const seen = new Set<unknown>();
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    nodes.push(current);
    current = "cause" in current ? (current as { cause: unknown }).cause : undefined;
  }
  return nodes.some((node) => {
    const meta = extractPostgresErrorMeta(node);
    return meta?.code === "23505";
  });
}

export async function createFollowUpException(
  tx: Tx,
  input: {
    leadId: string;
    createdBy: string;
    reason: string;
    durationHours: number;
    at: Date;
  },
) {
  let lead = await lockLead(tx, input.leadId);
  if (!lead || lead.deletedAt || lead.orgId !== SINGLE_TENANT_ORG_ID) {
    throw new NextActionRequiredError(
      "EXCEPTION_ASSIGNMENT_EPISODE_INVALID",
      "This lead cannot take an exception.",
    );
  }
  const ownerId = lead.assignedTo;
  if (!ownerId || !isCoveredStatus(lead.leadStatus)) {
    throw new NextActionRequiredError(
      "EXCEPTION_ASSIGNMENT_EPISODE_INVALID",
      "An exception needs an assigned lead in qualified or negotiation.",
    );
  }

  let episodeId = lead.assignmentEpisodeId;
  if (!episodeId) {
    episodeId = decideAssignmentEpisode({
      assignedTo: lead.assignedTo,
      assignmentEpisodeId: null,
      nextAssignedTo: lead.assignedTo,
      mode: "touch",
    }).assignmentEpisodeId;
    await tx
      .update(leads)
      .set({ assignmentEpisodeId: episodeId, updatedAt: new Date() })
      .where(eq(leads.id, lead.id));
    lead = { ...lead, assignmentEpisodeId: episodeId };
  }
  if (!episodeId) {
    throw new NextActionRequiredError(
      "EXCEPTION_ASSIGNMENT_EPISODE_INVALID",
      "This lead has no operational assignment.",
    );
  }

  const [creator] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, input.createdBy), eq(users.orgId, SINGLE_TENANT_ORG_ID)))
    .limit(1);
  if (!creator) {
    throw new NextActionRequiredError(
      "EXCEPTION_ASSIGNMENT_EPISODE_INVALID",
      "The acting user is not in this organization.",
    );
  }

  const open = await lockUnresolvedException(tx, lead.id);
  const at = await readAuthoritativeClock(tx);
  if (lead.nextFollowupAt && lead.nextFollowupAt.getTime() > at.getTime()) {
    throw new NextActionRequiredError(
      "NEXT_ACTION_REQUIRED",
      "A future follow-up already covers this lead.",
    );
  }
  const visits = await tx
    .select({
      leadId: siteVisits.leadId,
      status: siteVisits.status,
      visitDate: siteVisits.visitDate,
      visitTime: siteVisits.visitTime,
      scheduledAt: siteVisits.scheduledAt,
    })
    .from(siteVisits)
    .where(eq(siteVisits.leadId, lead.id));
  if (
    visits.some((visit) =>
      isEligibleUpcomingVisit(
        {
          leadId: visit.leadId,
          status: visit.status,
          visitDate: String(visit.visitDate).slice(0, 10),
          visitTime: String(visit.visitTime),
          scheduledAt: visit.scheduledAt,
        },
        lead.id,
        at,
      ),
    )
  ) {
    throw new NextActionRequiredError(
      "NEXT_ACTION_REQUIRED",
      "An upcoming visit already covers this lead.",
    );
  }
  if (open) {
    if (open.expiresAt <= at) {
      await tx
        .update(leadFollowUpExceptions)
        .set({
          resolvedAt: at,
          resolutionActor: "user",
          resolvedBy: input.createdBy,
          resolutionReason: "expired",
        })
        .where(eq(leadFollowUpExceptions.id, open.id));
    } else {
      throw new NextActionRequiredError(
        "EXCEPTION_ALREADY_ACTIVE",
        "This lead already has an active exception.",
      );
    }
  }

  const expiresAt = new Date(at.getTime() + input.durationHours * 3_600_000);
  try {
    const [row] = await tx
      .insert(leadFollowUpExceptions)
      .values({
        orgId: lead.orgId,
        leadId: lead.id,
        assignmentEpisodeId: episodeId,
        createdBy: input.createdBy,
        assignedToAtCreation: ownerId,
        reason: input.reason,
        createdAt: at,
        expiresAt,
      })
      .returning();
    return row!;
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new NextActionRequiredError(
        "EXCEPTION_ALREADY_ACTIVE",
        "This lead already has an active exception.",
      );
    }
    throw err;
  }
}

export async function applyEpisodeChange(
  tx: Tx,
  lead: {
    id: string;
    assignedTo: string | null;
    assignmentEpisodeId: string | null;
  },
  input: {
    nextAssignedTo: string | null;
    mode: EpisodeMode;
    actor: ResolutionActor;
    userId: string | null;
    at: Date;
    extra?: Record<string, unknown>;
  },
) {
  const decision = decideAssignmentEpisode({
    assignedTo: lead.assignedTo,
    assignmentEpisodeId: lead.assignmentEpisodeId,
    nextAssignedTo: input.nextAssignedTo,
    mode: input.mode,
  });
  if (decision.episodeReplaced) {
    await closeUnresolvedException(tx, lead.id, {
      reason: "reassigned",
      actor: input.actor,
      userId: input.userId,
      at: input.at,
    });
  }
  const [row] = await tx
    .update(leads)
    .set({
      assignedTo: decision.assignedTo,
      assignmentEpisodeId: decision.assignmentEpisodeId,
      updatedAt: input.at,
      ...input.extra,
    })
    .where(eq(leads.id, lead.id))
    .returning();
  if (row && decision.episodeReplaced) {
    await openEmployeeEscalationIfEligible(
      tx,
      {
        id: row.id,
        orgId: row.orgId,
        assignedTo: row.assignedTo,
        assignmentEpisodeId: row.assignmentEpisodeId,
      },
      lead.assignmentEpisodeId,
      input.nextAssignedTo ? "reassigned" : "unassigned",
    );
  }
  return row ?? null;
}

export async function closeForReason(
  tx: Tx,
  leadId: string,
  input: {
    reason: ResolutionReason;
    actor: ResolutionActor;
    userId: string | null;
    at: Date;
  },
) {
  return closeUnresolvedException(tx, leadId, input);
}

export function exceptionIsEffective(
  row: {
    assignmentEpisodeId: string;
    assignedToAtCreation: string;
    resolvedAt: Date | null;
    expiresAt: Date;
    orgId: string;
  },
  lead: {
    assignmentEpisodeId: string | null;
    assignedTo: string | null;
    orgId: string;
    leadStatus: string;
    deletedAt: Date | null;
  },
  at: Date,
): boolean {
  return (
    row.resolvedAt == null &&
    row.expiresAt > at &&
    lead.deletedAt == null &&
    lead.orgId === row.orgId &&
    lead.assignmentEpisodeId != null &&
    row.assignmentEpisodeId === lead.assignmentEpisodeId &&
    lead.assignedTo != null &&
    row.assignedToAtCreation === lead.assignedTo &&
    isCoveredStatus(lead.leadStatus)
  );
}

export async function listFollowUpExceptions(
  db: Database,
  leadId: string,
  page: number,
  pageSize: number,
) {
  const offset = (page - 1) * pageSize;
  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(leadFollowUpExceptions)
    .where(
      and(
        eq(leadFollowUpExceptions.leadId, leadId),
        eq(leadFollowUpExceptions.orgId, SINGLE_TENANT_ORG_ID),
      ),
    );
  const items = await db
    .select()
    .from(leadFollowUpExceptions)
    .where(
      and(
        eq(leadFollowUpExceptions.leadId, leadId),
        eq(leadFollowUpExceptions.orgId, SINGLE_TENANT_ORG_ID),
      ),
    )
    .orderBy(desc(leadFollowUpExceptions.createdAt), desc(leadFollowUpExceptions.id))
    .limit(pageSize)
    .offset(offset);
  return { items, total: Number(countRow?.count ?? 0), page, pageSize };
}
