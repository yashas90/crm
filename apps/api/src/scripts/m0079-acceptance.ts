import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FORWARD_HASH = "8c80053f74f5d49afdc7bdb399058c7133cd879d9026a3784ae0e6312adfefa1";
const ROLLBACK_HASH = "8ce51f54db6fcc369db47abeaacd4f9c19f153acee5de79fc939302258e66062";
const ORG_ID = "00000000-0000-0000-0000-0000000000aa";
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const forwardFile = path.join(
  repoRoot,
  "docs/crm-development/proposals/0079_data_centre_call_origin.sql",
);
const rollbackFile = path.join(
  repoRoot,
  "docs/crm-development/proposals/0079_data_centre_call_origin_rollback.sql",
);

type Check = { name: string; ok: boolean; detail: string };
const checks: Check[] = [];

function record(name: string, ok: boolean, detail: string) {
  checks.push({ name, ok, detail });
  process.stdout.write(`${ok ? "PASS" : "FAIL"} ${name}: ${detail}\n`);
}

function assertSafe(raw: string) {
  const url = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "5434" ||
    url.username !== "propninja_test_runner"
  ) {
    throw new Error("Refusing database target");
  }
  if (!/^propninja_m0079_(forward|rollback)_test$/.test(database)) {
    throw new Error("Refusing database name");
  }
  return { url, database, phase: database.includes("rollback") ? "rollback" : "forward" } as const;
}

function fileHash(file: string) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function applySql(databaseUrl: URL, database: string, file: string) {
  const psql = "C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe";
  const result = spawnSync(
    psql,
    [
      "-h",
      "127.0.0.1",
      "-p",
      "5434",
      "-U",
      "propninja_test_runner",
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-f",
      file,
    ],
    {
      env: { ...process.env, PGPASSWORD: decodeURIComponent(databaseUrl.password) },
      encoding: "utf8",
    },
  );
  return {
    ok: result.status === 0,
    detail: `${result.stderr ?? ""}\n${result.stdout ?? ""}`
      .replace(/postgresql:\/\/\S+/gi, "[redacted]")
      .trim(),
  };
}

function quoteIdent(value: string) {
  if (!/^[a-z_][a-z0-9_]*$/.test(value)) throw new Error("Unexpected identifier");
  return value;
}

const target = assertSafe(process.env.DATABASE_URL?.trim() ?? "");
if ((process.env.AUTH_JWT_SECRET ?? "").length < 16) {
  throw new Error("AUTH_JWT_SECRET is required for the isolated API import");
}

const postgres = (await import("postgres")).default;
const sql = postgres(target.url.toString(), { max: 6, idle_timeout: 5 });

async function identity() {
  const [row] = await sql<
    {
      db: string;
      addr: string | null;
      port: number;
      role: string;
      super: boolean;
      createdb: boolean;
    }[]
  >`
    select current_database() as db,
      host(inet_server_addr()) as addr,
      inet_server_port() as port,
      current_user as role,
      (select rolsuper from pg_roles where rolname = current_user) as super,
      (select rolcreatedb from pg_roles where rolname = current_user) as createdb
  `;
  if (
    row?.db !== target.database ||
    row.addr !== "127.0.0.1" ||
    row.port !== 5434 ||
    row.role !== "propninja_test_runner" ||
    row.super !== false ||
    row.createdb !== false
  ) {
    throw new Error("Isolated database identity did not match");
  }
}

async function columns(table: string) {
  const rows = await sql<{ column_name: string }[]>`
    select column_name
    from information_schema.columns
    where table_schema = 'public' and table_name = ${table}
    order by ordinal_position
  `;
  return rows.map((row) => row.column_name);
}

async function checksum(table: string, columnNames: string[], orderColumn: string) {
  const tableName = quoteIdent(table);
  const order = quoteIdent(orderColumn);
  const pieces = columnNames
    .map((column) => `coalesce(${quoteIdent(column)}::text, '<null>')`)
    .join(", ");
  const [row] = await sql.unsafe<[{ hash: string; n: number }]>(`
    select md5(coalesce(string_agg(md5(concat_ws('|', ${pieces})), '' order by ${order}::text), '')) as hash,
           count(*)::int as n
    from ${tableName}
  `);
  return { hash: row?.hash ?? "", n: Number(row?.n ?? 0) };
}

let phoneSeq = 0;
function phone() {
  phoneSeq += 1;
  return `9${String(Date.now()).slice(-6)}${String(phoneSeq).padStart(3, "0")}`;
}

async function ensureOrg() {
  await sql`
    insert into organizations (id, name, slug)
    values (${ORG_ID}::uuid, 'PropNinja', 'propninja-m0079')
    on conflict (id) do nothing
  `;
}

async function makeAgent(label: string) {
  const stamp = `${label}-${Date.now()}-${phoneSeq}`;
  const [row] = await sql<{ id: string }[]>`
    insert into users (org_id, username, email, name, role, is_active)
    values (
      ${ORG_ID}::uuid, ${stamp}, ${`${stamp}@example.test`}, ${label}, 'agent', true
    )
    returning id
  `;
  return row!.id;
}

async function makeDevice(userId: string) {
  const installationId = `install-${userId.slice(0, 8)}-${phoneSeq}`;
  const [row] = await sql<{ id: string }[]>`
    insert into agent_devices (user_id, device_id, platform, installation_id)
    values (${userId}::uuid, ${`dev-${installationId}`}, 'android', ${installationId})
    returning id
  `;
  return { id: row!.id, installationId };
}

async function makeLead(agentId: string, number: string) {
  const episode = crypto.randomUUID();
  const [row] = await sql<{ id: string }[]>`
    insert into leads (
      org_id, lead_code, first_name, last_name, phone, assigned_to, assignment_episode_id, lead_status
    ) values (
      ${ORG_ID}::uuid, ${`M79-${number}`}, 'Baseline', 'Lead', ${number},
      ${agentId}::uuid, ${episode}::uuid, 'new'
    )
    returning id
  `;
  return { id: row!.id, episode };
}

async function makeContact(agentId: string, number: string) {
  const [pool] = await sql<{ id: string }[]>`
    insert into contact_pool (org_id, name, phone, phone_hash, status)
    values (${ORG_ID}::uuid, 'Data Centre', ${number}, ${`hash-${number}`}, 'assigned')
    returning contact_id as id
  `;
  const [record] = await sql<{ id: string }[]>`
    insert into agent_calling_data (
      org_id, contact_pool_id, agent_id, name, phone, status
    ) values (
      ${ORG_ID}::uuid, ${pool!.id}::uuid, ${agentId}::uuid, 'Data Centre', ${number}, 'pending'
    )
    returning record_id as id
  `;
  return { contactId: pool!.id, recordId: record!.id, phone: number };
}

async function seedSalesHistory(agentId: string, deviceId: string, installationId: string) {
  const number = phone();
  const lead = await makeLead(agentId, number);
  const [session] = await sql<{ id: string }[]>`
    insert into call_attempt_sessions (
      org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id, installation_id,
      destination_e164, destination_digits, state, created_at, expires_at, evidence_accept_until
    )
    select ${ORG_ID}::uuid, ${lead.id}::uuid, ${agentId}::uuid, ${lead.episode}::uuid,
      ${deviceId}::uuid, ${installationId}, ${number}, ${number}, 'authorized',
      started, started + interval '15 minutes', started + interval '7 days'
    from (select clock_timestamp() as started) clock
    returning id
  `;
  await sql`
    insert into device_call_evidence (
      session_id, org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id,
      call_log_id, direction, duration_seconds, device_observed_at, normalized_call_start,
      observed_destination_digits, contact_receipt_at, eligible
    )
    select ${session!.id}::uuid, ${ORG_ID}::uuid, ${lead.id}::uuid, ${agentId}::uuid,
      ${lead.episode}::uuid, ${deviceId}::uuid, ${`base-${number}`}, 'outgoing', 8,
      clock_timestamp(), s.created_at, ${number}, clock_timestamp(), true
    from call_attempt_sessions s
    where s.id = ${session!.id}::uuid
  `;
  await sql`
    insert into call_records (
      org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
      duration_seconds, call_attempt_session_id
    )
    select ${ORG_ID}::uuid, ${agentId}::uuid, ${lead.id}::uuid, ${number}, 'outgoing',
      'completed', 'mobile-auto', s.created_at, 8, s.id
    from call_attempt_sessions s
    where s.id = ${session!.id}::uuid
  `;
  return session!.id;
}

function auth(id: string) {
  return {
    id,
    email: "agent@example.test",
    name: "Agent",
    role: "agent" as const,
    orgId: ORG_ID,
    isFirstLogin: false,
  };
}

async function main() {
  await identity();
  const forwardHash = fileHash(forwardFile);
  const rollbackHash = fileHash(rollbackFile);
  record(
    "forward sql hash",
    forwardHash === FORWARD_HASH,
    forwardHash === FORWARD_HASH ? "matches approved hash" : forwardHash,
  );
  record(
    "rollback sql hash",
    rollbackHash === ROLLBACK_HASH,
    rollbackHash === ROLLBACK_HASH ? "matches approved hash" : rollbackHash,
  );
  if (forwardHash !== FORWARD_HASH || rollbackHash !== ROLLBACK_HASH) return;

  await ensureOrg();
  const agentId = await makeAgent("agent");
  const otherId = await makeAgent("other");
  const device = await makeDevice(agentId);
  const otherDevice = await makeDevice(otherId);
  const baselineSession = await seedSalesHistory(agentId, device.id, device.installationId);
  const watched = ["call_attempt_sessions", "device_call_evidence", "call_records"] as const;
  const beforeColumns = new Map<string, string[]>();
  const before = new Map<string, { hash: string; n: number }>();
  for (const table of watched) {
    const names = await columns(table);
    beforeColumns.set(table, names);
    before.set(table, await checksum(table, names, "id"));
  }
  const untouched = ["leads", "users", "contact_pool", "agent_calling_data"] as const;
  const untouchedBefore = new Map<string, { hash: string; n: number }>();
  for (const table of untouched) {
    const names = await columns(table);
    const order =
      table === "users"
        ? "id"
        : table === "contact_pool"
          ? "contact_id"
          : table === "agent_calling_data"
            ? "record_id"
            : "id";
    untouchedBefore.set(table, await checksum(table, names, order));
  }

  const applied = applySql(target.url, target.database, forwardFile);
  record("apply 0079", applied.ok, applied.ok ? "committed" : applied.detail.slice(0, 500));
  if (!applied.ok) return;

  for (const table of watched) {
    const prior = before.get(table)!;
    const after = await checksum(table, beforeColumns.get(table)!, "id");
    record(
      `${table} original columns`,
      prior.hash === after.hash && prior.n === after.n,
      `rows ${prior.n} hash ${prior.hash === after.hash ? "unchanged" : "changed"}`,
    );
  }
  for (const table of untouched) {
    const names = await columns(table);
    const order =
      table === "users"
        ? "id"
        : table === "contact_pool"
          ? "contact_id"
          : table === "agent_calling_data"
            ? "record_id"
            : "id";
    const after = await checksum(table, names, order);
    const prior = untouchedBefore.get(table)!;
    record(
      `${table} untouched`,
      prior.hash === after.hash && prior.n === after.n,
      prior.hash === after.hash ? "unchanged" : "changed",
    );
  }

  if (target.phase === "rollback") {
    const rolled = applySql(target.url, target.database, rollbackFile);
    record(
      "rollback before new history",
      rolled.ok,
      rolled.ok ? "committed" : rolled.detail.slice(0, 500),
    );
    const origin = await columns("call_attempt_sessions");
    record(
      "origin column removed",
      !origin.includes("origin"),
      origin.includes("origin") ? "still present" : "removed",
    );
    for (const table of watched) {
      const after = await checksum(table, beforeColumns.get(table)!, "id");
      const prior = before.get(table)!;
      record(
        `${table} after rollback`,
        prior.hash === after.hash && prior.n === after.n,
        prior.hash === after.hash ? "original columns preserved" : "changed",
      );
    }
    const [session] = await sql<{ id: string }[]>`
      select id from call_attempt_sessions where id = ${baselineSession}::uuid
    `;
    record(
      "baseline session kept",
      session?.id === baselineSession,
      session ? "present" : "missing",
    );
    return;
  }

  const { Hono } = await import("hono");
  const { callsRoute } = await import("../routes/calls.js");
  const { ingestApprovedMetaEnquiry } = await import("../services/metaInboundConversion.js");
  const { logOutcome } = await import("../services/callingDataService.js");
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("authUser", auth(agentId));
    await next();
  });
  app.route("/api/calls", callsRoute);

  async function openSession(
    recordId: string,
    number: string,
    sim: string | null,
    userId = agentId,
    handset = device,
  ) {
    const local = new Hono();
    local.use("*", async (c, next) => {
      c.set("authUser", auth(userId));
      await next();
    });
    local.route("/api/calls", callsRoute);
    const response = await local.request("/api/calls/personal-sim/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        recordId,
        agentDeviceId: handset.id,
        installationId: handset.installationId,
        destination: number,
        simSubscriptionId: sim ?? undefined,
      }),
    });
    const body = (await response.json()) as {
      ok?: boolean;
      data?: { sessionId?: string };
      error?: { message?: string };
    };
    return {
      status: response.status,
      sessionId: body.data?.sessionId ?? null,
      message: body.error?.message ?? "",
    };
  }

  async function postEvidence(
    sessionId: string,
    callLogId: string,
    duration: number,
    direction: "incoming" | "outgoing",
  ) {
    const response = await app.request("/api/calls/personal-sim/evidence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sessionId,
        callLogId,
        durationSeconds: duration,
        deviceObservedAt: new Date().toISOString(),
        normalizedCallStart: new Date().toISOString(),
        technicalFailure: false,
        direction,
      }),
    });
    const text = await response.text();
    let body: { ok?: boolean; data?: { eligible?: boolean; callRecordId?: string | null } } = {};
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { ok: false };
    }
    return { status: response.status, body };
  }

  const simContact = await makeContact(agentId, phone());
  const opened = await openSession(simContact.recordId, simContact.phone, "sim-1");
  const [storedSim] = await sql<{ sim: string | null; origin: string; lead_id: string | null }[]>`
    select sim_subscription_id as sim, origin, lead_id
    from call_attempt_sessions where id = ${opened.sessionId}::uuid
  `;
  record(
    "authorized data centre session",
    opened.status === 200 &&
      storedSim?.origin === "data_centre" &&
      storedSim.lead_id == null &&
      storedSim.sim === "sim-1",
    `status ${opened.status} ${opened.message}`,
  );

  const connected = await postEvidence(
    opened.sessionId!,
    `connected-${simContact.phone}`,
    12,
    "outgoing",
  );
  record(
    "connected attempt",
    connected.status === 200 && connected.body.data?.eligible === true,
    `status ${connected.status}`,
  );

  const zeroContact = await makeContact(agentId, phone());
  const zeroSession = await openSession(zeroContact.recordId, zeroContact.phone, "sim-2");
  const zero = await postEvidence(
    zeroSession.sessionId!,
    `zero-${zeroContact.phone}`,
    0,
    "outgoing",
  );
  const [zeroRow] = await sql<{ reason: string | null; duration: number }[]>`
    select ineligibility_reason as reason, duration_seconds as duration
    from device_call_evidence where call_log_id = ${`zero-${zeroContact.phone}`}
  `;
  record(
    "zero-duration outgoing",
    zero.status === 200 &&
      zero.body.data?.eligible === false &&
      zeroRow?.reason === "zero_duration" &&
      zeroRow.duration === 0,
    `status ${zero.status} reason ${zeroRow?.reason ?? "missing"}`,
  );

  const incomingContact = await makeContact(agentId, phone());
  const incomingSession = await openSession(incomingContact.recordId, incomingContact.phone, null);
  const escalationsBefore = await sql<
    { n: number }[]
  >`select count(*)::int as n from lead_assignment_escalations`;
  const incoming = await postEvidence(
    incomingSession.sessionId!,
    `in-${incomingContact.phone}`,
    0,
    "incoming",
  );
  const escalationsAfter = await sql<
    { n: number }[]
  >`select count(*)::int as n from lead_assignment_escalations`;
  let incomingEligibleRejected = false;
  try {
    await sql`
      insert into device_call_evidence (
        session_id, org_id, origin, lead_id, contact_pool_id, calling_data_record_id,
        actor_user_id, assignment_episode_id, agent_device_id, call_log_id, direction,
        duration_seconds, device_observed_at, normalized_call_start, observed_destination_digits,
        contact_receipt_at, eligible
      )
      select id, org_id, 'data_centre', null, contact_pool_id, calling_data_record_id,
        actor_user_id, null, agent_device_id, 'bad-incoming', 'incoming', 5,
        clock_timestamp(), created_at, destination_digits, clock_timestamp(), true
      from call_attempt_sessions where id = ${incomingSession.sessionId}::uuid
    `;
  } catch (error) {
    incomingEligibleRejected =
      String(error).includes("incoming") || String(error).includes("eligible");
  }
  record(
    "incoming excluded from outbound escalation",
    incoming.status === 200 &&
      incoming.body.data?.eligible === false &&
      escalationsBefore[0]?.n === escalationsAfter[0]?.n &&
      incomingEligibleRejected,
    `status ${incoming.status} eligible insert rejected ${incomingEligibleRejected}`,
  );

  const first = await makeContact(agentId, phone());
  const firstSession = await openSession(first.recordId, first.phone, null);
  await postEvidence(firstSession.sessionId!, `first-${first.phone}`, 4, "outgoing");
  const saved = await logOutcome({
    agentId,
    recordId: first.recordId,
    outcome: "no_answer",
    notes: "first attempt",
    durationSeconds: 4,
  });
  const [attempt] = await sql<
    { attempts: number; notes: string | null; origin: string; lead_id: string | null }[]
  >`
    select ac.call_attempts as attempts, ac.call_notes as notes, cr.origin, cr.lead_id
    from agent_calling_data ac
    join call_records cr on cr.calling_data_record_id = ac.record_id
    where ac.record_id = ${first.recordId}::uuid
  `;
  record(
    "first-attempt status and notes",
    attempt?.attempts === 1 &&
      attempt.notes === "first attempt" &&
      attempt.origin === "data_centre" &&
      attempt.lead_id == null,
    `attempts ${attempt?.attempts ?? "none"} ${saved.message}`,
  );

  const callbackContact = await makeContact(agentId, phone());
  const callbackSession = await openSession(callbackContact.recordId, callbackContact.phone, null);
  await postEvidence(callbackSession.sessionId!, `cb-${callbackContact.phone}`, 0, "outgoing");
  await logOutcome({
    agentId,
    recordId: callbackContact.recordId,
    outcome: "callback",
    notes: "call back tomorrow",
    callbackTime: new Date(Date.now() + 86_400_000).toISOString(),
    durationSeconds: 0,
  });
  const [callback] = await sql<{ status: string }[]>`
    select status from agent_calling_data where record_id = ${callbackContact.recordId}::uuid
  `;
  record("callback saved", callback?.status === "callback", callback?.status ?? "missing");

  const raceA = await makeContact(agentId, phone());
  const [sessionRace, metaRace] = await Promise.allSettled([
    openSession(raceA.recordId, raceA.phone, null),
    ingestApprovedMetaEnquiry({
      source: "facebook_ads",
      externalLeadId: `m79-${raceA.phone}`,
      campaignId: "camp",
      campaignName: "Fixture",
      formId: "form",
      formName: "Fixture",
      fullName: "Meta Fixture",
      phone: raceA.phone,
      rawPayload: { sanitized: true },
    }),
  ]);
  const deadlock =
    (sessionRace.status === "rejected" && /deadlock|40P01/i.test(String(sessionRace.reason))) ||
    (metaRace.status === "rejected" && /deadlock|40P01/i.test(String(metaRace.reason)));
  record(
    "concurrent meta conversion and session",
    !deadlock,
    `session ${sessionRace.status} meta ${metaRace.status}`,
  );

  const interest = await makeContact(agentId, phone());
  const interestSession = await openSession(interest.recordId, interest.phone, null);
  const [evidenceRace, outcomeRace] = await Promise.allSettled([
    postEvidence(interestSession.sessionId!, `int-${interest.phone}`, 9, "outgoing"),
    logOutcome({
      agentId,
      recordId: interest.recordId,
      outcome: "interested",
      notes: "qualified",
      followUpAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      durationSeconds: 9,
    }),
  ]);
  const interestDeadlock =
    (evidenceRace.status === "rejected" && /deadlock|40P01/i.test(String(evidenceRace.reason))) ||
    (outcomeRace.status === "rejected" && /deadlock|40P01/i.test(String(outcomeRace.reason)));
  const [originRow] = await sql<{ origin: string | null; lead_id: string | null }[]>`
    select origin, lead_id from call_records where calling_data_record_id = ${interest.recordId}::uuid
  `;
  record(
    "concurrent interested conversion and evidence",
    !interestDeadlock &&
      (originRow == null || (originRow.origin === "data_centre" && originRow.lead_id == null)),
    `evidence ${evidenceRace.status} outcome ${outcomeRace.status} origin ${originRow?.origin ?? "none"}`,
  );

  const dup = await makeContact(agentId, phone());
  const dupSession = await openSession(dup.recordId, dup.phone, null);
  const dupId = `dup-${dup.phone}`;
  await Promise.all([
    postEvidence(dupSession.sessionId!, dupId, 6, "outgoing"),
    postEvidence(dupSession.sessionId!, dupId, 6, "outgoing"),
  ]);
  const [dupCount] = await sql<{ n: number }[]>`
    select count(*)::int as n from device_call_evidence where call_log_id = ${dupId}
  `;
  record(
    "duplicate evidence from separate requests",
    dupCount?.n === 1,
    `rows ${dupCount?.n ?? "none"}`,
  );

  const same = await makeContact(agentId, phone());
  const [left, right] = await Promise.all([
    openSession(same.recordId, same.phone, null),
    openSession(same.recordId, same.phone, null),
  ]);
  const [openCount] = await sql<{ n: number }[]>`
    select count(*)::int as n
    from call_attempt_sessions
    where calling_data_record_id = ${same.recordId}::uuid and state = 'authorized'
  `;
  record(
    "concurrent data centre sessions",
    openCount?.n === 1 && (left.status === 200 || right.status === 200),
    `open ${openCount?.n ?? "none"} statuses ${left.status}/${right.status}`,
  );

  const held = await makeContact(agentId, phone());
  const otherContact = await makeContact(otherId, phone());
  const approved = await Promise.all([
    sql.begin(async (tx) => {
      await tx.unsafe("set local lock_timeout = '3s'");
      await tx`select record_id from agent_calling_data where record_id = ${held.recordId}::uuid for update`;
      await tx`select contact_id from contact_pool where contact_id = ${held.contactId}::uuid for update`;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }),
    sql.begin(async (tx) => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      await tx.unsafe("set local lock_timeout = '3s'");
      await tx`select record_id from agent_calling_data where record_id = ${held.recordId}::uuid for update`;
      await tx`select contact_id from contact_pool where contact_id = ${held.contactId}::uuid for update`;
    }),
  ]);
  record("approved lock order", approved.length === 2, "calling data then contact");
  let oppositeFailed = false;
  try {
    await Promise.all([
      sql.begin(async (tx) => {
        await tx.unsafe("set local lock_timeout = '1s'");
        await tx`select record_id from agent_calling_data where record_id = ${held.recordId}::uuid for update`;
        await new Promise((resolve) => setTimeout(resolve, 150));
        await tx`select record_id from agent_calling_data where record_id = ${otherContact.recordId}::uuid for update`;
      }),
      sql.begin(async (tx) => {
        await tx.unsafe("set local lock_timeout = '1s'");
        await tx`select record_id from agent_calling_data where record_id = ${otherContact.recordId}::uuid for update`;
        await new Promise((resolve) => setTimeout(resolve, 150));
        await tx`select record_id from agent_calling_data where record_id = ${held.recordId}::uuid for update`;
      }),
    ]);
  } catch (error) {
    oppositeFailed = /deadlock|lock timeout|40P01|55P03/i.test(String(error));
  }
  record(
    "crossed lock order fails closed",
    oppositeFailed,
    oppositeFailed ? "deadlock or lock timeout" : "both committed",
  );

  const reassign = await makeContact(agentId, phone());
  const reassignSession = await openSession(reassign.recordId, reassign.phone, null);
  await sql`
    update agent_calling_data set agent_id = ${otherId}::uuid where record_id = ${reassign.recordId}::uuid
  `;
  const [actor] = await sql<{ actor: string }[]>`
    select actor_user_id as actor from call_attempt_sessions where id = ${reassignSession.sessionId}::uuid
  `;
  const stolen = await openSession(reassign.recordId, reassign.phone, null, otherId, otherDevice);
  const evidenceStill = await postEvidence(
    reassignSession.sessionId!,
    `keep-${reassign.phone}`,
    3,
    "outgoing",
  );
  const [ownerAfter] = await sql<{ owner: string }[]>`
    select agent_id as owner from agent_calling_data where record_id = ${reassign.recordId}::uuid
  `;
  const [attributed] = await sql<{ user_id: string; origin: string; lead_id: string | null }[]>`
    select user_id, origin, lead_id
    from call_records
    where call_attempt_session_id = ${reassignSession.sessionId}::uuid
  `;
  const escalationsAtReassign = await sql<{ n: number }[]>`
    select count(*)::int as n from lead_assignment_escalations where resolved_at is not null
  `;
  let previousOwnerBlocked = false;
  try {
    await logOutcome({
      agentId,
      recordId: reassign.recordId,
      outcome: "callback",
      notes: "previous owner",
      callbackTime: new Date(Date.now() + 86_400_000).toISOString(),
    });
  } catch (error) {
    previousOwnerBlocked = /own calling data|forbidden|only/i.test(
      error instanceof Error ? error.message : String(error),
    );
  }
  record(
    "reassignment keeps the original caller",
    actor?.actor === agentId &&
      stolen.status !== 200 &&
      evidenceStill.status === 200 &&
      ownerAfter?.owner === otherId &&
      attributed?.user_id === agentId &&
      attributed.origin === "data_centre" &&
      attributed.lead_id == null &&
      previousOwnerBlocked &&
      escalationsAtReassign[0]?.n === 0,
    `owner ${ownerAfter?.owner === otherId} caller ${attributed?.user_id === agentId} evidence ${evidenceStill.status} notes blocked ${previousOwnerBlocked}`,
  );

  const concurrentContact = await makeContact(agentId, phone());
  const concurrentSession = await openSession(
    concurrentContact.recordId,
    concurrentContact.phone,
    null,
  );
  const [, concurrentEvidence] = await Promise.all([
    sql`
      update agent_calling_data
      set agent_id = ${otherId}::uuid
      where record_id = ${concurrentContact.recordId}::uuid
    `,
    postEvidence(concurrentSession.sessionId!, `race-${concurrentContact.phone}`, 5, "outgoing"),
  ]);
  const [raceCall] = await sql<{ user_id: string; origin: string }[]>`
    select user_id, origin
    from call_records
    where call_attempt_session_id = ${concurrentSession.sessionId}::uuid
  `;
  const [raceOwner] = await sql<{ owner: string }[]>`
    select agent_id as owner from agent_calling_data where record_id = ${concurrentContact.recordId}::uuid
  `;
  record(
    "concurrent reassignment and offline evidence",
    concurrentEvidence.status === 200 &&
      raceCall?.user_id === agentId &&
      raceCall.origin === "data_centre" &&
      raceOwner?.owner === otherId,
    `evidence ${concurrentEvidence.status} caller match ${raceCall?.user_id === agentId}`,
  );

  await sql`update users set is_active = false where id = ${otherId}::uuid`;
  const inactiveContact = await makeContact(otherId, phone());
  await sql`
    update agent_calling_data set agent_id = ${otherId}::uuid where record_id = ${inactiveContact.recordId}::uuid
  `;
  const inactive = await openSession(
    inactiveContact.recordId,
    inactiveContact.phone,
    null,
    otherId,
    otherDevice,
  );
  record(
    "deactivated employee cannot open a session",
    inactive.status === 403,
    `status ${inactive.status}`,
  );

  let deleteContactFailed = false;
  let deleteRecordFailed = false;
  try {
    await sql`delete from contact_pool where contact_id = ${reassign.contactId}::uuid`;
  } catch (error) {
    deleteContactFailed = /foreign key|violates|restrict/i.test(String(error));
  }
  try {
    await sql`delete from agent_calling_data where record_id = ${reassign.recordId}::uuid`;
  } catch (error) {
    deleteRecordFailed = /foreign key|violates|restrict/i.test(String(error));
  }
  record(
    "contact retention blocks deletion",
    deleteContactFailed && deleteRecordFailed,
    `contact ${deleteContactFailed} record ${deleteRecordFailed}`,
  );

  const [oldSession] = await sql<{ id: string }[]>`
    insert into call_attempt_sessions (
      org_id, origin, lead_id, contact_pool_id, calling_data_record_id, actor_user_id,
      assignment_episode_id, agent_device_id, installation_id, destination_e164, destination_digits,
      state, created_at, expires_at, evidence_accept_until
    )
    select ${ORG_ID}::uuid, 'data_centre', null, ${callbackContact.contactId}::uuid,
      ${callbackContact.recordId}::uuid, ${agentId}::uuid, null, ${device.id}::uuid,
      ${device.installationId}, ${callbackContact.phone}, ${callbackContact.phone}, 'authorized',
      started, started + interval '15 minutes', started + interval '7 days'
    from (select clock_timestamp() - interval '8 days' as started) clock
    returning id
  `;
  let retained = false;
  try {
    await sql`
      insert into device_call_evidence (
        session_id, org_id, origin, lead_id, contact_pool_id, calling_data_record_id,
        actor_user_id, assignment_episode_id, agent_device_id, call_log_id, direction,
        duration_seconds, device_observed_at, normalized_call_start, observed_destination_digits,
        contact_receipt_at, eligible, ineligibility_reason
      )
      select id, org_id, 'data_centre', null, contact_pool_id, calling_data_record_id,
        actor_user_id, null, agent_device_id, 'late-evidence', 'outgoing', 0,
        clock_timestamp(), created_at, destination_digits, clock_timestamp(), false, 'zero_duration'
      from call_attempt_sessions where id = ${oldSession!.id}::uuid
    `;
  } catch (error) {
    retained = /acceptance window|evidence/i.test(String(error));
  }
  record(
    "evidence outside seven days is refused",
    retained,
    retained ? "window enforced" : "inserted",
  );

  const immutable = await makeContact(agentId, phone());
  const immutableSession = await openSession(immutable.recordId, immutable.phone, null);
  await postEvidence(immutableSession.sessionId!, `keep-origin-${immutable.phone}`, 11, "outgoing");
  await ingestApprovedMetaEnquiry({
    source: "facebook_ads",
    externalLeadId: `origin-${immutable.phone}`,
    campaignId: "camp",
    campaignName: "Fixture",
    formId: "form",
    formName: "Fixture",
    fullName: "Origin Fixture",
    phone: immutable.phone,
    rawPayload: { sanitized: true },
  });
  const [kept] = await sql<{ origin: string; lead_id: string | null }[]>`
    select origin, lead_id from call_records where call_attempt_session_id = ${immutableSession.sessionId}::uuid
  `;
  let originMoveRejected = false;
  try {
    await sql`
      update call_records set origin = 'sales_lead'
      where call_attempt_session_id = ${immutableSession.sessionId}::uuid
    `;
  } catch (error) {
    originMoveRejected = /immutable|check|sales-lead|Data Centre/i.test(String(error));
  }
  record(
    "calling origin stays data centre after conversion",
    kept?.origin === "data_centre" && kept.lead_id == null && originMoveRejected,
    `origin ${kept?.origin ?? "missing"} lead ${kept?.lead_id ?? "null"} update rejected ${originMoveRejected}`,
  );

  const refused = applySql(target.url, target.database, rollbackFile);
  record(
    "rollback refused after new history",
    !refused.ok && /rollback refused/i.test(refused.detail),
    refused.ok ? "rollback committed" : "refused",
  );
  const stillThere = await columns("call_attempt_sessions");
  record(
    "forward schema remains",
    stillThere.includes("origin"),
    stillThere.includes("origin") ? "origin present" : "origin missing",
  );
}

try {
  await main();
} catch (error) {
  record("acceptance runner", false, error instanceof Error ? error.message : "failed");
} finally {
  await sql.end({ timeout: 5 });
}

const failed = checks.filter((check) => !check.ok);
process.stdout.write(`\n${checks.length - failed.length}/${checks.length} checks passed\n`);
process.exitCode = failed.length === 0 ? 0 : 1;
