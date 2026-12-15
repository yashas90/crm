import { createHash } from "node:crypto";
import fs from "node:fs";
import { callRecords, leadAssignmentEscalations, notifications } from "@propninja/db";
import { eq, sql as query } from "drizzle-orm";
import { Hono } from "hono";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { syncPersonalSimEscalations } from "../jobs/personalSimEscalationJob.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { getDb } from "../lib/db.js";
import type { AuthUser } from "../middleware/auth.js";
import { callsRoute } from "../routes/calls.js";
import { escalationsRoute } from "../routes/escalations.js";
import { callService } from "./callService.js";
import { applyEpisodeChange } from "./followUpExceptionService.js";
import { leadService } from "./leadService.js";
import {
  PersonalSimCallingError,
  createPersonalSimSession,
  evaluatePersonalSimEscalations,
  expirePersonalSimSessions,
  openAssignmentEscalation,
  saveEscalationSchedule,
  submitPersonalSimEvidence,
} from "./personalSimCallingService.js";

const MIGRATION_HASH = "254f9dc620e40bb91832f155671db7ad8233e94be5d1e5a9c1caaeb407a4e950";
const MIGRATION_WHEN = "1780632546762";
const MIGRATION_75_WHEN = "1780632546763";

function phase3cUrl(): string | null {
  const raw = process.env.PHASE3C_DATABASE_URL?.trim();
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!raw || raw !== databaseUrl) return null;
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
    database !== "propninja_phase3c_migration_test"
  ) {
    return null;
  }
  return raw;
}

const url = phase3cUrl();

type Fixture = {
  managerId: string;
  generalManagerId: string;
  agentId: string;
  loneAgentId: string;
  deviceId: string;
  installationId: string;
};

function appFor(user: AuthUser) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("authUser", user);
    await next();
  });
  app.route("/api/calls", callsRoute);
  app.route("/api/escalations", escalationsRoute);
  return app;
}

function auth(id: string, role: AuthUser["role"]): AuthUser {
  return {
    id,
    email: `${role}@example.test`,
    name: role,
    role,
    orgId: SINGLE_TENANT_ORG_ID,
    isFirstLogin: false,
  };
}

describe.skipIf(!url)("personal SIM service runtime", () => {
  const sql = postgres(url!, { max: 4 });
  let fx: Fixture;

  beforeAll(async () => {
    const [identity] = await sql<
      {
        db: string;
        addr: string | null;
        port: number;
        role: string;
        super: boolean;
        createdb: boolean;
        owner: string;
      }[]
    >`
      select current_database() as db,
        host(inet_server_addr()) as addr,
        inet_server_port() as port,
        current_user as role,
        (select rolsuper from pg_roles where rolname = current_user) as super,
        (select rolcreatedb from pg_roles where rolname = current_user) as createdb,
        (select pg_catalog.pg_get_userbyid(datdba) from pg_database where datname = current_database()) as owner
    `;
    const [migration] = await sql<{ hash: string }[]>`
      select hash from drizzle.__drizzle_migrations where created_at = ${MIGRATION_WHEN}
    `;
    const recoveryFile = fs.readFileSync(
      new URL(
        "../../../../packages/db/migrations/0075_missing_manager_recovery_delivery.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const recoveryHash = createHash("sha256").update(recoveryFile).digest("hex");
    const [recovery] = await sql<{ hash: string }[]>`
      select hash from drizzle.__drizzle_migrations where created_at = ${MIGRATION_75_WHEN}
    `;
    if (
      identity?.db !== "propninja_phase3c_migration_test" ||
      identity.addr !== "127.0.0.1" ||
      identity.port !== 5434 ||
      identity.role !== "propninja_test_runner" ||
      identity.super !== false ||
      identity.createdb !== false ||
      identity.owner !== "propninja_test_runner" ||
      migration?.hash !== MIGRATION_HASH ||
      recovery?.hash !== recoveryHash
    ) {
      throw new Error("refusing to write: isolated personal SIM database identity did not match");
    }
    await sql`
      insert into organizations (id, name, slug)
      values (${SINGLE_TENANT_ORG_ID}, 'PropNinja', 'propninja-runtime')
      on conflict (id) do nothing
    `;
    const stamp = `${Date.now()}`;
    const [manager] = await sql<{ id: string }[]>`
      insert into users (org_id, username, email, name, role)
      values (${SINGLE_TENANT_ORG_ID}, ${`mgr-${stamp}`}, ${`mgr-${stamp}@example.test`}, 'Reporting', 'manager')
      returning id
    `;
    const [general] = await sql<{ id: string }[]>`
      insert into users (org_id, username, email, name, role)
      values (${SINGLE_TENANT_ORG_ID}, ${`gm-${stamp}`}, ${`gm-${stamp}@example.test`}, 'General', 'manager')
      returning id
    `;
    const [agent] = await sql<{ id: string }[]>`
      insert into users (org_id, username, email, name, role, reporting_to_id, general_manager_id)
      values (
        ${SINGLE_TENANT_ORG_ID}, ${`agt-${stamp}`}, ${`agt-${stamp}@example.test`}, 'Agent', 'agent',
        ${manager!.id}, ${general!.id}
      )
      returning id
    `;
    const [lone] = await sql<{ id: string }[]>`
      insert into users (org_id, username, email, name, role)
      values (${SINGLE_TENANT_ORG_ID}, ${`lone-${stamp}`}, ${`lone-${stamp}@example.test`}, 'Lone', 'agent')
      returning id
    `;
    const installationId = `install-${stamp}`;
    const [device] = await sql<{ id: string }[]>`
      insert into agent_devices (user_id, device_id, platform, installation_id)
      values (${agent!.id}, ${`dev-${stamp}`}, 'android', ${installationId})
      returning id
    `;
    fx = {
      managerId: manager!.id,
      generalManagerId: general!.id,
      agentId: agent!.id,
      loneAgentId: lone!.id,
      deviceId: device!.id,
      installationId,
    };
    await saveEscalationSchedule({
      enabled: true,
      workingDays: [0, 2, 3, 4, 5, 6],
      opensAt: "10:00",
      closesAt: "19:00",
    });
  });

  afterAll(async () => {
    await saveEscalationSchedule({ enabled: false });
    await sql.end();
  });

  async function makeLead(assignee = fx.agentId) {
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
    const phone = `9${stamp.replace(/\D/g, "").slice(-9).padStart(9, "0")}`;
    const episode = crypto.randomUUID();
    const [lead] = await sql<{ id: string }[]>`
      insert into leads (
        org_id, lead_code, first_name, last_name, phone, assigned_to, assignment_episode_id, lead_status
      ) values (
        ${SINGLE_TENANT_ORG_ID}, ${`RT-${stamp}`}, 'Runtime', 'Lead', ${phone}, ${assignee}, ${episode}, 'new'
      )
      returning id
    `;
    return { id: lead!.id, episode, phone };
  }

  async function evidenceInput(
    sessionId: string,
    start: Date,
    duration: number,
    extra: { technicalFailure?: boolean; callLogId?: string } = {},
  ) {
    return submitPersonalSimEvidence({
      actorUserId: fx.agentId,
      sessionId,
      callLogId: extra.callLogId ?? crypto.randomUUID(),
      durationSeconds: duration,
      deviceObservedAt: new Date("2020-01-01T00:00:00.000Z"),
      normalizedCallStart: start,
      technicalFailure: extra.technicalFailure ?? false,
    });
  }

  it("creates a session without counting a verified call, including while a timer is absent", async () => {
    await saveEscalationSchedule({ enabled: false });
    const lead = await makeLead();
    const session = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: lead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: `+91${lead.phone}`,
    });
    expect(session.destinationDigits).toBe(lead.phone);
    const [row] = await sql<{ state: string; created: Date; expires: Date; accept: Date }[]>`
      select state, created_at as created, expires_at as expires, evidence_accept_until as accept
      from call_attempt_sessions where id = ${session.sessionId}
    `;
    expect(row?.state).toBe("authorized");
    expect(row!.expires.getTime() - row!.created.getTime()).toBe(15 * 60 * 1000);
    expect(row!.accept.getTime() - row!.created.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
    const calls = await sql<{ count: number }[]>`
      select count(*)::int as count from call_records where call_attempt_session_id = ${session.sessionId}
    `;
    expect(calls[0]?.count).toBe(0);
    const timers = await sql<{ count: number }[]>`
      select count(*)::int as count from lead_assignment_escalations where lead_id = ${lead.id}
    `;
    expect(timers[0]?.count).toBe(0);
    await expect(
      createPersonalSimSession({
        actorUserId: fx.loneAgentId,
        leadId: lead.id,
        agentDeviceId: fx.deviceId,
        installationId: fx.installationId,
        destination: lead.phone,
      }),
    ).rejects.toBeInstanceOf(PersonalSimCallingError);
    await saveEscalationSchedule({ enabled: true });
  });

  it("initializes a missing episode for the current assignee and leaves ownership unchanged", async () => {
    const lead = await makeLead();
    const [before] = await sql<
      { assigned_to: string; lead_status: string; phone: string; updated_at: Date }[]
    >`
      update leads set assignment_episode_id = null
      where id = ${lead.id}
      returning assigned_to, lead_status, phone, updated_at
    `;
    const session = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: lead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: lead.phone,
    });
    const [after] = await sql<
      {
        assigned_to: string;
        lead_status: string;
        phone: string;
        episode: string | null;
        updated_at: Date;
      }[]
    >`
      select assigned_to, lead_status, phone, assignment_episode_id as episode, updated_at
      from leads where id = ${lead.id}
    `;
    expect(after?.assigned_to).toBe(before?.assigned_to);
    expect(after?.lead_status).toBe(before?.lead_status);
    expect(after?.phone).toBe(before?.phone);
    expect(after?.updated_at.getTime()).toBe(before?.updated_at.getTime());
    expect(after?.episode).toBeTruthy();
    const [stored] = await sql<{ assignment_episode_id: string }[]>`
      select assignment_episode_id from call_attempt_sessions where id = ${session.sessionId}
    `;
    expect(stored?.assignment_episode_id).toBe(after?.episode);
    const [history] = await sql<{ count: number }[]>`
      select count(*)::int as count from lead_assignments where lead_id = ${lead.id}
    `;
    expect(history?.count).toBe(0);
    const [escalations] = await sql<{ count: number }[]>`
      select count(*)::int as count from lead_assignment_escalations where lead_id = ${lead.id}
    `;
    expect(escalations?.count).toBe(0);
  });

  it("keeps an existing episode when the assigned executive opens a call", async () => {
    const lead = await makeLead();
    const session = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: lead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: lead.phone,
    });
    const [row] = await sql<{ episode: string; assignment_episode_id: string }[]>`
      select l.assignment_episode_id as episode, s.assignment_episode_id
      from leads l
      join call_attempt_sessions s on s.id = ${session.sessionId}
      where l.id = ${lead.id}
    `;
    expect(row?.episode).toBe(lead.episode);
    expect(row?.assignment_episode_id).toBe(lead.episode);
  });

  it("rejects another employee and an assignee change that lands before the session", async () => {
    const lead = await makeLead();
    await expect(
      createPersonalSimSession({
        actorUserId: fx.loneAgentId,
        leadId: lead.id,
        agentDeviceId: fx.deviceId,
        installationId: fx.installationId,
        destination: lead.phone,
      }),
    ).rejects.toMatchObject({ status: 403 });
    const replacement = crypto.randomUUID();
    await sql`
      update leads
      set assigned_to = ${fx.loneAgentId}, assignment_episode_id = ${replacement}
      where id = ${lead.id}
    `;
    await expect(
      createPersonalSimSession({
        actorUserId: fx.agentId,
        leadId: lead.id,
        agentDeviceId: fx.deviceId,
        installationId: fx.installationId,
        destination: lead.phone,
      }),
    ).rejects.toMatchObject({ status: 403 });
    const [unchanged] = await sql<{ episode: string; assigned_to: string }[]>`
      select assignment_episode_id as episode, assigned_to from leads where id = ${lead.id}
    `;
    expect(unchanged?.assigned_to).toBe(fx.loneAgentId);
    expect(unchanged?.episode).toBe(replacement);
  });

  it("rejects a missing or invalid customer number before opening a session", async () => {
    const lead = await makeLead();
    await expect(
      createPersonalSimSession({
        actorUserId: fx.agentId,
        leadId: lead.id,
        agentDeviceId: fx.deviceId,
        installationId: fx.installationId,
        destination: "12",
      }),
    ).rejects.toBeInstanceOf(PersonalSimCallingError);
    const [sessions] = await sql<{ count: number }[]>`
      select count(*)::int as count from call_attempt_sessions where lead_id = ${lead.id}
    `;
    expect(sessions?.count).toBe(0);
  });

  it("creates one episode and one open session when two requests arrive together", async () => {
    const lead = await makeLead();
    await sql`update leads set assignment_episode_id = null where id = ${lead.id}`;
    const [first, second] = await Promise.all([
      createPersonalSimSession({
        actorUserId: fx.agentId,
        leadId: lead.id,
        agentDeviceId: fx.deviceId,
        installationId: fx.installationId,
        destination: lead.phone,
      }),
      createPersonalSimSession({
        actorUserId: fx.agentId,
        leadId: lead.id,
        agentDeviceId: fx.deviceId,
        installationId: fx.installationId,
        destination: lead.phone,
      }),
    ]);
    const episodes = await sql<{ episode: string }[]>`
      select assignment_episode_id as episode from leads where id = ${lead.id}
    `;
    expect(episodes).toHaveLength(1);
    expect(episodes[0]?.episode).toBeTruthy();
    const [open] = await sql<{ count: number }[]>`
      select count(*)::int as count from call_attempt_sessions
      where lead_id = ${lead.id} and state = 'authorized'
    `;
    expect(open?.count).toBe(1);
    expect([first.sessionId, second.sessionId]).toContain(
      (
        await sql<{ id: string }[]>`
          select id from call_attempt_sessions
          where lead_id = ${lead.id} and state = 'authorized'
        `
      )[0]?.id,
    );
  });

  it("accepts one, two, and three second evidence and stores zero and technical failure as unverified", async () => {
    const lead = await makeLead();
    const opened = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: lead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: lead.phone,
    });
    const [session] = await sql<{ created: Date; expires: Date }[]>`
      select created_at as created, expires_at as expires from call_attempt_sessions where id = ${opened.sessionId}
    `;
    const one = await evidenceInput(opened.sessionId, session!.created, 1);
    expect(one.eligible).toBe(true);
    expect(one.unverified).toBe(false);
    expect(one.callRecordId).toBeTruthy();
    const again = await evidenceInput(opened.sessionId, session!.created, 1, {
      callLogId: (
        await sql<{ call_log_id: string }[]>`
        select call_log_id from device_call_evidence where id = ${one.evidenceId}
      `
      )[0]!.call_log_id,
    });
    expect(again.evidenceId).toBe(one.evidenceId);
    const linked = await sql<{ count: number }[]>`
      select count(*)::int as count from call_records where call_attempt_session_id = ${opened.sessionId}
    `;
    expect(linked[0]?.count).toBe(1);

    const secondLead = await makeLead();
    const second = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: secondLead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: secondLead.phone,
    });
    const two = await evidenceInput(second.sessionId, new Date(), 2);
    expect(two.eligible).toBe(true);

    const thirdLead = await makeLead();
    const third = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: thirdLead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: thirdLead.phone,
    });
    const three = await evidenceInput(third.sessionId, new Date(), 3);
    expect(three.eligible).toBe(true);

    const zeroLead = await makeLead();
    const zeroSession = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: zeroLead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: zeroLead.phone,
    });
    const zero = await evidenceInput(zeroSession.sessionId, new Date(), 0);
    expect(zero.eligible).toBe(false);
    expect(zero.callRecordId).toBeTruthy();
    const failureLead = await makeLead();
    const failureSession = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: failureLead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: failureLead.phone,
    });
    const failure = await evidenceInput(failureSession.sessionId, new Date(), 12, {
      technicalFailure: true,
    });
    expect(failure.eligible).toBe(false);
    const [receipt] = await sql<{ receipt: Date; reason: string }[]>`
      select contact_receipt_at as receipt, ineligibility_reason as reason
      from device_call_evidence where id = ${zero.evidenceId}
    `;
    expect(receipt?.reason).toBe("zero_duration");
    expect(new Date(receipt!.receipt).toISOString()).not.toBe("2020-01-01T00:00:00.000Z");
    const skewLead = await makeLead();
    const skewSession = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: skewLead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: skewLead.phone,
    });
    const [skew] = await sql<{ outside: string; inside: string; early: string }[]>`
      select
        (expires_at + interval '2 minutes 1 second')::text as outside,
        (expires_at - interval '1 second')::text as inside,
        (created_at - interval '3 minutes')::text as early
      from call_attempt_sessions
      where id = ${skewSession.sessionId}
    `;
    await expect(
      evidenceInput(skewSession.sessionId, new Date(skew!.outside), 5),
    ).rejects.toThrow();
    const long = await evidenceInput(skewSession.sessionId, new Date(skew!.inside), 14400);
    expect(long.eligible).toBe(true);
    await expect(evidenceInput(skewSession.sessionId, new Date(skew!.early), 5)).rejects.toThrow();
  });

  it("keeps a manual call at level 0 and does not reopen a deleted operational slot", async () => {
    const lead = await makeLead();
    const manual = await callService.logCall({
      userId: fx.agentId,
      leadId: lead.id,
      phoneNumber: lead.phone,
      direction: "outgoing",
      status: "completed",
      source: "web-manual",
      startedAt: new Date(),
      endedAt: new Date(),
      durationSeconds: 30,
      outcome: "answered",
    });
    const [manualRow] = await sql<{ session_id: string | null }[]>`
      select call_attempt_session_id as session_id from call_records where id = ${manual.id}
    `;
    expect(manualRow?.session_id).toBeNull();
    const session = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: lead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: lead.phone,
    });
    const evidence = await evidenceInput(session.sessionId, new Date(), 9);
    await sql`delete from call_records where id = ${evidence.callRecordId}`;
    const [flag] = await sql<{ committed: boolean }[]>`
      select operational_link_committed as committed from call_attempt_sessions where id = ${session.sessionId}
    `;
    expect(flag?.committed).toBe(true);
    await expect(
      evidenceInput(session.sessionId, new Date(), 9, { callLogId: crypto.randomUUID() }),
    ).rejects.toThrow();
  });

  it("opens a frozen timer through assignment and notifies the original manager after a late contact", async () => {
    const lead = await makeLead();
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: lead.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.agentId,
          assignmentEpisodeId: lead.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    const [timer] = await sql<{ due: Date }[]>`
      select due_at as due from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(new Date(timer!.due).toISOString()).toBe("2026-06-02T05:00:00.000Z");
    const session = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: lead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: lead.phone,
    });
    const late = await evidenceInput(session.sessionId, new Date(), 8);
    expect(late.eligible).toBe(true);
    const [classified] = await sql<{ classification: string }[]>`
      select contact_classification as classification
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(classified?.classification).toBe("late");
    await evaluatePersonalSimEscalations();
    const notices = await getDb()
      .select({ id: notifications.id })
      .from(notifications)
      .innerJoin(
        leadAssignmentEscalations,
        eq(leadAssignmentEscalations.notificationId, notifications.id),
      )
      .where(eq(leadAssignmentEscalations.assignmentEpisodeId, lead.episode));
    expect(notices).toHaveLength(1);
    const [manager] = await sql<{ manager: string }[]>`
      select escalation_manager_id as manager
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(manager?.manager).toBe(fx.managerId);
    await evaluatePersonalSimEscalations();
    const again = await sql<{ count: number }[]>`
      select count(*)::int as count from notifications n
      join lead_assignment_escalations e on e.notification_id = n.id
      where e.assignment_episode_id = ${lead.episode}
    `;
    expect(again[0]?.count).toBe(1);
  });

  it("marks timely contact and does not notify, including a deadline still in the future", async () => {
    const lead = await makeLead();
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: lead.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.agentId,
          assignmentEpisodeId: lead.episode,
        },
        null,
        "reassigned",
      );
    });
    const session = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: lead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: lead.phone,
    });
    await evidenceInput(session.sessionId, new Date(), 4);
    const [row] = await sql<{ classification: string; escalated: Date | null }[]>`
      select contact_classification as classification, escalated_at as escalated
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(row?.classification).toBe("timely");
    expect(row?.escalated).toBeNull();
    await evaluatePersonalSimEscalations();
    const [after] = await sql<{ escalated: Date | null }[]>`
      select escalated_at as escalated from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(after?.escalated).toBeNull();
  });

  it("retries a missing manager and pauses while disabled", async () => {
    const lead = await makeLead(fx.loneAgentId);
    const [device] = await sql<{ id: string }[]>`
      insert into agent_devices (user_id, device_id, platform, installation_id)
      values (${fx.loneAgentId}, ${crypto.randomUUID()}, 'android', ${crypto.randomUUID()})
      returning id
    `;
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: lead.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.loneAgentId,
          assignmentEpisodeId: lead.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z"));
    const [paused] = await sql<{ missing: Date | null; retry: Date | null; attempts: number }[]>`
      select missing_manager_at as missing, notification_retry_at as retry, notification_attempt_count as attempts
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(paused?.missing).toBeTruthy();
    expect(paused?.attempts).toBe(1);
    expect(paused!.retry!.getTime() - paused!.missing!.getTime()).toBe(5 * 60 * 1000);
    await saveEscalationSchedule({ enabled: false });
    const [disabled] = await sql<{ retry: Date | null; due: Date }[]>`
      select notification_retry_at as retry, due_at as due
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(disabled?.retry).toBeNull();
    expect(new Date(disabled!.due).toISOString()).toBe("2026-06-02T05:00:00.000Z");
    await saveEscalationSchedule({ enabled: true });
    const [resumed] = await sql<{ retry: Date | null; due: Date; activated: Date | null }[]>`
      select e.notification_retry_at as retry, e.due_at as due, s.activated_at as activated
      from lead_assignment_escalations e
      join escalation_schedules s on s.org_id = e.org_id
      where e.assignment_episode_id = ${lead.episode}
    `;
    expect(new Date(resumed!.due).toISOString()).toBe("2026-06-02T05:00:00.000Z");
    expect(resumed?.activated).toBeTruthy();
    expect(resumed?.retry).toBeTruthy();
    await sql`
      update users set reporting_to_id = ${fx.managerId} where id = ${fx.loneAgentId}
    `;
    const before = await sql<{ due: Date; escalated: Date; missing: Date }[]>`
      select due_at as due, escalated_at as escalated, missing_manager_at as missing
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    await evaluatePersonalSimEscalations(new Date(resumed!.retry!.getTime() + 1000));
    const [delivered] = await sql<
      {
        manager: string | null;
        retry: Date | null;
        due: Date;
        escalated: Date;
        missing: Date;
        resolved: Date | null;
        notices: number;
      }[]
    >`
      select e.escalation_manager_id as manager,
        e.notification_retry_at as retry,
        e.due_at as due,
        e.escalated_at as escalated,
        e.missing_manager_at as missing,
        e.resolved_at as resolved,
        (select count(*)::int from notifications n where n.id = e.notification_id) as notices
      from lead_assignment_escalations e
      where e.assignment_episode_id = ${lead.episode}
    `;
    expect(delivered?.manager).toBe(fx.managerId);
    expect(delivered?.retry).toBeNull();
    expect(delivered?.resolved).toBeNull();
    expect(delivered?.notices).toBe(1);
    expect(new Date(delivered!.due).toISOString()).toBe(new Date(before[0]!.due).toISOString());
    expect(new Date(delivered!.escalated).toISOString()).toBe(
      new Date(before[0]!.escalated).toISOString(),
    );
    expect(new Date(delivered!.missing).toISOString()).toBe(
      new Date(before[0]!.missing).toISOString(),
    );
    await sql`
      delete from notifications
      where payload->>'assignmentEpisodeId' = ${lead.episode}
    `;
    const [afterDelete] = await sql<{ notice: string | null; deliveredAt: Date | null }[]>`
      select notification_id as notice, notification_delivered_at as "deliveredAt"
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(afterDelete?.notice).toBeNull();
    expect(afterDelete?.deliveredAt).toBeTruthy();
    await evaluatePersonalSimEscalations(new Date(resumed!.retry!.getTime() + 2000));
    const [repeat] = await sql<{ count: number }[]>`
      select count(*)::int as notices from notifications
      where payload->>'assignmentEpisodeId' = ${lead.episode}
    `;
    expect(Number(repeat[0]?.notices ?? 0)).toBe(0);
    await sql`update users set reporting_to_id = null where id = ${fx.loneAgentId}`;
    void device;
  });

  it("delivers recovery to the reporting manager before the general manager", async () => {
    await saveEscalationSchedule({ enabled: true });
    await sql`
      update users
      set reporting_to_id = null, general_manager_id = null, is_active = true
      where id = ${fx.loneAgentId}
    `;
    const lead = await makeLead(fx.loneAgentId);
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: lead.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.loneAgentId,
          assignmentEpisodeId: lead.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z"));
    await sql`
      update users
      set reporting_to_id = ${fx.managerId}, general_manager_id = ${fx.generalManagerId}
      where id = ${fx.loneAgentId}
    `;
    const [waiting] = await sql<{ retry: Date }[]>`
      select notification_retry_at as retry
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    await Promise.all([
      evaluatePersonalSimEscalations(new Date(waiting!.retry.getTime() + 1000)),
      evaluatePersonalSimEscalations(new Date(waiting!.retry.getTime() + 1000)),
    ]);
    const rows = await sql<{ manager: string; count: number }[]>`
      select e.escalation_manager_id as manager, count(n.id)::int as count
      from lead_assignment_escalations e
      left join notifications n on n.id = e.notification_id
      where e.assignment_episode_id = ${lead.episode}
      group by e.escalation_manager_id
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.manager).toBe(fx.managerId);
    expect(rows[0]?.count).toBe(1);
    await sql`update users set reporting_to_id = null, general_manager_id = null where id = ${fx.loneAgentId}`;
  });

  it("uses the general manager when the reporting manager is inactive and rejects another organization", async () => {
    await saveEscalationSchedule({ enabled: true });
    await sql`
      update users
      set reporting_to_id = null, general_manager_id = null, is_active = true
      where id = ${fx.loneAgentId}
    `;
    await sql`update users set is_active = true where id = ${fx.managerId}`;
    const lead = await makeLead(fx.loneAgentId);
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: lead.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.loneAgentId,
          assignmentEpisodeId: lead.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z"));
    const [otherOrg] = await sql<{ id: string }[]>`
      insert into organizations (name, slug)
      values ('Other recovery', ${`other-${crypto.randomUUID()}`})
      returning id
    `;
    const [outsider] = await sql<{ id: string }[]>`
      insert into users (org_id, username, email, name, role, is_active)
      values (
        ${otherOrg!.id}, ${`out-${crypto.randomUUID()}`}, ${`out-${crypto.randomUUID()}@example.test`},
        'Outsider', 'manager', true
      )
      returning id
    `;
    await sql`
      update users set is_active = false where id = ${fx.managerId}
    `;
    await sql`
      update users
      set reporting_to_id = ${outsider!.id}, general_manager_id = ${fx.generalManagerId}
      where id = ${fx.loneAgentId}
    `;
    const [waiting] = await sql<{ retry: Date }[]>`
      select notification_retry_at as retry
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    await evaluatePersonalSimEscalations(new Date(waiting!.retry.getTime() + 1000));
    const [delivered] = await sql<{ manager: string | null }[]>`
      select escalation_manager_id as manager
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(delivered?.manager).toBe(fx.generalManagerId);
    const outsiderNotices = await sql<{ count: number }[]>`
      select count(*)::int as count from notifications where user_id = ${outsider!.id}
    `;
    expect(outsiderNotices[0]?.count).toBe(0);
    await sql`update users set is_active = true where id = ${fx.managerId}`;
    await sql`update users set reporting_to_id = null, general_manager_id = null where id = ${fx.loneAgentId}`;
  });

  it("does not recover after contact, reassignment, or disable, and the scheduler delivers after re-enable", async () => {
    await saveEscalationSchedule({ enabled: true });
    await sql`
      update users
      set reporting_to_id = null, general_manager_id = null, is_active = true
      where id = ${fx.loneAgentId}
    `;
    const contacted = await makeLead(fx.loneAgentId);
    const installationId = crypto.randomUUID();
    const [device] = await sql<{ id: string }[]>`
      insert into agent_devices (user_id, device_id, platform, installation_id)
      values (${fx.loneAgentId}, ${crypto.randomUUID()}, 'android', ${installationId})
      returning id
    `;
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: contacted.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.loneAgentId,
          assignmentEpisodeId: contacted.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z"));
    const session = await createPersonalSimSession({
      actorUserId: fx.loneAgentId,
      leadId: contacted.id,
      agentDeviceId: device!.id,
      installationId,
      destination: contacted.phone,
    });
    await submitPersonalSimEvidence({
      actorUserId: fx.loneAgentId,
      sessionId: session.sessionId,
      callLogId: crypto.randomUUID(),
      durationSeconds: 8,
      deviceObservedAt: new Date("2020-01-01T00:00:00.000Z"),
      normalizedCallStart: new Date(),
      technicalFailure: false,
    });
    await sql`update users set reporting_to_id = ${fx.managerId} where id = ${fx.loneAgentId}`;
    await evaluatePersonalSimEscalations(new Date("2026-06-02T06:00:00.000Z"));
    const [contactedRow] = await sql<{ manager: string | null; reason: string | null }[]>`
      select escalation_manager_id as manager, resolution_reason as reason
      from lead_assignment_escalations where assignment_episode_id = ${contacted.episode}
    `;
    expect(contactedRow?.reason).toBe("contact_attempt");
    expect(contactedRow?.manager).toBeNull();
    await sql`update users set reporting_to_id = null where id = ${fx.loneAgentId}`;

    const moved = await makeLead(fx.loneAgentId);
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: moved.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.loneAgentId,
          assignmentEpisodeId: moved.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z"));
    await getDb().transaction(async (tx) => {
      await applyEpisodeChange(
        tx,
        {
          id: moved.id,
          assignedTo: fx.loneAgentId,
          assignmentEpisodeId: moved.episode,
        },
        {
          nextAssignedTo: fx.agentId,
          mode: "explicit_assign",
          actor: "user",
          userId: fx.managerId,
          at: new Date("2026-06-02T05:20:00.000Z"),
        },
      );
    });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T06:00:00.000Z"));
    const [movedRow] = await sql<{ manager: string | null; reason: string | null }[]>`
      select escalation_manager_id as manager, resolution_reason as reason
      from lead_assignment_escalations where assignment_episode_id = ${moved.episode}
    `;
    expect(movedRow?.reason).toBe("reassigned");
    expect(movedRow?.manager).toBeNull();

    const paused = await makeLead(fx.loneAgentId);
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: paused.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.loneAgentId,
          assignmentEpisodeId: paused.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z"));
    await saveEscalationSchedule({ enabled: false });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T06:00:00.000Z"));
    const [disabled] = await sql<{ manager: string | null; retry: Date | null }[]>`
      select escalation_manager_id as manager, notification_retry_at as retry
      from lead_assignment_escalations where assignment_episode_id = ${paused.episode}
    `;
    expect(disabled?.manager).toBeNull();
    expect(disabled?.retry).toBeNull();
    await sql`update users set reporting_to_id = ${fx.managerId} where id = ${fx.loneAgentId}`;
    await saveEscalationSchedule({ enabled: true });
    const [resumedRetry] = await sql<{ retry: Date | null }[]>`
      select notification_retry_at as retry
      from lead_assignment_escalations where assignment_episode_id = ${paused.episode}
    `;
    expect(resumedRetry?.retry).toBeTruthy();
    await evaluatePersonalSimEscalations(new Date(resumedRetry!.retry!.getTime() + 1000));
    const [resumed] = await sql<{ manager: string | null; due: Date }[]>`
      select escalation_manager_id as manager, due_at as due
      from lead_assignment_escalations where assignment_episode_id = ${paused.episode}
    `;
    expect(resumed?.manager).toBe(fx.managerId);
    expect(new Date(resumed!.due).toISOString()).toBe("2026-06-02T05:00:00.000Z");

    await sql`update users set reporting_to_id = null where id = ${fx.loneAgentId}`;
    const queued = await makeLead(fx.loneAgentId);
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: queued.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.loneAgentId,
          assignmentEpisodeId: queued.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z"));
    await sql`update users set reporting_to_id = ${fx.managerId} where id = ${fx.loneAgentId}`;
    const scheduled = await syncPersonalSimEscalations();
    expect(scheduled?.notified).toBeGreaterThan(0);
    const [fromJob] = await sql<{ manager: string | null }[]>`
      select escalation_manager_id as manager
      from lead_assignment_escalations where assignment_episode_id = ${queued.episode}
    `;
    expect(fromJob?.manager).toBe(fx.managerId);
    await sql`update users set reporting_to_id = null where id = ${fx.loneAgentId}`;
  });

  it("resolves unassignment, archive, and a new episode without notifying the new owner", async () => {
    const lead = await makeLead();
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: lead.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.agentId,
          assignmentEpisodeId: lead.episode,
        },
        null,
      );
    });
    await getDb().transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        assigned_to: string;
        assignment_episode_id: string;
      }>(
        query`select id, assigned_to, assignment_episode_id from leads where id = ${lead.id} for update`,
      );
      const row = locked[0]!;
      await applyEpisodeChange(
        tx,
        { id: row.id, assignedTo: row.assigned_to, assignmentEpisodeId: row.assignment_episode_id },
        {
          nextAssignedTo: null,
          mode: "release",
          actor: "system",
          userId: null,
          at: new Date(),
        },
      );
    });
    const [released] = await sql<{ reason: string | null }[]>`
      select resolution_reason as reason from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(released?.reason).toBe("unassigned");

    const owned = await makeLead();
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: owned.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.agentId,
          assignmentEpisodeId: owned.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    const updated = await leadService.updateLead({
      leadId: owned.id,
      actingUserId: fx.managerId,
      payload: { assignedTo: fx.loneAgentId },
    });
    expect(updated?.assignedTo).toBe(fx.loneAgentId);
    const [oldEpisode] = await sql<{ reason: string }[]>`
      select resolution_reason as reason from lead_assignment_escalations where assignment_episode_id = ${owned.episode}
    `;
    expect(oldEpisode?.reason).toBe("reassigned");
    await evaluatePersonalSimEscalations();
    const [oldManager] = await sql<{ manager: string | null }[]>`
      select escalation_manager_id as manager
      from lead_assignment_escalations where assignment_episode_id = ${owned.episode}
    `;
    expect(oldManager?.manager ?? null).toBeNull();

    const archived = await makeLead();
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: archived.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.agentId,
          assignmentEpisodeId: archived.episode,
        },
        null,
      );
    });
    await leadService.softDeleteLead(archived.id, fx.managerId);
    const [archive] = await sql<{ reason: string }[]>`
      select resolution_reason as reason from lead_assignment_escalations where assignment_episode_id = ${archived.episode}
    `;
    expect(archive?.reason).toBe("archived");
  });

  it("does not expire a session inside the seven-day evidence window", async () => {
    const lead = await makeLead();
    const session = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: lead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: lead.phone,
    });
    const result = await expirePersonalSimSessions();
    const [row] = await sql<{ state: string }[]>`
      select state from call_attempt_sessions where id = ${session.sessionId}
    `;
    expect(row?.state).toBe("authorized");
    expect(result.expired).toBeGreaterThanOrEqual(0);
  });

  it("rejects a manager schedule change and an agent breach list", async () => {
    const managerApp = appFor(auth(fx.managerId, "manager"));
    const agentApp = appFor(auth(fx.agentId, "agent"));
    const adminApp = appFor(auth(fx.managerId, "admin"));
    expect((await managerApp.request("/api/escalations/schedule")).status).toBe(403);
    expect((await agentApp.request("/api/escalations/breaches")).status).toBe(403);
    const saved = await adminApp.request("/api/escalations/schedule", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: true, opensAt: "19:00", closesAt: "10:00" }),
    });
    expect(saved.status).toBe(400);
    const session = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: (await makeLead()).id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: "9876543210",
    });
    const posted = await agentApp.request("/api/calls/personal-sim/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        leadId: session.sessionId,
        agentDeviceId: fx.deviceId,
        installationId: fx.installationId,
        destination: "9876543210",
      }),
    });
    expect(posted.status).toBeGreaterThanOrEqual(400);
  });

  it("returns one session and one evidence row under concurrent callers", async () => {
    const lead = await makeLead();
    const [first, second] = await Promise.all([
      createPersonalSimSession({
        actorUserId: fx.agentId,
        leadId: lead.id,
        agentDeviceId: fx.deviceId,
        installationId: fx.installationId,
        destination: lead.phone,
      }),
      createPersonalSimSession({
        actorUserId: fx.agentId,
        leadId: lead.id,
        agentDeviceId: fx.deviceId,
        installationId: fx.installationId,
        destination: lead.phone,
      }),
    ]);
    const open = await sql<{ count: number }[]>`
      select count(*)::int as count from call_attempt_sessions
      where lead_id = ${lead.id} and state = 'authorized'
    `;
    expect(open[0]?.count).toBe(1);
    expect([first.sessionId, second.sessionId]).toContain(
      (
        await sql<{ id: string }[]>`
          select id from call_attempt_sessions where lead_id = ${lead.id} and state = 'authorized'
        `
      )[0]?.id,
    );
    const callLogId = crypto.randomUUID();
    const results = await Promise.allSettled([
      evidenceInput(first.sessionId, new Date(), 6, { callLogId }),
      evidenceInput(second.sessionId, new Date(), 6, { callLogId }),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThan(0);
    const records = await sql<{ count: number }[]>`
      select count(*)::int as count from call_records
      where call_attempt_session_id in (${first.sessionId}, ${second.sessionId})
    `;
    expect(records[0]?.count).toBeLessThanOrEqual(1);
  });

  it("notifies the general manager when the assignee has no reporting manager", async () => {
    const stamp = crypto.randomUUID().slice(0, 8);
    const [agent] = await sql<{ id: string }[]>`
      insert into users (org_id, username, email, name, role, general_manager_id)
      values (
        ${SINGLE_TENANT_ORG_ID}, ${`gm-agent-${stamp}`}, ${`gm-agent-${stamp}@example.test`},
        'GM Agent', 'agent', ${fx.generalManagerId}
      )
      returning id
    `;
    const lead = await makeLead(agent!.id);
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: lead.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: agent!.id,
          assignmentEpisodeId: lead.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    await evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z"));
    const [row] = await sql<{ manager: string | null }[]>`
      select escalation_manager_id as manager
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(row?.manager).toBe(fx.generalManagerId);
  });

  it("keeps previous-episode evidence ineligible and does not create an operational call", async () => {
    const lead = await makeLead();
    const session = await createPersonalSimSession({
      actorUserId: fx.agentId,
      leadId: lead.id,
      agentDeviceId: fx.deviceId,
      installationId: fx.installationId,
      destination: lead.phone,
    });
    const nextEpisode = crypto.randomUUID();
    await sql`
      update leads
      set assigned_to = ${fx.loneAgentId}, assignment_episode_id = ${nextEpisode}
      where id = ${lead.id}
    `;
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: lead.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.loneAgentId,
          assignmentEpisodeId: nextEpisode,
        },
        lead.episode,
        "reassigned",
      );
    });
    const [state] = await sql<{ state: string }[]>`
      select state from call_attempt_sessions where id = ${session.sessionId}
    `;
    expect(state?.state).toBe("superseded");
    const evidence = await evidenceInput(session.sessionId, new Date(), 8);
    expect(evidence.eligible).toBe(false);
    expect(evidence.callRecordId).toBeNull();
    const [stored] = await sql<{ reason: string | null }[]>`
      select ineligibility_reason as reason from device_call_evidence where id = ${evidence.evidenceId}
    `;
    expect(stored?.reason).toBe("previous_episode");
    const notices = await sql<{ manager: string | null }[]>`
      select escalation_manager_id as manager
      from lead_assignment_escalations where assignment_episode_id = ${lead.episode}
    `;
    expect(notices[0]?.manager ?? null).toBeNull();
  });

  it("delivers one notice when two evaluators run together", async () => {
    const lead = await makeLead();
    await getDb().transaction(async (tx) => {
      await openAssignmentEscalation(
        tx,
        {
          id: lead.id,
          orgId: SINGLE_TENANT_ORG_ID,
          assignedTo: fx.agentId,
          assignmentEpisodeId: lead.episode,
        },
        null,
        "reassigned",
        new Date("2026-06-02T03:30:00.000Z"),
      );
    });
    await Promise.all([
      evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z")),
      evaluatePersonalSimEscalations(new Date("2026-06-02T05:01:00.000Z")),
    ]);
    const [count] = await sql<{ count: number }[]>`
      select count(*)::int as count
      from lead_assignment_escalations
      where assignment_episode_id = ${lead.episode}
        and notification_id is not null
    `;
    expect(count?.count).toBe(1);
  });
});
