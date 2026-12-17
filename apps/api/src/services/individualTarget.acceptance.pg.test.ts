import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { type Database, drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import type { AuthUser } from "../middleware/auth.js";
import {
  assertTargetActor,
  loadWorkspaceTargets,
  resolveEmployeeTargets,
  saveTargetRevision,
} from "./individualTargetService.js";
import { submitPersonalSimEvidence } from "./personalSimCallingService.js";

const expectedHash = "6991480acdd084035e21c5e491c86b02ea06b33989c3863cc4f285a813687068";
const org = SINGLE_TENANT_ORG_ID;
const adminId = "00000000-0000-0000-0000-000000000001";

function phase4aUrl(): string | null {
  const raw = process.env.PHASE4A_DATABASE_URL?.trim();
  if (!raw) return null;
  const parsed = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "5434" ||
    parsed.username !== "propninja_test_runner" ||
    database !== "propninja_final_phase4a_test"
  ) {
    return null;
  }
  return raw;
}

const url = phase4aUrl();
const client = url ? postgres(url, { max: 4 }) : null;
const db = client ? (drizzle(client) as unknown as Database) : null;
const admin: AuthUser = {
  id: adminId,
  role: "admin",
  email: "admin@propninja.local",
  name: "Admin",
  orgId: org,
  isFirstLogin: false,
};

function stamp() {
  return `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

function phone() {
  return `9${stamp().replace(/\D/g, "").slice(-9).padStart(9, "0")}`;
}

async function failure(run: () => Promise<unknown>) {
  try {
    await run();
    return { code: "", message: "succeeded" };
  } catch (error) {
    const row = error as { code?: string; message?: string };
    return { code: row.code ?? "", message: row.message ?? String(error) };
  }
}

async function bounds() {
  const [row] = await client!<{ as_of: string; day: string; month: string; stale: string }[]>`
    select (clock_timestamp() at time zone 'Asia/Kolkata')::date::text as as_of,
      agent_target_next_working_day((clock_timestamp() at time zone 'Asia/Kolkata')::date)::text as day,
      (date_trunc('month', (clock_timestamp() at time zone 'Asia/Kolkata')::date)::date + interval '1 month')::date::text as month,
      agent_target_next_working_day(((clock_timestamp() at time zone 'Asia/Kolkata')::date - 1))::text as stale
  `;
  if (!row) throw new Error("boundary query returned no row");
  return row;
}

async function insertUser(orgId = org) {
  const id = randomUUID();
  const token = stamp();
  await client!`
    insert into users (id, org_id, username, email, name, role, is_active)
    values (
      ${id}, ${orgId}, ${`p4a-${token}`}, ${`p4a-${token}@example.test`}, 'Synthetic', 'agent', true
    )
  `;
  return id;
}

async function insertOpen(userId: string, scope: "daily" | "monthly", effectiveOn: string) {
  const [row] = await client!<{ id: string }[]>`
    insert into agent_target_versions (
      org_id, user_id, scope, effective_on, created_by, daily_call_target, target_calls
    ) values (
      ${org}, ${userId}, ${scope}, ${effectiveOn}, ${adminId},
      ${scope === "daily" ? 10 : null}, ${scope === "monthly" ? 10 : null}
    )
    returning id
  `;
  return row!.id;
}

async function pauseVersionGuards(tx: postgres.TransactionSql) {
  await tx`alter table agent_target_versions disable trigger agent_target_versions_guard`;
  await tx`alter table agent_target_versions disable trigger agent_target_versions_commit`;
}

async function resumeVersionGuards(tx: postgres.TransactionSql) {
  await tx`alter table agent_target_versions enable trigger agent_target_versions_guard`;
  await tx`alter table agent_target_versions enable trigger agent_target_versions_commit`;
}

async function triggerEnabled() {
  const [row] = await client!<{ tgenabled: string }[]>`
    select tgenabled from pg_trigger where tgname = 'agent_target_versions_guard'
  `;
  expect(row?.tgenabled).toBe("O");
}

describe.skipIf(!client || !db)("phase 4a acceptance on the isolated database", () => {
  beforeAll(async () => {
    await client!`
      insert into organizations (id, name, slug)
      values (${org}, 'Final phase 4a', 'final-phase4a')
      on conflict (id) do nothing
    `;
    await client!`
      insert into users (id, org_id, username, email, name, role, is_active)
      values (
        ${adminId}, ${org}, 'p4a-admin', 'p4a-admin@example.test', 'Synthetic Admin', 'admin', true
      )
      on conflict (id) do nothing
    `;
  });

  afterAll(async () => {
    if (!client) return;
    await triggerEnabled();
    await client.end({ timeout: 5 });
  });

  it("confirms the runner, port, and approved migration hash", async () => {
    const [row] = await client!<
      {
        database: string;
        addr: string | null;
        port: number;
        user: string;
        super: boolean;
        createdb: boolean;
      }[]
    >`
      select current_database() as database,
        inet_server_addr()::text as addr,
        inet_server_port() as port,
        current_user as user,
        rolsuper as super,
        rolcreatedb as createdb
      from pg_roles
      where rolname = current_user
    `;
    expect(row?.database).toBe("propninja_final_phase4a_test");
    expect(row?.addr).toContain("127.0.0.1");
    expect(row?.port).toBe(5434);
    expect(row?.user).toBe("propninja_test_runner");
    expect(row?.super).toBe(false);
    expect(row?.createdb).toBe(false);
    const migration = fileURLToPath(
      new URL(
        "../../../../packages/db/migrations/0076_individual_target_versions.sql",
        import.meta.url,
      ),
    );
    expect(createHash("sha256").update(fs.readFileSync(migration)).digest("hex")).toBe(
      expectedHash,
    );
    const [tracked] = await client!<{ hash: string }[]>`
      select hash from drizzle.__drizzle_migrations where created_at = 1780632546764
    `;
    expect(tracked?.hash).toBe(expectedHash);
  });

  it("rejects a second open row and a historical overlap with SQLSTATE 23P01", async () => {
    const userId = await insertUser();
    const { day } = await bounds();
    await insertOpen(userId, "daily", day);
    const second = await failure(() => insertOpen(userId, "daily", day));
    expect(second.code).toBe("23P01");
    expect(second.message).toMatch(/overlap/);

    const historical = await insertUser();
    const overlapped = await failure(() =>
      client!.begin(async (tx) => {
        await pauseVersionGuards(tx);
        await tx`
          insert into agent_target_versions (
            org_id, user_id, scope, effective_on, superseded_on, created_by, daily_call_target
          ) values (
            ${org}, ${historical}, 'daily', '2026-12-01'::date, '2026-12-20'::date, ${adminId}, 3
          )
        `;
        await resumeVersionGuards(tx);
        await tx`
          insert into agent_target_versions (
            org_id, user_id, scope, effective_on, created_by, daily_call_target
          ) values (${org}, ${historical}, 'daily', ${day}, ${adminId}, 4)
        `;
      }),
    );
    expect(overlapped.code).toBe("23P01");
    expect(overlapped.message).toMatch(/overlap/);
    await triggerEnabled();
  });

  it("rejects voiding a started version and a retroactive close", async () => {
    const userId = await insertUser();
    const { as_of: asOf } = await bounds();
    const started = await failure(() =>
      client!.begin(async (tx) => {
        await pauseVersionGuards(tx);
        const [row] = await tx<{ id: string }[]>`
          insert into agent_target_versions (
            org_id, user_id, scope, effective_on, created_by, daily_call_target
          ) values (${org}, ${userId}, 'daily', ${asOf}::date, ${adminId}, 1)
          returning id
        `;
        await resumeVersionGuards(tx);
        await tx`
          update agent_target_versions
          set superseded_on = effective_on
          where id = ${row!.id}
        `;
      }),
    );
    expect(started.message).toMatch(/started target version cannot be voided/);

    const closed = await failure(() =>
      client!.begin(async (tx) => {
        await pauseVersionGuards(tx);
        const [row] = await tx<{ id: string }[]>`
          insert into agent_target_versions (
            org_id, user_id, scope, effective_on, created_by, daily_call_target
          ) values (
            ${org}, ${userId}, 'daily', (${asOf}::date - 1), ${adminId}, 1
          )
          returning id
        `;
        await resumeVersionGuards(tx);
        await tx`
          update agent_target_versions
          set superseded_on = ${asOf}::date
          where id = ${row!.id}
        `;
      }),
    );
    expect(closed.message).toMatch(/next approved boundary/);
    await triggerEnabled();
  });

  it("rejects another organization's employee and creation actor", async () => {
    const foreignOrg = randomUUID();
    const token = stamp();
    await client!`
      insert into organizations (id, name, slug)
      values (${foreignOrg}, 'Outside', ${`outside-${token}`})
    `;
    const foreignUser = await insertUser(foreignOrg);
    const employee = await insertUser();
    const { day } = await bounds();
    const employeeReject = await failure(
      () =>
        client!`
        insert into agent_target_versions (
          org_id, user_id, scope, effective_on, created_by, daily_call_target
        ) values (${org}, ${foreignUser}, 'daily', ${day}, ${adminId}, 1)
      `,
    );
    expect(employeeReject.message).toMatch(/employee is not in the organization/);
    const actorReject = await failure(
      () =>
        client!`
        insert into agent_target_versions (
          org_id, user_id, scope, effective_on, created_by, daily_call_target
        ) values (${org}, ${employee}, 'daily', ${day}, ${foreignUser}, 1)
      `,
    );
    expect(actorReject.message).toMatch(/actor is not in the organization/);
    await expect(assertTargetActor(db!, admin, foreignUser, "write")).rejects.toThrow(
      /organization/,
    );

    const saved = await saveTargetRevision(db!, admin, {
      userId: employee,
      scope: "daily",
      baseRevisionId: null,
      dailyCallTarget: 8,
      dailyTalkMinutes: null,
      dailyFollowUpTarget: null,
      dailySiteVisitTarget: null,
    });
    expect(saved?.orgId).toBe(org);
    expect(saved?.createdBy).toBe(admin.id);
    expect(saved?.userId).toBe(employee);
  });

  it("counts genuine outgoing evidence and excludes the other attempt sources", async () => {
    const userId = await insertUser();
    const [schedule] = await client!<{ org_id: string }[]>`
      select org_id from escalation_schedules where org_id = ${org} limit 1
    `;
    if (!schedule) {
      await client!`
        insert into escalation_schedules (
          org_id, enabled, timezone, working_days, opens_at, closes_at, deadline_working_minutes
        ) values (
          ${org}, false, 'Asia/Kolkata', ${[0, 2, 3, 4, 5, 6]}::smallint[], '10:00', '19:00', 30
        )
      `;
    }

    async function world() {
      const digits = phone();
      const episode = randomUUID();
      const installation = `install-${stamp()}`;
      const [lead] = await client!<{ id: string }[]>`
        insert into leads (
          org_id, lead_code, first_name, last_name, phone, assigned_to, assignment_episode_id,
          estimated_value
        ) values (
          ${org}, ${`P4A-${stamp()}`}, 'Phase', 'Lead', ${digits}, ${userId}, ${episode}, 999999
        )
        returning id
      `;
      const [device] = await client!<{ id: string }[]>`
        insert into agent_devices (user_id, device_id, platform, installation_id)
        values (${userId}, ${`dev-${stamp()}`}, 'android', ${installation})
        returning id
      `;
      const [session] = await client!<{ id: string; created_at: Date }[]>`
        insert into call_attempt_sessions (
          org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id, installation_id,
          destination_e164, destination_digits, state, created_at, expires_at, evidence_accept_until
        )
        select ${org}, ${lead!.id}, ${userId}, ${episode}, ${device!.id}, ${installation},
          ${`+91${digits}`}, ${digits}, 'authorized', stamp, stamp + interval '15 minutes',
          stamp + interval '7 days'
        from (select clock_timestamp() as stamp) clock
        returning id, created_at
      `;
      return {
        leadId: lead!.id,
        episode,
        sessionId: session!.id,
        started: new Date(session!.created_at),
      };
    }

    async function escalation(episode: string, leadId: string) {
      await client!`
        insert into lead_assignment_escalations (
          assignment_episode_id, org_id, lead_id, assignee_user_id, schedule_version,
          schedule_snapshot, started_at, due_at
        ) values (
          ${episode}, ${org}, ${leadId}, ${userId}, 1,
          ${JSON.stringify({
            timezone: "Asia/Kolkata",
            working_days: [0, 2, 3, 4, 5, 6],
            opens_at: "10:00",
            closes_at: "19:00",
            version: 1,
          })}::jsonb,
          clock_timestamp(), clock_timestamp() + interval '1 hour'
        )
      `;
    }

    const positive = await world();
    const positiveLog = randomUUID();
    const short = await submitPersonalSimEvidence({
      actorUserId: userId,
      sessionId: positive.sessionId,
      callLogId: positiveLog,
      durationSeconds: 2,
      deviceObservedAt: positive.started,
      normalizedCallStart: positive.started,
      technicalFailure: false,
    });
    expect(short.eligible).toBe(true);
    expect(short.callRecordId).not.toBeNull();

    const zero = await world();
    await escalation(zero.episode, zero.leadId);
    const silent = await submitPersonalSimEvidence({
      actorUserId: userId,
      sessionId: zero.sessionId,
      callLogId: randomUUID(),
      durationSeconds: 0,
      deviceObservedAt: zero.started,
      normalizedCallStart: zero.started,
      technicalFailure: false,
    });
    expect(silent.eligible).toBe(false);
    expect(silent.callRecordId).toBeTruthy();
    const [unresolved] = await client!<{ resolved_at: Date | null }[]>`
      select resolved_at from lead_assignment_escalations
      where assignment_episode_id = ${zero.episode}
    `;
    expect(unresolved?.resolved_at ?? null).toBeNull();

    const failed = await world();
    await escalation(failed.episode, failed.leadId);
    const technical = await submitPersonalSimEvidence({
      actorUserId: userId,
      sessionId: failed.sessionId,
      callLogId: randomUUID(),
      durationSeconds: 8,
      deviceObservedAt: failed.started,
      normalizedCallStart: failed.started,
      technicalFailure: true,
    });
    expect(technical.callRecordId).toBeNull();

    const prior = await world();
    await escalation(prior.episode, prior.leadId);
    await client!`
      update call_attempt_sessions set state = 'superseded' where id = ${prior.sessionId}
    `;
    await client!`
      update leads set assignment_episode_id = ${randomUUID()} where id = ${prior.leadId}
    `;
    const previous = await submitPersonalSimEvidence({
      actorUserId: userId,
      sessionId: prior.sessionId,
      callLogId: randomUUID(),
      durationSeconds: 6,
      deviceObservedAt: prior.started,
      normalizedCallStart: prior.started,
      technicalFailure: false,
    });
    expect(previous.eligible).toBe(false);
    expect(previous.callRecordId).toBeNull();

    const replay = await submitPersonalSimEvidence({
      actorUserId: userId,
      sessionId: positive.sessionId,
      callLogId: positiveLog,
      durationSeconds: 2,
      deviceObservedAt: positive.started,
      normalizedCallStart: positive.started,
      technicalFailure: false,
    });
    expect(replay.evidenceId).toBeTruthy();

    const incomingWorld = await world();
    const incoming = await failure(
      () =>
        client!`
        insert into device_call_evidence (
          session_id, org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id,
          call_log_id, direction, duration_seconds, device_observed_at, normalized_call_start,
          observed_destination_digits, contact_receipt_at, eligible
        )
        select id, org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id,
          ${randomUUID()}, 'incoming', 4, created_at, created_at, destination_digits,
          created_at + interval '30 seconds', true
        from call_attempt_sessions
        where id = ${incomingWorld.sessionId}
      `,
    );
    expect(incoming.message).toMatch(/direction_check|outgoing/);

    const { as_of: asOf } = await bounds();
    const beforeManual = await loadWorkspaceTargets(db!, [userId], asOf);
    expect(beforeManual.dailyCalls.actual).toBe(2);
    expect(beforeManual.dailyTalkSeconds.actual).toBe(0);
    const [records] = await client!<{ count: number }[]>`
      select count(*)::int as count from call_records where user_id = ${userId}
    `;
    expect(records?.count).toBe(2);
    const [openEscalations] = await client!<{ count: number }[]>`
      select count(*)::int as count
      from lead_assignment_escalations
      where assignee_user_id = ${userId} and resolved_at is null
    `;
    expect(openEscalations?.count).toBe(3);

    await client!`
      insert into call_records (
        org_id, user_id, phone_number, direction, status, source, started_at, duration_seconds,
        outcome
      ) values (
        ${org}, ${userId}, ${phone()}, 'outgoing', 'completed', 'web-manual', clock_timestamp(), 2,
        'answered'
      )
    `;
    const shortManual = await loadWorkspaceTargets(db!, [userId], asOf);
    expect(shortManual.dailyCalls.actual).toBe(2);
    expect(shortManual.dailyTalkSeconds.actual).toBe(0);

    await client!`
      insert into call_records (
        org_id, user_id, phone_number, direction, status, source, started_at, duration_seconds,
        outcome
      ) values (
        ${org}, ${userId}, ${phone()}, 'outgoing', 'completed', 'web-manual', clock_timestamp(), 10,
        'answered'
      )
    `;
    const answered = await loadWorkspaceTargets(db!, [userId], asOf);
    expect(answered.dailyCalls.actual).toBe(2);
    expect(answered.dailyTalkSeconds.actual).toBe(10);
  });

  it("counts zero confirmed bookings in the current month while the target stays configurable", async () => {
    const pendingUser = await insertUser();
    const saved = await saveTargetRevision(db!, admin, {
      userId: pendingUser,
      scope: "monthly",
      baseRevisionId: null,
      targetCalls: 20,
      targetSiteVisits: 2,
      targetBookings: 4,
      targetRevenue: "500000.00",
    });
    expect(saved?.targetBookings).toBe(4);
    const { month, as_of: asOf } = await bounds();
    expect(saved?.effectiveOn).toBe(month);

    const currentUser = await insertUser();
    await client!.begin(async (tx) => {
      await pauseVersionGuards(tx);
      await tx`
        insert into agent_target_versions (
          org_id, user_id, scope, effective_on, created_by, target_bookings
        ) values (${org}, ${currentUser}, 'monthly', ${`${asOf.slice(0, 7)}-01`}::date, ${adminId}, 4)
      `;
      await resumeVersionGuards(tx);
    });
    await client!`
      insert into leads (
        org_id, lead_code, first_name, last_name, phone, assigned_to, lead_status
      ) values (
        ${org}, ${`P4A-WON-${stamp()}`}, 'Won', 'Lead', ${phone()}, ${currentUser}, 'won'
      )
    `;
    const workspace = await loadWorkspaceTargets(db!, [currentUser], asOf);
    expect(workspace.monthlyBookings.target).toBe(4);
    expect(workspace.monthlyBookings.actual).toBe(0);
    expect(workspace.monthlyBookings.actualState).toBe("value");
    expect(workspace.monthlyBookings.state).toBe("actual_zero");
    expect(workspace.monthlyBookings.percent).toBe(0);
    await triggerEnabled();
  });

  it("recognizes only approved collected closure shares", async () => {
    const userId = await insertUser();
    const { as_of: asOf } = await bounds();
    const collected = randomUUID();
    const raised = randomUUID();
    const pending = randomUUID();
    await client!`
      insert into transaction_closures (
        id, org_id, tcf_code, status, invoice_status, net_revenue, deal_closure_date, created_by
      ) values
        (${collected}, ${org}, ${`P4A-${stamp()}`}, 'approved', 'raised', 1000, ${asOf}, ${adminId}),
        (${raised}, ${org}, ${`P4A-${stamp()}`}, 'approved', 'raised', 8000, ${asOf}, ${adminId}),
        (${pending}, ${org}, ${`P4A-${stamp()}`}, 'pending_approval', 'raised', 7000, ${asOf}, ${adminId})
    `;
    await client!`
      insert into transaction_closure_shares (tcf_id, user_id, employee_name, share_percent)
      values
        (${collected}, ${userId}, 'Synthetic', 50),
        (${raised}, ${userId}, 'Synthetic', 100),
        (${pending}, ${userId}, 'Synthetic', 100)
    `;
    await client!`
      update transaction_closures
      set invoice_status = 'collected'
      where id in (${collected}, ${pending})
    `;
    const workspace = await loadWorkspaceTargets(db!, [userId], asOf);
    expect(workspace.monthlyRevenue.actual).toBe(500);
  });

  it("uses a covering null instead of legacy data and keeps explicit zero", async () => {
    const { as_of: asOf } = await bounds();
    const month = asOf.slice(0, 7);
    const monthStart = `${month}-01`;
    const covered = await insertUser();
    const zero = await insertUser();
    const legacy = await insertUser();
    const missing = await insertUser();
    await client!`
      insert into agent_targets (
        org_id, user_id, month, target_calls, target_site_visits, target_bookings, target_revenue
      ) values
        (${org}, ${covered}, ${month}, 11, 0, 0, 0),
        (${org}, ${legacy}, ${month}, 11, 0, 0, 0)
    `;
    await client!.begin(async (tx) => {
      await pauseVersionGuards(tx);
      await tx`
        insert into agent_target_versions (
          org_id, user_id, scope, effective_on, created_by, target_calls
        ) values
          (${org}, ${covered}, 'monthly', ${monthStart}::date, ${adminId}, null),
          (${org}, ${zero}, 'monthly', ${monthStart}::date, ${adminId}, 0)
      `;
      await resumeVersionGuards(tx);
    });
    const coveredResult = await resolveEmployeeTargets(db!, covered, asOf);
    const zeroResult = await resolveEmployeeTargets(db!, zero, asOf);
    const legacyResult = await resolveEmployeeTargets(db!, legacy, asOf);
    const missingResult = await resolveEmployeeTargets(db!, missing, asOf);
    expect(coveredResult.calls).toBeNull();
    expect(zeroResult.calls).toBe(0);
    expect(legacyResult.calls).toBe(11);
    expect(missingResult.calls).toBeNull();

    const coveredWorkspace = await loadWorkspaceTargets(db!, [covered], asOf);
    const zeroWorkspace = await loadWorkspaceTargets(db!, [zero], asOf);
    expect(coveredWorkspace.monthlyCalls.state).toBe("unconfigured");
    expect(coveredWorkspace.monthlyCalls.target).toBeNull();
    expect(zeroWorkspace.monthlyCalls.state).toBe("explicit_zero");
    expect(zeroWorkspace.monthlyCalls.target).toBe(0);
    expect(zeroWorkspace.monthlyCalls.percent).toBe(0);
    await triggerEnabled();
  });

  it("returns Monday actuals without a required daily assessment", async () => {
    const userId = await insertUser();
    const digits = phone();
    const episode = randomUUID();
    const [lead] = await client!<{ id: string }[]>`
      insert into leads (
        org_id, lead_code, first_name, last_name, phone, assigned_to, assignment_episode_id
      ) values (
        ${org}, ${`P4A-MON-${stamp()}`}, 'Monday', 'Lead', ${digits}, ${userId}, ${episode}
      )
      returning id
    `;
    const installation = `install-${stamp()}`;
    const [device] = await client!<{ id: string }[]>`
      insert into agent_devices (user_id, device_id, platform, installation_id)
      values (${userId}, ${`dev-${stamp()}`}, 'android', ${installation})
      returning id
    `;
    const started = "2026-12-14 10:00:00+05:30";
    const [session] = await client!<{ id: string }[]>`
      insert into call_attempt_sessions (
        org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id, installation_id,
        destination_e164, destination_digits, state, created_at, expires_at, evidence_accept_until
      ) values (
        ${org}, ${lead!.id}, ${userId}, ${episode}, ${device!.id}, ${installation},
        ${`+91${digits}`}, ${digits}, 'authorized', ${started}::timestamptz,
        ${started}::timestamptz + interval '15 minutes',
        ${started}::timestamptz + interval '7 days'
      )
      returning id
    `;
    await client!`
      insert into device_call_evidence (
        session_id, org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id,
        call_log_id, direction, duration_seconds, device_observed_at, normalized_call_start,
        observed_destination_digits, contact_receipt_at, eligible
      ) values (
        ${session!.id}, ${org}, ${lead!.id}, ${userId}, ${episode}, ${device!.id},
        ${randomUUID()}, 'outgoing', 2, ${started}::timestamptz, ${started}::timestamptz,
        ${digits}, ${started}::timestamptz + interval '30 seconds', true
      )
    `;
    const monday = await loadWorkspaceTargets(db!, [userId], "2026-12-14");
    const sunday = await loadWorkspaceTargets(db!, [userId], "2026-12-13");
    expect(monday.mandatoryDailyAssessment).toBe(false);
    expect(monday.dailyCalls.actual).toBe(1);
    expect(sunday.mandatoryDailyAssessment).toBe(true);
    expect(
      await client!`select agent_target_next_working_day('2026-12-14'::date)::text as day`.then(
        (rows) => rows[0]?.day,
      ),
    ).toBe("2026-12-15");
  });

  it("rolls back a void when the replacement insert fails", async () => {
    const userId = await insertUser();
    const { day } = await bounds();
    const id = await insertOpen(userId, "daily", day);
    const replaced = await failure(() =>
      client!.begin(async (tx) => {
        await tx`
          update agent_target_versions
          set superseded_on = effective_on
          where id = ${id}
        `;
        await tx`
          insert into agent_target_versions (
            org_id, user_id, scope, effective_on, created_by, daily_call_target
          ) values (${org}, ${userId}, 'daily', '2099-01-01', ${adminId}, 2)
        `;
      }),
    );
    expect(replaced.message).toMatch(/next approved boundary/);
    const [row] = await client!<{ superseded_on: string | null }[]>`
      select superseded_on::text from agent_target_versions where id = ${id}
    `;
    expect(row?.superseded_on).toBeNull();
  });

  it("rejects a close that is not the post-lock boundary without moving the clock", async () => {
    const [order] = await client!<{ lock_at: number; clock_at: number }[]>`
      select position('pg_advisory_xact_lock' in pg_get_functiondef('agent_target_versions_guard()'::regprocedure)) as lock_at,
        position('clock_timestamp' in pg_get_functiondef('agent_target_versions_guard()'::regprocedure)) as clock_at
    `;
    expect(order!.lock_at).toBeGreaterThan(0);
    expect(order!.clock_at).toBeGreaterThan(order!.lock_at);

    const userId = await insertUser();
    const { day, stale } = await bounds();
    const id = await insertOpen(userId, "daily", day);
    const future = await failure(
      () =>
        client!`
        update agent_target_versions
        set superseded_on = '2099-01-01'
        where id = ${id}
      `,
    );
    expect(future.message).toMatch(/next approved boundary/);
    if (stale !== day) {
      const staleClose = await failure(
        () =>
          client!`
          update agent_target_versions
          set superseded_on = ${stale}
          where id = ${id}
        `,
      );
      expect(staleClose.message).toMatch(/next approved boundary|end is before/);
    }
    const [row] = await client!<{ superseded_on: string | null }[]>`
      select superseded_on::text from agent_target_versions where id = ${id}
    `;
    expect(row?.superseded_on).toBeNull();
  });

  it("keeps the version when a waiting delete loses the race, and rejects a deleted employee", async () => {
    const deletedFirst = await insertUser();
    await client!`delete from users where id = ${deletedFirst}`;
    const { day } = await bounds();
    const missing = await failure(() => insertOpen(deletedFirst, "daily", day));
    expect(missing.message).toMatch(/employee/);

    const userId = await insertUser();
    const right = postgres(url!, { max: 1 });
    let release = () => {};
    const locked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const holder = client!.begin(async (tx) => {
      await tx`select id from users where id = ${userId} for share`;
      release();
      await tx`select pg_sleep(0.8)`;
      await tx`
        insert into agent_target_versions (
          org_id, user_id, scope, effective_on, created_by, daily_call_target
        ) values (${org}, ${userId}, 'daily', ${day}::date, ${adminId}, 6)
      `;
    });
    const removed = (async () => {
      await locked;
      const started = Date.now();
      await right.begin(async (tx) => {
        await tx`select set_config('lock_timeout', '5s', true)`;
        await tx`delete from users where id = ${userId}`;
      });
      return Date.now() - started;
    })();
    await holder;
    expect(await removed).toBeGreaterThan(500);
    await right.end({ timeout: 5 });
    const [version] = await client!<{ id: string }[]>`
      select id from agent_target_versions where user_id = ${userId}
    `;
    const [user] = await client!<{ id: string }[]>`
      select id from users where id = ${userId}
    `;
    expect(version?.id).toBeTruthy();
    expect(user).toBeUndefined();
  });
});
