import { agentCallLogs, agentDevices, leads, users } from "@propninja/db";
import { deviceCallTypeName, indianMobileKey } from "@propninja/types/call-metrics";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { getDb } from "../lib/db.js";

export type CustomerDeviceCallInput = {
  callLogId: string;
  phoneKey: string;
  callType: number;
  durationSeconds: number;
  startedAt: Date;
};

export function planCustomerDeviceCall(input: {
  phoneKey: string;
  callType: number;
  durationSeconds: number;
  matchCount: number;
  assignedToActor: boolean;
}):
  | { accept: true; callTypeName: "INCOMING" | "OUTGOING" | "MISSED" | "REJECTED" }
  | { accept: false } {
  const key = indianMobileKey(input.phoneKey);
  const callTypeName = deviceCallTypeName(input.callType);
  if (!key || !callTypeName) return { accept: false };
  if (
    !Number.isInteger(input.durationSeconds) ||
    input.durationSeconds < 0 ||
    input.durationSeconds > 14400
  ) {
    return { accept: false };
  }
  if (input.matchCount !== 1 || !input.assignedToActor) return { accept: false };
  return { accept: true, callTypeName };
}

export async function listAssignedCustomerKeys(actorUserId: string): Promise<string[]> {
  const rows = await getDb().execute(sql`
    select key
    from (
      select l.phone_key as key
      from leads l
      where l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and l.deleted_at is null
        and l.assigned_to = ${actorUserId}::uuid
        and l.phone_key is not null
      union all
      select right(regexp_replace(coalesce(l.secondary_phone, ''), '[^0-9]', '', 'g'), 10) as key
      from leads l
      where l.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and l.deleted_at is null
        and l.assigned_to = ${actorUserId}::uuid
        and length(regexp_replace(coalesce(l.secondary_phone, ''), '[^0-9]', '', 'g')) in (10, 11, 12)
        and (
          length(regexp_replace(coalesce(l.secondary_phone, ''), '[^0-9]', '', 'g')) = 10
          or (
            length(regexp_replace(coalesce(l.secondary_phone, ''), '[^0-9]', '', 'g')) = 11
            and regexp_replace(coalesce(l.secondary_phone, ''), '[^0-9]', '', 'g') like '0%'
          )
          or (
            length(regexp_replace(coalesce(l.secondary_phone, ''), '[^0-9]', '', 'g')) = 12
            and regexp_replace(coalesce(l.secondary_phone, ''), '[^0-9]', '', 'g') like '91%'
          )
        )
    ) keys
    where key ~ '^[6-9][0-9]{9}$'
    group by key
    having count(*) = 1
  `);
  const list = Array.isArray(rows) ? rows : ((rows as { rows?: unknown[] }).rows ?? []);
  return list.map((row) => String((row as { key: string }).key));
}

async function matchingLeads(phoneKey: string) {
  return getDb()
    .select({ id: leads.id, phone: leads.phone, assignedTo: leads.assignedTo })
    .from(leads)
    .where(
      and(
        eq(leads.orgId, SINGLE_TENANT_ORG_ID),
        isNull(leads.deletedAt),
        or(
          eq(leads.phoneKey, phoneKey),
          sql`(
            right(regexp_replace(coalesce(${leads.secondaryPhone}, ''), '[^0-9]', '', 'g'), 10) = ${phoneKey}
            and (
              length(regexp_replace(coalesce(${leads.secondaryPhone}, ''), '[^0-9]', '', 'g')) = 10
              or (
                length(regexp_replace(coalesce(${leads.secondaryPhone}, ''), '[^0-9]', '', 'g')) = 11
                and regexp_replace(coalesce(${leads.secondaryPhone}, ''), '[^0-9]', '', 'g') like '0%'
              )
              or (
                length(regexp_replace(coalesce(${leads.secondaryPhone}, ''), '[^0-9]', '', 'g')) = 12
                and regexp_replace(coalesce(${leads.secondaryPhone}, ''), '[^0-9]', '', 'g') like '91%'
              )
            )
          )`,
        ),
      ),
    )
    .limit(2);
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
}): Promise<{ accepted: number; skipped: number; confirmed: boolean }> {
  const db = getDb();
  const [actor] = await db
    .select({ phone: users.personalPhone, role: users.role })
    .from(users)
    .where(eq(users.id, input.actorUserId))
    .limit(1);
  if (!actor || actor.role !== "agent") {
    return { accepted: 0, skipped: input.calls.length, confirmed: false };
  }
  const personalKey = indianMobileKey(actor.phone);

  let accepted = 0;
  let skipped = 0;
  for (const call of input.calls.slice(0, 100)) {
    const key = indianMobileKey(call.phoneKey);
    if (!key || key === personalKey) {
      skipped += 1;
      continue;
    }
    const matches = await matchingLeads(key);
    const lead = matches[0];
    const plan = planCustomerDeviceCall({
      phoneKey: key,
      callType: call.callType,
      durationSeconds: call.durationSeconds,
      matchCount: matches.length,
      assignedToActor: lead?.assignedTo === input.actorUserId,
    });
    if (!plan.accept || !lead?.phone) {
      skipped += 1;
      continue;
    }
    const inserted = await db
      .insert(agentCallLogs)
      .values({
        eventId: `cust:${call.callLogId}`,
        userId: input.actorUserId,
        deviceId: input.deviceId.slice(0, 200),
        callLogId: call.callLogId,
        phoneNumber: lead.phone,
        callType: plan.callTypeName,
        callStartTime: call.startedAt,
        durationSeconds: call.durationSeconds,
      })
      .onConflictDoNothing({ target: [agentCallLogs.userId, agentCallLogs.eventId] })
      .returning({ id: agentCallLogs.id });
    if (inserted.length > 0) accepted += 1;
    else skipped += 1;
  }
  await markCustomerDeviceSync(input.actorUserId, input.deviceId);
  return { accepted, skipped, confirmed: true };
}
