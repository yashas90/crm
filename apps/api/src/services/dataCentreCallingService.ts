import { sql } from "drizzle-orm";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import {
  type DataCentreCallDirection,
  dataCentreEvidencePlan,
} from "../lib/dataCentreEvidencePlan.js";
import { type Database, getDb } from "../lib/db.js";
import { PersonalSimCallingError } from "./personalSimCallingService.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: T[] }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    return `${error.message} ${errorText((error as { cause?: unknown }).cause)}`;
  }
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

let originColumnReady: boolean | null = null;

export async function dataCentreCallOriginReady(): Promise<boolean> {
  if (originColumnReady === true) return true;
  const rows = rowsOf<{ ready: boolean }>(
    await getDb().execute(sql`
      select exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'call_attempt_sessions'
          and column_name = 'origin'
      ) as ready
    `),
  );
  const ready = rows[0]?.ready === true;
  if (ready) originColumnReady = true;
  return ready;
}

export async function callSessionOrigin(
  sessionId: string,
): Promise<"sales_lead" | "data_centre" | null> {
  if (!(await dataCentreCallOriginReady())) return null;
  const rows = rowsOf<{ origin: string }>(
    await getDb().execute(sql`
      select origin from call_attempt_sessions where id = ${sessionId}::uuid
    `),
  );
  const origin = rows[0]?.origin;
  if (origin === "data_centre" || origin === "sales_lead") return origin;
  return null;
}

async function destinationDigits(tx: Tx, raw: string): Promise<string | null> {
  const rows = rowsOf<{ digits: string | null }>(
    await tx.execute(sql`select personal_sim_destination_digits(${raw}) as digits`),
  );
  return rows[0]?.digits ?? null;
}

export async function createDataCentreCallSession(input: {
  actorUserId: string;
  recordId: string;
  agentDeviceId: string;
  installationId: string;
  destination: string;
  simSubscriptionId?: string | null;
}) {
  if (!(await dataCentreCallOriginReady())) {
    throw new PersonalSimCallingError(
      "Data Centre call sessions are not available on this database",
      503,
    );
  }
  try {
    return await insertDataCentreCallSession(input);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const existing = rowsOf<{ id: string; actor: string; digits: string }>(
      await getDb().execute(sql`
        select s.id, s.actor_user_id as actor, s.destination_digits as digits
        from call_attempt_sessions s
        join agent_calling_data ac on ac.contact_pool_id = s.contact_pool_id
        where ac.record_id = ${input.recordId}::uuid
          and s.state = 'authorized'
      `),
    )[0];
    const digits = await destinationDigits(getDb() as unknown as Tx, input.destination);
    if (existing && existing.actor === input.actorUserId && existing.digits === digits) {
      return { sessionId: existing.id, destinationDigits: existing.digits };
    }
    throw new PersonalSimCallingError("another call session is already open", 409);
  }
}

async function insertDataCentreCallSession(input: {
  actorUserId: string;
  recordId: string;
  agentDeviceId: string;
  installationId: string;
  destination: string;
  simSubscriptionId?: string | null;
}) {
  return getDb().transaction(async (tx) => {
    const locked = rowsOf<{
      record_id: string;
      contact_pool_id: string;
      agent_id: string;
      phone: string;
      status: string;
      deleted_at: Date | null;
      org_id: string;
    }>(
      await tx.execute(sql`
        select record_id, contact_pool_id, agent_id, phone, status, deleted_at, org_id
        from agent_calling_data
        where record_id = ${input.recordId}::uuid
        for update
      `),
    );
    const contact = locked[0];
    if (!contact || contact.org_id !== SINGLE_TENANT_ORG_ID) {
      throw new PersonalSimCallingError("calling contact was not found", 404);
    }
    await tx.execute(sql`
      select contact_id
      from contact_pool
      where contact_id = ${contact.contact_pool_id}::uuid
      for update
    `);
    const [actor] = rowsOf<{ role: string; active: boolean; org_id: string }>(
      await tx.execute(sql`
        select role, is_active as active, org_id
        from users
        where id = ${input.actorUserId}::uuid
      `),
    );
    if (
      !actor ||
      actor.org_id !== SINGLE_TENANT_ORG_ID ||
      actor.role !== "agent" ||
      !actor.active
    ) {
      throw new PersonalSimCallingError("only the assigned executive can open this call", 403);
    }
    if (contact.agent_id !== input.actorUserId) {
      throw new PersonalSimCallingError("only the assigned executive can open this call", 403);
    }
    if (contact.deleted_at || !["pending", "callback", "retry"].includes(contact.status)) {
      throw new PersonalSimCallingError("this contact cannot be called", 409);
    }
    const digitRows = rowsOf<{ dialed: string | null; stored: string | null }>(
      await tx.execute(sql`
        select personal_sim_destination_digits(${input.destination}) as dialed,
               personal_sim_destination_digits(${contact.phone}) as stored
      `),
    );
    const digits = digitRows[0]?.dialed ?? null;
    const storedDigits = digitRows[0]?.stored ?? null;
    if (!digits || digits !== storedDigits) {
      throw new PersonalSimCallingError("destination is empty or not a valid number", 400);
    }
    const [device] = rowsOf<{ id: string }>(
      await tx.execute(sql`
        select id
        from agent_devices
        where id = ${input.agentDeviceId}::uuid
          and user_id = ${input.actorUserId}::uuid
          and installation_id = ${input.installationId}
          and installation_id is not null
      `),
    );
    if (!device) {
      throw new PersonalSimCallingError("this handset is not registered to you", 403);
    }
    await tx.execute(sql`
      update call_attempt_sessions
      set state = 'superseded'
      where contact_pool_id = ${contact.contact_pool_id}::uuid
        and state = 'authorized'
        and actor_user_id = ${input.actorUserId}::uuid
    `);
    const inserted = rowsOf<{ id: string; digits: string }>(
      await tx.execute(sql`
        insert into call_attempt_sessions (
          org_id, origin, lead_id, contact_pool_id, calling_data_record_id, actor_user_id,
          assignment_episode_id, agent_device_id, installation_id, sim_subscription_id,
          destination_e164, destination_digits, state, created_at, expires_at, evidence_accept_until
        )
        select
          ${SINGLE_TENANT_ORG_ID}::uuid, 'data_centre', null, ${contact.contact_pool_id}::uuid,
          ${contact.record_id}::uuid, ${input.actorUserId}::uuid, null,
          ${input.agentDeviceId}::uuid, ${input.installationId}, ${input.simSubscriptionId ?? null},
          ${input.destination}, ${digits}, 'authorized',
          started, started + interval '15 minutes', started + interval '7 days'
        from (select clock_timestamp() as started) clock
        returning id, destination_digits as digits
      `),
    );
    const session = inserted[0];
    if (!session) throw new PersonalSimCallingError("call session was not created", 500);
    return { sessionId: session.id, destinationDigits: session.digits };
  });
}

export async function submitDataCentreEvidence(input: {
  actorUserId: string;
  sessionId: string;
  callLogId: string;
  durationSeconds: number;
  deviceObservedAt: Date;
  normalizedCallStart: Date;
  technicalFailure: boolean;
  direction: DataCentreCallDirection;
}) {
  try {
    return await insertDataCentreEvidence(input);
  } catch (error) {
    if (errorText(error).includes("does not match the authorized Data Centre session")) {
      throw new PersonalSimCallingError("this session cannot accept an operational call", 409);
    }
    if (!isUniqueViolation(error)) throw error;
    const existing = rowsOf<{
      id: string;
      eligible: boolean;
      session_id: string;
    }>(
      await getDb().execute(sql`
        select e.id, e.eligible, e.session_id
        from device_call_evidence e
        join call_attempt_sessions s on s.id = e.session_id
        where s.id = ${input.sessionId}::uuid
          and e.call_log_id = ${input.callLogId}
          and e.agent_device_id = s.agent_device_id
      `),
    )[0];
    if (!existing) {
      throw new PersonalSimCallingError("this device call was already recorded", 409);
    }
    const call = rowsOf<{ id: string }>(
      await getDb().execute(sql`
        select id from call_records where call_attempt_session_id = ${input.sessionId}::uuid
      `),
    )[0];
    return {
      evidenceId: existing.id,
      eligible: existing.eligible,
      callRecordId: call?.id ?? null,
      unverified: !existing.eligible,
    };
  }
}

async function insertDataCentreEvidence(input: {
  actorUserId: string;
  sessionId: string;
  callLogId: string;
  durationSeconds: number;
  deviceObservedAt: Date;
  normalizedCallStart: Date;
  technicalFailure: boolean;
  direction: DataCentreCallDirection;
}) {
  return getDb().transaction(async (tx) => {
    const session = rowsOf<{
      id: string;
      org_id: string;
      actor_user_id: string;
      agent_device_id: string;
      destination_e164: string;
      destination_digits: string;
      contact_pool_id: string;
      calling_data_record_id: string;
      origin: string;
      state: string;
    }>(
      await tx.execute(sql`
        select id, org_id, actor_user_id, agent_device_id, destination_e164, destination_digits,
          contact_pool_id, calling_data_record_id, origin, state
        from call_attempt_sessions
        where id = ${input.sessionId}::uuid
        for update
      `),
    )[0];
    if (
      !session ||
      session.actor_user_id !== input.actorUserId ||
      session.origin !== "data_centre"
    ) {
      throw new PersonalSimCallingError("call session was not found", 404);
    }
    await tx.execute(sql`
      select record_id
      from agent_calling_data
      where record_id = ${session.calling_data_record_id}::uuid
      for update
    `);
    await tx.execute(sql`
      select contact_id
      from contact_pool
      where contact_id = ${session.contact_pool_id}::uuid
      for update
    `);
    const plan = dataCentreEvidencePlan({
      direction: input.direction,
      durationSeconds: input.durationSeconds,
      technicalFailure: input.technicalFailure,
    });
    if (plan.resolveEscalation) {
      throw new PersonalSimCallingError("a Data Centre call cannot close a sales escalation", 409);
    }
    const evidence = rowsOf<{ id: string }>(
      await tx.execute(sql`
        insert into device_call_evidence (
          session_id, org_id, origin, lead_id, contact_pool_id, calling_data_record_id,
          actor_user_id, assignment_episode_id, agent_device_id, call_log_id, direction,
          duration_seconds, device_observed_at, normalized_call_start, observed_destination_digits,
          contact_receipt_at, eligible, ineligibility_reason
        ) values (
          ${session.id}::uuid, ${session.org_id}::uuid, 'data_centre', null,
          ${session.contact_pool_id}::uuid, ${session.calling_data_record_id}::uuid,
          ${session.actor_user_id}::uuid, null, ${session.agent_device_id}::uuid,
          ${input.callLogId}, ${input.direction}, ${Math.max(0, Math.floor(input.durationSeconds))},
          ${input.deviceObservedAt.toISOString()}::timestamptz,
          ${input.normalizedCallStart.toISOString()}::timestamptz, ${session.destination_digits},
          clock_timestamp(), ${plan.eligible}, ${plan.ineligibilityReason}
        )
        returning id
      `),
    )[0];
    if (!evidence) throw new PersonalSimCallingError("call evidence was not stored", 500);

    let callRecordId: string | null = null;
    if (plan.recordCall) {
      const status =
        input.direction === "incoming" && input.durationSeconds <= 0 ? "missed" : "completed";
      const logged = rowsOf<{ outcome: string }>(
        await tx.execute(sql`
          select outcome
          from contact_call_logs
          where record_id = ${session.calling_data_record_id}::uuid
            and agent_id = ${session.actor_user_id}::uuid
          order by called_at desc
          limit 1
        `),
      )[0];
      const outcome =
        logged?.outcome ??
        (input.direction === "outgoing" && input.durationSeconds <= 0 ? "no_answer" : null);
      const call = rowsOf<{ id: string }>(
        await tx.execute(sql`
          insert into call_records (
            org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
            duration_seconds, outcome, disposition, call_attempt_session_id, origin, contact_pool_id,
            calling_data_record_id
          ) values (
            ${session.org_id}::uuid, ${session.actor_user_id}::uuid, null, ${session.destination_e164},
            ${input.direction}, ${status}, 'mobile-auto', ${input.normalizedCallStart.toISOString()}::timestamptz,
            ${Math.max(0, Math.floor(input.durationSeconds))}, ${outcome}, ${outcome}, ${session.id}::uuid,
            'data_centre', ${session.contact_pool_id}::uuid, ${session.calling_data_record_id}::uuid
          )
          returning id
        `),
      )[0];
      callRecordId = call?.id ?? null;
      if (session.state === "authorized") {
        await tx.execute(sql`
          update call_attempt_sessions
          set state = 'consumed', consumed_at = clock_timestamp()
          where id = ${session.id}::uuid
            and state = 'authorized'
        `);
      }
    }
    return {
      evidenceId: evidence.id,
      eligible: plan.eligible,
      callRecordId,
      unverified: !plan.eligible,
    };
  });
}
