import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const when = 1780632546765;
const orgId = "00000000-0000-0000-0000-0000000000aa";
const root = path.resolve(process.cwd(), "../..");
const forwardPath = path.join(root, "docs/crm-development/phase-7/0077_sales_bookings.sql");
const rollbackPath = path.join(
  root,
  "docs/crm-development/phase-7/0077_sales_bookings_rollback.sql",
);
const forwardHash = createHash("sha256").update(fs.readFileSync(forwardPath)).digest("hex");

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
const sql = url ? postgres(url, { max: 2 }) : null;
const other = url ? postgres(url, { max: 1 }) : null;
const suffix = "p7fix";
const ownerA = "00000000-0000-4000-8000-0000000000a1";
const ownerB = "00000000-0000-4000-8000-0000000000a2";
const outsider = "00000000-0000-4000-8000-0000000000a3";
const otherOrg = "00000000-0000-4000-8000-0000000000b1";
const leadId = "00000000-0000-4000-8000-0000000000c1";
const otherLead = "00000000-0000-4000-8000-0000000000c2";
const projectId = "00000000-0000-4000-8000-0000000000d1";
const otherProject = "00000000-0000-4000-8000-0000000000d2";
const unitId = "00000000-0000-4000-8000-0000000000e1";
const unitTwo = "00000000-0000-4000-8000-0000000000e2";
const otherUnit = "00000000-0000-4000-8000-0000000000e3";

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
    DELETE FROM drizzle.__drizzle_migrations WHERE created_at >= ${when};
  `);
}

describe.sequential.skipIf(!sql || !other)("phase 7 corrected sales booking SQL", () => {
  beforeAll(async () => {
    await sql!`set lock_timeout = '4s'`;
    await other!`set lock_timeout = '4s'`;
    await dropObjects(sql!);
    await sql!`delete from project_units where id in (${unitId}, ${unitTwo}, ${otherUnit})`;
    await sql!`delete from leads where id in (${leadId}, ${otherLead})`;
    await sql!`delete from projects where id in (${projectId}, ${otherProject})`;
    await sql!`delete from users where id in (${ownerA}, ${ownerB}, ${outsider})`;
    await sql!`delete from organizations where id = ${otherOrg}`;
    await applyForward(sql!);
    await sql!`
      insert into organizations (id, name, slug)
      values (${otherOrg}, 'Phase 7 other', ${`phase7-other-${suffix}`})
    `;
    await sql!`
      insert into users (id, org_id, username, email, name, role) values
        (${ownerA}, ${orgId}, ${`p7a-${suffix}`}, ${`p7a-${suffix}@example.com`}, 'Owner A', 'agent'),
        (${ownerB}, ${orgId}, ${`p7b-${suffix}`}, ${`p7b-${suffix}@example.com`}, 'Owner B', 'agent'),
        (${outsider}, ${otherOrg}, ${`p7c-${suffix}`}, ${`p7c-${suffix}@example.com`}, 'Outsider', 'agent')
    `;
    await sql!`
      insert into projects (id, org_id, name, project_type) values
        (${projectId}, ${orgId}, ${`Phase 7 ${suffix}`}, 'residential'),
        (${otherProject}, ${otherOrg}, ${`Phase 7 other ${suffix}`}, 'residential')
    `;
    await sql!`
      insert into leads (id, org_id, lead_code, first_name, last_name, assigned_to) values
        (${leadId}, ${orgId}, ${`P7-${suffix}`}, 'Buyer', 'One', ${ownerA}),
        (${otherLead}, ${otherOrg}, ${`P7B-${suffix}`}, 'Buyer', 'Two', ${outsider})
    `;
    await sql!`
      insert into project_units (
        id, project_id, unit_number, floor, bedrooms, area_sq_ft, price_listed_rs, status
      ) values
        (${unitId}, ${projectId}, 'A-101', 1, 2, 900, 100, 'booked'),
        (${unitTwo}, ${projectId}, 'A-102', 1, 2, 900, 100, 'available'),
        (${otherUnit}, ${otherProject}, 'B-1', 1, 2, 900, 100, 'available')
    `;
  });

  afterAll(async () => {
    if (!sql) return;
    await dropObjects(sql);
    await sql`delete from project_units where id in (${unitId}, ${unitTwo}, ${otherUnit})`;
    await sql`delete from leads where id in (${leadId}, ${otherLead})`;
    await sql`delete from projects where id in (${projectId}, ${otherProject})`;
    await sql`delete from users where id in (${ownerA}, ${ownerB}, ${outsider})`;
    await sql`delete from organizations where id = ${otherOrg}`;
    await sql.end();
    await other?.end();
  });

  async function book(key: string, overrides: Record<string, string | number | null> = {}) {
    const row = {
      org_id: orgId,
      lead_id: leadId,
      project_id: projectId,
      unit_id: null as string | null,
      unit_reference: null as string | null,
      booking_date: "2026-12-10",
      sale_value_rs: 100,
      booking_amount_rs: null as number | null,
      submission_key: key,
      created_by_user_id: ownerB,
      created_by_name: "ignored",
      sales_owner_user_id: ownerA,
      sales_owner_name: "ignored",
      ...overrides,
    };
    return sql!`
      insert into sales_bookings (
        org_id, lead_id, project_id, unit_id, unit_reference, booking_date,
        sale_value_rs, booking_amount_rs, submission_key, created_by_user_id,
        created_by_name, sales_owner_user_id, sales_owner_name
      ) values (
        ${row.org_id}, ${row.lead_id}, ${row.project_id}, ${row.unit_id}, ${row.unit_reference},
        ${row.booking_date}, ${row.sale_value_rs}, ${row.booking_amount_rs}, ${row.submission_key},
        ${row.created_by_user_id}, ${row.created_by_name}, ${row.sales_owner_user_id},
        ${row.sales_owner_name}
      )
      returning id, sales_owner_user_id, sales_owner_name, created_by_name, unit_id, booking_date
    `;
  }

  it("captures the locked assignee and rejects the wrong owner, a blank lead, and cross-organization ids", async () => {
    const [row] = await book("key-owner");
    expect(row?.sales_owner_user_id).toBe(ownerA);
    expect(row?.sales_owner_name).toBe("Owner A");
    expect(row?.created_by_name).toBe("Owner B");
    await expect(book("key-wrong-owner", { sales_owner_user_id: ownerB })).rejects.toThrow(
      "sales owner must be the lead assignee",
    );
    await sql!`update leads set assigned_to = null where id = ${leadId}`;
    await expect(book("key-unassigned")).rejects.toThrow("lead has no assigned sales executive");
    await sql!`update leads set assigned_to = ${ownerA} where id = ${leadId}`;
    await expect(book("key-lead-org", { lead_id: otherLead })).rejects.toThrow(
      "lead is outside this organization",
    );
    await expect(book("key-project-org", { project_id: otherProject })).rejects.toThrow(
      "project is outside this organization",
    );
    await expect(book("key-creator-org", { created_by_user_id: outsider })).rejects.toThrow(
      "creator is not an employee of this organization",
    );
    await expect(book("key-unit-org", { unit_id: otherUnit })).rejects.toThrow(
      "unit is outside this project",
    );
    await expect(book(" ")).rejects.toThrow("sales_bookings_submission_key_check");
    await expect(
      sql!`
        insert into sales_bookings (
          org_id, lead_id, project_id, booking_date, sale_value_rs, submission_key, status,
          created_by_user_id, created_by_name, sales_owner_user_id, sales_owner_name
        ) values (
          ${orgId}, ${leadId}, ${projectId}, '2026-12-10', 1, 'key-cancelled-insert', 'cancelled',
          ${ownerB}, 'Owner B', ${ownerA}, 'Owner A'
        )
      `,
    ).rejects.toThrow("cancelled sales booking cannot be inserted");
  });

  it("keeps the assignee that wins the lead lock", async () => {
    await other!`begin`;
    try {
      await other!`select id from leads where id = ${leadId} for update`;
      const pending = book("key-race");
      await new Promise((resolve) => setTimeout(resolve, 400));
      await other!`update leads set assigned_to = ${ownerB} where id = ${leadId}`;
      await other!`commit`;
      await expect(pending).rejects.toThrow("sales owner must be the lead assignee");
    } finally {
      try {
        await other!`rollback`;
      } catch {
        /* The reassignment transaction already committed. */
      }
      await sql!`update leads set assigned_to = ${ownerA} where id = ${leadId}`;
    }
  });

  it("rejects duplicate and conflicting submissions and binds a real unit once", async () => {
    const sameUnit = { unit_reference: "A-101", sale_value_rs: 0, booking_amount_rs: 0 };
    await book("key-unit", sameUnit);
    const [bound] = await sql!<{ unit_id: string }[]>`
      select unit_id from sales_bookings where submission_key = 'key-unit'
    `;
    expect(bound?.unit_id).toBe(unitId);
    await expect(book("key-unit", sameUnit)).rejects.toThrow("sales booking submission replay");
    await expect(book("key-unit", { ...sameUnit, sale_value_rs: 5 })).rejects.toThrow(
      "sales booking submission conflict",
    );
    await expect(book("key-same-unit", { unit_id: unitId })).rejects.toThrow(/unique|active/i);
    const [second] = await book("key-note", { unit_reference: "site note" });
    const [third] = await book("key-note-2", { unit_reference: "site note", lead_id: leadId });
    expect(second?.id).toBeTruthy();
    expect(third?.id).toBeTruthy();
    const [separate] = await book("key-other-unit", { unit_id: unitTwo });
    expect(separate?.unit_id).toBe(unitTwo);
    const [blank] = await book("key-blank-ref", { unit_reference: "   " });
    expect(blank?.unit_id).toBeNull();
  });

  it("does not count a legacy booked unit twice and leaves financial rows unchanged", async () => {
    const [before] = await sql!<{ total: number }[]>`
      select count(*)::int as total from transaction_closures
    `;
    const [counts] = await sql!<{ sales: number; legacy: number }[]>`
      select
        (
          select count(*)::int from sales_bookings
          where unit_id = ${unitId} and status in ('booked', 'sold')
        ) as sales,
        (
          select count(*)::int from project_units
          where id = ${unitId} and status = 'booked'
        ) as legacy
    `;
    expect(counts?.sales).toBe(1);
    expect(counts?.legacy).toBe(1);
    const [after] = await sql!<{ total: number }[]>`
      select count(*)::int as total from transaction_closures
    `;
    expect(after?.total).toBe(before?.total);
  });

  it("keeps the owner after rename and user deletion, then cancels the original month", async () => {
    await sql!`update users set name = 'Renamed A' where id = ${ownerA}`;
    const [kept] = await sql!<{ sales_owner_name: string; booking_date: string }[]>`
      select sales_owner_name, booking_date::text from sales_bookings where submission_key = 'key-owner'
    `;
    expect(kept?.sales_owner_name).toBe("Owner A");
    const [sold] = await book("key-sold");
    await sql!`update sales_bookings set status = 'sold' where id = ${sold?.id}`;
    await expect(
      sql!`update sales_bookings set status = 'booked' where id = ${sold?.id}`,
    ).rejects.toThrow("sold sales booking cannot return to booked");
    await sql!`update leads set assigned_to = ${ownerB} where id = ${leadId}`;
    await sql!`delete from users where id = ${ownerA}`;
    const [survived] = await sql!<{ sales_owner_user_id: string }[]>`
      select sales_owner_user_id from sales_bookings where submission_key = 'key-owner'
    `;
    expect(survived?.sales_owner_user_id).toBe(ownerA);
    const id = (
      await sql!<{ id: string }[]>`
        select id from sales_bookings where submission_key = 'key-owner'
      `
    )[0]?.id;
    await expect(
      sql!`
        update sales_bookings
        set status = 'cancelled', cancellation_reason = '   ', cancelled_by_user_id = ${ownerB}
        where id = ${id}
      `,
    ).rejects.toThrow("cancellation reason is required");
    await expect(
      sql!`
        update sales_bookings
        set status = 'cancelled', cancellation_reason = 'Customer withdrew',
          cancelled_by_user_id = ${outsider}
        where id = ${id}
      `,
    ).rejects.toThrow("cancellation actor is outside this organization");
    await sql!`
      update sales_bookings
      set status = 'cancelled', cancellation_reason = 'Customer withdrew',
        cancelled_by_user_id = ${ownerB}
      where id = ${id}
    `;
    const [cancelled] = await sql!<
      {
        booking_date: string;
        cancelled_by_name: string;
        confirmed: number;
      }[]
    >`
      select booking_date::text, cancelled_by_name,
        (
          select count(*)::int from sales_bookings
          where id = ${id} and status in ('booked', 'sold')
            and booking_date = ${kept?.booking_date}
        ) as confirmed
      from sales_bookings where id = ${id}
    `;
    expect(cancelled?.booking_date).toBe(kept?.booking_date);
    expect(cancelled?.cancelled_by_name).toBe("Owner B");
    expect(cancelled?.confirmed).toBe(0);
    const beforeSecond = cancelled?.booking_date;
    await sql!`
      update sales_bookings
      set status = 'cancelled', cancellation_reason = 'Customer withdrew',
        cancelled_by_user_id = ${ownerB}
      where id = ${id}
    `;
    await expect(
      sql!`
        update sales_bookings
        set cancellation_reason = 'Different reason'
        where id = ${id}
      `,
    ).rejects.toThrow("cancellation history is immutable");
    await expect(
      sql!`update sales_bookings set booking_date = '2026-11-01' where id = ${id}`,
    ).rejects.toThrow("sales booking attribution is immutable");
    await expect(sql!`delete from sales_bookings where id = ${id}`).rejects.toThrow(
      "sales booking history cannot be deleted",
    );
    await expect(sql!`truncate sales_bookings`).rejects.toThrow(
      "sales booking history cannot be deleted",
    );
    expect(beforeSecond).toBe("2026-12-10");
    await sql!`update sales_bookings set remarks = 'Corrected note' where id = ${id}`;
  });

  it("refuses rollback when history or a later migration exists, and removes an empty 0077", async () => {
    const one = postgres(phase7Url()!, { max: 1 });
    const script = fs.readFileSync(rollbackPath, "utf8");
    try {
      await one`delete from drizzle.__drizzle_migrations where created_at >= ${when}`;
      await one`
        insert into drizzle.__drizzle_migrations (hash, created_at)
        values (${forwardHash}, ${when}), (${"later"}, ${when + 1})
      `;
      await expect(one.unsafe(script)).rejects.toThrow("a later migration is applied");
      await one`rollback`;
      await one`delete from drizzle.__drizzle_migrations where created_at = ${when + 1}`;
      await expect(one.unsafe(script)).rejects.toThrow("sales booking history exists");
      await one`rollback`;
      await dropObjects(one);
      await applyForward(one);
      await one`
        insert into drizzle.__drizzle_migrations (hash, created_at)
        values (${forwardHash}, ${when})
      `;
      await one.unsafe(script);
    } finally {
      await one.end();
    }
    const [table] = await sql!<{ name: string | null }[]>`
      select to_regclass('public.sales_bookings') as name
    `;
    const [tracked] = await sql!<{ total: number }[]>`
      select count(*)::int as total from drizzle.__drizzle_migrations where created_at = ${when}
    `;
    expect(table?.name).toBeNull();
    expect(tracked?.total).toBe(0);
    expect(forwardHash).toBe("26b13b9546ad0f239fb118ddacaec85576a4d6c9c62d7910345229f8bbabd4bd");
  });
});
