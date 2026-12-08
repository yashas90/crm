import {
  callAttemptSessions,
  callRecords,
  deviceCallEvidence,
  escalationSchedules,
  leadAssignmentEscalations,
  leads,
  notifications,
  users,
} from "@propninja/db";
import { and, eq, sql } from "drizzle-orm";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import type { Database } from "../lib/db.js";
import { getDb } from "../lib/db.js";
import {
  DEFAULT_PERSONAL_SIM_SCHEDULE,
  type PersonalSimWorkingSchedule,
  addWorkingMinutes,
} from "../lib/personalSimSchedule.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export class PersonalSimCallingError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function snapshot(version: number) {
  return {
    timezone: DEFAULT_PERSONAL_SIM_SCHEDULE.timezone,
    working_days: DEFAULT_PERSONAL_SIM_SCHEDULE.workingDays,
    opens_at: DEFAULT_PERSONAL_SIM_SCHEDULE.opensAt,
    closes_at: DEFAULT_PERSONAL_SIM_SCHEDULE.closesAt,
    version,
  };
}

async function destinationDigits(tx: Tx, raw: string): Promise<string> {
  const rows = await tx.execute<{ digits: string | null }>(
    sql`select personal_sim_destination_digits(${raw}) as digits`,
  );
  const digits = rows[0]?.digits;
  if (!digits) throw new PersonalSimCallingError("destination is empty or not a valid number", 400);
  return digits;
}

export async function openAssignmentEscalation(
  tx: Tx,
  lead: {
    id: string;
    orgId: string;
    assignedTo: string | null;
    assignmentEpisodeId: string | null;
  },
  previousEpisodeId: string | null,
): Promise<void> {
  if (previousEpisodeId && previousEpisodeId !== lead.assignmentEpisodeId) {
    await tx
      .update(leadAssignmentEscalations)
      .set({ resolvedAt: sql`clock_timestamp()`, resolutionReason: "reassigned" })
      .where(
        and(
          eq(leadAssignmentEscalations.assignmentEpisodeId, previousEpisodeId),
          sql`${leadAssignmentEscalations.resolvedAt} is null`,
        ),
      );
    await tx
      .update(callAttemptSessions)
      .set({ state: "superseded" })
      .where(
        and(
          eq(callAttemptSessions.leadId, lead.id),
          eq(callAttemptSessions.state, "authorized"),
          eq(callAttemptSessions.assignmentEpisodeId, previousEpisodeId),
        ),
      );
  }
  if (!lead.assignedTo || !lead.assignmentEpisodeId) return;

  const [schedule] = await tx
    .select()
    .from(escalationSchedules)
    .where(eq(escalationSchedules.orgId, lead.orgId))
    .for("update");
  if (!schedule) return;

  const [clock] = await tx.execute<{ started: Date }>(sql`select clock_timestamp() as started`);
  const started = clock?.started ?? new Date();
  const working: PersonalSimWorkingSchedule = {
    ...DEFAULT_PERSONAL_SIM_SCHEDULE,
    workingDays: schedule.workingDays,
    opensAt: schedule.opensAt,
    closesAt: schedule.closesAt,
    deadlineWorkingMinutes: schedule.deadlineWorkingMinutes,
    timezone: "Asia/Kolkata",
  };
  await tx
    .insert(leadAssignmentEscalations)
    .values({
      assignmentEpisodeId: lead.assignmentEpisodeId,
      orgId: lead.orgId,
      leadId: lead.id,
      assigneeUserId: lead.assignedTo,
      scheduleVersion: 1,
      scheduleSnapshot: snapshot(1),
      startedAt: started,
      dueAt: addWorkingMinutes(started, working),
    })
    .onConflictDoNothing();
}

export async function createPersonalSimSession(input: {
  actorUserId: string;
  leadId: string;
  agentDeviceId: string;
  installationId: string;
  destination: string;
}) {
  return getDb().transaction(async (tx) => {
    const digits = await destinationDigits(tx, input.destination);
    await tx.execute(sql`select id from leads where id = ${input.leadId} for update`);
    const [lead] = await tx
      .select({
        id: leads.id,
        orgId: leads.orgId,
        assignedTo: leads.assignedTo,
        episode: leads.assignmentEpisodeId,
      })
      .from(leads)
      .where(eq(leads.id, input.leadId));
    if (!lead || lead.orgId !== SINGLE_TENANT_ORG_ID) {
      throw new PersonalSimCallingError("lead was not found", 404);
    }
    if (lead.assignedTo !== input.actorUserId || !lead.episode) {
      throw new PersonalSimCallingError("only the assigned executive can open this call", 403);
    }
    await tx
      .update(callAttemptSessions)
      .set({ state: "superseded" })
      .where(
        and(eq(callAttemptSessions.leadId, lead.id), eq(callAttemptSessions.state, "authorized")),
      );
    const [session] = await tx
      .insert(callAttemptSessions)
      .values({
        orgId: lead.orgId,
        leadId: lead.id,
        actorUserId: input.actorUserId,
        assignmentEpisodeId: lead.episode,
        agentDeviceId: input.agentDeviceId,
        installationId: input.installationId,
        destinationE164: input.destination,
        destinationDigits: digits,
        state: "authorized",
        createdAt: sql`clock_timestamp()`,
        expiresAt: sql`clock_timestamp() + interval '15 minutes'`,
        evidenceAcceptUntil: sql`clock_timestamp() + interval '7 days'`,
      })
      .returning({ id: callAttemptSessions.id, digits: callAttemptSessions.destinationDigits });
    return { sessionId: session!.id, destinationDigits: session!.digits };
  });
}

export async function submitPersonalSimEvidence(input: {
  actorUserId: string;
  sessionId: string;
  callLogId: string;
  durationSeconds: number;
  deviceObservedAt: Date;
  normalizedCallStart: Date;
  technicalFailure: boolean;
}) {
  return getDb().transaction(async (tx) => {
    const [session] = await tx
      .select()
      .from(callAttemptSessions)
      .where(eq(callAttemptSessions.id, input.sessionId))
      .for("update");
    if (!session || session.actorUserId !== input.actorUserId) {
      throw new PersonalSimCallingError("call session was not found", 404);
    }
    await tx.execute(sql`select id from leads where id = ${session.leadId} for update`);
    const [lead] = await tx
      .select({ episode: leads.assignmentEpisodeId })
      .from(leads)
      .where(eq(leads.id, session.leadId));
    const current = lead?.episode === session.assignmentEpisodeId && session.state === "authorized";
    const previous =
      lead?.episode !== session.assignmentEpisodeId &&
      (session.state === "superseded" ||
        session.state === "expired" ||
        session.state === "consumed");
    if (!current && !previous) {
      throw new PersonalSimCallingError("this session cannot accept evidence", 409);
    }
    const eligible = current && input.durationSeconds > 0 && !input.technicalFailure;
    const reason = previous
      ? "previous_episode"
      : input.technicalFailure
        ? "technical_failure"
        : input.durationSeconds === 0
          ? "zero_duration"
          : null;
    const [evidence] = await tx
      .insert(deviceCallEvidence)
      .values({
        sessionId: session.id,
        orgId: session.orgId,
        leadId: session.leadId,
        actorUserId: session.actorUserId,
        assignmentEpisodeId: session.assignmentEpisodeId,
        agentDeviceId: session.agentDeviceId,
        callLogId: input.callLogId,
        direction: "outgoing",
        durationSeconds: input.durationSeconds,
        deviceObservedAt: input.deviceObservedAt,
        normalizedCallStart: input.normalizedCallStart,
        observedDestinationDigits: session.destinationDigits,
        contactReceiptAt: sql`clock_timestamp()`,
        eligible,
        ineligibilityReason: eligible ? null : reason,
      })
      .returning({ id: deviceCallEvidence.id, receipt: deviceCallEvidence.contactReceiptAt });

    let callRecordId: string | null = null;
    if (eligible) {
      const [call] = await tx
        .insert(callRecords)
        .values({
          orgId: session.orgId,
          userId: session.actorUserId,
          leadId: session.leadId,
          phoneNumber: session.destinationE164,
          direction: "outgoing",
          status: "completed",
          source: "mobile-auto",
          startedAt: input.normalizedCallStart,
          durationSeconds: input.durationSeconds,
          callAttemptSessionId: session.id,
        })
        .returning({ id: callRecords.id });
      callRecordId = call?.id ?? null;
      await tx
        .update(callAttemptSessions)
        .set({ state: "consumed", consumedAt: sql`clock_timestamp()` })
        .where(eq(callAttemptSessions.id, session.id));
      const [escalation] = await tx
        .select({
          dueAt: leadAssignmentEscalations.dueAt,
          resolvedAt: leadAssignmentEscalations.resolvedAt,
        })
        .from(leadAssignmentEscalations)
        .where(eq(leadAssignmentEscalations.assignmentEpisodeId, session.assignmentEpisodeId))
        .for("update");
      if (escalation && !escalation.resolvedAt && evidence) {
        const late = evidence.receipt >= escalation.dueAt;
        await tx
          .update(leadAssignmentEscalations)
          .set({
            contactEvidenceId: evidence.id,
            contactReceiptAt: evidence.receipt,
            contactProcessedAt: evidence.receipt,
            contactClassification: late ? "late" : "timely",
            resolvedAt: evidence.receipt,
            resolutionReason: "contact_attempt",
          })
          .where(eq(leadAssignmentEscalations.assignmentEpisodeId, session.assignmentEpisodeId));
      }
    }
    return {
      evidenceId: evidence!.id,
      eligible,
      callRecordId,
      unverified: !eligible,
    };
  });
}

async function notifyEpisode(tx: Tx, episodeId: string, now: Date) {
  const [row] = await tx
    .select()
    .from(leadAssignmentEscalations)
    .where(eq(leadAssignmentEscalations.assignmentEpisodeId, episodeId))
    .for("update");
  if (!row || row.notificationDeliveredAt) return;
  if (row.escalatedAt && !row.missingManagerAt) return;
  const [assignee] = await tx
    .select({
      reportingToId: users.reportingToId,
      generalManagerId: users.generalManagerId,
    })
    .from(users)
    .where(
      and(eq(users.id, row.assigneeUserId), eq(users.orgId, row.orgId), eq(users.isActive, true)),
    );
  const candidates = [assignee?.reportingToId, assignee?.generalManagerId].filter(
    (id): id is string => Boolean(id),
  );
  let managerId: string | null = null;
  for (const candidate of candidates) {
    const [manager] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, candidate), eq(users.orgId, row.orgId), eq(users.isActive, true)));
    if (manager) {
      managerId = manager.id;
      break;
    }
  }
  if (!managerId) {
    const [schedule] = await tx
      .select({ enabled: escalationSchedules.enabled })
      .from(escalationSchedules)
      .where(eq(escalationSchedules.orgId, row.orgId));
    const delayMinutes = Math.min(60, 5 * 2 ** Math.max(0, row.notificationAttemptCount));
    const candidate = new Date(now.getTime() + delayMinutes * 60 * 1000);
    const retry =
      schedule?.enabled && !row.resolvedAt
        ? row.notificationRetryAt && row.notificationRetryAt > candidate
          ? row.notificationRetryAt
          : candidate
        : null;
    await tx
      .update(leadAssignmentEscalations)
      .set({
        escalatedAt: row.escalatedAt ?? row.dueAt,
        missingManagerAt: row.missingManagerAt ?? now,
        notificationRetryAt: retry,
        notificationAttemptCount: row.notificationAttemptCount + 1,
      })
      .where(eq(leadAssignmentEscalations.assignmentEpisodeId, episodeId));
    return;
  }
  const [notice] = await tx
    .insert(notifications)
    .values({
      userId: managerId,
      type: "lead_escalation",
      payload: {
        leadId: row.leadId,
        assignmentEpisodeId: row.assignmentEpisodeId,
        assigneeUserId: row.assigneeUserId,
        channel: "internal",
      },
    })
    .returning({ id: notifications.id });
  await tx
    .update(leadAssignmentEscalations)
    .set({
      escalatedAt: row.dueAt,
      notificationId: notice!.id,
      notificationDeliveredAt: now,
      escalationManagerId: managerId,
      missingManagerAt: row.missingManagerAt,
      notificationRetryAt: null,
    })
    .where(eq(leadAssignmentEscalations.assignmentEpisodeId, episodeId));
}

export async function evaluatePersonalSimEscalations() {
  return getDb().transaction(async (tx) => {
    const schedules = await tx.select().from(escalationSchedules).for("update");
    let notified = 0;
    for (const schedule of schedules) {
      if (!schedule.enabled) continue;
      const due = await tx.execute<{ assignment_episode_id: string }>(sql`
        select assignment_episode_id
        from lead_assignment_escalations
        where org_id = ${schedule.orgId}
          and escalated_at is null
          and due_at <= clock_timestamp()
          and (
            resolved_at is null
            or (resolution_reason = 'contact_attempt' and contact_classification = 'late')
          )
        order by due_at
        limit 100
        for update skip locked
      `);
      const retries = await tx.execute<{ assignment_episode_id: string }>(sql`
        select assignment_episode_id
        from lead_assignment_escalations
        where org_id = ${schedule.orgId}
          and resolved_at is null
          and notification_delivered_at is null
          and missing_manager_at is not null
          and notification_retry_at is not null
          and notification_retry_at <= clock_timestamp()
        order by notification_retry_at
        limit 100
        for update skip locked
      `);
      const [clock] = await tx.execute<{ now: Date }>(sql`select clock_timestamp() as now`);
      const now = clock?.now ?? new Date();
      const seen = new Set<string>();
      for (const row of [...due, ...retries]) {
        if (seen.has(row.assignment_episode_id)) continue;
        seen.add(row.assignment_episode_id);
        await notifyEpisode(tx, row.assignment_episode_id, now);
        notified += 1;
      }
    }
    return { notified };
  });
}

export async function saveEscalationSchedule(input: {
  enabled: boolean;
  workingDays?: number[];
  opensAt?: string;
  closesAt?: string;
}) {
  const days = input.workingDays ?? DEFAULT_PERSONAL_SIM_SCHEDULE.workingDays;
  const opens = input.opensAt ?? DEFAULT_PERSONAL_SIM_SCHEDULE.opensAt;
  const closes = input.closesAt ?? DEFAULT_PERSONAL_SIM_SCHEDULE.closesAt;
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(escalationSchedules)
      .where(eq(escalationSchedules.orgId, SINGLE_TENANT_ORG_ID))
      .for("update");
    if (!existing) {
      const [created] = await tx
        .insert(escalationSchedules)
        .values({
          orgId: SINGLE_TENANT_ORG_ID,
          enabled: input.enabled,
          timezone: "Asia/Kolkata",
          workingDays: days,
          opensAt: opens,
          closesAt: closes,
          deadlineWorkingMinutes: 30,
          activatedAt: input.enabled ? sql`clock_timestamp()` : null,
          disabledAt: null,
        })
        .returning();
      return created!;
    }
    const [updated] = await tx
      .update(escalationSchedules)
      .set({
        enabled: input.enabled,
        workingDays: days,
        opensAt: opens,
        closesAt: closes,
        activatedAt: existing.activatedAt ?? (input.enabled ? sql`clock_timestamp()` : null),
        disabledAt: input.enabled ? existing.disabledAt : sql`clock_timestamp()`,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(eq(escalationSchedules.orgId, SINGLE_TENANT_ORG_ID))
      .returning();
    if (input.enabled) {
      await tx.execute(sql`
        update lead_assignment_escalations
        set notification_retry_at = clock_timestamp() + interval '5 minutes'
        where org_id = ${SINGLE_TENANT_ORG_ID}
          and resolved_at is null
          and missing_manager_at is not null
          and notification_delivered_at is null
          and notification_retry_at is null
      `);
    } else {
      await tx.execute(sql`
        update lead_assignment_escalations
        set notification_retry_at = null
        where org_id = ${SINGLE_TENANT_ORG_ID}
          and resolved_at is null
          and missing_manager_at is not null
          and notification_delivered_at is null
          and notification_retry_at is not null
      `);
    }
    return updated!;
  });
}
