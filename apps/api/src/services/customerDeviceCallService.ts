import { agentCallLogs, agentDevices, leads, users } from "@propninja/db";
import { deviceCallTypeName, indianMobileKey } from "@propninja/types/call-metrics";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { getDb } from "../lib/db.js";
import { indianMobileKeySql } from "../lib/indianMobileKeySql.js";

export type CustomerDeviceCallInput = {
  callLogId: string;
  phoneKey: string;
  callType: number;
  durationSeconds: number;
  startedAt: Date;
};

type CustomerCallTypeName = "INCOMING" | "OUTGOING" | "MISSED" | "REJECTED";

function acceptedCallType(input: {
  phoneKey: string;
  callType: number;
  durationSeconds: number;
}): CustomerCallTypeName | null {
  const key = indianMobileKey(input.phoneKey);
  const callTypeName = deviceCallTypeName(input.callType);
  if (!key || !callTypeName) return null;
  if (
    !Number.isInteger(input.durationSeconds) ||
    input.durationSeconds < 0 ||
    input.durationSeconds > 14400
  ) {
    return null;
  }
  return callTypeName;
}

export function planCustomerDeviceAssociation(input: {
  phoneKey: string;
  callType: number;
  durationSeconds: number;
  leadMatchCount: number;
  leadAssignedToActor: boolean;
  dataMatchCount: number;
  dataAllocatedToActor: boolean;
}):
  | { accept: true; callTypeName: CustomerCallTypeName; desk: "lead" | "data_centre" | "ambiguous" }
  | { accept: false } {
  const callTypeName = acceptedCallType(input);
  if (!callTypeName) return { accept: false };
  if (input.leadMatchCount >= 2 || input.dataMatchCount >= 2) return { accept: false };
  if (input.leadMatchCount === 1 && !input.leadAssignedToActor) return { accept: false };
  const lead = input.leadMatchCount === 1 && input.leadAssignedToActor;
  const data = input.dataMatchCount === 1 && input.dataAllocatedToActor;
  if (lead && data) return { accept: true, callTypeName, desk: "ambiguous" };
  if (lead) return { accept: true, callTypeName, desk: "lead" };
  if (data) return { accept: true, callTypeName, desk: "data_centre" };
  return { accept: false };
}

export function planCustomerDeviceCall(input: {
  phoneKey: string;
  callType: number;
  durationSeconds: number;
  matchCount: number;
  assignedToActor: boolean;
}): { accept: true; callTypeName: CustomerCallTypeName } | { accept: false } {
  const plan = planCustomerDeviceAssociation({
    phoneKey: input.phoneKey,
    callType: input.callType,
    durationSeconds: input.durationSeconds,
    leadMatchCount: input.matchCount,
    leadAssignedToActor: input.assignedToActor,
    dataMatchCount: 0,
    dataAllocatedToActor: false,
  });
  if (!plan.accept || plan.desk !== "lead") return { accept: false };
  return { accept: true, callTypeName: plan.callTypeName };
}

export async function listAssignedCustomerKeys(actorUserId: string): Promise<string[]> {
  const secondaryKey = sql.raw(indianMobileKeySql("l.secondary_phone"));
  const dataKey = sql.raw(indianMobileKeySql("ac.phone"));
  const rows = await getDb().execute(sql`
    select key
    from (
      select key,
        count(distinct lead_id) as leads,
        count(distinct record_id) as data_contacts
      from (
        select l.phone_key as key, l.id as lead_id, null::uuid as record_id
        from leads l
        where l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
          and l.deleted_at is null
          and l.assigned_to = ${actorUserId}::uuid
          and l.phone_key ~ '^[6-9][0-9]{9}$'
        union all
        select ${secondaryKey} as key, l.id as lead_id, null::uuid as record_id
        from leads l
        where l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
          and l.deleted_at is null
          and l.assigned_to = ${actorUserId}::uuid
          and ${secondaryKey} is not null
        union all
        select ${dataKey} as key, null::uuid as lead_id, ac.record_id
        from agent_calling_data ac
        where ac.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
          and ac.agent_id = ${actorUserId}::uuid
          and ac.deleted_at is null
          and ${dataKey} is not null
      ) keyed
      where key ~ '^[6-9][0-9]{9}$'
      group by key
    ) counts
    where leads <= 1
      and data_contacts <= 1
      and leads + data_contacts >= 1
  `);
  const list = Array.isArray(rows) ? rows : ((rows as { rows?: unknown[] }).rows ?? []);
  return list.map((row) => String((row as { key: string }).key));
}

async function matchingLeads(phoneKey: string) {
  const secondaryKey = sql.raw(indianMobileKeySql("secondary_phone"));
  return getDb()
    .select({ id: leads.id, phone: leads.phone, assignedTo: leads.assignedTo })
    .from(leads)
    .where(
      and(
        eq(leads.orgId, SINGLE_TENANT_ORG_ID),
        isNull(leads.deletedAt),
        or(eq(leads.phoneKey, phoneKey), sql`${secondaryKey} = ${phoneKey}`),
      ),
    )
    .limit(2);
}

async function matchingAllocatedDataContacts(actorUserId: string, phoneKey: string) {
  const dataKey = sql.raw(indianMobileKeySql("phone"));
  const rows = await getDb().execute(sql`
    select record_id, phone
    from agent_calling_data
    where org_id = ${SINGLE_TENANT_ORG_ID}::uuid
      and agent_id = ${actorUserId}::uuid
      and deleted_at is null
      and ${dataKey} = ${phoneKey}
    limit 2
  `);
  const list = Array.isArray(rows) ? rows : ((rows as { rows?: unknown[] }).rows ?? []);
  return list.map((row) => ({
    recordId: String((row as { record_id: string }).record_id),
    phone: String((row as { phone: string }).phone),
  }));
}

async function markCustomerDeviceSync(userId: string, deviceId: string): Promise<void> {
  const db = getDb();
  const now = new Date();
  const stamp = { lastCallLogSyncAt: now, updatedAt: now };
  const matched = await db
    .update(agentDevices)
    .set(stamp)
    .where(and(eq(agentDevices.userId, userId), eq(agentDevices.deviceId, deviceId)))
    .returning({ id: agentDevices.id });
  if (matched.length > 0) return;
  await db
    .update(agentDevices)
    .set(stamp)
    .where(and(eq(agentDevices.userId, userId), eq(agentDevices.isCurrent, true)));
}

export async function recordCustomerDeviceCalls(input: {
  actorUserId: string;
  deviceId: string;
  calls: CustomerDeviceCallInput[];
}): Promise<{
  accepted: number;
  skipped: number;
  confirmed: boolean;
  acceptedCallLogIds: string[];
  rejectedCallLogIds: string[];
}> {
  const db = getDb();
  const [actor] = await db
    .select({ phone: users.personalPhone, role: users.role })
    .from(users)
    .where(eq(users.id, input.actorUserId))
    .limit(1);
  if (!actor || actor.role !== "agent") {
    return {
      accepted: 0,
      skipped: input.calls.length,
      confirmed: false,
      acceptedCallLogIds: [],
      rejectedCallLogIds: [],
    };
  }
  const personalKey = indianMobileKey(actor.phone);

  let accepted = 0;
  let skipped = 0;
  const acceptedCallLogIds: string[] = [];
  const rejectedCallLogIds: string[] = [];
  for (const call of input.calls.slice(0, 100)) {
    const key = indianMobileKey(call.phoneKey);
    if (!key || key === personalKey) {
      skipped += 1;
      rejectedCallLogIds.push(call.callLogId);
      continue;
    }
    const matches = await matchingLeads(key);
    const dataContacts = await matchingAllocatedDataContacts(input.actorUserId, key);
    const lead = matches[0];
    const dataContact = dataContacts[0];
    const plan = planCustomerDeviceAssociation({
      phoneKey: key,
      callType: call.callType,
      durationSeconds: call.durationSeconds,
      leadMatchCount: matches.length,
      leadAssignedToActor: lead?.assignedTo === input.actorUserId,
      dataMatchCount: dataContacts.length,
      dataAllocatedToActor: dataContacts.length === 1,
    });
    const phoneNumber =
      plan.accept && plan.desk === "data_centre"
        ? dataContact?.phone
        : (lead?.phone ?? dataContact?.phone);
    if (!plan.accept || !phoneNumber) {
      skipped += 1;
      rejectedCallLogIds.push(call.callLogId);
      continue;
    }
    const inserted = await db
      .insert(agentCallLogs)
      .values({
        eventId: `cust:${call.callLogId}`,
        userId: input.actorUserId,
        deviceId: input.deviceId.slice(0, 200),
        callLogId: call.callLogId,
        phoneNumber,
        callType: plan.callTypeName,
        callStartTime: call.startedAt,
        durationSeconds: call.durationSeconds,
      })
      .onConflictDoNothing({ target: [agentCallLogs.userId, agentCallLogs.eventId] })
      .returning({ id: agentCallLogs.id });
    if (inserted.length > 0) {
      accepted += 1;
      acceptedCallLogIds.push(call.callLogId);
    } else {
      skipped += 1;
      rejectedCallLogIds.push(call.callLogId);
    }
  }
  await markCustomerDeviceSync(input.actorUserId, input.deviceId);
  return { accepted, skipped, confirmed: true, acceptedCallLogIds, rejectedCallLogIds };
}
