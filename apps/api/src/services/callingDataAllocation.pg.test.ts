import { afterAll, beforeAll, describe, expect, it } from "vitest";

const dedicatedDatabaseUrl = process.env.CALLING_DATA_DATABASE_URL?.trim();
if (dedicatedDatabaseUrl) process.env.DATABASE_URL = dedicatedDatabaseUrl;
const databaseUrl = process.env.DATABASE_URL ?? "";
const target = new URL(databaseUrl);
const databaseName = target.pathname.replace(/^\//, "");
if (
  target.hostname !== "127.0.0.1" ||
  target.port !== "5434" ||
  target.username !== "propninja_test_runner" ||
  !/(_dev|_test|_ci)$/.test(databaseName) ||
  databaseName === "propninja"
) {
  throw new Error("refusing to run the calling-data test against this database");
}

const { sql } = await import("drizzle-orm");
const { Hono } = await import("hono");
const { getDb } = await import("../lib/db.js");
const { partitionCombinedCalls } = await import("../lib/combinedCallStats.js");
const { loadCombinedCallEvents } = await import("../lib/loadCombinedCallEvents.js");
const { callingDataWorkspaceRoutes } = await import("../routes/callingDataWorkspace.js");
const { logOutcome } = await import("./callingDataService.js");
const { requestCallingData, teamCallingQuota } = await import("./contactPoolService.js");
const { leadService } = await import("./leadService.js");

const ORG = "00000000-0000-0000-0000-0000000000aa";
const RUN = `dcq${Date.now().toString(36)}`;
const BEFORE_IST_MIDNIGHT = new Date("2026-06-15T18:29:00.000Z");
const AFTER_IST_MIDNIGHT = new Date("2026-06-15T18:31:00.000Z");

let phoneCursor = 9_700_000_000 + (Date.now() % 1_000_000);
const userIds: string[] = [];

function nextPhones(count: number) {
  const start = phoneCursor;
  phoneCursor += count;
  return start;
}

async function insertContacts(count: number) {
  const start = nextPhones(count);
  await getDb().execute(sql`
    INSERT INTO contact_pool (org_id, name, phone, phone_hash, status, notes)
    SELECT
      ${ORG}::uuid,
      'DCQ contact',
      n::text,
      encode(sha256(convert_to(n::text, 'UTF8')), 'hex'),
      'unassigned',
      ${RUN}
    FROM generate_series(${start}::bigint, ${(start + count - 1).toString()}::bigint) AS n
  `);
}

async function insertUser(role: "agent" | "manager", suffix: string) {
  const rows = await getDb().execute(sql`
    INSERT INTO users (org_id, username, email, name, role, is_active)
    VALUES (
      ${ORG}::uuid,
      ${`${RUN}-${suffix}`},
      ${`${RUN}-${suffix}@example.test`},
      ${`DCQ ${suffix}`},
      ${role},
      true
    )
    RETURNING id
  `);
  const id = String(rows[0]?.id ?? "");
  userIds.push(id);
  return id;
}

async function allocatedCount(agentId: string) {
  const rows = await getDb().execute(sql`
    SELECT count(*)::int AS n
    FROM agent_calling_data
    WHERE agent_id = ${agentId}::uuid AND deleted_at IS NULL
  `);
  return Number(rows[0]?.n ?? 0);
}

async function contactIdsFor(agentId: string) {
  const rows = await getDb().execute(sql`
    SELECT contact_pool_id
    FROM agent_calling_data
    WHERE agent_id = ${agentId}::uuid
  `);
  return rows.map((row) => String(row.contact_pool_id));
}

describe("calling data allocation and conversion", () => {
  beforeAll(async () => {
    const [live] = await getDb().execute(sql`
      SELECT current_database() AS name, inet_server_port() AS port, host(inet_server_addr()) AS host
    `);
    if (String(live?.name) !== "propninja_final_phase9_test" || Number(live?.port) !== 5434) {
      throw new Error("connected database is not the isolated phase 9 test database");
    }
    if (String(live?.host) !== "127.0.0.1") {
      throw new Error("connected database host is not loopback");
    }
    const [pool] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM contact_pool WHERE org_id = ${ORG}::uuid AND status = 'unassigned'
    `);
    if (Number(pool?.n ?? 0) !== 0) {
      throw new Error("phase9 calling inventory is not empty; refusing to allocate");
    }
    await getDb().execute(sql`
      INSERT INTO organizations (id, name, slug)
      VALUES (${ORG}::uuid, 'Final phase 9', 'final-phase9')
      ON CONFLICT (id) DO NOTHING
    `);
  });

  afterAll(async () => {
    const db = getDb();
    const ids = userIds.filter(Boolean);
    if (ids.length === 0) return;
    await db.execute(sql`
      DELETE FROM contact_call_logs WHERE agent_id = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
    `);
    await db.execute(sql`
      DELETE FROM lead_assignment_escalations
      WHERE lead_id IN (SELECT id FROM leads WHERE source_agent_id = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)}))
    `);
    await db.execute(sql`
      DELETE FROM lead_activities
      WHERE lead_id IN (
        SELECT id FROM leads
        WHERE source_agent_id = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
          OR assigned_to = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
          OR first_name = 'DCQ'
      )
    `);
    await db.execute(sql`
      DELETE FROM call_records
      WHERE user_id = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
    `);
    await db.execute(sql`
      DELETE FROM leads
      WHERE source_agent_id = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
        OR assigned_to = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
        OR first_name = 'DCQ'
    `);
    await db.execute(sql`
      DELETE FROM agent_calling_data
      WHERE agent_id = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
    `);
    await db.execute(sql`
      DELETE FROM agent_data_requests
      WHERE agent_id = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
    `);
    await db.execute(sql`
      DELETE FROM agent_daily_limits
      WHERE agent_id = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
    `);
    await db.execute(sql`DELETE FROM contact_pool WHERE notes = ${RUN}`);
    await db.execute(sql`
      DELETE FROM users
      WHERE id = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
    `);
  });

  it("allocates 100, stops at the daily cap, and keeps a second request idempotent", async () => {
    const agentId = await insertUser("agent", "full");
    await insertContacts(100);
    const key = `${RUN}-full`;
    const [first, retry] = await Promise.all([
      requestCallingData({ agentId, filters: {}, idempotencyKey: key }),
      requestCallingData({ agentId, filters: {}, idempotencyKey: key }),
    ]);
    expect(first.contactsAssigned + retry.contactsAssigned).toBeGreaterThan(0);
    expect(await allocatedCount(agentId)).toBe(100);
    const [quota] = await getDb().execute(sql`
      SELECT contacts_requested_today
      FROM agent_daily_limits
      WHERE agent_id = ${agentId}::uuid
    `);
    expect(Number(quota?.contacts_requested_today ?? 0)).toBe(100);
    const replay = await requestCallingData({ agentId, filters: {}, idempotencyKey: key });
    expect(replay.contactsAssigned).toBe(100);
    expect(await allocatedCount(agentId)).toBe(100);
    const denied = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-full-stop`,
    });
    expect(denied.contactsAssigned).toBe(0);
    expect(denied.denialReason).toBe("Daily allocation limit reached: 100/100");
    const [leads] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM leads WHERE assigned_to = ${agentId}::uuid
    `);
    expect(Number(leads?.n ?? 0)).toBe(0);
  });

  it("allocates at most the remaining quota after 60 and then stops", async () => {
    const agentId = await insertUser("agent", "partial-quota");
    await getDb().execute(sql`
      INSERT INTO agent_daily_limits (
        org_id, agent_id, date, contacts_requested_today, contacts_called_today, max_daily_limit
      ) VALUES (
        ${ORG}::uuid, ${agentId}::uuid, (timezone('Asia/Kolkata', now()))::date, 60, 0, 100
      )
    `);
    await insertContacts(40);
    const result = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-forty`,
    });
    expect(result.contactsAssigned).toBe(40);
    expect(result.message).toContain("Remaining daily quota: 0");
    expect(await allocatedCount(agentId)).toBe(40);
    const denied = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-forty-stop`,
    });
    expect(denied.denialReason).toBe("Daily allocation limit reached: 100/100");
  });

  it("gives two agents distinct contacts", async () => {
    const left = await insertUser("agent", "left");
    const right = await insertUser("agent", "right");
    await insertContacts(200);
    const [a, b] = await Promise.all([
      requestCallingData({ agentId: left, filters: {}, idempotencyKey: `${RUN}-left` }),
      requestCallingData({ agentId: right, filters: {}, idempotencyKey: `${RUN}-right` }),
    ]);
    expect(a.contactsAssigned).toBe(100);
    expect(b.contactsAssigned).toBe(100);
    const leftIds = new Set(await contactIdsFor(left));
    const rightIds = await contactIdsFor(right);
    expect(leftIds.size).toBe(100);
    expect(rightIds).toHaveLength(100);
    expect(rightIds.some((id) => leftIds.has(id))).toBe(false);
  });

  it("allocates only the remaining inventory and reports the leftover quota", async () => {
    const agentId = await insertUser("agent", "inventory");
    await insertContacts(25);
    const result = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-twenty-five`,
    });
    expect(result.contactsAssigned).toBe(25);
    expect(result.message).toContain("Remaining daily quota: 75");
  });

  it("reports an empty inventory without assigning anything", async () => {
    const agentId = await insertUser("agent", "empty");
    const result = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-empty`,
    });
    expect(result.contactsAssigned).toBe(0);
    expect(result.denialReason).toBe("No eligible calling data is currently available.");
    expect(await allocatedCount(agentId)).toBe(0);
  });

  it("resets only the IST quota window and keeps yesterday's allocation", async () => {
    const agentId = await insertUser("agent", "ist");
    await insertContacts(1);
    const first = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-ist-day`,
      now: BEFORE_IST_MIDNIGHT,
    });
    expect(first.contactsAssigned).toBe(1);
    await insertContacts(1);
    const second = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-ist-next`,
      now: AFTER_IST_MIDNIGHT,
    });
    expect(second.contactsAssigned).toBe(1);
    const rows = await getDb().execute(sql`
      SELECT date::text AS date, contacts_requested_today
      FROM agent_daily_limits
      WHERE agent_id = ${agentId}::uuid
      ORDER BY date
    `);
    expect(rows.map((row) => String(row.date))).toEqual(["2026-06-15", "2026-06-16"]);
    expect(rows.map((row) => Number(row.contacts_requested_today))).toEqual([1, 1]);
    expect(await allocatedCount(agentId)).toBe(2);
  });

  it("creates one qualified lead on Interested and does not duplicate a retry", async () => {
    const agentId = await insertUser("agent", "convert");
    await insertContacts(1);
    const assigned = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-convert`,
    });
    const recordId = assigned.contacts[0]?.recordId;
    expect(recordId).toBeTruthy();
    const followUpAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    await expect(
      logOutcome({
        agentId,
        recordId: String(recordId),
        outcome: "interested",
        followUpAt: new Date(Date.now() - 60_000).toISOString(),
        notes: "too early",
      }),
    ).rejects.toThrow(/future follow-up/);
    const [stillCalling] = await getDb().execute(sql`
      SELECT deleted_at FROM agent_calling_data WHERE record_id = ${String(recordId)}::uuid
    `);
    expect(stillCalling?.deleted_at ?? null).toBeNull();
    const created = await logOutcome({
      agentId,
      recordId: String(recordId),
      outcome: "interested",
      followUpAt,
      notes: "site follow-up",
    });
    expect(created.leadCode).toBeTruthy();
    const again = await logOutcome({
      agentId,
      recordId: String(recordId),
      outcome: "interested",
      followUpAt,
    });
    expect(again.leadCode).toBe(created.leadCode);
    const leads = await getDb().execute(sql`
      SELECT lead_status, lead_source, assigned_to, next_followup_at, source_contact_pool_id
      FROM leads
      WHERE source_agent_id = ${agentId}::uuid AND deleted_at IS NULL
    `);
    expect(leads).toHaveLength(1);
    expect(String(leads[0]?.lead_status)).toBe("qualified");
    expect(String(leads[0]?.lead_source)).toBe("calling_data");
    expect(String(leads[0]?.assigned_to)).toBe(agentId);
    expect(leads[0]?.next_followup_at).toBeTruthy();
    expect(leads[0]?.source_contact_pool_id).toBeTruthy();
    const [pool] = await getDb().execute(sql`
      SELECT status FROM contact_pool
      WHERE contact_id = ${String(leads[0]?.source_contact_pool_id)}::uuid
    `);
    expect(String(pool?.status)).toBe("interested");
    const [calls] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM call_records WHERE user_id = ${agentId}::uuid
    `);
    expect(Number(calls?.n ?? 0)).toBe(0);
  });

  it("keeps an existing lead owner and records a re-enquiry", async () => {
    const ownerId = await insertUser("agent", "owner");
    const agentId = await insertUser("agent", "enquiry");
    const owned = await getDb().execute(sql`
      INSERT INTO leads (
        org_id, lead_code, assigned_to, first_name, last_name, phone, lead_status, lead_source
      ) VALUES (
        ${ORG}::uuid, ${`${RUN}-owned`}, ${ownerId}::uuid, 'DCQ', 'Owner',
        ${String(nextPhones(1))}, 'qualified', 'referral'
      )
      RETURNING id, assigned_to
    `);
    await insertContacts(1);
    const assigned = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-enquiry`,
    });
    const recordId = String(assigned.contacts[0]?.recordId);
    await getDb().execute(sql`
      UPDATE leads
      SET secondary_phone = (
        SELECT phone FROM agent_calling_data WHERE record_id = ${recordId}::uuid
      )
      WHERE id = ${String(owned[0]?.id)}::uuid
    `);
    const result = await logOutcome({
      agentId,
      recordId,
      outcome: "interested",
      followUpAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
    expect(result.leadId).toBeNull();
    expect(result.leadCode).toBeNull();
    expect(result.message).toBe("This customer is already in the CRM.");
    const [owner] = await getDb().execute(sql`
      SELECT assigned_to FROM leads WHERE id = ${String(owned[0]?.id)}::uuid
    `);
    expect(String(owner?.assigned_to)).toBe(ownerId);
    const [created] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM leads WHERE source_agent_id = ${agentId}::uuid
    `);
    expect(Number(created?.n ?? 0)).toBe(0);
    const [activity] = await getDb().execute(sql`
      SELECT count(*)::int AS n
      FROM lead_activities
      WHERE lead_id = ${String(owned[0]?.id)}::uuid
        AND metadata->>'kind' = 're_enquiry'
        AND metadata->>'source' = 'calling_data'
    `);
    expect(Number(activity?.n ?? 0)).toBe(1);
  });

  it("leaves not interested and callback contacts out of leads", async () => {
    const agentId = await insertUser("agent", "stay");
    await insertContacts(2);
    const assigned = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-stay`,
    });
    const [first, second] = assigned.contacts;
    await logOutcome({
      agentId,
      recordId: String(first?.recordId),
      outcome: "not_interested",
    });
    await expect(
      logOutcome({
        agentId,
        recordId: String(first?.recordId),
        outcome: "not_interested",
      }),
    ).rejects.toThrow(/already has a saved outcome/);
    await logOutcome({
      agentId,
      recordId: String(second?.recordId),
      outcome: "callback",
      callbackTime: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    });
    const rows = await getDb().execute(sql`
      SELECT status, deleted_at IS NOT NULL AS removed, deleted_reason
      FROM agent_calling_data
      WHERE agent_id = ${agentId}::uuid
      ORDER BY assigned_at
    `);
    expect(String(rows[0]?.status)).toBe("not_interested");
    expect(rows[0]?.removed).toBe(true);
    expect(String(rows[0]?.deleted_reason)).toBe("not_interested");
    expect(String(rows[1]?.status)).toBe("callback");
    expect(rows[1]?.removed).toBe(false);
    const [leads] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM leads WHERE source_agent_id = ${agentId}::uuid OR assigned_to = ${agentId}::uuid
    `);
    expect(Number(leads?.n ?? 0)).toBe(0);
    const [logs] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM contact_call_logs
      WHERE agent_id = ${agentId}::uuid AND outcome = 'not_interested'
    `);
    expect(Number(logs?.n ?? 0)).toBe(1);
  });

  it("counts one physical call once across data, lead, and combined reports", async () => {
    const agentId = await insertUser("agent", "report");
    await insertContacts(1);
    const assigned = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-report`,
    });
    const recordId = String(assigned.contacts[0]?.recordId);
    const converted = await logOutcome({
      agentId,
      recordId,
      outcome: "interested",
      followUpAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
    await getDb().execute(sql`
      INSERT INTO call_records (
        org_id, user_id, lead_id, phone_number, direction, status, source, started_at, duration_seconds
      )
      SELECT
        ${ORG}::uuid,
        ${agentId}::uuid,
        l.id,
        p.phone,
        'outgoing',
        'completed',
        'web-manual',
        c.called_at,
        c.duration_seconds
      FROM contact_call_logs c
      JOIN contact_pool p ON p.contact_id = c.contact_id
      JOIN leads l ON l.id = ${String(converted.leadId)}::uuid
      WHERE c.record_id = ${recordId}::uuid
    `);
    const from = new Date(Date.now() - 60 * 60 * 1000);
    const to = new Date(Date.now() + 60 * 60 * 1000);
    const events = await loadCombinedCallEvents(getDb(), {
      from,
      to,
      userIds: [agentId],
      includeDataCalls: true,
      includeDeviceCalls: true,
      includeLeadCalls: true,
      leadLinkedOnly: true,
    });
    const parts = partitionCombinedCalls(events);
    expect(parts.data).toHaveLength(1);
    expect(parts.lead).toHaveLength(0);
    expect(parts.combined).toHaveLength(1);
    expect(parts.ambiguous).toHaveLength(0);
  });

  it("keeps converted Data Centre calls out of the Leads totals", async () => {
    const agentId = await insertUser("agent", "exclusive");
    await insertContacts(4);
    const contacts = await getDb().execute(sql`
      SELECT contact_id, phone
      FROM contact_pool
      WHERE notes = ${RUN}
      ORDER BY phone DESC
      LIMIT 4
    `);
    const leadRows = await getDb().execute(sql`
      INSERT INTO leads (
        org_id, lead_code, assigned_to, first_name, last_name, phone, lead_status, lead_source
      )
      SELECT
        ${ORG}::uuid,
        ${`${RUN}-ex-`} || n::text,
        ${agentId}::uuid,
        'Exclusive',
        'Lead',
        (9800000000 + n)::text,
        'new',
        'referral'
      FROM generate_series(1, 8) AS n
      RETURNING id, phone
    `);
    expect(leadRows).toHaveLength(8);
    const base = new Date("2026-12-15T04:30:00.000Z");
    const stamp = (minutes: number) => new Date(base.getTime() + minutes * 60_000).toISOString();
    const dataPlan = [
      { phone: String(contacts[0]?.phone), seconds: 100, outcome: "interested", minute: 0 },
      { phone: String(contacts[1]?.phone), seconds: 0, outcome: "no_answer", minute: 10 },
      { phone: String(contacts[2]?.phone), seconds: 80, outcome: "interested", minute: 20 },
    ];
    for (const row of dataPlan) {
      await getDb().execute(sql`
        INSERT INTO contact_call_logs (org_id, contact_id, agent_id, called_at, duration_seconds, outcome)
        SELECT ${ORG}::uuid, contact_id, ${agentId}::uuid, ${stamp(row.minute)}::timestamptz,
               ${row.seconds}, ${row.outcome}
        FROM contact_pool
        WHERE phone = ${row.phone} AND notes = ${RUN}
      `);
    }
    await getDb().execute(sql`
      INSERT INTO call_records (
        org_id, user_id, lead_id, phone_number, direction, status, source, started_at, duration_seconds, outcome
      )
      VALUES (
        ${ORG}::uuid, ${agentId}::uuid, ${String(leadRows[0]?.id)}::uuid, ${dataPlan[2]?.phone},
        'outgoing', 'completed', 'web-manual', ${stamp(20)}::timestamptz, 80, 'answered'
      )
    `);
    const leadPlan = [
      { index: 1, direction: "incoming", status: "completed", seconds: 50, minute: 30 },
      { index: 2, direction: "incoming", status: "missed", seconds: 0, minute: 40 },
      { index: 3, direction: "outgoing", status: "completed", seconds: 120, minute: 50 },
      { index: 4, direction: "outgoing", status: "completed", seconds: 90, minute: 60 },
      { index: 5, direction: "outgoing", status: "failed", seconds: 0, minute: 70 },
      { index: 6, direction: "outgoing", status: "completed", seconds: 70, minute: 80 },
      { index: 7, direction: "outgoing", status: "completed", seconds: 45, minute: 90 },
    ];
    for (const row of leadPlan) {
      const lead = leadRows[row.index];
      await getDb().execute(sql`
        INSERT INTO call_records (
          org_id, user_id, lead_id, phone_number, direction, status, source, started_at, duration_seconds, outcome
        ) VALUES (
          ${ORG}::uuid,
          ${agentId}::uuid,
          ${String(lead?.id)}::uuid,
          ${String(lead?.phone)},
          ${row.direction},
          ${row.status},
          'web-manual',
          ${stamp(row.minute)}::timestamptz,
          ${row.seconds},
          ${row.status === "completed" ? "answered" : "no_answer"}
        )
      `);
    }
    await getDb().execute(sql`
      INSERT INTO leads (
        org_id, lead_code, assigned_to, first_name, last_name, phone, lead_status, lead_source
      ) VALUES (
        ${ORG}::uuid, ${`${RUN}-amb`}, ${agentId}::uuid, 'Ambiguous', 'Lead', ${String(contacts[3]?.phone)},
        'new', 'referral'
      )
    `);
    await getDb().execute(sql`
      INSERT INTO agent_call_logs (
        event_id, user_id, device_id, phone_number, call_type, call_start_time, duration_seconds, call_log_id
      ) VALUES (
        ${`${RUN}-amb`},
        ${agentId}::uuid,
        ${`${RUN}-device`},
        ${String(contacts[3]?.phone)},
        'OUTGOING',
        ${stamp(100)}::timestamptz,
        30,
        ${`${RUN}-amb`}
      )
    `);

    const events = await loadCombinedCallEvents(getDb(), {
      from: new Date(base.getTime() - 60_000),
      to: new Date(base.getTime() + 3 * 60 * 60 * 1000),
      userIds: [agentId],
      includeDataCalls: true,
      includeDeviceCalls: true,
      includeLeadCalls: true,
      leadLinkedOnly: true,
    });
    const parts = partitionCombinedCalls(events);
    const { aggregateCombinedCalls } = await import("../lib/combinedCallStats.js");
    const data = aggregateCombinedCalls(parts.data).totals;
    const lead = aggregateCombinedCalls(parts.lead).totals;
    const combined = aggregateCombinedCalls(parts.combined).totals;
    // The handset row matches the owned lead. The same number is only in the
    // unassigned pool, and an active lead cannot also be allocated calling
    // data, so the row is a sales call rather than an ambiguous desk.
    expect(parts.data).toHaveLength(3);
    expect(parts.lead).toHaveLength(8);
    expect(parts.combined).toHaveLength(11);
    expect(parts.ambiguous).toHaveLength(0);
    expect(data.totalCalls + lead.totalCalls).toBe(combined.totalCalls);
    expect(data.incomingTotal + lead.incomingTotal).toBe(combined.incomingTotal);
    expect(data.outgoingTotal + lead.outgoingTotal).toBe(combined.outgoingTotal);
    expect(data.outgoingAnswered + lead.outgoingAnswered).toBe(combined.outgoingAnswered);
    expect(data.outgoingNotConnected + lead.outgoingNotConnected).toBe(
      combined.outgoingNotConnected,
    );
    expect(data.incomingAnswered + lead.incomingAnswered).toBe(combined.incomingAnswered);
    expect(data.totalTalkTimeSeconds + lead.totalTalkTimeSeconds).toBe(
      combined.totalTalkTimeSeconds,
    );
    expect(combined.totalTalkTimeSeconds).toBe(585);
  });

  it("persists each of 50 lead and calling-data status saves on the first attempt", async () => {
    const agentId = await insertUser("agent", "fifty");
    await getDb().execute(sql`
      UPDATE contact_pool
      SET status = 'invalid'
      WHERE notes = ${RUN} AND status = 'unassigned'
    `);
    const leadStart = nextPhones(50);
    const leadRows = await getDb().execute(sql`
      INSERT INTO leads (
        org_id, lead_code, assigned_to, first_name, last_name, phone, lead_status, lead_source
      )
      SELECT
        ${ORG}::uuid,
        ${RUN} || '-' || n::text,
        ${agentId}::uuid,
        'DCQ',
        'Status',
        n::text,
        'new',
        'referral'
      FROM generate_series(${leadStart}::bigint, ${(leadStart + 49).toString()}::bigint) AS n
      RETURNING id
    `);
    expect(leadRows).toHaveLength(50);
    const followUpAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    for (let index = 0; index < leadRows.length; index += 1) {
      const updated = await leadService.updateLead({
        leadId: String(leadRows[index]?.id),
        actingUserId: agentId,
        payload: {
          leadStatus: "contacted",
          nextFollowupAt: followUpAt,
          notes: `DCQ status ${index}`,
        },
      });
      expect(updated?.leadStatus).toBe("contacted");
      expect(updated?.notes).toBe(`DCQ status ${index}`);
    }
    const savedLeads = await getDb().execute(sql`
      SELECT lead_status, notes, next_followup_at IS NOT NULL AS has_follow_up
      FROM leads
      WHERE assigned_to = ${agentId}::uuid AND first_name = 'DCQ' AND deleted_at IS NULL
    `);
    expect(savedLeads).toHaveLength(50);
    expect(
      savedLeads.every(
        (row) => String(row.lead_status) === "contacted" && row.has_follow_up === true,
      ),
    ).toBe(true);
    expect(new Set(savedLeads.map((row) => String(row.notes))).size).toBe(50);

    await insertContacts(50);
    const assigned = await requestCallingData({
      agentId,
      filters: {},
      idempotencyKey: `${RUN}-fifty`,
    });
    expect(assigned.contacts).toHaveLength(50);
    const callbackTime = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    for (let index = 0; index < assigned.contacts.length; index += 1) {
      const saved = await logOutcome({
        agentId,
        recordId: String(assigned.contacts[index]?.recordId),
        outcome: "callback",
        notes: `DCQ outcome ${index}`,
        callbackTime,
      });
      expect(saved.callingStatus).toBe("callback");
    }
    const savedCalls = await getDb().execute(sql`
      SELECT status, call_notes, callback_scheduled_at IS NOT NULL AS has_callback
      FROM agent_calling_data
      WHERE agent_id = ${agentId}::uuid
    `);
    expect(savedCalls).toHaveLength(50);
    expect(
      savedCalls.every((row) => String(row.status) === "callback" && row.has_callback === true),
    ).toBe(true);
    expect(new Set(savedCalls.map((row) => String(row.call_notes))).size).toBe(50);
    const [logs] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM contact_call_logs WHERE agent_id = ${agentId}::uuid
    `);
    expect(Number(logs?.n ?? 0)).toBe(50);
  });

  it("does not return customer contact fields to a manager", async () => {
    const manager = new Hono();
    manager.use("*", async (c, next) => {
      c.set("authUser", {
        id: "00000000-0000-0000-0000-000000000099",
        role: "manager",
        email: "manager@example.test",
        name: "Manager",
      });
      await next();
    });
    manager.route("/api/calling-data", callingDataWorkspaceRoutes);
    const allowed = await manager.request("/api/calling-data/team");
    expect(allowed.status).toBe(200);
    const body = await allowed.json();
    expect(JSON.stringify(Object.keys(body.data ?? body))).not.toMatch(/phone|email|alternate/i);

    const agent = new Hono();
    agent.use("*", async (c, next) => {
      c.set("authUser", {
        id: "00000000-0000-0000-0000-000000000098",
        role: "agent",
        email: "agent@example.test",
        name: "Agent",
      });
      await next();
    });
    agent.route("/api/calling-data", callingDataWorkspaceRoutes);
    const denied = await agent.request("/api/calling-data/team");
    expect(denied.status).toBe(403);

    const quota = await teamCallingQuota();
    expect(
      quota.agents.every(
        (agent) =>
          Object.keys(agent)
            .join(",")
            .match(/phone|email|alternate/i) == null,
      ),
    ).toBe(true);
  });
});
