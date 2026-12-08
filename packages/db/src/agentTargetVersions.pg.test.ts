import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const expectedHash = "6991480acdd084035e21c5e491c86b02ea06b33989c3863cc4f285a813687068";

function phase4aUrl(): string | null {
  const raw = process.env.PHASE4A_DATABASE_URL?.trim();
  if (!raw) return null;
  const parsed = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "5434" ||
    parsed.username !== "propninja_test_runner" ||
    database !== "propninja_phase4a_test"
  ) {
    return null;
  }
  return raw;
}

const url = phase4aUrl();
const sql = url ? postgres(url, { max: 4 }) : null;

async function identity() {
  const [row] = await sql!<
    {
      database: string;
      addr: string;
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
  return row;
}

describe.skipIf(!sql)("agent target versions on the isolated database", () => {
  const org = "00000000-0000-4000-8000-0000000004a1";
  let employee = "00000000-0000-4000-8000-0000000004a2";
  let actor = "00000000-0000-4000-8000-0000000004a3";

  afterAll(async () => {
    await sql?.end();
  });

  it("confirms the runner, port, hash, and empty preset state", async () => {
    const row = await identity();
    expect(row?.database).toBe("propninja_phase4a_test");
    expect(row?.addr).toContain("127.0.0.1");
    expect(row?.port).toBe(5434);
    expect(row?.user).toBe("propninja_test_runner");
    expect(row?.super).toBe(false);
    expect(row?.createdb).toBe(false);
    const file = fs.readFileSync("migrations/0076_individual_target_versions.sql");
    expect(createHash("sha256").update(file).digest("hex")).toBe(expectedHash);
    const [tracked] = await sql!<{ hash: string }[]>`
      select hash from drizzle.__drizzle_migrations where created_at = 1780632546764
    `;
    expect(tracked?.hash).toBe(expectedHash);
    const [legacy] = await sql!<
      { count: string }[]
    >`select count(*)::text as count from agent_targets`;
    const [presetDefault] = await sql!<{ column_default: string | null }[]>`
      select column_default
      from information_schema.columns
      where table_name = 'agent_target_versions' and column_name = 'daily_call_target'
    `;
    expect(presetDefault?.column_default).toBeNull();
    expect(Number(legacy?.count ?? 0)).toBeGreaterThanOrEqual(0);
  });

  it("enforces boundaries, immutability, overlap, identity, and deletion", async () => {
    employee = randomUUID();
    actor = randomUUID();
    await sql!`insert into organizations (id, name, slug) values (${org}, 'Phase 4A', 'phase-4a-test') on conflict do nothing`;
    await sql!`
      insert into users (id, org_id, username, email, name, role)
      values
        (${employee}, ${org}, ${`p4a-e-${employee.slice(0, 8)}`}, ${`p4a-e-${employee}@example.test`}, 'Employee', 'agent'),
        (${actor}, ${org}, ${`p4a-a-${actor.slice(0, 8)}`}, ${`p4a-a-${actor}@example.test`}, 'Actor', 'admin')
    `;
    const [bounds] = await sql!<{ day: string; month: string }[]>`
      select agent_target_next_working_day((clock_timestamp() at time zone 'Asia/Kolkata')::date)::text as day,
        (date_trunc('month', (clock_timestamp() at time zone 'Asia/Kolkata')::date)::date + interval '1 month')::date::text as month
    `;
    expect(
      await sql!`select agent_target_next_working_day('2026-12-13'::date)::text as day`.then(
        (rows) => rows[0]?.day,
      ),
    ).toBe("2026-12-15");
    expect(
      await sql!`select agent_target_next_working_day('2026-12-14'::date)::text as day`.then(
        (rows) => rows[0]?.day,
      ),
    ).toBe("2026-12-15");
    expect(
      await sql!`select (date_trunc('month', '2026-12-31'::date) + interval '1 month')::date::text as day`.then(
        (rows) => rows[0]?.day,
      ),
    ).toBe("2027-01-01");
    await expect(
      sql!`insert into agent_target_versions (org_id, user_id, scope, effective_on, superseded_on, created_by)
        values (${org}, ${employee}, 'daily', '2020-01-01', '2020-01-02', ${actor})`,
    ).rejects.toThrow(/inserted open/);
    await expect(
      sql!`insert into agent_target_versions (org_id, user_id, scope, effective_on, superseded_on, created_by)
        values (${org}, ${employee}, 'daily', ${bounds?.day}, ${bounds?.day}, ${actor})`,
    ).rejects.toThrow(/inserted open/);
    const [created] = await sql!<{ id: string }[]>`
      insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by, daily_call_target)
      values (${org}, ${employee}, 'daily', ${bounds?.day}, ${actor}, 0)
      returning id
    `;
    await expect(
      sql!`update agent_target_versions set id = gen_random_uuid() where id = ${created?.id}`,
    ).rejects.toThrow(/immutable/);
    await expect(
      sql!`update agent_target_versions set daily_call_target = 9 where id = ${created?.id}`,
    ).rejects.toThrow(/immutable/);
    await expect(sql!`delete from agent_target_versions where id = ${created?.id}`).rejects.toThrow(
      /cannot be deleted/,
    );
    await expect(
      sql!`insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by)
        values (${org}, '00000000-0000-4000-8000-0000000004ff', 'monthly', ${bounds?.month}, ${actor})`,
    ).rejects.toThrow(/employee/);
    await expect(
      sql!`update agent_target_versions set target_revenue = 'NaN' where id = ${created?.id}`,
    ).rejects.toThrow(/immutable|NaN|numeric/);
    const [legacyAfter] = await sql!<
      { count: string }[]
    >`select count(*)::text as count from agent_targets`;
    expect(legacyAfter?.count).toBeDefined();
    await expect(sql!`truncate agent_target_versions`).rejects.toThrow(/cannot be deleted/);
    const [guard] = await sql!<{ src: string }[]>`
      select pg_get_functiondef('agent_target_versions_guard()'::regprocedure) as src
    `;
    expect(guard?.src.indexOf("pg_advisory_xact_lock")).toBeGreaterThan(-1);
    expect(guard?.src.indexOf("clock_timestamp")).toBeGreaterThan(
      guard?.src.indexOf("pg_advisory_xact_lock") ?? 0,
    );
  });

  it("keeps one open row when two connections insert or replace", async () => {
    const left = postgres(url!, { max: 1 });
    const right = postgres(url!, { max: 1 });
    const orgId = randomUUID();
    const first = randomUUID();
    const second = randomUUID();
    const actorId = randomUUID();
    const slug = `p4a-${orgId.slice(0, 8)}`;
    try {
      await sql!`insert into organizations (id, name, slug) values (${orgId}, 'Phase 4A race', ${slug})`;
      await sql!`
        insert into users (id, org_id, username, email, name, role)
        values
          (${first}, ${orgId}, ${`e1-${first.slice(0, 8)}`}, ${`${first}@example.test`}, 'One', 'agent'),
          (${second}, ${orgId}, ${`e2-${second.slice(0, 8)}`}, ${`${second}@example.test`}, 'Two', 'agent'),
          (${actorId}, ${orgId}, ${`ac-${actorId.slice(0, 8)}`}, ${`${actorId}@example.test`}, 'Actor', 'admin')
      `;
      const [bounds] = await sql!<{ day: string; month: string }[]>`
        select agent_target_next_working_day((clock_timestamp() at time zone 'Asia/Kolkata')::date)::text as day,
          (date_trunc('month', (clock_timestamp() at time zone 'Asia/Kolkata')::date)::date + interval '1 month')::date::text as month
      `;
      const day = bounds?.day;
      const firstInserts = await Promise.allSettled([
        left`
          insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by, daily_call_target)
          values (${orgId}, ${first}, 'daily', ${day}, ${actorId}, 1)
        `,
        right`
          insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by, daily_call_target)
          values (${orgId}, ${first}, 'daily', ${day}, ${actorId}, 2)
        `,
      ]);
      expect(firstInserts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      const rejected = firstInserts.find((result) => result.status === "rejected");
      expect(String(rejected && rejected.status === "rejected" ? rejected.reason : "")).toMatch(
        /overlap|duplicate|unique/i,
      );
      const [open] = await sql!<{ n: number }[]>`
        select count(*)::int as n from agent_target_versions
        where user_id = ${first} and scope = 'daily' and superseded_on is null
      `;
      expect(open?.n).toBe(1);

      await Promise.all([
        left`
          insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by, daily_call_target)
          values (${orgId}, ${second}, 'daily', ${day}, ${actorId}, 3)
        `,
        right`
          insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by, target_site_visits)
          values (${orgId}, ${second}, 'monthly', ${bounds?.month}, ${actorId}, 4)
        `,
      ]);

      const [pending] = await sql!<{ id: string }[]>`
        select id from agent_target_versions
        where user_id = ${first} and scope = 'daily' and superseded_on is null
      `;
      const replacements = await Promise.allSettled([
        left.begin(async (tx) => {
          await tx`select pg_advisory_xact_lock(hashtextextended(${`${orgId}:${first}:daily`}, 0))`;
          await tx`update agent_target_versions set superseded_on = effective_on where id = ${pending?.id}`;
          await tx`
            insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by, daily_call_target)
            values (${orgId}, ${first}, 'daily', ${day}, ${actorId}, 8)
          `;
        }),
        right.begin(async (tx) => {
          await tx`select pg_advisory_xact_lock(hashtextextended(${`${orgId}:${first}:daily`}, 0))`;
          await tx`update agent_target_versions set superseded_on = effective_on where id = ${pending?.id}`;
          await tx`
            insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by, daily_call_target)
            values (${orgId}, ${first}, 'daily', ${day}, ${actorId}, 9)
          `;
        }),
      ]);
      expect(replacements.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      const [afterReplace] = await sql!<{ open: number; voided: number }[]>`
        select
          count(*) filter (where superseded_on is null)::int as open,
          count(*) filter (where superseded_on = effective_on)::int as voided
        from agent_target_versions
        where user_id = ${first} and scope = 'daily'
      `;
      expect(afterReplace?.open).toBe(1);
      expect(afterReplace?.voided).toBeGreaterThanOrEqual(1);

      const [live] = await sql!<{ id: string }[]>`
        select id from agent_target_versions
        where user_id = ${first} and scope = 'daily' and superseded_on is null
      `;
      await expect(
        sql!.begin(async (tx) => {
          await tx`update agent_target_versions set superseded_on = effective_on where id = ${live?.id}`;
        }),
      ).rejects.toThrow(/replacement/);
      const [stillOpen] = await sql!<{ n: number }[]>`
        select count(*)::int as n from agent_target_versions
        where id = ${live?.id} and superseded_on is null
      `;
      expect(stillOpen?.n).toBe(1);

      const third = randomUUID();
      await sql!`
        insert into users (id, org_id, username, email, name, role)
        values (${third}, ${orgId}, ${`e3-${third.slice(0, 8)}`}, ${`${third}@example.test`}, 'Three', 'agent')
      `;
      await expect(
        sql!`
          insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by, target_revenue)
          values (${orgId}, ${third}, 'monthly', ${bounds?.month}, ${actorId}, 'NaN')
        `,
      ).rejects.toThrow(/target_revenue_check|NaN|numeric/i);
      await sql!`
        insert into agent_targets (org_id, user_id, month, target_calls)
        values (${orgId}, ${third}, '2026-12', 12)
      `;
      await sql!`
        insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by, target_revenue)
        values (${orgId}, ${third}, 'monthly', ${bounds?.month}, ${actorId}, 0)
      `;
      await sql!`delete from agent_targets where user_id = ${third}`;
      await sql!`delete from users where id = ${third}`;
      const [kept] = await sql!<{ versions: number; legacy: number }[]>`
        select
          (select count(*) from agent_target_versions where user_id = ${third})::int as versions,
          (select count(*) from agent_targets where user_id = ${third})::int as legacy
      `;
      expect(kept?.versions).toBe(1);
      expect(kept?.legacy).toBe(0);
      await expect(
        sql!`
          insert into agent_target_versions (org_id, user_id, scope, effective_on, created_by)
          values (${orgId}, ${third}, 'daily', ${day}, ${actorId})
        `,
      ).rejects.toThrow(/employee/);
    } finally {
      await left.end();
      await right.end();
    }
  });
});
