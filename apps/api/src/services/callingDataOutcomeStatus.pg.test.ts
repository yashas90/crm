import { afterAll, beforeAll, describe, expect, it } from "vitest";

const dedicatedDatabaseUrl = process.env.JOURNAL_DATABASE_URL?.trim();
if (dedicatedDatabaseUrl) process.env.DATABASE_URL = dedicatedDatabaseUrl;
const databaseUrl = process.env.DATABASE_URL ?? "";
let isolated = false;
try {
  const target = new URL(databaseUrl);
  const databaseName = decodeURIComponent(target.pathname.replace(/^\//, ""));
  isolated =
    target.hostname === "127.0.0.1" &&
    target.port === "5434" &&
    target.username === "propninja_test_runner" &&
    databaseName === "propninja_final_journal_test";
} catch {
  isolated = false;
}

const loaded = isolated
  ? await Promise.all([
      import("drizzle-orm"),
      import("../lib/db.js"),
      import("./callingDataService.js"),
      import("./contactPoolService.js"),
      import("./dataCentreCallingService.js"),
      import("./personalSimCallingService.js"),
    ])
  : null;

describe.skipIf(!isolated)("data centre outcome status persistence", () => {
  if (!loaded) return;
  const sql = loaded[0].sql;
  const getDb = loaded![1].getDb;
  const logOutcome = loaded![2].logOutcome;
  const callingStats = loaded![2].callingStats;
  const listCallingData = loaded![2].listCallingData;
  const listAgentLeads = loaded![2].listAgentLeads;
  const requestCallingData = loaded![3].requestCallingData;
  const createDataCentreCallSession = loaded![4].createDataCentreCallSession;
  const PersonalSimCallingError = loaded![5].PersonalSimCallingError;

  const ORG = "00000000-0000-0000-0000-0000000000aa";
  const RUN = `dcstatus${Date.now().toString(36)}`;
  const OUTCOMES = ["not_interested", "callback", "no_answer", "busy", "invalid", "dnc"] as const;
  const followUpAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  let ownerId = "";
  let strangerId = "";
  let deviceId = "";

  async function cleanup() {
    const db = getDb();
    const users = sql`(SELECT id FROM users WHERE username LIKE 'dcstatus%')`;
    const leads = sql`(SELECT id FROM leads WHERE source_agent_id IN ${users} OR assigned_to IN ${users} OR first_name = 'DCSTATUS')`;
    await db.execute(sql`DELETE FROM call_records WHERE user_id IN ${users}`);
    await db.execute(sql`DELETE FROM call_attempt_sessions WHERE actor_user_id IN ${users}`);
    await db.execute(sql`DELETE FROM contact_call_logs WHERE agent_id IN ${users}`);
    await db.execute(sql`DELETE FROM lead_assignment_escalations WHERE lead_id IN ${leads}`);
    await db.execute(
      sql`DELETE FROM lead_activities WHERE lead_id IN ${leads} OR user_id IN ${users}`,
    );
    await db.execute(sql`DELETE FROM notifications WHERE user_id IN ${users}`);
    await db.execute(sql`DELETE FROM leads WHERE id IN ${leads}`);
    await db.execute(sql`DELETE FROM audit_logs WHERE user_id IN ${users}`);
    await db.execute(sql`DELETE FROM dnc_phones WHERE created_by IN ${users}`);
    await db.execute(sql`DELETE FROM agent_calling_data WHERE agent_id IN ${users}`);
    await db.execute(sql`DELETE FROM agent_data_requests WHERE agent_id IN ${users}`);
    await db.execute(sql`DELETE FROM agent_daily_limits WHERE agent_id IN ${users}`);
    await db.execute(sql`DELETE FROM agent_devices WHERE user_id IN ${users}`);
    await db.execute(sql`DELETE FROM contact_pool WHERE notes LIKE 'dcstatus%'`);
    await db.execute(sql`DELETE FROM users WHERE username LIKE 'dcstatus%'`);
    await db.execute(sql`
      DELETE FROM organizations
      WHERE id = ${ORG}::uuid
        AND NOT EXISTS (SELECT 1 FROM users WHERE org_id = ${ORG}::uuid)
    `);
  }

  beforeAll(async () => {
    const [live] = await getDb().execute(sql`
      SELECT current_database() AS name, inet_server_port() AS port, host(inet_server_addr()) AS host
    `);
    if (
      String(live?.name) !== "propninja_final_journal_test" ||
      Number(live?.port) !== 5434 ||
      String(live?.host) !== "127.0.0.1"
    ) {
      throw new Error("connected database is not the isolated journal test database");
    }
    await cleanup();
    await getDb().execute(sql`
      INSERT INTO organizations (id, name, slug)
      VALUES (${ORG}::uuid, 'DC status test', ${RUN})
      ON CONFLICT (id) DO NOTHING
    `);
    const owner = await getDb().execute(sql`
      INSERT INTO users (org_id, username, email, name, role, is_active)
      VALUES (${ORG}::uuid, ${`${RUN}-owner`}, ${`${RUN}-owner@example.test`}, 'DCSTATUS Owner', 'agent', true)
      RETURNING id
    `);
    const stranger = await getDb().execute(sql`
      INSERT INTO users (org_id, username, email, name, role, is_active)
      VALUES (${ORG}::uuid, ${`${RUN}-stranger`}, ${`${RUN}-stranger@example.test`}, 'DCSTATUS Stranger', 'agent', true)
      RETURNING id
    `);
    ownerId = String(owner[0]?.id);
    strangerId = String(stranger[0]?.id);
    const device = await getDb().execute(sql`
      INSERT INTO agent_devices (user_id, device_id, platform, installation_id)
      VALUES (${ownerId}::uuid, ${`${RUN}-handset`}, 'android', ${`${RUN}-install`})
      RETURNING id
    `);
    deviceId = String(device[0]?.id);
    const start = 9100000000 + (Date.now() % 100000);
    await getDb().execute(sql`
      INSERT INTO contact_pool (org_id, name, phone, phone_hash, status, notes)
      SELECT ${ORG}::uuid, 'DCSTATUS contact', n::text,
        encode(sha256(convert_to(n::text, 'UTF8')), 'hex'), 'unassigned', ${RUN}
      FROM generate_series(${start}::bigint, ${(start + 100).toString()}::bigint) AS n
    `);
  }, 120_000);

  afterAll(async () => {
    await cleanup();
  }, 120_000);

  it("persists 100 outcomes, one conversion, the cap, and an in-flight reassignment", async () => {
    const assigned = await requestCallingData({
      agentId: ownerId,
      filters: {},
      idempotencyKey: `${RUN}-alloc`,
    });
    expect(assigned.contactsAssigned).toBe(100);
    expect(assigned.dailyLimit).toBe(100);
    const again = await requestCallingData({
      agentId: ownerId,
      filters: {},
      idempotencyKey: `${RUN}-alloc-2`,
    });
    expect(again.contactsAssigned).toBe(0);
    const [allocated] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM agent_calling_data WHERE agent_id = ${ownerId}::uuid
    `);
    expect(Number(allocated?.n)).toBe(100);

    const records = assigned.contacts.map((row) => String(row.recordId));
    const interestedRecords = records.slice(0, 10);
    const otherRecords = records.slice(10);
    expect(otherRecords).toHaveLength(90);

    await expect(
      logOutcome({
        agentId: strangerId,
        recordId: records[0]!,
        outcome: "no_answer",
      }),
    ).rejects.toThrow(/own calling data/);
    const [untouched] = await getDb().execute(sql`
      SELECT status FROM agent_calling_data WHERE record_id = ${records[0]}::uuid
    `);
    expect(String(untouched?.status)).toBe("pending");

    for (const recordId of interestedRecords) {
      const saved = await logOutcome({
        agentId: ownerId,
        recordId,
        outcome: "interested",
        followUpAt,
        notes: RUN,
      });
      expect(saved.callingStatus).toBe("interested");
      expect(saved.leadCode).toBeTruthy();
      const [row] = await getDb().execute(sql`
        SELECT ac.status, ac.deleted_reason, cp.status AS pool_status, l.lead_status, l.assigned_to, l.pipeline_stage
        FROM agent_calling_data ac
        JOIN contact_pool cp ON cp.contact_id = ac.contact_pool_id
        JOIN leads l ON l.source_contact_pool_id = ac.contact_pool_id AND l.deleted_at IS NULL
        WHERE ac.record_id = ${recordId}::uuid
      `);
      expect(String(row?.status)).toBe("interested");
      expect(String(row?.deleted_reason)).toBe("converted_to_lead");
      expect(String(row?.pool_status)).toBe("interested");
      expect(String(row?.lead_status)).toBe("qualified");
      expect(String(row?.assigned_to)).toBe(ownerId);
      expect(row?.pipeline_stage ?? null).toBeNull();
    }
    const replay = await logOutcome({
      agentId: ownerId,
      recordId: interestedRecords[0]!,
      outcome: "interested",
      followUpAt,
    });
    expect(replay.leadCode).toBeTruthy();
    const [leadCount] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM leads WHERE source_agent_id = ${ownerId}::uuid AND deleted_at IS NULL
    `);
    expect(Number(leadCount?.n)).toBe(10);
    const [replayLogs] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM contact_call_logs
      WHERE record_id = ${interestedRecords[0]}::uuid AND outcome = 'interested'
    `);
    expect(Number(replayLogs?.n)).toBe(1);

    for (let index = 0; index < otherRecords.length; index += 1) {
      const outcome = OUTCOMES[index % OUTCOMES.length]!;
      const recordId = otherRecords[index]!;
      const saved = await logOutcome({
        agentId: ownerId,
        recordId,
        outcome,
        callbackTime: outcome === "callback" ? followUpAt : null,
      });
      expect(saved.callingStatus).toBeTruthy();
      const [row] = await getDb().execute(sql`
        SELECT ac.status, cp.status AS pool_status, cp.call_outcome
        FROM agent_calling_data ac
        JOIN contact_pool cp ON cp.contact_id = ac.contact_pool_id
        WHERE ac.record_id = ${recordId}::uuid
      `);
      expect(String(row?.status)).toBe(String(saved.callingStatus));
      expect(String(row?.call_outcome)).toBe(outcome);
    }
    const [otherLeads] = await getDb().execute(sql`
      SELECT count(*)::int AS n
      FROM leads l
      JOIN agent_calling_data ac ON ac.contact_pool_id = l.source_contact_pool_id
      WHERE ac.record_id = ANY(${sql.raw(`ARRAY[${otherRecords.map((id) => `'${id}'`).join(",")}]::uuid[]`)})
    `);
    expect(Number(otherLeads?.n)).toBe(0);

    const fresh = await listCallingData({ agentId: ownerId });
    const freshById = new Map(fresh.map((row) => [row.recordId, row.status]));
    for (const recordId of interestedRecords) expect(freshById.has(recordId)).toBe(false);
    for (let index = 0; index < otherRecords.length; index += 1) {
      const outcome = OUTCOMES[index % OUTCOMES.length]!;
      const visible = freshById.get(otherRecords[index]!);
      if (outcome === "callback") expect(visible).toBe("callback");
      else if (outcome === "no_answer" || outcome === "busy") expect(visible).toBe("retry");
      else expect(visible).toBeUndefined();
    }
    const [stored] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM agent_calling_data WHERE agent_id = ${ownerId}::uuid
    `);
    expect(Number(stored?.n)).toBe(100);

    const stats = await callingStats(ownerId);
    expect(stats.pending).toBe(0);
    expect(stats.retry).toBe(30);
    expect(stats.callbacks).toBe(15);
    expect(stats.interested).toBe(10);
    expect(stats.convertedLeads).toBe(10);
    expect(stats.dailyLimit).toBe(100);
    expect(stats.allocatedToday).toBe(100);
    const [called] = await getDb().execute(sql`
      SELECT contacts_called_today, contacts_requested_today, max_daily_limit
      FROM agent_daily_limits WHERE agent_id = ${ownerId}::uuid
    `);
    expect(Number(called?.contacts_requested_today)).toBe(100);
    expect(Number(called?.contacts_called_today)).toBe(100);
    expect(Number(called?.max_daily_limit)).toBe(100);

    const inflight = otherRecords.find(
      (_, index) => OUTCOMES[index % OUTCOMES.length] === "callback",
    );
    expect(inflight).toBeTruthy();
    const [phoneRow] = await getDb().execute(sql`
      SELECT phone FROM agent_calling_data WHERE record_id = ${inflight}::uuid
    `);
    const destination = String(phoneRow?.phone);
    const session = await createDataCentreCallSession({
      actorUserId: ownerId,
      recordId: inflight!,
      agentDeviceId: deviceId,
      installationId: `${RUN}-install`,
      destination,
    });
    await getDb().execute(sql`
      INSERT INTO call_records (
        org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
        duration_seconds, outcome, call_attempt_session_id, origin, contact_pool_id,
        calling_data_record_id
      )
      SELECT org_id, actor_user_id, NULL, destination_e164, 'outgoing', 'completed', 'mobile-auto',
        clock_timestamp(), 0, 'no_answer', id, 'data_centre', contact_pool_id, calling_data_record_id
      FROM call_attempt_sessions
      WHERE id = ${session.sessionId}::uuid
    `);
    await getDb().execute(sql`
      UPDATE agent_calling_data SET agent_id = ${strangerId}::uuid WHERE record_id = ${inflight}::uuid
    `);
    const savedAfterMove = await logOutcome({
      agentId: ownerId,
      recordId: inflight!,
      outcome: "not_interested",
    });
    expect(savedAfterMove.callingStatus).toBe("not_interested");
    const [moved] = await getDb().execute(sql`
      SELECT ac.status, c.agent_id AS log_agent, cr.user_id AS call_user, cr.outcome AS call_outcome, cr.origin
      FROM agent_calling_data ac
      JOIN contact_call_logs c ON c.record_id = ac.record_id AND c.outcome = 'not_interested'
      JOIN call_records cr ON cr.calling_data_record_id = ac.record_id
      WHERE ac.record_id = ${inflight}::uuid
    `);
    expect(String(moved?.status)).toBe("not_interested");
    expect(String(moved?.log_agent)).toBe(ownerId);
    expect(String(moved?.call_user)).toBe(ownerId);
    expect(String(moved?.call_outcome)).toBe("not_interested");
    expect(String(moved?.origin)).toBe("data_centre");
    await expect(
      createDataCentreCallSession({
        actorUserId: ownerId,
        recordId: inflight!,
        agentDeviceId: deviceId,
        installationId: `${RUN}-install`,
        destination,
      }),
    ).rejects.toBeInstanceOf(PersonalSimCallingError);

    const legacy = otherRecords.find((_, index) => OUTCOMES[index % OUTCOMES.length] === "busy");
    const legacySaved = await logOutcome({
      agentId: ownerId,
      recordId: legacy!,
      outcome: "no_answer",
    });
    expect(legacySaved.callingStatus).toBe("retry");
    const [legacyRow] = await getDb().execute(sql`
      SELECT status, call_attempts FROM agent_calling_data WHERE record_id = ${legacy}::uuid
    `);
    expect(String(legacyRow?.status)).toBe("retry");
    expect(Number(legacyRow?.call_attempts)).toBeGreaterThan(0);
  });

  it("qualifies, disqualifies, and times the mobile list and session path", async () => {
    const flow = await getDb().execute(sql`
      INSERT INTO users (org_id, username, email, name, role, is_active)
      VALUES (${ORG}::uuid, ${`${RUN}-flow`}, ${`${RUN}-flow@example.test`}, 'DCSTATUS Flow', 'agent', true)
      RETURNING id
    `);
    const flowId = String(flow[0]?.id);
    const device = await getDb().execute(sql`
      INSERT INTO agent_devices (user_id, device_id, platform, installation_id)
      VALUES (${flowId}::uuid, ${`${RUN}-flow-handset`}, 'android', ${`${RUN}-flow-install`})
      RETURNING id
    `);
    const flowDeviceId = String(device[0]?.id);
    const phoneStart = 9800000000 + (Date.now() % 100000);
    await getDb().execute(sql`
      INSERT INTO contact_pool (org_id, name, phone, phone_hash, status, notes)
      SELECT ${ORG}::uuid, 'DCSTATUS flow', n::text,
        encode(sha256(convert_to(n::text, 'UTF8')), 'hex'), 'assigned', ${RUN}
      FROM generate_series(${phoneStart}::bigint, ${(phoneStart + 149).toString()}::bigint) AS n
    `);
    await getDb().execute(sql`
      INSERT INTO agent_calling_data (org_id, contact_pool_id, agent_id, name, phone, status)
      SELECT ${ORG}::uuid, contact_id, ${flowId}::uuid, name, phone, 'pending'
      FROM contact_pool
      WHERE notes = ${RUN} AND phone::bigint >= ${phoneStart}
    `);
    const records = (
      await getDb().execute(sql`
        SELECT record_id, phone FROM agent_calling_data
        WHERE agent_id = ${flowId}::uuid
        ORDER BY phone
      `)
    ).map((row) => ({ id: String(row.record_id), phone: String(row.phone) }));
    expect(records).toHaveLength(150);

    const originSamples: number[] = [];
    for (let index = 0; index < 20; index += 1) {
      const started = performance.now();
      await getDb().execute(sql`
        select exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'call_attempt_sessions' and column_name = 'origin'
        ) as ready
      `);
      originSamples.push(performance.now() - started);
    }

    const sessionSamples: number[] = [];
    for (const record of records.slice(0, 50)) {
      const started = performance.now();
      const session = await createDataCentreCallSession({
        actorUserId: flowId,
        recordId: record.id,
        agentDeviceId: flowDeviceId,
        installationId: `${RUN}-flow-install`,
        destination: record.phone,
      });
      sessionSamples.push(performance.now() - started);
      expect(session.sessionId).toBeTruthy();
    }
    const [openSessions] = await getDb().execute(sql`
      SELECT count(*)::int AS n
      FROM call_attempt_sessions
      WHERE actor_user_id = ${flowId}::uuid AND state = 'authorized'
    `);
    expect(Number(openSessions?.n)).toBe(50);

    for (const record of records.slice(0, 50)) {
      const saved = await logOutcome({
        agentId: flowId,
        recordId: record.id,
        outcome: "interested",
        notes: "Add as Lead",
        followUpAt,
      });
      expect(saved.leadCode).toBeTruthy();
      expect(saved.removed).toBe(true);
    }
    const disqualifyOutcomes = ["not_interested", "invalid", "dnc"] as const;
    for (const [index, record] of records.slice(50, 100).entries()) {
      const saved = await logOutcome({
        agentId: flowId,
        recordId: record.id,
        outcome: disqualifyOutcomes[index % disqualifyOutcomes.length]!,
        notes: index % 3 === 1 ? "Wrong Number" : "Disqualify",
      });
      expect(saved.leadCode).toBeNull();
      expect(saved.removed).toBe(true);
    }
    for (const record of records.slice(100)) {
      const saved = await logOutcome({
        agentId: flowId,
        recordId: record.id,
        outcome: "callback",
        callbackTime: followUpAt,
      });
      expect(saved.callingStatus).toBe("callback");
      expect(saved.removed).not.toBe(true);
    }

    const [leadCount] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM leads WHERE source_agent_id = ${flowId}::uuid AND deleted_at IS NULL
    `);
    expect(Number(leadCount?.n)).toBe(50);
    const visible = await listCallingData({ agentId: flowId });
    expect(visible.every((row) => row.status === "callback")).toBe(true);
    expect(visible).toHaveLength(50);

    const listAgent = await getDb().execute(sql`
      INSERT INTO users (org_id, username, email, name, role, is_active)
      VALUES (${ORG}::uuid, ${`${RUN}-list`}, ${`${RUN}-list@example.test`}, 'DCSTATUS List', 'agent', true)
      RETURNING id
    `);
    const listAgentId = String(listAgent[0]?.id);
    await getDb().execute(sql`
      INSERT INTO leads (
        org_id, lead_code, first_name, last_name, phone, lead_source, lead_status, assigned_to, qualified_at
      )
      SELECT ${ORG}::uuid, ${RUN} || '-' || n::text, 'DCSTATUS', 'List', (7000000000 + n)::text,
        'calling_data', 'qualified', ${listAgentId}::uuid, clock_timestamp() - (n || ' seconds')::interval
      FROM generate_series(1, 10000) AS n
    `);
    const limitedStarted = performance.now();
    const page = await listAgentLeads({ agentId: listAgentId, limit: 50 });
    const limitedMs = performance.now() - limitedStarted;
    expect(page).toHaveLength(50);
    const newestFirst = page.every((row, index) => {
      if (index === 0) return true;
      const previous = new Date(page[index - 1]?.qualifiedAt ?? 0).getTime();
      const current = new Date(row.qualifiedAt ?? 0).getTime();
      return current <= previous;
    });
    expect(newestFirst).toBe(true);
    const [leadTotal] = await getDb().execute(sql`
      SELECT count(*)::int AS n FROM leads WHERE assigned_to = ${listAgentId}::uuid AND deleted_at IS NULL
    `);
    expect(Number(leadTotal?.n)).toBe(10000);

    const plan = await getDb().execute(sql`
      EXPLAIN (FORMAT TEXT)
      SELECT id FROM leads
      WHERE org_id = ${ORG}::uuid AND deleted_at IS NULL AND assigned_to = ${listAgentId}::uuid
        AND (lead_source = 'calling_data' OR source_contact_pool_id IS NOT NULL)
      ORDER BY qualified_at DESC
      LIMIT 50
    `);
    console.log(
      JSON.stringify({
        originCheckMs: summarize(originSamples),
        sessionMs: summarize(sessionSamples),
        leadPageMs: Math.round(limitedMs),
        leadPlan: plan.map((row) => Object.values(row)[0]),
      }),
    );
  }, 180_000);
});

function summarize(samples: number[]) {
  const sorted = [...samples].sort((left, right) => left - right);
  const at = (percent: number) =>
    sorted[Math.min(sorted.length - 1, Math.ceil((percent / 100) * sorted.length) - 1)] ?? 0;
  return {
    n: sorted.length,
    p50: Math.round(at(50) * 10) / 10,
    p95: Math.round(at(95) * 10) / 10,
  };
}
