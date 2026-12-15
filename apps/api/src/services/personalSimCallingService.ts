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
import { and, asc, eq, sql } from "drizzle-orm";
import { decideAssignmentEpisode } from "../lib/assignmentEpisode.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import type { Database } from "../lib/db.js";
import { getDb } from "../lib/db.js";
import { phoneMatchingMaskedDisplay } from "../lib/leadMasking.js";
import { personalSimOperationalPlan } from "../lib/personalSimOperationalPlan.js";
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

function snapshot(
  schedule: { workingDays: number[]; opensAt: string; closesAt: string },
  version: number,
) {
  return {
    timezone: "Asia/Kolkata",
    working_days: schedule.workingDays.map((day) => Number(day)),
    opens_at: schedule.opensAt.slice(0, 5),
    closes_at: schedule.closesAt.slice(0, 5),
    version,
  };
}

function asDate(value: Date | string | number | null | undefined, fallback = new Date()): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
}

function errorText(error: unknown): string {
  if (error instanceof Error)
    return `${error.message} ${errorText((error as { cause?: unknown }).cause)}`;
  return "";
}

function isUniqueViolation(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ("code" in current && (current as { code?: string }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return errorText(error).includes("duplicate key");
}

async function readDestinationDigits(tx: Tx, raw: string): Promise<string | null> {
  const rows = await tx.execute<{ digits: string | null }>(
    sql`select personal_sim_destination_digits(${raw}) as digits`,
  );
  return rows[0]?.digits ?? null;
}

async function canonicalDestination(
  leadId: string,
  raw: string,
): Promise<{ destination: string; digits: string }> {
  const db = getDb() as unknown as Tx;
  const direct = await readDestinationDigits(db, raw);
  if (direct) return { destination: raw, digits: direct };
  const [lead] = await getDb()
    .select({ phone: leads.phone, secondaryPhone: leads.secondaryPhone })
    .from(leads)
    .where(eq(leads.id, leadId));
  const stored = phoneMatchingMaskedDisplay(raw, [lead?.phone, lead?.secondaryPhone]);
  const digits = stored ? await readDestinationDigits(db, stored) : null;
  if (!stored || !digits) {
    throw new PersonalSimCallingError("destination is empty or not a valid number", 400);
  }
  return { destination: stored, digits };
}

async function personalSimRelation(tx: Tx, name: string): Promise<boolean> {
  const rows = await tx.execute<{ rel: string | null }>(
    sql`select to_regclass(${`public.${name}`})::text as rel`,
  );
  return Boolean(rows[0]?.rel);
}

export async function resolveAssignmentEpisode(
  tx: Tx,
  leadId: string,
  episodeId: string,
  reason: "reassigned" | "unassigned" | "archived",
): Promise<void> {
  if (!(await personalSimRelation(tx, "lead_assignment_escalations"))) return;
  await tx
    .update(leadAssignmentEscalations)
    .set({
      resolvedAt: sql`clock_timestamp()`,
      resolutionReason: reason,
      notificationRetryAt: null,
    })
    .where(
      and(
        eq(leadAssignmentEscalations.assignmentEpisodeId, episodeId),
        sql`${leadAssignmentEscalations.resolvedAt} is null`,
      ),
    );
  await tx
    .update(callAttemptSessions)
    .set({ state: "superseded" })
    .where(
      and(
        eq(callAttemptSessions.leadId, leadId),
        eq(callAttemptSessions.state, "authorized"),
        eq(callAttemptSessions.assignmentEpisodeId, episodeId),
      ),
    );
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
  resolutionReason: "reassigned" | "unassigned" | "archived" = "reassigned",
  startedAt?: Date,
): Promise<void> {
  if (!(await personalSimRelation(tx, "lead_assignment_escalations"))) return;
  if (previousEpisodeId && previousEpisodeId !== lead.assignmentEpisodeId) {
    await resolveAssignmentEpisode(tx, lead.id, previousEpisodeId, resolutionReason);
  }
  if (!lead.assignedTo || !lead.assignmentEpisodeId) return;

  const [schedule] = await tx
    .select()
    .from(escalationSchedules)
    .where(eq(escalationSchedules.orgId, lead.orgId))
    .for("update");
  if (!schedule?.enabled) return;

  const [clock] = await tx.execute<{ started: Date | string }>(
    sql`select clock_timestamp() as started`,
  );
  const started = asDate(startedAt ?? clock?.started);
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
      scheduleSnapshot: snapshot(schedule, 1),
      startedAt: started,
      dueAt: addWorkingMinutes(started, working),
    })
    .onConflictDoNothing();
}

export async function expirePersonalSimSessions() {
  const ready = await getDb().execute<{ rel: string | null }>(
    sql`select to_regclass('public.call_attempt_sessions')::text as rel`,
  );
  if (!ready[0]?.rel) return { expired: 0 };
  const expired = await getDb().execute<{ id: string }>(sql`
    update call_attempt_sessions
    set state = 'expired'
    where state = 'authorized'
      and evidence_accept_until < clock_timestamp()
    returning id
  `);
  return { expired: expired.length };
}

export async function createPersonalSimSession(input: {
  actorUserId: string;
  leadId: string;
  agentDeviceId: string;
  installationId: string;
  destination: string;
}) {
  const canonical = await canonicalDestination(input.leadId, input.destination);
  const sessionInput = { ...input, destination: canonical.destination };
  try {
    return await insertPersonalSimSession(sessionInput, canonical.digits);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [existing] = await getDb()
      .select({
        id: callAttemptSessions.id,
        actorUserId: callAttemptSessions.actorUserId,
        digits: callAttemptSessions.destinationDigits,
      })
      .from(callAttemptSessions)
      .where(
        and(
          eq(callAttemptSessions.leadId, input.leadId),
          eq(callAttemptSessions.state, "authorized"),
        ),
      );
    if (existing?.actorUserId === input.actorUserId && existing.digits === canonical.digits) {
      return { sessionId: existing.id, destinationDigits: existing.digits };
    }
    throw new PersonalSimCallingError("another call session is already open", 409);
  }
}

async function insertPersonalSimSession(
  input: {
    actorUserId: string;
    leadId: string;
    agentDeviceId: string;
    installationId: string;
    destination: string;
  },
  digits: string,
) {
  return getDb().transaction(async (tx) => {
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
    if (lead.assignedTo !== input.actorUserId) {
      throw new PersonalSimCallingError("only the assigned executive can open this call", 403);
    }
    let episodeId = lead.episode;
    if (!episodeId) {
      // Existing assignments from before the episode column have no row to replay.
      // Touch fills that gap for the current owner and does not open an escalation.
      const decision = decideAssignmentEpisode({
        assignedTo: lead.assignedTo,
        assignmentEpisodeId: null,
        nextAssignedTo: lead.assignedTo,
        mode: "touch",
      });
      if (
        !decision.assignmentEpisodeId ||
        decision.episodeReplaced ||
        decision.assignedTo !== lead.assignedTo
      ) {
        throw new PersonalSimCallingError("only the assigned executive can open this call", 403);
      }
      await tx
        .update(leads)
        .set({ assignmentEpisodeId: decision.assignmentEpisodeId })
        .where(and(eq(leads.id, lead.id), eq(leads.assignedTo, input.actorUserId)));
      episodeId = decision.assignmentEpisodeId;
    }
    await tx
      .update(callAttemptSessions)
      .set({ state: "superseded" })
      .where(
        and(eq(callAttemptSessions.leadId, lead.id), eq(callAttemptSessions.state, "authorized")),
      );
    const inserted = await tx.execute<{ id: string; digits: string }>(sql`
      insert into call_attempt_sessions (
        org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id, installation_id,
        destination_e164, destination_digits, state, created_at, expires_at, evidence_accept_until
      )
      select
        ${lead.orgId}, ${lead.id}, ${input.actorUserId}, ${episodeId},
        ${input.agentDeviceId}, ${input.installationId}, ${input.destination}, ${digits},
        'authorized', started, started + interval '15 minutes', started + interval '7 days'
      from (select clock_timestamp() as started) clock
      returning id, destination_digits as digits
    `);
    const session = inserted[0];
    if (!session) throw new PersonalSimCallingError("call session was not created", 500);
    return { sessionId: session.id, destinationDigits: session.digits };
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
  try {
    return await insertPersonalSimEvidence(input);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [session] = await getDb()
      .select({ deviceId: callAttemptSessions.agentDeviceId })
      .from(callAttemptSessions)
      .where(eq(callAttemptSessions.id, input.sessionId));
    const [existing] = session
      ? await getDb()
          .select({
            id: deviceCallEvidence.id,
            eligible: deviceCallEvidence.eligible,
            sessionId: deviceCallEvidence.sessionId,
          })
          .from(deviceCallEvidence)
          .where(
            and(
              eq(deviceCallEvidence.agentDeviceId, session.deviceId),
              eq(deviceCallEvidence.callLogId, input.callLogId),
            ),
          )
      : [];
    if (!existing || existing.sessionId !== input.sessionId) {
      throw new PersonalSimCallingError("this device call was already recorded", 409);
    }
    const [call] = await getDb()
      .select({ id: callRecords.id })
      .from(callRecords)
      .where(eq(callRecords.callAttemptSessionId, input.sessionId));
    return {
      evidenceId: existing.id,
      eligible: existing.eligible,
      callRecordId: call?.id ?? null,
      unverified: !existing.eligible,
    };
  }
}

async function insertPersonalSimEvidence(input: {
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
      const [existing] = await tx
        .select({
          id: deviceCallEvidence.id,
          eligible: deviceCallEvidence.eligible,
        })
        .from(deviceCallEvidence)
        .where(
          and(
            eq(deviceCallEvidence.sessionId, session.id),
            eq(deviceCallEvidence.callLogId, input.callLogId),
          ),
        );
      if (existing) {
        const [call] = await tx
          .select({ id: callRecords.id })
          .from(callRecords)
          .where(eq(callRecords.callAttemptSessionId, session.id));
        return {
          evidenceId: existing.id,
          eligible: existing.eligible,
          callRecordId: call?.id ?? null,
          unverified: !existing.eligible,
        };
      }
      throw new PersonalSimCallingError("this session cannot accept evidence", 409);
    }
    const plan = personalSimOperationalPlan({
      currentEpisode: current,
      previousEpisode: previous,
      durationSeconds: input.durationSeconds,
      technicalFailure: input.technicalFailure,
    });
    const eligible = plan.eligible;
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
        ineligibilityReason: plan.ineligibilityReason,
      })
      .returning({ id: deviceCallEvidence.id, receipt: deviceCallEvidence.contactReceiptAt });

    let callRecordId: string | null = null;
    if (plan.recordCall) {
      const [call] = await tx
        .insert(callRecords)
        .values({
          orgId: session.orgId,
          userId: session.actorUserId,
          leadId: session.leadId,
          phoneNumber: session.destinationE164,
          direction: "outgoing",
          status: "completed",
          outcome: plan.resolveEscalation ? null : "no_answer",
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
      if (plan.resolveEscalation) {
        const [escalation] = await tx
          .select({
            dueAt: leadAssignmentEscalations.dueAt,
            resolvedAt: leadAssignmentEscalations.resolvedAt,
          })
          .from(leadAssignmentEscalations)
          .where(eq(leadAssignmentEscalations.assignmentEpisodeId, session.assignmentEpisodeId))
          .for("update");
        if (escalation && !escalation.resolvedAt && evidence) {
          await tx.execute(sql`
            update lead_assignment_escalations as escalation
            set contact_evidence_id = evidence.id,
                contact_receipt_at = evidence.contact_receipt_at,
                contact_processed_at = evidence.contact_receipt_at,
                contact_classification = case
                  when evidence.contact_receipt_at >= escalation.due_at then 'late'
                  else 'timely'
                end,
                resolved_at = evidence.contact_receipt_at,
                resolution_reason = 'contact_attempt',
                notification_retry_at = null
            from device_call_evidence as evidence
            where escalation.assignment_episode_id = ${session.assignmentEpisodeId}
              and evidence.id = ${evidence.id}
              and evidence.eligible = true
              and evidence.duration_seconds >= 3
              and escalation.resolved_at is null
          `);
        }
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
  const [pointer] = await tx
    .select({
      leadId: leadAssignmentEscalations.leadId,
      orgId: leadAssignmentEscalations.orgId,
    })
    .from(leadAssignmentEscalations)
    .where(eq(leadAssignmentEscalations.assignmentEpisodeId, episodeId));
  if (!pointer) return;

  const [schedule] = await tx
    .select({ enabled: escalationSchedules.enabled })
    .from(escalationSchedules)
    .where(eq(escalationSchedules.orgId, pointer.orgId))
    .for("update");
  if (!schedule?.enabled) return;

  const [lead] = await tx
    .select({
      episode: leads.assignmentEpisodeId,
      deletedAt: leads.deletedAt,
    })
    .from(leads)
    .where(eq(leads.id, pointer.leadId))
    .for("update");
  if (!lead || lead.deletedAt || lead.episode !== episodeId) return;

  const [row] = await tx
    .select()
    .from(leadAssignmentEscalations)
    .where(eq(leadAssignmentEscalations.assignmentEpisodeId, episodeId))
    .for("update");
  if (!row || row.notificationDeliveredAt) return;
  if (row.escalatedAt && !row.missingManagerAt) return;
  if (row.resolvedAt && row.escalatedAt) return;
  if (row.resolvedAt && row.resolutionReason !== "contact_attempt") return;
  if (row.resolvedAt && row.contactClassification !== "late") return;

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
    const delayMinutes = Math.min(60, 5 * 2 ** Math.max(0, row.notificationAttemptCount));
    const candidate = new Date(now.getTime() + delayMinutes * 60 * 1000);
    const currentRetry = row.notificationRetryAt ? asDate(row.notificationRetryAt) : null;
    const retry =
      !row.resolvedAt && schedule.enabled
        ? currentRetry && currentRetry > candidate
          ? currentRetry
          : candidate
        : null;
    await tx
      .update(leadAssignmentEscalations)
      .set({
        ...(row.escalatedAt ? {} : { escalatedAt: asDate(row.dueAt) }),
        ...(row.missingManagerAt ? {} : { missingManagerAt: now }),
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
      ...(row.escalatedAt ? {} : { escalatedAt: asDate(row.dueAt) }),
      notificationId: notice!.id,
      notificationDeliveredAt: now,
      escalationManagerId: managerId,
      notificationRetryAt: null,
    })
    .where(eq(leadAssignmentEscalations.assignmentEpisodeId, episodeId));
}

export async function evaluatePersonalSimEscalations(asOf?: Date) {
  return getDb().transaction(async (tx) => {
    if (!(await personalSimRelation(tx, "escalation_schedules"))) return { notified: 0 };
    const schedules = await tx
      .select()
      .from(escalationSchedules)
      .orderBy(asc(escalationSchedules.orgId))
      .for("update");
    const [clock] = await tx.execute<{ now: string }>(sql`select clock_timestamp()::text as now`);
    const now = asDate(asOf ?? clock?.now);
    const cutoff = now.toISOString();
    let notified = 0;
    for (const schedule of schedules) {
      if (!schedule.enabled) continue;
      const due = await tx.execute<{ assignment_episode_id: string }>(sql`
        select assignment_episode_id
        from lead_assignment_escalations
        where org_id = ${schedule.orgId}
          and escalated_at is null
          and due_at <= ${cutoff}::timestamptz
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
          and notification_retry_at <= ${cutoff}::timestamptz
        order by notification_retry_at
        limit 100
        for update skip locked
      `);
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
    const schedulePatch: {
      enabled: boolean;
      workingDays: number[];
      opensAt: string;
      closesAt: string;
      updatedAt: ReturnType<typeof sql>;
      activatedAt?: ReturnType<typeof sql>;
      disabledAt?: ReturnType<typeof sql>;
    } = {
      enabled: input.enabled,
      workingDays: days,
      opensAt: opens,
      closesAt: closes,
      updatedAt: sql`clock_timestamp()`,
    };
    if (!existing.activatedAt && input.enabled) {
      schedulePatch.activatedAt = sql`clock_timestamp()`;
    }
    if (!input.enabled) schedulePatch.disabledAt = sql`clock_timestamp()`;
    const [updated] = await tx
      .update(escalationSchedules)
      .set(schedulePatch)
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
