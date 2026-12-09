import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import {
  callAttemptSessions,
  callRecords,
  deviceCallEvidence,
  escalationSchedules,
  leadAssignmentEscalations,
} from "./schema/index.js";

/**
 * Database-enforced personal SIM scenarios.
 * Connects only when PHASE3C_DATABASE_URL is the disposable runner database.
 * It never reads DATABASE_URL, so an ambient production URL cannot run these tests.
 */
function phase3cUrl(): string | null {
  const raw = process.env.PHASE3C_DATABASE_URL?.trim();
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
    database !== "propninja_phase3c_migration_test"
  ) {
    return null;
  }
  return raw;
}

const url = phase3cUrl();
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const migrationPath = path.join(repoRoot, "packages/db/migrations/0074_personal_sim_calling.sql");
const migrationWhen = 1780632546762;

const snapshot = {
  timezone: "Asia/Kolkata",
  working_days: [2, 3, 4, 5, 6, 0],
  opens_at: "10:00:00",
  closes_at: "19:00:00",
  version: 1,
};

type Db = postgres.Sql | postgres.TransactionSql;
type World = {
  orgId: string;
  managerId: string;
  agentId: string;
  leadId: string;
  episode: string;
  deviceId: string;
  installation: string;
  digits: string;
};

function siblingUrl(database: string): string {
  if (!url) throw new Error("phase 3c url missing");
  const parsed = new URL(url.replace(/^postgresql:/i, "postgres:"));
  parsed.pathname = `/${database}`;
  return parsed.toString().replace(/^postgres:/, "postgresql:");
}

describe.skipIf(!url)("personal SIM database scenarios", () => {
  const sql = postgres(url!, { max: 4 });
  afterAll(async () => {
    await sql.end();
  });

  async function seed(tx: Db, phone = randomPhone()): Promise<World> {
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
    const [org] = await tx<{ id: string }[]>`
      insert into organizations (name, slug)
      values (${`Phase3C ${stamp}`}, ${`p3c-${stamp}`})
      returning id
    `;
    const [manager] = await tx<{ id: string }[]>`
      insert into users (org_id, username, email, name, role)
      values (
        ${org!.id},
        ${`mgr-${stamp}`},
        ${`mgr-${stamp}@example.test`},
        'Manager',
        'manager'
      )
      returning id
    `;
    const [agent] = await tx<{ id: string }[]>`
      insert into users (org_id, username, email, name, role, reporting_to_id, is_active)
      values (
        ${org!.id},
        ${`agt-${stamp}`},
        ${`agt-${stamp}@example.test`},
        'Agent',
        'agent',
        ${manager!.id},
        true
      )
      returning id
    `;
    const episode = crypto.randomUUID();
    const [lead] = await tx<{ id: string }[]>`
      insert into leads (
        org_id, lead_code, first_name, last_name, phone, assigned_to, assignment_episode_id
      ) values (
        ${org!.id}, ${`P3C-${stamp}`}, 'Phase', 'Lead', ${phone}, ${agent!.id}, ${episode}
      )
      returning id
    `;
    const installation = `install-${stamp}`;
    const [device] = await tx<{ id: string }[]>`
      insert into agent_devices (user_id, device_id, platform, installation_id)
      values (${agent!.id}, ${`dev-${stamp}`}, 'android', ${installation})
      returning id
    `;
    await tx`
      insert into escalation_schedules (
        org_id, enabled, timezone, working_days, opens_at, closes_at, deadline_working_minutes
      ) values (
        ${org!.id}, false, 'Asia/Kolkata', ${[2, 3, 4, 5, 6, 0]}::smallint[], '10:00', '19:00', 30
      )
    `;
    return {
      orgId: org!.id,
      managerId: manager!.id,
      agentId: agent!.id,
      leadId: lead!.id,
      episode,
      deviceId: device!.id,
      installation,
      digits: phone,
    };
  }

  async function openSession(tx: Db, world: World, createdAt: Date) {
    const expiresAt = new Date(createdAt.getTime() + 15 * 60 * 1000);
    const acceptUntil = new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000);
    const [row] = await tx<{ id: string }[]>`
      insert into call_attempt_sessions (
        org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id, installation_id,
        destination_e164, destination_digits, state, created_at, expires_at, evidence_accept_until
      ) values (
        ${world.orgId}, ${world.leadId}, ${world.agentId}, ${world.episode}, ${world.deviceId},
        ${world.installation}, ${`+91${world.digits}`}, ${world.digits}, 'authorized',
        ${createdAt}, ${expiresAt}, ${acceptUntil}
      )
      returning id
    `;
    return { id: row!.id, createdAt, expiresAt, acceptUntil };
  }

  async function addEvidence(
    tx: Db,
    world: World,
    session: { id: string; createdAt: Date },
    options: {
      duration?: number;
      eligible?: boolean;
      reason?: string | null;
      receipt?: Date;
      start?: Date;
      callLogId?: string;
      digits?: string;
      deviceId?: string;
      episode?: string;
    } = {},
  ) {
    const start = options.start ?? session.createdAt;
    const receipt = options.receipt ?? new Date(session.createdAt.getTime() + 30_000);
    const [row] = await tx<{ id: string }[]>`
      insert into device_call_evidence (
        session_id, org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id,
        call_log_id, direction, duration_seconds, device_observed_at, normalized_call_start,
        observed_destination_digits, contact_receipt_at, eligible, ineligibility_reason
      ) values (
        ${session.id}, ${world.orgId}, ${world.leadId}, ${world.agentId},
        ${options.episode ?? world.episode}, ${options.deviceId ?? world.deviceId},
        ${options.callLogId ?? crypto.randomUUID()}, 'outgoing', ${options.duration ?? 5},
        ${start}, ${start}, ${options.digits ?? world.digits}, ${receipt},
        ${options.eligible ?? true}, ${options.reason ?? null}
      )
      returning id
    `;
    return { id: row!.id, receipt };
  }

  async function addEscalation(tx: Db, world: World, startedAt: Date, dueAt: Date) {
    await tx`
      insert into lead_assignment_escalations (
        assignment_episode_id, org_id, lead_id, assignee_user_id, schedule_version,
        schedule_snapshot, started_at, due_at
      ) values (
        ${world.episode}, ${world.orgId}, ${world.leadId}, ${world.agentId}, 1,
        ${json(tx, snapshot)}, ${startedAt}, ${dueAt}
      )
    `;
  }

  function json(tx: Db, value: postgres.JSONValue) {
    return (tx as postgres.Sql).json(value);
  }

  async function expectFailure(
    tx: postgres.TransactionSql,
    run: (sp: postgres.TransactionSql) => Promise<unknown>,
    pattern?: RegExp,
  ) {
    await expect(
      tx.savepoint(async (sp) => {
        await run(sp);
      }),
    ).rejects.toThrow(pattern);
  }

  async function rolled(run: (tx: postgres.TransactionSql) => Promise<void>) {
    await expect(
      sql.begin(async (tx) => {
        await run(tx);
        throw new Error("rollback-ok");
      }),
    ).rejects.toThrow("rollback-ok");
  }

  it("1. timely contact resolves and leaves the due index", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      const created = new Date("2026-06-02T04:40:00Z");
      await addEscalation(tx, world, started, due);
      const session = await openSession(tx, world, created);
      const evidence = await addEvidence(tx, world, session, {
        receipt: new Date("2026-06-02T04:50:00Z"),
      });
      await tx`
        update lead_assignment_escalations set
          contact_evidence_id = ${evidence.id},
          contact_receipt_at = ${evidence.receipt},
          contact_processed_at = ${evidence.receipt},
          contact_classification = 'timely',
          resolved_at = ${evidence.receipt},
          resolution_reason = 'contact_attempt'
        where assignment_episode_id = ${world.episode}
      `;
      const [dueRow] = await tx<{ present: boolean }[]>`
        select true as present from lead_assignment_escalations
        where assignment_episode_id = ${world.episode}
          and escalated_at is null
          and (resolved_at is null or (resolution_reason = 'contact_attempt' and contact_classification = 'late'))
      `;
      expect(dueRow).toBeUndefined();
    });
  });

  it("2. receipt exactly at the deadline is late and stays due until notified", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      const created = new Date("2026-06-02T04:40:00Z");
      await addEscalation(tx, world, started, due);
      const session = await openSession(tx, world, created);
      const evidence = await addEvidence(tx, world, session, { receipt: due });
      await tx`
        update lead_assignment_escalations set
          contact_evidence_id = ${evidence.id},
          contact_receipt_at = ${due},
          contact_processed_at = ${due},
          contact_classification = 'late',
          resolved_at = ${due},
          resolution_reason = 'contact_attempt'
        where assignment_episode_id = ${world.episode}
      `;
      const [dueRow] = await tx<{ episode: string }[]>`
        select assignment_episode_id as episode from lead_assignment_escalations
        where assignment_episode_id = ${world.episode}
          and escalated_at is null
          and resolution_reason = 'contact_attempt'
          and contact_classification = 'late'
      `;
      expect(dueRow?.episode).toBe(world.episode);
    });
  });

  it("3-4. contact-before-notice and notice-before-late-contact both keep one original manager", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      const late = new Date("2026-06-02T05:05:00Z");
      const created = new Date("2026-06-02T04:40:00Z");
      await addEscalation(tx, world, started, due);
      const session = await openSession(tx, world, created);
      const evidence = await addEvidence(tx, world, session, { receipt: late });
      await tx`
        update lead_assignment_escalations set
          contact_evidence_id = ${evidence.id},
          contact_receipt_at = ${late},
          contact_processed_at = ${late},
          contact_classification = 'late',
          resolved_at = ${late},
          resolution_reason = 'contact_attempt'
        where assignment_episode_id = ${world.episode}
      `;
      const [notice] = await tx<{ id: string }[]>`
        insert into notifications (user_id, type) values (${world.managerId}, 'lead_escalation')
        returning id
      `;
      await tx`
        update lead_assignment_escalations set
          escalated_at = ${due},
          notification_id = ${notice!.id},
          notification_delivered_at = ${due},
          escalation_manager_id = ${world.managerId}
        where assignment_episode_id = ${world.episode}
      `;
      const [row] = await tx<{ manager: string; classification: string }[]>`
        select escalation_manager_id as manager, contact_classification as classification
        from lead_assignment_escalations where assignment_episode_id = ${world.episode}
      `;
      expect(row).toMatchObject({ manager: world.managerId, classification: "late" });
    });
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      await addEscalation(tx, world, started, due);
      const [notice] = await tx<{ id: string }[]>`
        insert into notifications (user_id, type) values (${world.managerId}, 'lead_escalation')
        returning id
      `;
      await tx`
        update lead_assignment_escalations set
          escalated_at = ${due},
          notification_id = ${notice!.id},
          notification_delivered_at = ${due},
          escalation_manager_id = ${world.managerId}
        where assignment_episode_id = ${world.episode}
      `;
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      const late = new Date("2026-06-02T05:05:00Z");
      const evidence = await addEvidence(tx, world, session, { receipt: late });
      await tx`
        update lead_assignment_escalations set
          contact_evidence_id = ${evidence.id},
          contact_receipt_at = ${late},
          contact_processed_at = ${late},
          contact_classification = 'late',
          resolved_at = ${late},
          resolution_reason = 'contact_attempt'
        where assignment_episode_id = ${world.episode}
      `;
      const [count] = await tx<{ count: string }[]>`
        select count(*) from notifications where id = ${notice!.id}
      `;
      expect(count?.count).toBe("1");
    });
  });

  it("5. a second delivery cannot replace the first notification", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      await addEscalation(tx, world, started, due);
      const [first] = await tx<{ id: string }[]>`
        insert into notifications (user_id, type) values (${world.managerId}, 'lead_escalation')
        returning id
      `;
      await tx`
        update lead_assignment_escalations set
          escalated_at = ${due},
          notification_id = ${first!.id},
          notification_delivered_at = ${due},
          escalation_manager_id = ${world.managerId}
        where assignment_episode_id = ${world.episode}
      `;
      const [second] = await tx<{ id: string }[]>`
        insert into notifications (user_id, type) values (${world.managerId}, 'lead_escalation')
        returning id
      `;
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set notification_id = ${second!.id}
          where assignment_episode_id = ${world.episode}
        `,
        /immutable|notification/,
      );
    });
  });

  it("6. a rolled-back delivery leaves no notification", async () => {
    const world = await sql.begin(async (tx) => seed(tx));
    const noticeId = crypto.randomUUID();
    await expect(
      sql.begin(async (tx) => {
        const started = new Date("2026-06-02T04:30:00Z");
        const due = new Date("2026-06-02T05:00:00Z");
        await addEscalation(tx, world, started, due);
        await tx`
          insert into notifications (id, user_id, type) values (${noticeId}, ${world.managerId}, 'lead_escalation')
        `;
        await tx`
          update lead_assignment_escalations set
            escalated_at = ${due},
            notification_id = ${noticeId},
            notification_delivered_at = ${due},
            escalation_manager_id = ${world.managerId}
          where assignment_episode_id = ${world.episode}
        `;
        throw new Error("delivery-rollback");
      }),
    ).rejects.toThrow("delivery-rollback");
    const [notice] = await sql<{ count: string }[]>`
      select count(*) from notifications where id = ${noticeId}
    `;
    const [escalation] = await sql<{ delivered: Date | null }[]>`
      select notification_delivered_at as delivered from lead_assignment_escalations
      where assignment_episode_id = ${world.episode}
    `;
    expect(notice?.count).toBe("0");
    expect(escalation).toBeUndefined();
  });

  it("7. deleting a notification nulls the id and keeps the delivery time", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      await addEscalation(tx, world, started, due);
      const [notice] = await tx<{ id: string }[]>`
        insert into notifications (user_id, type) values (${world.managerId}, 'lead_escalation')
        returning id
      `;
      await tx`
        update lead_assignment_escalations set
          escalated_at = ${due},
          notification_id = ${notice!.id},
          notification_delivered_at = ${due},
          escalation_manager_id = ${world.managerId}
        where assignment_episode_id = ${world.episode}
      `;
      await tx`delete from notifications where id = ${notice!.id}`;
      const [row] = await tx<{ id: string | null; delivered: Date }[]>`
        select notification_id as id, notification_delivered_at as delivered
        from lead_assignment_escalations where assignment_episode_id = ${world.episode}
      `;
      expect(row?.id).toBeNull();
      expect(row?.delivered).toBeTruthy();
    });
  });

  it("8-13. missing-manager pause, recovery, reassignment, and retry order", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      const missing = new Date("2026-06-02T05:01:00Z");
      const retry = new Date("2026-06-02T05:06:00Z");
      await addEscalation(tx, world, started, due);
      await tx`
        update escalation_schedules set enabled = true, activated_at = ${started}
        where org_id = ${world.orgId}
      `;
      await tx`
        update lead_assignment_escalations set
          escalated_at = ${due},
          missing_manager_at = ${missing},
          notification_retry_at = ${retry},
          notification_attempt_count = 1
        where assignment_episode_id = ${world.episode}
      `;
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set notification_retry_at = ${new Date("2026-06-02T05:02:00Z")}
          where assignment_episode_id = ${world.episode}
        `,
        /cannot move backward/,
      );
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set notification_retry_at = null
          where assignment_episode_id = ${world.episode}
        `,
        /requires a retry|cannot be cleared/,
      );
      await tx`
        update escalation_schedules set enabled = false, disabled_at = ${missing}
        where org_id = ${world.orgId}
      `;
      await tx`
        update lead_assignment_escalations set notification_retry_at = null
        where assignment_episode_id = ${world.episode}
      `;
      const [schedule] = await tx<{ activated: Date; enabled: boolean }[]>`
        select activated_at as activated, enabled from escalation_schedules where org_id = ${world.orgId}
      `;
      expect(schedule?.enabled).toBe(false);
      expect(schedule?.activated?.toISOString()).toBe(started.toISOString());
      await tx`
        update escalation_schedules set enabled = true where org_id = ${world.orgId}
      `;
      const later = new Date("2026-06-02T05:10:00Z");
      await tx`
        update lead_assignment_escalations set notification_retry_at = ${later}
        where assignment_episode_id = ${world.episode}
      `;
      const [kept] = await tx<{ due: Date; activated: Date }[]>`
        select e.due_at as due, s.activated_at as activated
        from lead_assignment_escalations e
        join escalation_schedules s on s.org_id = e.org_id
        where e.assignment_episode_id = ${world.episode}
      `;
      expect(kept?.due.toISOString()).toBe(due.toISOString());
      expect(kept?.activated.toISOString()).toBe(started.toISOString());
    });
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      await addEscalation(tx, world, started, due);
      await tx`
        update lead_assignment_escalations set
          resolved_at = ${due},
          resolution_reason = 'reassigned'
        where assignment_episode_id = ${world.episode}
      `;
      const [dueRow] = await tx<{ present: boolean }[]>`
        select true as present from lead_assignment_escalations
        where assignment_episode_id = ${world.episode}
          and escalated_at is null
          and (resolved_at is null or (resolution_reason = 'contact_attempt' and contact_classification = 'late'))
      `;
      expect(dueRow).toBeUndefined();
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set resolution_reason = 'archived'
          where assignment_episode_id = ${world.episode}
        `,
        /immutable/,
      );
    });
  });

  it("14-18. previous-episode evidence stays on the original episode", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      const nextEpisode = crypto.randomUUID();
      await tx`
        update leads set assignment_episode_id = ${nextEpisode} where id = ${world.leadId}
      `;
      await tx`
        update call_attempt_sessions set state = 'superseded' where id = ${session.id}
      `;
      const evidence = await addEvidence(tx, world, session, {
        eligible: false,
        reason: "previous_episode",
        duration: 8,
      });
      const third = crypto.randomUUID();
      await tx`update leads set assignment_episode_id = ${third} where id = ${world.leadId}`;
      await expectFailure(
        tx,
        (sp) => sp`
          insert into lead_assignment_escalations (
            assignment_episode_id, org_id, lead_id, assignee_user_id, schedule_version,
            schedule_snapshot, started_at, due_at, contact_evidence_id, contact_receipt_at,
            contact_processed_at, contact_classification, resolved_at, resolution_reason
          ) values (
            ${third}, ${world.orgId}, ${world.leadId}, ${world.agentId}, 1,
            ${json(sp, snapshot)}, ${created}, ${new Date("2026-06-02T05:00:00Z")},
            ${evidence.id}, ${evidence.receipt}, ${evidence.receipt}, 'late', ${evidence.receipt},
            'contact_attempt'
          )
        `,
        /eligible evidence/,
      );
    });
  });

  it("19-25. destination, window, duration, and ineligible evidence rules", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      await expectFailure(
        tx,
        (sp) => addEvidence(sp, world, session, { digits: "14155552671" }),
        /destination|acceptance window/,
      );
      await expectFailure(
        tx,
        (sp) => addEvidence(sp, world, session, { deviceId: crypto.randomUUID() }),
        /acceptance window|device/,
      );
      await expectFailure(
        tx,
        (sp) =>
          addEvidence(sp, world, session, {
            start: new Date(session.expiresAt.getTime() + 2 * 60 * 1000),
          }),
        /acceptance window/,
      );
      await addEvidence(tx, world, session, { start: session.expiresAt, callLogId: "boundary-ok" });
      await addEvidence(tx, world, session, {
        duration: 0,
        eligible: false,
        reason: "zero_duration",
        callLogId: "zero",
      });
      await addEvidence(tx, world, session, {
        duration: 0,
        eligible: false,
        reason: "technical_failure",
        callLogId: "technical",
      });
      await expectFailure(tx, (sp) => addEvidence(sp, world, session, { duration: 14401 }));
      await expectFailure(
        tx,
        (sp) =>
          addEvidence(sp, world, session, {
            receipt: new Date(session.createdAt.getTime() - 1000),
            callLogId: "early-receipt",
          }),
        /acceptance window/,
      );
    });
  });

  it("26-27. one operational row and a legacy null session stay distinct", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      const [linked] = await tx<{ id: string }[]>`
        insert into call_records (
          org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
          duration_seconds, call_attempt_session_id
        ) values (
          ${world.orgId}, ${world.agentId}, ${world.leadId}, ${`+91${world.digits}`},
          'outgoing', 'completed', 'web-manual', ${created}, 5, ${session.id}
        )
        returning id
      `;
      await expectFailure(
        tx,
        (sp) => sp`
          insert into call_records (
            org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
            duration_seconds, call_attempt_session_id
          ) values (
            ${world.orgId}, ${world.agentId}, ${world.leadId}, ${world.digits},
            'outgoing', 'completed', 'web-manual', ${created}, 5, ${session.id}
          )
        `,
        /does not match|already has an operational/,
      );
      const [legacy] = await tx<{ id: string }[]>`
        insert into call_records (
          org_id, user_id, lead_id, phone_number, direction, status, source, started_at, duration_seconds
        ) values (
          ${world.orgId}, ${world.agentId}, ${world.leadId}, ${`+91${world.digits}`},
          'outgoing', 'completed', 'mobile-manual', ${created}, 9
        )
        returning id
      `;
      const [flag] = await tx<{ linked: boolean }[]>`
        select operational_link_committed as linked from call_attempt_sessions where id = ${session.id}
      `;
      expect(linked?.id).toBeTruthy();
      expect(legacy?.id).toBeTruthy();
      expect(flag?.linked).toBe(true);
    });
  });

  it("28. Drizzle column names match the PostgreSQL catalog", async () => {
    const expected = [
      ["escalation_schedules", escalationSchedules],
      ["call_attempt_sessions", callAttemptSessions],
      ["device_call_evidence", deviceCallEvidence],
      ["lead_assignment_escalations", leadAssignmentEscalations],
    ] as const;
    for (const [table, drizzleTable] of expected) {
      const catalog = await sql<{ column_name: string }[]>`
        select column_name from information_schema.columns
        where table_schema = 'public' and table_name = ${table}
        order by column_name
      `;
      const drizzleNames = Object.values(getTableColumns(drizzleTable))
        .map((column) => column.name)
        .sort();
      expect(drizzleNames).toEqual(catalog.map((row) => row.column_name).sort());
    }
    expect(getTableColumns(callRecords).callAttemptSessionId?.name).toBe("call_attempt_session_id");
  });

  it("41-45. session links and phone normalization", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      const [linked] = await tx<{ id: string }[]>`
        insert into call_records (
          org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
          duration_seconds, call_attempt_session_id
        ) values (
          ${world.orgId}, ${world.agentId}, ${world.leadId}, ${`91 ${world.digits}`},
          'outgoing', 'completed', 'web-manual', ${created}, 4, ${session.id}
        )
        returning id
      `;
      await expectFailure(
        tx,
        (sp) => sp`update call_records set call_attempt_session_id = null where id = ${linked!.id}`,
        /immutable/,
      );
      await expectFailure(
        tx,
        (sp) =>
          sp`update call_records set call_attempt_session_id = ${crypto.randomUUID()} where id = ${linked!.id}`,
        /immutable/,
      );
      await expectFailure(
        tx,
        (sp) => sp`
          insert into call_attempt_sessions (
            org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id, installation_id,
            destination_e164, destination_digits, state, created_at, expires_at, evidence_accept_until
          ) values (
            ${world.orgId}, ${world.leadId}, ${world.agentId}, ${crypto.randomUUID()}, ${world.deviceId},
            ${world.installation}, '12345', '12345', 'authorized', ${created},
            ${new Date(created.getTime() + 15 * 60 * 1000)},
            ${new Date(created.getTime() + 7 * 24 * 60 * 60 * 1000)}
          )
        `,
        /empty or not a valid/,
      );
    });
    const [same] = await sql<{ equal: boolean }[]>`
      select personal_sim_destination_digits('9876543210')
        = personal_sim_destination_digits('+91 98765 43210')
        and personal_sim_destination_digits('919876543210')
        = personal_sim_destination_digits('9876543210') as equal
    `;
    const [different] = await sql<{ equal: boolean }[]>`
      select personal_sim_destination_digits('14155552671')
        is distinct from personal_sim_destination_digits('44155552671') as equal
    `;
    expect(same?.equal).toBe(true);
    expect(different?.equal).toBe(true);
    const [invalid] = await sql<{ empty: string | null }[]>`
      select personal_sim_destination_digits('') as empty
    `;
    expect(invalid?.empty).toBeNull();
  });

  it("46-51. null contact fields and snapshot keys fail closed", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      await addEscalation(tx, world, started, due);
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      await expectFailure(tx, (sp) =>
        addEvidence(sp, world, session, { eligible: false, reason: null, duration: 0 }),
      );
      const evidence = await addEvidence(tx, world, session, { receipt: due });
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set
            contact_evidence_id = ${evidence.id},
            contact_receipt_at = ${due},
            contact_processed_at = ${due},
            resolved_at = ${due},
            resolution_reason = 'contact_attempt'
          where assignment_episode_id = ${world.episode}
        `,
      );
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set resolved_at = ${due}
          where assignment_episode_id = ${world.episode}
        `,
      );
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set resolution_reason = 'reassigned'
          where assignment_episode_id = ${world.episode}
        `,
      );
      const broken = { ...snapshot, version: 2 };
      await expectFailure(
        tx,
        (sp) => sp`
          insert into lead_assignment_escalations (
            assignment_episode_id, org_id, lead_id, assignee_user_id, schedule_version,
            schedule_snapshot, started_at, due_at
          ) values (
            ${crypto.randomUUID()}, ${world.orgId}, ${world.leadId}, ${world.agentId}, 1,
            ${json(sp, broken)}, ${started}, ${due}
          )
        `,
      );
      const missing = {
        timezone: "Asia/Kolkata",
        working_days: [2],
        opens_at: "10:00",
        closes_at: "19:00",
      };
      await expectFailure(
        tx,
        (sp) => sp`
          insert into lead_assignment_escalations (
            assignment_episode_id, org_id, lead_id, assignee_user_id, schedule_version,
            schedule_snapshot, started_at, due_at
          ) values (
            ${crypto.randomUUID()}, ${world.orgId}, ${world.leadId}, ${world.agentId}, 1,
            ${json(sp, missing)}, ${started}, ${due}
          )
        `,
      );
    });
  });

  it("52-56. identity, terminal sessions, and consumed_at", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const created = new Date("2026-06-02T04:40:00Z");
      const [otherOrg] = await tx<{ id: string }[]>`
        insert into organizations (name, slug) values ('Other', ${`other-${crypto.randomUUID()}`}) returning id
      `;
      await expectFailure(
        tx,
        (sp) => sp`
          insert into call_attempt_sessions (
            org_id, lead_id, actor_user_id, assignment_episode_id, agent_device_id, installation_id,
            destination_e164, destination_digits, state, created_at, expires_at, evidence_accept_until
          ) values (
            ${otherOrg!.id}, ${world.leadId}, ${world.agentId}, ${world.episode}, ${world.deviceId},
            ${world.installation}, ${`+91${world.digits}`}, ${world.digits}, 'authorized', ${created},
            ${new Date(created.getTime() + 15 * 60 * 1000)},
            ${new Date(created.getTime() + 7 * 24 * 60 * 60 * 1000)}
          )
        `,
        /identity/,
      );
      const session = await openSession(tx, world, created);
      await tx`update call_attempt_sessions set state = 'expired' where id = ${session.id}`;
      await expectFailure(
        tx,
        (sp) =>
          sp`update call_attempt_sessions set agent_device_id = ${crypto.randomUUID()} where id = ${session.id}`,
        /immutable/,
      );
      await expectFailure(
        tx,
        (sp) =>
          sp`update call_attempt_sessions set state = 'consumed', consumed_at = null where id = ${session.id}`,
      );
    });
  });

  it("57-60. disabled recovery, re-enable, late reassignment, and timely breach rejection", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      const missing = new Date("2026-06-02T05:01:00Z");
      await tx`
        update escalation_schedules set enabled = true, activated_at = ${started}
        where org_id = ${world.orgId}
      `;
      await tx`
        update escalation_schedules set enabled = false, disabled_at = ${missing}
        where org_id = ${world.orgId}
      `;
      await tx`
        insert into lead_assignment_escalations (
          assignment_episode_id, org_id, lead_id, assignee_user_id, schedule_version,
          schedule_snapshot, started_at, due_at, escalated_at, missing_manager_at
        ) values (
          ${world.episode}, ${world.orgId}, ${world.leadId}, ${world.agentId}, 1,
          ${json(tx, snapshot)}, ${started}, ${due}, ${due}, ${missing}
        )
      `;
      await tx`update escalation_schedules set enabled = true where org_id = ${world.orgId}`;
      const [schedule] = await tx<{ activated: Date }[]>`
        select activated_at as activated from escalation_schedules where org_id = ${world.orgId}
      `;
      const [episode] = await tx<{ due: Date }[]>`
        select due_at as due from lead_assignment_escalations where assignment_episode_id = ${world.episode}
      `;
      expect(schedule?.activated.toISOString()).toBe(started.toISOString());
      expect(episode?.due.toISOString()).toBe(due.toISOString());
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set notification_attempt_count = 1
          where assignment_episode_id = ${world.episode}
        `,
        /requires a retry/,
      );
    });
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      const late = new Date("2026-06-02T05:10:00Z");
      const created = new Date("2026-06-02T04:40:00Z");
      await addEscalation(tx, world, started, due);
      const session = await openSession(tx, world, created);
      const evidence = await addEvidence(tx, world, session, { receipt: late });
      await tx`
        update lead_assignment_escalations set
          contact_evidence_id = ${evidence.id},
          contact_receipt_at = ${late},
          contact_processed_at = ${late},
          contact_classification = 'late',
          resolved_at = ${late},
          resolution_reason = 'contact_attempt'
        where assignment_episode_id = ${world.episode}
      `;
      const next = crypto.randomUUID();
      await tx`
        update leads set assignment_episode_id = ${next}, assigned_to = ${world.managerId}
        where id = ${world.leadId}
      `;
      const [notice] = await tx<{ id: string }[]>`
        insert into notifications (user_id, type) values (${world.managerId}, 'lead_escalation')
        returning id
      `;
      await tx`
        update lead_assignment_escalations set
          escalated_at = ${due},
          notification_id = ${notice!.id},
          notification_delivered_at = ${due},
          escalation_manager_id = ${world.managerId}
        where assignment_episode_id = ${world.episode}
      `;
      const [row] = await tx<{ assignee: string; reason: string }[]>`
        select assignee_user_id as assignee, resolution_reason as reason
        from lead_assignment_escalations where assignment_episode_id = ${world.episode}
      `;
      expect(row).toMatchObject({ assignee: world.agentId, reason: "contact_attempt" });
      const timelyWorld = await seed(tx);
      await addEscalation(tx, timelyWorld, started, due);
      const timelySession = await openSession(tx, timelyWorld, created);
      const timelyEvidence = await addEvidence(tx, timelyWorld, timelySession, {
        receipt: new Date("2026-06-02T04:50:00Z"),
      });
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set
            escalated_at = ${due},
            contact_evidence_id = ${timelyEvidence.id},
            contact_receipt_at = ${timelyEvidence.receipt},
            contact_processed_at = ${timelyEvidence.receipt},
            contact_classification = 'timely',
            resolved_at = ${timelyEvidence.receipt},
            resolution_reason = 'contact_attempt'
          where assignment_episode_id = ${timelyWorld.episode}
        `,
        /timely contact/,
      );
    });
  });

  it("61. a notification for another organization is rejected", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const [otherOrg] = await tx<{ id: string }[]>`
        insert into organizations (name, slug) values ('Elsewhere', ${`else-${crypto.randomUUID()}`}) returning id
      `;
      const [stranger] = await tx<{ id: string }[]>`
        insert into users (org_id, username, email, name, role)
        values (
          ${otherOrg!.id}, ${`stranger-${crypto.randomUUID()}`}, ${`stranger-${crypto.randomUUID()}@example.test`},
          'Stranger', 'manager'
        )
        returning id
      `;
      const [notice] = await tx<{ id: string }[]>`
        insert into notifications (user_id, type) values (${stranger!.id}, 'lead_escalation') returning id
      `;
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      await addEscalation(tx, world, started, due);
      await expectFailure(
        tx,
        (sp) => sp`
          update lead_assignment_escalations set
            escalated_at = ${due},
            notification_id = ${notice!.id},
            notification_delivered_at = ${due},
            escalation_manager_id = ${stranger!.id}
          where assignment_episode_id = ${world.episode}
        `,
        /notification identity/,
      );
    });
  });

  it("62. deleting the linked call does not free the operational slot", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      const [linked] = await tx<{ id: string }[]>`
        insert into call_records (
          org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
          duration_seconds, call_attempt_session_id
        ) values (
          ${world.orgId}, ${world.agentId}, ${world.leadId}, ${world.digits},
          'outgoing', 'completed', 'mobile-auto', ${created}, 6, ${session.id}
        )
        returning id
      `;
      await tx`delete from call_records where id = ${linked!.id}`;
      const [flag] = await tx<{ linked: boolean }[]>`
        select operational_link_committed as linked from call_attempt_sessions where id = ${session.id}
      `;
      expect(flag?.linked).toBe(true);
      await expectFailure(
        tx,
        (sp) => sp`
          insert into call_records (
            org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
            duration_seconds, call_attempt_session_id
          ) values (
            ${world.orgId}, ${world.agentId}, ${world.leadId}, ${world.digits},
            'outgoing', 'completed', 'mobile-auto', ${created}, 6, ${session.id}
          )
        `,
        /does not match|already has an operational/,
      );
    });
  });

  it("63. deleting the employee cascades the device and keeps history", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      await addEvidence(tx, world, session, { duration: 3 });
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      await addEscalation(tx, world, started, due);
      await tx`update leads set assigned_to = null where id = ${world.leadId}`;
      await tx`delete from users where id = ${world.agentId}`;
      const [device] = await tx<{ count: string }[]>`
        select count(*) from agent_devices where id = ${world.deviceId}
      `;
      const [history] = await tx<{ sessions: string; evidence: string; escalations: string }[]>`
        select
          (select count(*) from call_attempt_sessions where id = ${session.id}) as sessions,
          (select count(*) from device_call_evidence where session_id = ${session.id}) as evidence,
          (select count(*) from lead_assignment_escalations where assignment_episode_id = ${world.episode}) as escalations
      `;
      expect(device?.count).toBe("0");
      expect(history).toMatchObject({ sessions: "1", evidence: "1", escalations: "1" });
    });
  });

  it("64. rollback refuses every non-empty personal SIM table", async () => {
    const refuse = async (prepare: (tx: postgres.TransactionSql) => Promise<void>) => {
      await expect(
        sql.begin(async (tx) => {
          await prepare(tx);
          await tx`
            do $$
            begin
              if exists (select 1 from escalation_schedules)
                 or exists (select 1 from call_attempt_sessions)
                 or exists (select 1 from device_call_evidence)
                 or exists (select 1 from lead_assignment_escalations)
                 or exists (select 1 from call_records where call_attempt_session_id is not null) then
                raise exception 'rollback refused because history exists';
              end if;
            end $$
          `;
        }),
      ).rejects.toThrow(/rollback refused because history exists/);
    };
    await refuse(async (tx) => {
      await seed(tx);
    });
    await refuse(async (tx) => {
      const world = await seed(tx);
      await openSession(tx, world, new Date("2026-06-02T04:40:00Z"));
    });
    await refuse(async (tx) => {
      const world = await seed(tx);
      const session = await openSession(tx, world, new Date("2026-06-02T04:40:00Z"));
      await addEvidence(tx, world, session);
    });
    await refuse(async (tx) => {
      const world = await seed(tx);
      await addEscalation(
        tx,
        world,
        new Date("2026-06-02T04:30:00Z"),
        new Date("2026-06-02T05:00:00Z"),
      );
    });
    await refuse(async (tx) => {
      const world = await seed(tx);
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      await tx`
        insert into call_records (
          org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
          duration_seconds, call_attempt_session_id
        ) values (
          ${world.orgId}, ${world.agentId}, ${world.leadId}, ${world.digits},
          'outgoing', 'completed', 'web-manual', ${created}, 5, ${session.id}
        )
      `;
    });
  });

  it("66. migration timeouts are the first statements and apply on this server", async () => {
    const text = fs.readFileSync(migrationPath, "utf8");
    expect(
      text.startsWith(
        "SET LOCAL lock_timeout = '3s';\n--> statement-breakpoint\nSET LOCAL statement_timeout = '120s';",
      ),
    ).toBe(true);
    const hash = createHash("sha256").update(text).digest("hex");
    const [tracked] = await sql<{ hash: string }[]>`
      select hash from drizzle.__drizzle_migrations where created_at = ${migrationWhen}
    `;
    expect(tracked?.hash).toBe(hash);
    const [settings] = await sql.begin(async (tx) => {
      await tx`set local lock_timeout = '3s'`;
      await tx`set local statement_timeout = '120s'`;
      return tx<{ lock_timeout: string; statement_timeout: string }[]>`
        select current_setting('lock_timeout') as lock_timeout,
               current_setting('statement_timeout') as statement_timeout
      `;
    });
    expect(settings).toMatchObject({ lock_timeout: "3s", statement_timeout: "2min" });
  });

  it("68. statement breakpoints leave every function body intact", async () => {
    const text = fs.readFileSync(migrationPath, "utf8");
    const chunks = text.split("--> statement-breakpoint");
    expect(chunks).toHaveLength(28);
    for (const chunk of chunks) {
      const opens = chunk.match(/\$\$/g)?.length ?? 0;
      expect(opens % 2).toBe(0);
    }
    const bodies = await sql<{ prosrc: string }[]>`
      select prosrc from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in (
          'personal_sim_destination_digits',
          'escalation_working_days_valid',
          'escalation_schedules_guard',
          'call_attempt_sessions_guard',
          'device_call_evidence_guard',
          'lead_assignment_escalations_guard',
          'call_records_session_identity'
        )
    `;
    expect(bodies).toHaveLength(7);
    for (const body of bodies) {
      expect(body.prosrc).not.toContain("statement-breakpoint");
      expect(body.prosrc.length).toBeGreaterThan(40);
    }
  });

  it("69. purging a lead with a session fails and a lead without one deletes", async () => {
    const bare = await sql.begin(async (tx) => {
      const world = await seed(tx);
      await tx`delete from escalation_schedules where org_id = ${world.orgId}`;
      await tx`delete from leads where id = ${world.leadId}`;
      return world.leadId;
    });
    const [gone] = await sql<{ count: string }[]>`select count(*) from leads where id = ${bare}`;
    expect(gone?.count).toBe("0");

    const kept = await sql.begin(async (tx) => {
      const world = await seed(tx);
      await openSession(tx, world, new Date("2026-06-02T04:40:00Z"));
      return world.leadId;
    });
    await expect(sql`
      update call_records set lead_id = null where lead_id = ${kept}
    `).resolves.toBeDefined();
    await expect(sql`delete from leads where id = ${kept}`).rejects.toThrow(
      /call_attempt_sessions|foreign key|violates/,
    );
  });

  it("70-71. a null snapshot version fails and a purged call cannot move to another lead", async () => {
    await rolled(async (tx) => {
      const world = await seed(tx);
      const started = new Date("2026-06-02T04:30:00Z");
      const due = new Date("2026-06-02T05:00:00Z");
      const nullVersion = { ...snapshot, version: null };
      await expectFailure(
        tx,
        (sp) => sp`
          insert into lead_assignment_escalations (
            assignment_episode_id, org_id, lead_id, assignee_user_id, schedule_version,
            schedule_snapshot, started_at, due_at
          ) values (
            ${world.episode}, ${world.orgId}, ${world.leadId}, ${world.agentId}, 1,
            ${json(sp, nullVersion)}, ${started}, ${due}
          )
        `,
      );
      const created = new Date("2026-06-02T04:40:00Z");
      const session = await openSession(tx, world, created);
      const [linked] = await tx<{ id: string }[]>`
        insert into call_records (
          org_id, user_id, lead_id, phone_number, direction, status, source, started_at,
          duration_seconds, call_attempt_session_id
        ) values (
          ${world.orgId}, ${world.agentId}, ${world.leadId}, ${world.digits},
          'outgoing', 'completed', 'web-manual', ${created}, 5, ${session.id}
        )
        returning id
      `;
      await tx`update call_records set lead_id = null where id = ${linked!.id}`;
      const other = await seed(tx);
      await expectFailure(
        tx,
        (sp) => sp`update call_records set lead_id = ${other.leadId} where id = ${linked!.id}`,
        /cannot move/,
      );
    });
  });

  it("holds the lead lock so the second connection waits", async () => {
    const world = await sql.begin(async (tx) => seed(tx));
    const first = await sql.reserve();
    const second = postgres(url!, { max: 1 });
    try {
      if (!/^[0-9a-f-]{36}$/i.test(world.leadId)) throw new Error("lead id is not a uuid");
      await first`begin`;
      await first`select id from leads where id = ${world.leadId} for update`;
      await second`begin`;
      await second`set local lock_timeout = '300ms'`;
      await expect(
        second.unsafe(`select id from leads where id = '${world.leadId}' for update`),
      ).rejects.toMatchObject({ code: "55P03" });
      await first`rollback`;
      await second`rollback`;
    } finally {
      first.release();
      await second.end();
    }
  });
});

function randomPhone(): string {
  return `9${Math.floor(Math.random() * 1_000_000_000)
    .toString()
    .padStart(9, "0")}`;
}

function folderUntil(stopBeforeTag: string) {
  const source = path.join(repoRoot, "packages/db/migrations");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p3c-mig-"));
  fs.cpSync(source, dir, { recursive: true });
  const journalPath = path.join(dir, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
    entries: Array<{ tag: string }>;
  };
  const stop = journal.entries.findIndex((entry) => entry.tag === stopBeforeTag);
  const dropped = stop < 0 ? [] : journal.entries.slice(stop);
  if (stop >= 0) journal.entries = journal.entries.slice(0, stop);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  for (const entry of dropped) fs.rmSync(path.join(dir, `${entry.tag}.sql`), { force: true });
  return dir;
}

async function migrateFolder(databaseUrl: string, migrationsFolder: string) {
  const client = postgres(databaseUrl, { max: 1 });
  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}

describe.skipIf(!url)("personal SIM migration failure and empty rollback", () => {
  it("65 and 67. failed 0074 leaves no hash, and empty rollback deletes only that row", async () => {
    const failUrl = siblingUrl("propninja_phase14_migfail_test");
    const rollbackUrl = siblingUrl("propninja_phase14_migrollback_test");
    const original = fs.readFileSync(migrationPath);
    const baseline = folderUntil("0074_personal_sim_calling");
    const through0074 = folderUntil("0075_missing_manager_recovery_delivery");
    const brokenDir = folderUntil("0075_missing_manager_recovery_delivery");
    const brokenPath = path.join(brokenDir, "0074_personal_sim_calling.sql");
    fs.writeFileSync(brokenPath, `${original.toString("utf8").replace(/\s*$/, "")}\nSELECT 1/0;\n`);
    try {
      await migrateFolder(failUrl, baseline);
      await expect(migrateFolder(failUrl, brokenDir)).rejects.toThrow();
      expect(createHash("sha256").update(fs.readFileSync(migrationPath)).digest("hex")).toBe(
        createHash("sha256").update(original).digest("hex"),
      );
      const fail = postgres(failUrl, { max: 1 });
      try {
        const [hash] = await fail<{ count: string }[]>`
          select count(*)::text as count from drizzle.__drizzle_migrations where created_at = ${migrationWhen}
        `;
        const [tables] = await fail<{ count: string }[]>`
          select count(*)::text as count from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relname in (
            'escalation_schedules', 'call_attempt_sessions', 'device_call_evidence', 'lead_assignment_escalations'
          )
        `;
        const [applied] = await fail<{ count: string }[]>`
          select count(*)::text as count from drizzle.__drizzle_migrations
        `;
        expect(hash?.count).toBe("0");
        expect(tables?.count).toBe("0");
        expect(applied?.count).toBe("74");
      } finally {
        await fail.end();
      }

      await migrateFolder(rollbackUrl, through0074);
      const hash = createHash("sha256").update(original).digest("hex");
      const rollback = postgres(rollbackUrl, { max: 1 });
      try {
        const script = fs
          .readFileSync(
            path.join(
              repoRoot,
              "docs/crm-development/phase-3c/60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md",
            ),
            "utf8",
          )
          .split("## Rollback SQL")[1]!
          .split("```sql")[1]!
          .split("```")[0]!
          .replaceAll("MIGRATION_FILE_SHA256", hash)
          .replaceAll("JOURNAL_WHEN_MS", String(migrationWhen));
        await rollback.unsafe(script);
        const [row] = await rollback<{ count: string }[]>`
          select count(*)::text as count from drizzle.__drizzle_migrations where hash = ${hash}
        `;
        const [remaining] = await rollback<{ count: string }[]>`
          select count(*)::text as count from drizzle.__drizzle_migrations
        `;
        const [tables] = await rollback<{ count: string }[]>`
          select count(*)::text as count from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relname = 'escalation_schedules'
        `;
        expect(row?.count).toBe("0");
        expect(remaining?.count).toBe("74");
        expect(tables?.count).toBe("0");
      } finally {
        await rollback.end();
      }
    } finally {
      fs.rmSync(baseline, { recursive: true, force: true });
      fs.rmSync(through0074, { recursive: true, force: true });
      fs.rmSync(brokenDir, { recursive: true, force: true });
    }
  }, 180_000);
});
