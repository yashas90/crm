import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const orgId = "00000000-0000-0000-0000-0000000000aa";
const suffix = "p7int";
const ownerA = "00000000-0000-4000-8000-0000000000a1";
const ownerB = "00000000-0000-4000-8000-0000000000a2";
const leadId = "00000000-0000-4000-8000-0000000000c1";
const projectId = "00000000-0000-4000-8000-0000000000d1";
const unitId = "00000000-0000-4000-8000-0000000000e1";
const unitTwo = "00000000-0000-4000-8000-0000000000e2";
const fuzzyA = "00000000-0000-4000-8000-0000000000e4";
const fuzzyB = "00000000-0000-4000-8000-0000000000e5";
const legacyUnit = "00000000-0000-4000-8000-0000000000e6";
const root = path.resolve(process.cwd(), "../..");
const forwardPath = path.join(root, "docs/crm-development/phase-7/0077_sales_bookings.sql");

function phase7Url(): string | null {
  const raw = process.env.PHASE7_DATABASE_URL?.trim();
  if (!raw) return null;
  const parsed = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "5434" ||
    parsed.username !== "propninja_test_runner" ||
    database !== "propninja_phase7_test"
  ) {
    return null;
  }
  return raw;
}

const url = phase7Url();
const sql = url ? postgres(url, { max: 1 }) : null;
const other = url ? postgres(url, { max: 1 }) : null;

async function applyForward(db: postgres.Sql) {
  const parts = fs
    .readFileSync(forwardPath, "utf8")
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  for (const part of parts) await db.unsafe(part);
}

async function dropObjects(db: postgres.Sql) {
  await db.unsafe(`
    DROP TABLE IF EXISTS sales_bookings;
    DROP FUNCTION IF EXISTS sales_bookings_guard();
    DELETE FROM drizzle.__drizzle_migrations WHERE created_at >= 1780632546765;
  `);
}

describe.sequential.skipIf(!sql || !other)("phase 7 booking integrity", () => {
  beforeAll(async () => {
    await sql!`set lock_timeout = '3s'`;
    await other!`set lock_timeout = '3s'`;
    const [identity] = await sql!<
      {
        database_name: string;
        port: number;
        rolsuper: boolean;
      }[]
    >`
      select current_database() as database_name, inet_server_port() as port, r.rolsuper
      from pg_roles r
      where r.rolname = current_user
    `;
    expect(identity?.database_name).toBe("propninja_phase7_test");
    expect(identity?.port).toBe(5434);
    expect(identity?.rolsuper).toBe(false);
    await dropObjects(sql!);
    await sql!`delete from project_units where project_id = ${projectId}`;
    await sql!`delete from leads where id = ${leadId}`;
    await sql!`delete from projects where id = ${projectId}`;
    await sql!`delete from users where id in (${ownerA}, ${ownerB})`;
    await applyForward(sql!);
    await sql!`
      insert into users (id, org_id, username, email, name, role) values
        (${ownerA}, ${orgId}, ${`p7ia-${suffix}`}, ${`p7ia-${suffix}@example.com`}, 'Owner A', 'agent'),
        (${ownerB}, ${orgId}, ${`p7ib-${suffix}`}, ${`p7ib-${suffix}@example.com`}, 'Owner B', 'agent')
    `;
    await sql!`
      insert into projects (id, org_id, name, project_type)
      values (${projectId}, ${orgId}, ${`Phase 7 integrity ${suffix}`}, 'residential')
    `;
    await sql!`
      insert into leads (id, org_id, lead_code, first_name, last_name, assigned_to)
      values (${leadId}, ${orgId}, ${`P7I-${suffix}`}, 'Buyer', 'One', ${ownerA})
    `;
    await sql!`
      insert into project_units (
        id, project_id, unit_number, floor, bedrooms, area_sq_ft, price_listed_rs, status
      ) values
        (${unitId}, ${projectId}, 'A-101', 1, 2, 900, 100, 'booked'),
        (${unitTwo}, ${projectId}, 'A-102', 1, 2, 900, 100, 'available'),
        (${fuzzyA}, ${projectId}, 'C-1', 1, 2, 900, 100, 'available'),
        (${fuzzyB}, ${projectId}, ${"C-1\t"}, 1, 2, 900, 100, 'available'),
        (${legacyUnit}, ${projectId}, 'OLD-1', 1, 2, 900, 100, 'booked')
    `;
  });

  afterAll(async () => {
    if (!sql) return;
    await dropObjects(sql);
    await sql`delete from project_units where project_id = ${projectId}`;
    await sql`delete from leads where id = ${leadId}`;
    await sql`delete from projects where id = ${projectId}`;
    await sql`delete from users where id in (${ownerA}, ${ownerB})`;
    await sql.end();
    await other?.end();
  });

  async function book(
    db: postgres.Sql,
    key: string,
    overrides: Record<string, string | number | null> = {},
  ) {
    const row = {
      unit_id: null as string | null,
      unit_reference: null as string | null,
      sale_value_rs: 100,
      booking_amount_rs: null as number | null,
      sales_owner_user_id: ownerA,
      ...overrides,
    };
    return db`
      insert into sales_bookings (
        org_id, lead_id, project_id, unit_id, unit_reference, booking_date, sale_value_rs,
        booking_amount_rs, submission_key, created_by_user_id, created_by_name,
        sales_owner_user_id, sales_owner_name
      ) values (
        ${orgId}, ${leadId}, ${projectId}, ${row.unit_id}, ${row.unit_reference},
        '2026-12-10', ${row.sale_value_rs}, ${row.booking_amount_rs}, ${key},
        ${ownerB}, 'pending', ${row.sales_owner_user_id}, 'pending'
      )
      returning sales_owner_user_id, sales_owner_name, unit_id
    `;
  }

  it("keeps one counted sale, rejects an ambiguous reference, and sums exact rupees", async () => {
    const [index] = await sql!<{ indexdef: string }[]>`
      select indexdef from pg_indexes where indexname = 'project_units_project_unit_number_idx'
    `;
    expect(index?.indexdef.toLowerCase()).toContain("unique");
    await book(sql!, "key-legacy", { unit_id: unitId, sale_value_rs: 0, booking_amount_rs: 0 });
    await expect(book(sql!, "key-legacy-2", { unit_id: unitId })).rejects.toThrow(/unique/i);
    const [counts] = await sql!<{ sales: number; inventory: number; unlinked: number }[]>`
      select
        (
          select count(*)::int from sales_bookings
          where unit_id = ${unitId} and status in ('booked', 'sold')
        ) as sales,
        (
          select count(*)::int from project_units
          where id = ${unitId} and status = 'booked'
        ) as inventory,
        (
          select count(*)::int from sales_bookings where unit_id = ${legacyUnit}
        ) as unlinked
    `;
    expect(counts?.sales).toBe(1);
    expect(counts?.inventory).toBe(1);
    expect(counts?.unlinked).toBe(0);
    await expect(book(sql!, "key-fuzzy", { unit_reference: "C-1" })).rejects.toThrow(
      "unit reference is ambiguous",
    );
    await expect(book(sql!, "\t\n")).rejects.toThrow("sales_bookings_submission_key_check");
    await expect(book(sql!, "key-too-big", { sale_value_rs: 9007199254740992 })).rejects.toThrow(
      /sale_value|check/i,
    );
    const [blank] = await book(sql!, "key-blank", { unit_reference: "\t\n" });
    expect(blank?.unit_id).toBeNull();
    await book(sql!, "key-money-a", { unit_id: unitTwo, sale_value_rs: 4503599627370495 });
    const [sum] = await sql!<{ total: string }[]>`
      select sum(sale_value_rs)::text as total
      from sales_bookings
      where submission_key in ('key-legacy', 'key-money-a')
    `;
    expect(sum?.total).toBe(String(0 + 4503599627370495));
    expect(Number(sum?.total)).toBe(0 + 4503599627370495);
  });

  it("replays the original owner after reassignment and rejects a conflicting retry", async () => {
    await book(sql!, "key-replay");
    await sql!`update leads set assigned_to = ${ownerB} where id = ${leadId}`;
    await expect(book(sql!, "key-replay", { sales_owner_user_id: ownerB })).rejects.toThrow(
      "sales booking submission replay",
    );
    const [kept] = await sql!<{ sales_owner_user_id: string }[]>`
      select sales_owner_user_id from sales_bookings where submission_key = 'key-replay'
    `;
    expect(kept?.sales_owner_user_id).toBe(ownerA);
    await expect(
      book(sql!, "key-replay", { sales_owner_user_id: ownerB, sale_value_rs: 5 }),
    ).rejects.toThrow("sales booking submission conflict");
    await sql!`update leads set assigned_to = ${ownerA} where id = ${leadId}`;
  });

  it("serializes a duplicate submission and the booking-then-user lock order", async () => {
    const settled = await Promise.allSettled([book(sql!, "key-race"), book(other!, "key-race")]);
    expect(settled.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    const rejected = settled.find((item) => item.status === "rejected");
    const reason = rejected?.status === "rejected" ? rejected.reason : "";
    expect(reason instanceof Error ? reason.message : String(reason)).toMatch(
      /replay|unique|duplicate/i,
    );
    const [rows] = await sql!<{ total: number }[]>`
      select count(*)::int as total from sales_bookings where submission_key = 'key-race'
    `;
    expect(rows?.total).toBe(1);

    await sql!`begin`;
    await other!`begin`;
    try {
      await sql!`select id from sales_bookings where submission_key = 'key-race' for update`;
      const waiting = other!`
        select id from sales_bookings where submission_key = 'key-race' for update
      `;
      await new Promise((resolve) => setTimeout(resolve, 200));
      await sql!`select id from users where id = ${ownerA} for update`;
      await sql!`commit`;
      await waiting;
      await other!`select id from users where id = ${ownerA} for update`;
      await other!`commit`;
    } finally {
      try {
        await sql!`rollback`;
      } catch {
        /* committed */
      }
      try {
        await other!`rollback`;
      } catch {
        /* committed */
      }
    }

    await sql!`begin`;
    await other!`begin`;
    try {
      await sql!`select id from leads where id = ${leadId} for update`;
      const waiting = other!`select id from leads where id = ${leadId} for update`;
      await new Promise((resolve) => setTimeout(resolve, 200));
      await sql!`select id from project_units where id = ${unitTwo} for update`;
      await sql!`commit`;
      await waiting;
      await other!`select id from project_units where id = ${unitTwo} for update`;
      await other!`commit`;
    } finally {
      try {
        await sql!`rollback`;
      } catch {
        /* committed */
      }
      try {
        await other!`rollback`;
      } catch {
        /* committed */
      }
    }
  });
});
