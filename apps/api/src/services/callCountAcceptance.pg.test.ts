import { createHash } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";

function phase9Url(): string | null {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  } catch {
    return null;
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "5434" ||
    parsed.username !== "propninja_test_runner" ||
    database !== "propninja_phase9_test"
  ) {
    return null;
  }
  return raw;
}

const url = phase9Url();
const ORG = SINGLE_TENANT_ORG_ID;
const RUN = `cc${Date.now().toString(36)}`;
const basePhone = 9600000000 + (Date.now() % 10000);
const stampBase = new Date("2026-12-15T04:30:00.000Z");

function phoneAt(offset: number): string {
  return String(basePhone + offset);
}

function hashPhone(phone: string): string {
  return createHash("sha256").update(phone).digest("hex");
}

describe.skipIf(!url)("phase 9 outgoing call count acceptance", () => {
  let agentId = "";

  afterAll(async () => {
    if (!agentId) return;
    const { sql } = await import("drizzle-orm");
    const { getDb } = await import("../lib/db.js");
    const db = getDb();
    await db.execute(sql`delete from agent_call_logs where user_id = ${agentId}::uuid`);
    await db.execute(sql`delete from call_records where user_id = ${agentId}::uuid`);
    await db.execute(sql`delete from contact_call_logs where agent_id = ${agentId}::uuid`);
    await db.execute(sql`delete from agent_calling_data where agent_id = ${agentId}::uuid`);
    await db.execute(sql`delete from leads where assigned_to = ${agentId}::uuid`);
    await db.execute(sql`delete from contact_pool where notes = ${RUN}`);
    await db.execute(sql`delete from users where id = ${agentId}::uuid`);
  });

  it("reconciles 10/10 lead calls, 10/10 data calls, and combined 40/20/20 at 50%", async () => {
    const { sql } = await import("drizzle-orm");
    const { getDb } = await import("../lib/db.js");
    const { outgoingConnectionRate } = await import("@propninja/types/call-metrics");
    const { partitionCombinedCalls } = await import("../lib/combinedCallStats.js");
    const { loadCombinedCallEvents } = await import("../lib/loadCombinedCallEvents.js");
    const db = getDb();
    const inserted = await db.execute(sql`
      insert into users (org_id, username, email, name, role, is_active)
      values (
        ${ORG}::uuid, ${RUN}, ${`${RUN}@example.test`}, 'Call Count Agent', 'agent', true
      )
      returning id
    `);
    agentId = String(inserted[0]?.id ?? "");
    expect(agentId).toMatch(/^[0-9a-f-]{36}$/);

    const leadPhones = Array.from({ length: 22 }, (_, index) => phoneAt(index));
    const dataPhones = Array.from({ length: 22 }, (_, index) => phoneAt(100 + index));
    await db.execute(sql`
      insert into leads (
        org_id, lead_code, assigned_to, first_name, last_name, phone, lead_status, lead_source
      )
      select
        ${ORG}::uuid,
        ${RUN} || '-l' || n::text,
        ${agentId}::uuid,
        'Count',
        'Lead',
        ${basePhone}::bigint + n,
        'new',
        'referral'
      from generate_series(0, 21) as n
    `);
    await db.execute(sql`
      insert into contact_pool (org_id, name, phone, phone_hash, status, notes)
      select
        ${ORG}::uuid,
        'Count contact',
        (${basePhone + 100}::bigint + n)::text,
        encode(sha256(convert_to((${basePhone + 100}::bigint + n)::text, 'UTF8')), 'hex'),
        'assigned',
        ${RUN}
      from generate_series(0, 21) as n
    `);
    await db.execute(sql`
      insert into agent_calling_data (org_id, contact_pool_id, agent_id, name, phone, status)
      select ${ORG}::uuid, contact_id, ${agentId}::uuid, name, phone, 'pending'
      from contact_pool
      where notes = ${RUN}
    `);

    for (let index = 0; index < 10; index += 1) {
      const at = new Date(stampBase.getTime() + index * 60_000).toISOString();
      await db.execute(sql`
        insert into call_records (
          org_id, user_id, lead_id, phone_number, direction, status, source,
          started_at, duration_seconds, outcome
        )
        select ${ORG}::uuid, ${agentId}::uuid, id, phone, 'outgoing', 'completed', 'mobile-auto',
          ${at}::timestamptz, 30, 'answered'
        from leads
        where assigned_to = ${agentId}::uuid and phone = ${leadPhones[index]}
      `);
    }
    await db.execute(sql`
      insert into call_records (
        org_id, user_id, lead_id, phone_number, direction, status, source,
        started_at, duration_seconds, outcome
      )
      select ${ORG}::uuid, ${agentId}::uuid, id, phone, 'outgoing', 'completed', 'mobile-auto',
        ${stampBase.toISOString()}::timestamptz, 30, 'answered'
      from leads
      where assigned_to = ${agentId}::uuid and phone = ${leadPhones[0]}
    `);
    for (let index = 0; index < 10; index += 1) {
      const at = new Date(stampBase.getTime() + (20 + index) * 60_000).toISOString();
      await db.execute(sql`
        insert into call_records (
          org_id, user_id, lead_id, phone_number, direction, status, source,
          started_at, duration_seconds, outcome
        )
        select ${ORG}::uuid, ${agentId}::uuid, id, phone, 'outgoing', 'completed', 'mobile-auto',
          ${at}::timestamptz, ${index % 3}, 'no_answer'
        from leads
        where assigned_to = ${agentId}::uuid and phone = ${leadPhones[10 + index]}
      `);
    }
    for (let index = 0; index < 10; index += 1) {
      const at = new Date(stampBase.getTime() + (40 + index) * 60_000).toISOString();
      await db.execute(sql`
        insert into contact_call_logs (
          org_id, contact_id, agent_id, called_at, duration_seconds, outcome
        )
        select ${ORG}::uuid, contact_id, ${agentId}::uuid, ${at}::timestamptz, 20, 'not_interested'
        from contact_pool
        where notes = ${RUN} and phone = ${dataPhones[index]}
      `);
    }
    for (let index = 0; index < 10; index += 1) {
      const at = new Date(stampBase.getTime() + (60 + index) * 60_000).toISOString();
      const outcome = index % 2 === 0 ? "no_answer" : "busy";
      await db.execute(sql`
        insert into contact_call_logs (
          org_id, contact_id, agent_id, called_at, duration_seconds, outcome
        )
        select ${ORG}::uuid, contact_id, ${agentId}::uuid, ${at}::timestamptz, 0, ${outcome}
        from contact_pool
        where notes = ${RUN} and phone = ${dataPhones[10 + index]}
      `);
    }
    await db.execute(sql`
      insert into call_records (
        org_id, user_id, lead_id, phone_number, direction, status, source,
        started_at, duration_seconds, outcome
      )
      select ${ORG}::uuid, ${agentId}::uuid, id, phone, 'incoming', 'completed', 'mobile-auto',
        ${new Date(stampBase.getTime() + 90 * 60_000).toISOString()}::timestamptz, 15, 'answered'
      from leads where assigned_to = ${agentId}::uuid and phone = ${leadPhones[20]}
    `);
    await db.execute(sql`
      insert into call_records (
        org_id, user_id, lead_id, phone_number, direction, status, source,
        started_at, duration_seconds, outcome
      )
      select ${ORG}::uuid, ${agentId}::uuid, id, phone, 'incoming', 'missed', 'mobile-auto',
        ${new Date(stampBase.getTime() + 91 * 60_000).toISOString()}::timestamptz, 0, 'missed'
      from leads where assigned_to = ${agentId}::uuid and phone = ${leadPhones[21]}
    `);
    const dataOnlyAt = new Date(stampBase.getTime() + 92 * 60_000).toISOString();
    await db.execute(sql`
      insert into agent_call_logs (
        event_id, user_id, device_id, phone_number, call_type, call_start_time,
        duration_seconds, call_log_id
      ) values (
        ${`${RUN}-dc`}, ${agentId}::uuid, ${`${RUN}-sim1`}, ${dataPhones[20]},
        'OUTGOING', ${dataOnlyAt}::timestamptz, 0, ${`${RUN}-dc-log`}
      )
    `);
    await db.execute(sql`
      insert into agent_call_logs (
        event_id, user_id, device_id, phone_number, call_type, call_start_time,
        duration_seconds, call_log_id
      ) values (
        ${`${RUN}-both`}, ${agentId}::uuid, ${`${RUN}-sim2`}, ${dataPhones[21]},
        'OUTGOING', ${new Date(stampBase.getTime() + 93 * 60_000).toISOString()}::timestamptz,
        4, ${`${RUN}-both-log`}
      )
    `);
    await db.execute(sql`
      update leads
      set secondary_phone = ${dataPhones[21]}
      where assigned_to = ${agentId}::uuid and phone = ${leadPhones[21]}
    `);
    await db.execute(sql`
      insert into agent_call_logs (
        event_id, user_id, device_id, phone_number, call_type, call_start_time,
        duration_seconds, call_log_id
      ) values (
        ${`${RUN}-stranger`}, ${agentId}::uuid, ${`${RUN}-sim1`}, '9699911991',
        'OUTGOING', ${new Date(stampBase.getTime() + 94 * 60_000).toISOString()}::timestamptz,
        40, ${`${RUN}-stranger-log`}
      )
    `);

    const events = await loadCombinedCallEvents(db, {
      from: new Date(stampBase.getTime() - 60_000),
      to: new Date(stampBase.getTime() + 120 * 60_000),
      userIds: [agentId],
      includeDataCalls: true,
      includeDeviceCalls: true,
      includeLeadCalls: true,
      leadLinkedOnly: true,
    });
    const parts = partitionCombinedCalls(events);
    const coreLead = new Set(leadPhones.slice(0, 20));
    const coreData = new Set(dataPhones.slice(0, 20));
    const leadOut = parts.lead.filter(
      (event) => event.direction === "outgoing" && coreLead.has(event.phoneKey ?? ""),
    );
    const dataOut = parts.data.filter(
      (event) => event.direction === "outgoing" && coreData.has(event.phoneKey ?? ""),
    );
    const leadAnswered = leadOut.filter((event) => event.kind === "answered");
    const leadMissed = leadOut.filter((event) => event.kind === "not_connected");
    const dataAnswered = dataOut.filter((event) => event.kind === "answered");
    const dataMissed = dataOut.filter((event) => event.kind === "not_connected");
    const combinedAnswered = leadAnswered.length + dataAnswered.length;
    const combinedMissed = leadMissed.length + dataMissed.length;
    const combinedOutgoing = combinedAnswered + combinedMissed;

    expect(leadAnswered).toHaveLength(10);
    expect(leadMissed).toHaveLength(10);
    expect(leadOut).toHaveLength(20);
    expect(dataAnswered).toHaveLength(10);
    expect(dataMissed).toHaveLength(10);
    expect(dataOut).toHaveLength(20);
    expect(combinedOutgoing).toBe(40);
    expect(combinedAnswered).toBe(20);
    expect(combinedMissed).toBe(20);
    expect(outgoingConnectionRate(combinedAnswered, combinedOutgoing)).toBe(50);
    expect(parts.lead.filter((event) => event.direction === "outgoing")).toHaveLength(20);
    expect(parts.data.filter((event) => event.direction === "outgoing")).toHaveLength(21);
    expect(
      parts.data.filter(
        (event) => event.phoneKey === dataPhones[20] && event.kind === "not_connected",
      ),
    ).toHaveLength(1);
    expect(parts.ambiguous).toHaveLength(1);
    expect(parts.combined.filter((event) => event.direction === "incoming")).toHaveLength(2);
    expect(parts.combined.some((event) => event.phoneKey === "9699911991")).toBe(false);
    expect(hashPhone(leadPhones[0] ?? "")).toHaveLength(64);
  });
});
