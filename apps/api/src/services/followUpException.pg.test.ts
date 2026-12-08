import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL ?? "";
const isolated =
  /^postgresql:\/\/propninja_test_runner:[^@]+@127\.0\.0\.1:5434\/propninja_phase3a_test$/.test(
    url,
  );

describe.skipIf(!isolated)("lead follow-up exception constraints", () => {
  const sql = postgres(url, { max: 4 });
  afterAll(async () => {
    await sql.end();
  });

  async function fixture() {
    const [org] = await sql<{ id: string }[]>`select id from organizations limit 1`;
    const [lead] = await sql<{ id: string; assigned_to: string | null }[]>`
      select id, assigned_to from leads where deleted_at is null limit 1
    `;
    const [user] = await sql<{ id: string }[]>`select id from users limit 1`;
    if (!org || !lead || !user) throw new Error("synthetic fixture missing");
    return { orgId: org.id, leadId: lead.id, userId: lead.assigned_to ?? user.id };
  }

  async function expectCheck(run: () => Promise<unknown>) {
    await expect(run()).rejects.toMatchObject({ code: "23514" });
  }

  it("rejects blank, whitespace, and over-long reasons and accepts a valid v ending", async () => {
    const { orgId, leadId, userId } = await fixture();
    const base = {
      orgId,
      leadId,
      episode: crypto.randomUUID(),
      userId,
      created: new Date("2026-01-01T00:00:00Z"),
      expires: new Date("2026-01-03T00:00:00Z"),
    };
    const insert = (reason: string) =>
      sql.begin(async (tx) => {
        await tx`
          insert into lead_follow_up_exceptions (
            org_id, lead_id, assignment_episode_id, created_by, assigned_to_at_creation,
            reason, created_at, expires_at
          ) values (
            ${base.orgId}, ${base.leadId}, ${base.episode}, ${base.userId}, ${base.userId},
            ${reason}, ${base.created}, ${base.expires}
          )
        `;
        throw new Error("rollback");
      });
    await expectCheck(() => insert(""));
    await expectCheck(() => insert(" "));
    await expectCheck(() => insert("\t"));
    await expectCheck(() => insert("\n"));
    await expectCheck(() => insert("\v"));
    await expectCheck(() => insert("\r"));
    await expectCheck(() => insert("\f"));
    await expectCheck(() => insert(" ok"));
    await expectCheck(() => insert("ok "));
    await expectCheck(() => insert("ok\t"));
    await expectCheck(() => insert("ok\n"));
    await expectCheck(() => insert("ok\v"));
    await expectCheck(() => insert("\tok"));
    await expectCheck(() => insert("\nok"));
    await expectCheck(() => insert("\vok"));
    await expect(insert("v")).rejects.toThrow("rollback");
    await expect(insert("Approved v")).rejects.toThrow("rollback");
    await expect(insert("a")).rejects.toThrow("rollback");
    await expect(insert("x".repeat(1000))).rejects.toThrow("rollback");
    await expectCheck(() => insert("x".repeat(1001)));
  });

  it("enforces whole-hour duration and resolution combinations", async () => {
    const { orgId, leadId, userId } = await fixture();
    const created = new Date("2026-01-01T00:00:00Z");
    const insert = (expires: Date, extra: Record<string, unknown> = {}) =>
      sql.begin(async (tx) => {
        await tx`
          insert into lead_follow_up_exceptions (
            org_id, lead_id, assignment_episode_id, created_by, assigned_to_at_creation,
            reason, created_at, expires_at, resolved_at, resolution_actor, resolved_by, resolution_reason
          ) values (
            ${orgId}, ${leadId}, ${crypto.randomUUID()}, ${userId}, ${userId},
            ${"ok"}, ${created}, ${expires},
            ${extra.resolved_at ?? null}, ${extra.resolution_actor ?? null},
            ${extra.resolved_by ?? null}, ${extra.resolution_reason ?? null}
          )
        `;
        throw new Error("rollback");
      });
    await expectCheck(() => insert(new Date(created.getTime() + 3599_000)));
    await expectCheck(() => insert(new Date(created.getTime() + 90 * 60_000)));
    await expect(insert(new Date(created.getTime() + 3_600_000))).rejects.toThrow("rollback");
    await expect(insert(new Date(created.getTime() + 48 * 3_600_000))).rejects.toThrow("rollback");
    await expect(insert(new Date(created.getTime() + 168 * 3_600_000))).rejects.toThrow("rollback");
    await expectCheck(() => insert(new Date(created.getTime() + 169 * 3_600_000)));
    const expires = new Date(created.getTime() + 48 * 3_600_000);
    await expectCheck(() =>
      insert(expires, { resolved_at: expires, resolution_reason: "reassigned" }),
    );
    await expectCheck(() =>
      insert(expires, { resolved_at: expires, resolution_actor: "user", resolved_by: userId }),
    );
    await expectCheck(() =>
      insert(expires, {
        resolved_at: expires,
        resolution_actor: "user",
        resolution_reason: "reassigned",
      }),
    );
    await expectCheck(() =>
      insert(expires, {
        resolved_at: expires,
        resolution_actor: "system",
        resolved_by: userId,
        resolution_reason: "reassigned",
      }),
    );
    await expectCheck(() =>
      insert(expires, {
        resolved_at: expires,
        resolution_actor: "robot",
        resolution_reason: "reassigned",
      }),
    );
    await expectCheck(() =>
      insert(expires, {
        resolved_at: expires,
        resolution_actor: "user",
        resolved_by: userId,
        resolution_reason: "nope",
      }),
    );
    await expectCheck(() =>
      insert(expires, {
        resolved_at: new Date(created.getTime() - 1000),
        resolution_actor: "user",
        resolved_by: userId,
        resolution_reason: "reassigned",
      }),
    );
    await expectCheck(() =>
      insert(expires, {
        resolved_at: created,
        resolution_actor: "user",
        resolved_by: userId,
        resolution_reason: "expired",
      }),
    );
    await expectCheck(() =>
      insert(expires, {
        resolved_at: null,
        resolution_actor: "user",
        resolved_by: userId,
        resolution_reason: "reassigned",
      }),
    );
    await expect(
      insert(expires, {
        resolved_at: expires,
        resolution_actor: "user",
        resolved_by: userId,
        resolution_reason: "reassigned",
      }),
    ).rejects.toThrow("rollback");
    await expect(
      insert(expires, {
        resolved_at: expires,
        resolution_actor: "system",
        resolution_reason: "reassigned",
      }),
    ).rejects.toThrow("rollback");
  });

  it("allows one unresolved row and a replacement after close", async () => {
    const { orgId, leadId, userId } = await fixture();
    const created = new Date("2026-01-01T00:00:00Z");
    const expires = new Date(created.getTime() + 48 * 3_600_000);
    const episode = crypto.randomUUID();
    await sql`delete from lead_follow_up_exceptions where lead_id = ${leadId}`;
    await sql`
      insert into lead_follow_up_exceptions (
        org_id, lead_id, assignment_episode_id, created_by, assigned_to_at_creation,
        reason, created_at, expires_at
      ) values (
        ${orgId}, ${leadId}, ${episode}, ${userId}, ${userId}, ${"first"}, ${created}, ${expires}
      )
    `;
    await expect(
      sql`
        insert into lead_follow_up_exceptions (
          org_id, lead_id, assignment_episode_id, created_by, assigned_to_at_creation,
          reason, created_at, expires_at
        ) values (
          ${orgId}, ${leadId}, ${crypto.randomUUID()}, ${userId}, ${userId}, ${"second"}, ${created}, ${expires}
        )
      `,
    ).rejects.toMatchObject({ code: "23505" });
    await sql`
      update lead_follow_up_exceptions
      set resolved_at = ${expires}, resolution_actor = 'system', resolution_reason = 'reassigned'
      where lead_id = ${leadId} and resolved_at is null
    `;
    await sql`
      insert into lead_follow_up_exceptions (
        org_id, lead_id, assignment_episode_id, created_by, assigned_to_at_creation,
        reason, created_at, expires_at
      ) values (
        ${orgId}, ${leadId}, ${crypto.randomUUID()}, ${userId}, ${userId}, ${"third"}, ${created}, ${expires}
      )
    `;
    const rows = await sql<{ resolved_at: Date | null }[]>`
      select resolved_at from lead_follow_up_exceptions where lead_id = ${leadId} order by created_at
    `;
    expect(rows).toHaveLength(2);
    expect(rows[0]?.resolved_at).toBeTruthy();
    expect(rows[1]?.resolved_at).toBeNull();
    await sql`delete from lead_follow_up_exceptions where lead_id = ${leadId}`;
  });

  it("shows a lock wait while another session holds the lead", async () => {
    const [lead] = await sql<{ id: string }[]>`select id from leads limit 1`;
    if (!lead) throw new Error("no lead");
    const holder = postgres(url, { max: 1 });
    const waiter = postgres(url, { max: 1 });
    const observer = postgres(url, { max: 1 });
    const release: { go: () => void } = { go: () => undefined };
    let releaseWait: Promise<void> = Promise.resolve();
    releaseWait = new Promise((resolve) => {
      release.go = resolve;
    });
    const held = holder.begin(async (tx) => {
      await tx`select id from leads where id = ${lead.id} for update`;
      await releaseWait;
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const waiting = waiter.begin(async (tx) => {
      await tx`set lock_timeout = '3s'`;
      await tx`select id from leads where id = ${lead.id} for update`;
    });
    let sawLock = false;
    for (let i = 0; i < 10; i += 1) {
      const rows = await observer`
        select pid from pg_stat_activity
        where wait_event_type = 'Lock' and query ilike '%leads%'
      `;
      if (rows.length > 0) {
        sawLock = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    release.go();
    await held;
    await waiting;
    expect(sawLock).toBe(true);
    await Promise.all([holder.end(), waiter.end(), observer.end()]);
  });

  it("rotates history-less assignment episodes without new history rows", async () => {
    const users = await sql<{ id: string }[]>`
      select id from users where is_active = true order by id limit 2
    `;
    const [lead] = await sql<{ id: string }[]>`
      select id from leads where deleted_at is null order by created_at limit 1
    `;
    if (users.length < 2 || !lead) throw new Error("need two users and a lead");
    const [a, b] = users;
    const { leadService } = await import("./leadService.js");
    const before = await sql<{ count: number }[]>`
      select count(*)::int as count from lead_assignments where lead_id = ${lead.id}
    `;
    const first = await leadService.assignLead({
      leadId: lead.id,
      userId: a!.id,
      actingUserId: a!.id,
      assignWithHistory: true,
    });
    const second = await leadService.assignLead({
      leadId: lead.id,
      userId: b!.id,
      actingUserId: a!.id,
      assignWithHistory: false,
    });
    const third = await leadService.assignLead({
      leadId: lead.id,
      userId: a!.id,
      actingUserId: a!.id,
      assignWithHistory: false,
    });
    const after = await sql<{ count: number }[]>`
      select count(*)::int as count from lead_assignments where lead_id = ${lead.id}
    `;
    expect(first?.assignmentEpisodeId).toBeTruthy();
    expect(second?.assignmentEpisodeId).toBeTruthy();
    expect(third?.assignmentEpisodeId).toBeTruthy();
    expect(
      new Set([first?.assignmentEpisodeId, second?.assignmentEpisodeId, third?.assignmentEpisodeId])
        .size,
    ).toBe(3);
    expect(after[0]?.count).toBe((before[0]?.count ?? 0) + 1);
    expect(third?.assignedTo).toBe(a!.id);
  });
});
