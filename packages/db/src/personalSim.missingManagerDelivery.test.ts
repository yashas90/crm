import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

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
const snapshot = {
  timezone: "Asia/Kolkata",
  working_days: [2, 3, 4, 5, 6, 0],
  opens_at: "10:00:00",
  closes_at: "19:00:00",
  version: 1,
};

describe.skipIf(!url)("missing-manager recovery delivery", () => {
  const sql = postgres(url!, { max: 1 });

  afterAll(async () => {
    await sql.end();
  });

  async function assertIdentity() {
    const [identity] = await sql<
      { db: string; addr: string; port: number; role: string; super: boolean; createdb: boolean }[]
    >`
      select current_database() as db,
        host(inet_server_addr()) as addr,
        inet_server_port() as port,
        current_user as role,
        (select rolsuper from pg_roles where rolname = current_user) as super,
        (select rolcreatedb from pg_roles where rolname = current_user) as createdb
    `;
    expect(identity).toMatchObject({
      db: "propninja_phase3c_migration_test",
      addr: "127.0.0.1",
      port: 5434,
      role: "propninja_test_runner",
      super: false,
      createdb: false,
    });
  }

  it("still rejects clearing a retry when no notice is stored", async () => {
    await assertIdentity();
    await expect(
      sql.begin(async (tx) => {
        const world = await seedWaiting(tx);
        await tx`
          update lead_assignment_escalations
          set notification_retry_at = null
          where assignment_episode_id = ${world.episode}
        `;
        throw new Error("retry clear must not commit");
      }),
    ).rejects.toMatchObject({ code: "P0001" });
  });

  it("delivers one recovery notice when a manager appears while the episode is unresolved", async () => {
    await assertIdentity();
    await expect(
      sql.begin(async (tx) => {
        const world = await seedWaiting(tx);
        const [notice] = await tx<{ id: string }[]>`
        insert into notifications (user_id, type, payload)
        values (${world.managerId}, 'lead_escalation', ${tx.json({ channel: "internal", leadId: world.leadId })})
        returning id
      `;
        await tx`
        update lead_assignment_escalations
        set notification_id = ${notice!.id},
            notification_delivered_at = clock_timestamp(),
            escalation_manager_id = ${world.managerId},
            notification_retry_at = null
        where assignment_episode_id = ${world.episode}
      `;
        const [row] = await tx<{ manager: string; retry: Date | null; due: Date }[]>`
        select escalation_manager_id as manager, notification_retry_at as retry, due_at as due
        from lead_assignment_escalations
        where assignment_episode_id = ${world.episode}
      `;
        expect(row?.manager).toBe(world.managerId);
        expect(row?.retry).toBeNull();
        expect(new Date(row!.due).toISOString()).toBe("2026-06-02T05:00:00.000Z");
        const [second] = await tx<{ id: string }[]>`
        insert into notifications (user_id, type, payload)
        values (${world.managerId}, 'lead_escalation', ${tx.json({ channel: "internal", duplicate: true })})
        returning id
      `;
        await expect(
          tx.savepoint(async (sp) => {
            await sp`
            update lead_assignment_escalations
            set notification_id = ${second!.id}
            where assignment_episode_id = ${world.episode}
          `;
          }),
        ).rejects.toThrow();
        throw new Error("rollback-ok");
      }),
    ).rejects.toThrow("rollback-ok");
  });

  it("rolls back a notification insert when the delivery update is rejected", async () => {
    await assertIdentity();
    await expect(
      sql.begin(async (tx) => {
        const world = await seedWaiting(tx);
        const [notice] = await tx<{ id: string }[]>`
          insert into notifications (user_id, type, payload)
          values (${world.managerId}, 'lead_escalation', ${tx.json({ channel: "internal" })})
          returning id
        `;
        await tx`
          update lead_assignment_escalations
          set notification_id = ${notice!.id},
              notification_delivered_at = '2026-06-02T04:00:00Z',
              escalation_manager_id = ${world.managerId},
              notification_retry_at = null
          where assignment_episode_id = ${world.episode}
        `;
      }),
    ).rejects.toMatchObject({ code: "23514" });
  });
});

async function seedWaiting(tx: postgres.TransactionSql) {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const [org] = await tx<{ id: string }[]>`
    insert into organizations (name, slug)
    values (${`Recovery ${stamp}`}, ${`recovery-${stamp}`})
    returning id
  `;
  const [manager] = await tx<{ id: string }[]>`
    insert into users (org_id, username, email, name, role, is_active)
    values (${org!.id}, ${`mgr-${stamp}`}, ${`mgr-${stamp}@example.test`}, 'Manager', 'manager', true)
    returning id
  `;
  const [agent] = await tx<{ id: string }[]>`
    insert into users (org_id, username, email, name, role, is_active)
    values (${org!.id}, ${`agt-${stamp}`}, ${`agt-${stamp}@example.test`}, 'Agent', 'agent', true)
    returning id
  `;
  const episode = crypto.randomUUID();
  const [lead] = await tx<{ id: string }[]>`
    insert into leads (org_id, lead_code, first_name, last_name, phone, assigned_to, assignment_episode_id)
    values (${org!.id}, ${`RC-${stamp}`}, 'Recovery', 'Lead', '9876500099', ${agent!.id}, ${episode})
    returning id
  `;
  await tx`
    insert into escalation_schedules (
      org_id, enabled, timezone, working_days, opens_at, closes_at,
      deadline_working_minutes, activated_at
    ) values (
      ${org!.id}, true, 'Asia/Kolkata', ${[2, 3, 4, 5, 6, 0]}::smallint[], '10:00', '19:00',
      30, '2026-06-01T00:00:00Z'
    )
  `;
  const due = new Date("2026-06-02T05:00:00.000Z");
  const started = new Date("2026-06-02T04:30:00.000Z");
  const missing = new Date("2026-06-02T05:00:00.000Z");
  const retry = new Date("2026-06-02T05:05:00.000Z");
  await tx`
    insert into lead_assignment_escalations (
      assignment_episode_id, org_id, lead_id, assignee_user_id, schedule_version,
      schedule_snapshot, started_at, due_at, escalated_at, missing_manager_at,
      notification_retry_at, notification_attempt_count
    ) values (
      ${episode}, ${org!.id}, ${lead!.id}, ${agent!.id}, 1,
      ${tx.json(snapshot)}, ${started}, ${due}, ${missing}, ${missing},
      ${retry}, 1
    )
  `;
  return { episode, managerId: manager!.id, leadId: lead!.id };
}
