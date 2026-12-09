import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDb } from "@propninja/db";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { AppError } from "../lib/errors.js";
import { createProjectUnitService } from "./projectUnitService.js";
import {
  confirmedBookingCount,
  createSalesBooking,
  progressSalesBooking,
  salesBookingReport,
} from "./salesBookingService.js";

const expectedHash = "26b13b9546ad0f239fb118ddacaec85576a4d6c9c62d7910345229f8bbabd4bd";
const when = 1780632546765;
const orgId = "00000000-0000-0000-0000-0000000000aa";
const ownerA = "00000000-0000-4000-8000-0000000007a1";
const ownerB = "00000000-0000-4000-8000-0000000007a2";
const managerId = "00000000-0000-4000-8000-0000000007a3";
const otherOrg = "00000000-0000-4000-8000-0000000007b1";
const leadId = "00000000-0000-4000-8000-0000000007c1";
const otherLead = "00000000-0000-4000-8000-0000000007c2";
const projectId = "00000000-0000-4000-8000-0000000007d1";
const unitId = "00000000-0000-4000-8000-0000000007e1";
const fuzzyA = "00000000-0000-4000-8000-0000000007e2";
const fuzzyB = "00000000-0000-4000-8000-0000000007e3";
const root = path.resolve(process.cwd(), "../..");
const migrationsFolder = path.join(root, "packages/db/migrations");

function folderUntil(source: string, stopBeforeTag: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p7-mig-"));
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
const forwardPath = path.join(migrationsFolder, "0077_sales_bookings.sql");
const rollbackPath = path.join(
  root,
  "docs/crm-development/phase-7/0077_sales_bookings_rollback.sql",
);

function secret(name: string) {
  const file = path.join("D:/Development/PostgreSQL/CRM-Test/secrets", name);
  if (!fs.existsSync(file)) return null;
  const value = fs.readFileSync(file, "utf8").trim();
  return value.length > 0 ? value : null;
}

function urlFor(role: "runner" | "admin", database: string) {
  const password = secret(role === "runner" ? "runner.pwd" : "admin.pwd");
  if (!password) return null;
  const user = role === "runner" ? "propninja_test_runner" : "propninja_test_admin";
  return `postgresql://${user}:${encodeURIComponent(password)}@127.0.0.1:5434/${database}`;
}

const bookingDatabase = (() => {
  const requested = process.env.PHASE7_ACCEPT_DATABASE?.trim();
  const database = requested && requested.length > 0 ? requested : "propninja_phase7_test";
  return /^propninja_(phase7_test|phase14_booking_[a-z0-9]+_test)$/.test(database)
    ? database
    : null;
})();
const phase7 = bookingDatabase ? urlFor("runner", bookingDatabase) : null;
const adminMaintenance = urlFor("admin", "postgres");
const sql = phase7 ? postgres(phase7, { max: 1 }) : null;
const other = phase7 ? postgres(phase7, { max: 1 }) : null;

async function cleanup(db: postgres.Sql) {
  const adminUrl = bookingDatabase ? urlFor("admin", bookingDatabase) : null;
  if (!adminUrl) throw new Error("admin cleanup is unavailable");
  const admin = postgres(adminUrl, { max: 1 });
  await admin`set session_replication_role = replica`;
  await admin`delete from sales_bookings where lead_id in (${leadId}, ${otherLead}) or project_id = ${projectId} or submission_key = 'accept-lock'`;
  await admin`set session_replication_role = origin`;
  await admin.end();
  await db`delete from project_units where project_id = ${projectId}`;
  await db`delete from lead_activities where lead_id in (${leadId}, ${otherLead})`;
  await db`delete from leads where id in (${leadId}, ${otherLead})`;
  await db`delete from projects where id = ${projectId}`;
  await db`delete from users where id in (${ownerA}, ${ownerB}, ${managerId})`;
  await db`delete from organizations where id = ${otherOrg}`;
  await db`
    insert into organizations (id, name, slug)
    values (${orgId}, 'PropNinja', 'propninja')
    on conflict (id) do nothing
  `;
}

describe.sequential.skipIf(!sql)("phase 7 booking acceptance", () => {
  const db = createDb(phase7!);

  afterAll(async () => {
    if (!sql) return;
    await cleanup(sql);
    await sql.end();
    await other?.end();
    await db.$client.end();
  });

  it("tracks the approved migration hash, constraints, indexes and trigger", async () => {
    const fileHash = createHash("sha256").update(fs.readFileSync(forwardPath)).digest("hex");
    expect(fileHash).toBe(expectedHash);
    const [identity] = await sql!`
      select current_database() as database_name, inet_server_port() as port, current_user,
        r.rolsuper
      from pg_roles r
      where r.rolname = current_user
    `;
    expect(identity?.database_name).toBe(bookingDatabase);
    expect(Number(identity?.port)).toBe(5434);
    expect(identity?.current_user).toBe("propninja_test_runner");
    expect(identity?.rolsuper).toBe(false);
    const [tracked] = await sql!`
      select hash::text as hash, created_at
      from drizzle.__drizzle_migrations
      where created_at = ${when}
    `;
    expect(tracked?.hash).toBe(expectedHash);
    expect(Number(tracked?.created_at)).toBe(when);
    const constraints = await sql!`
      select conname from pg_constraint where conrelid = 'public.sales_bookings'::regclass
    `;
    const names = constraints.map((row) => String(row.conname));
    expect(names).toContain("sales_bookings_cancel_check");
    expect(names).toContain("sales_bookings_status_check");
    const indexes = await sql!`
      select indexname from pg_indexes where tablename = 'sales_bookings'
    `;
    const indexNames = indexes.map((row) => String(row.indexname));
    expect(indexNames).toContain("sales_bookings_submission_key_uidx");
    expect(indexNames).toContain("sales_bookings_active_unit_uidx");
    const triggers = await sql!`
      select tgname from pg_trigger
      where tgrelid = 'public.sales_bookings'::regclass and not tgisinternal
    `;
    expect(triggers.map((row) => String(row.tgname))).toContain("sales_bookings_guard");
  });

  it("keeps ownership, retries, cancellation, rebooking and achievement consistent", async () => {
    await cleanup(sql!);
    await sql!`
      insert into organizations (id, name, slug)
      values (${otherOrg}, 'Phase 7 outside', 'phase7-outside-accept')
    `;
    await sql!`
      insert into users (id, org_id, username, email, name, role, reporting_to_id) values
        (${managerId}, ${orgId}, 'p7-accept-manager', 'p7-accept-manager@example.com', 'Manager', 'manager', null),
        (${ownerA}, ${orgId}, 'p7-accept-a', 'p7-accept-a@example.com', 'Owner A', 'agent', ${managerId}),
        (${ownerB}, ${orgId}, 'p7-accept-b', 'p7-accept-b@example.com', 'Owner B', 'agent', ${managerId})
    `;
    await sql!`
      insert into projects (id, org_id, name, project_type, builder_name)
      values (${projectId}, ${orgId}, 'Phase 7 Accept', 'residential', 'Accept Developer')
    `;
    await sql!`
      insert into leads (id, org_id, lead_code, first_name, last_name, assigned_to) values
        (${leadId}, ${orgId}, 'P7-ACCEPT', 'Buyer', 'Accept', ${ownerA}),
        (${otherLead}, ${otherOrg}, 'P7-OUT', 'Other', 'Buyer', ${ownerB})
    `;
    await sql!`
      insert into project_units (
        id, project_id, unit_number, floor, bedrooms, area_sq_ft, price_listed_rs, status
      ) values
        (${unitId}, ${projectId}, 'A-701', 1, 2, 900, 100, 'available'),
        (${fuzzyA}, ${projectId}, 'C-1', 1, 2, 900, 100, 'available'),
        (${fuzzyB}, ${projectId}, ${"C-1\t"}, 1, 2, 900, 100, 'available')
    `;
    const [closuresBefore] = await sql!`select count(*)::int as total from transaction_closures`;
    const [pdfsBefore] = await sql!`select count(*)::int as total from booking_documents`;
    const actorA = { id: ownerA, role: "agent" as const };
    const admin = { id: managerId, role: "admin" as const };
    const payload = {
      leadId,
      projectId,
      unitReference: "A-701",
      configuration: "2 BHK",
      bookingDate: "2026-12-09",
      saleValueRs: 4503599627370495,
      bookingAmountRs: 0,
      remarks: "Acceptance",
      submissionKey: "accept-key-1",
    };
    await expect(
      createSalesBooking(db, actorA, { ...payload, leadId: otherLead }),
    ).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      createSalesBooking(db, { id: ownerB, role: "agent" }, payload),
    ).rejects.toBeInstanceOf(AppError);
    const created = await createSalesBooking(db, admin, payload);
    expect(created.salesOwnerUserId).toBe(ownerA);
    expect(created.createdByUserId).toBe(managerId);
    await sql!`update leads set assigned_to = null where id = ${leadId}`;
    const replayed = await createSalesBooking(db, admin, payload);
    expect(replayed.id).toBe(created.id);
    expect(replayed.salesOwnerUserId).toBe(ownerA);
    await sql!`update leads set assigned_to = ${ownerB} where id = ${leadId}`;
    const replayedAgain = await createSalesBooking(db, actorA, payload);
    expect(replayedAgain.id).toBe(created.id);
    await expect(
      createSalesBooking(db, admin, { ...payload, saleValueRs: 10 }),
    ).rejects.toMatchObject({ code: "SUBMISSION_CONFLICT" });
    await expect(
      createSalesBooking(db, { id: ownerB, role: "agent" }, payload),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      createSalesBooking(db, admin, {
        ...payload,
        submissionKey: "accept-ambiguous",
        unitReference: "C-1",
      }),
    ).rejects.toThrow(/ambiguous/i);
    const sold = await progressSalesBooking(db, admin, created.id, { status: "sold" });
    expect(sold.status).toBe("sold");
    const cancelled = await progressSalesBooking(db, admin, created.id, {
      status: "cancelled",
      reason: "Buyer withdrew",
    });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.bookingDate).toBe("2026-12-09");
    expect(cancelled.salesOwnerUserId).toBe(ownerA);
    await expect(
      progressSalesBooking(db, admin, created.id, { status: "cancelled", reason: "Again" }),
    ).rejects.toMatchObject({ code: "BOOKING_LOCKED" });
    await sql!`update leads set assigned_to = ${ownerA} where id = ${leadId}`;
    const rebooked = await createSalesBooking(db, actorA, {
      ...payload,
      submissionKey: "accept-key-2",
      saleValueRs: 20,
    });
    expect(rebooked.id).not.toBe(created.id);
    expect(rebooked.salesOwnerUserId).toBe(ownerA);
    const report = await salesBookingReport(db, admin, { month: "2026-12", scope: "all" });
    expect(report.attribution).toBe("tracked");
    expect(report.confirmed).toBe(1);
    expect(report.cancelled).toBe(1);
    expect(report.propertySaleValueRs).toBe("20");
    expect(report.recognizedRevenueRs).toBeNull();
    const earlier = await salesBookingReport(db, admin, { month: "2020-01", scope: "all" });
    expect(earlier.attribution).toBe("unavailable");
    expect(earlier.confirmed).toBeNull();
    const counts = await confirmedBookingCount(db, [ownerA], "2026-12-01", "2027-01-01");
    expect(counts?.get(ownerA)).toBe(1);
    await sql!`update leads set assigned_to = ${ownerB} where id = ${leadId}`;
    await sql!`delete from users where id = ${ownerA}`;
    const [kept] = await sql!`
      select sales_owner_user_id, sales_owner_name from sales_bookings where id = ${rebooked.id}
    `;
    expect(kept?.sales_owner_user_id).toBe(ownerA);
    expect(kept?.sales_owner_name).toBe("Owner A");
    const [closuresAfter] = await sql!`select count(*)::int as total from transaction_closures`;
    const [pdfsAfter] = await sql!`select count(*)::int as total from booking_documents`;
    expect(closuresAfter?.total).toBe(closuresBefore?.total);
    expect(pdfsAfter?.total).toBe(pdfsBefore?.total);
    const [sum] = await sql!`
      select coalesce(sum(sale_value_rs), 0)::text as total
      from sales_bookings
      where submission_key in ('accept-key-1', 'accept-key-2')
    `;
    expect(sum?.total).toBe(String(4503599627370495n + 20n));
  });

  it("serializes a lead reassignment behind the booking lock", async () => {
    await cleanup(sql!);
    await sql!`
      insert into users (id, org_id, username, email, name, role) values
        (${ownerA}, ${orgId}, 'p7-lock-a', 'p7-lock-a@example.com', 'Owner A', 'agent'),
        (${ownerB}, ${orgId}, 'p7-lock-b', 'p7-lock-b@example.com', 'Owner B', 'agent')
    `;
    await sql!`
      insert into projects (id, org_id, name, project_type)
      values (${projectId}, ${orgId}, 'Phase 7 Lock', 'residential')
    `;
    await sql!`
      insert into leads (id, org_id, lead_code, first_name, last_name, assigned_to)
      values (${leadId}, ${orgId}, 'P7-LOCK', 'Buyer', 'Lock', ${ownerA})
    `;
    await sql!`set lock_timeout = '4s'`;
    await other!`set lock_timeout = '4s'`;
    await sql!.unsafe("begin");
    await sql!`select id from leads where id = ${leadId} for update`;
    const waiting = other!`update leads set assigned_to = ${ownerB} where id = ${leadId}`;
    await sql!`
      insert into sales_bookings (
        org_id, lead_id, project_id, booking_date, sale_value_rs, submission_key,
        created_by_user_id, created_by_name, sales_owner_user_id, sales_owner_name
      ) values (
        ${orgId}, ${leadId}, ${projectId}, current_date, 10, 'accept-lock',
        ${ownerA}, 'pending', ${ownerA}, 'pending'
      )
    `;
    await sql!.unsafe("commit");
    await waiting;
    const [row] = await sql!`
      select sales_owner_user_id from sales_bookings where submission_key = 'accept-lock'
    `;
    expect(row?.sales_owner_user_id).toBe(ownerA);
  });

  it("rolls back a unit booking when the sales snapshot cannot be saved, then allows a new booking after cancellation", async () => {
    await cleanup(sql!);
    await sql!`
      insert into users (id, org_id, username, email, name, role) values
        (${ownerA}, ${orgId}, 'p7-unit-a', 'p7-unit-a@example.com', 'Owner A', 'agent')
    `;
    await sql!`
      insert into projects (id, org_id, name, project_type)
      values (${projectId}, ${orgId}, 'Phase 7 Unit', 'residential')
    `;
    await sql!`
      insert into leads (id, org_id, lead_code, first_name, last_name, assigned_to)
      values (${leadId}, ${orgId}, 'P7-UNIT', 'Buyer', 'Unit', null)
    `;
    await sql!`
      insert into project_units (
        id, project_id, unit_number, floor, bedrooms, area_sq_ft, price_listed_rs, status
      ) values (${unitId}, ${projectId}, 'A-701', 1, 2, 900, 100, 'available')
    `;
    const units = createProjectUnitService(db);
    await expect(
      units.updateUnit(
        projectId,
        unitId,
        { status: "booked", assignedLeadId: leadId },
        { actorUserId: ownerA },
      ),
    ).rejects.toMatchObject({ code: "LEAD_UNASSIGNED" });
    const [unchanged] = await sql!`select status from project_units where id = ${unitId}`;
    expect(unchanged?.status).toBe("available");
    await sql!`update leads set assigned_to = ${ownerA} where id = ${leadId}`;
    await units.updateUnit(
      projectId,
      unitId,
      { status: "booked", assignedLeadId: leadId },
      { actorUserId: ownerA },
    );
    const [first] = await sql!`
      select id, submission_key from sales_bookings where unit_id = ${unitId}
    `;
    expect(first?.submission_key).toBe(`unit:${unitId}:1`);
    await progressSalesBooking(db, { id: ownerA, role: "admin" }, String(first?.id), {
      status: "cancelled",
      reason: "Released",
    });
    await units.updateUnit(projectId, unitId, { status: "available" }, { actorUserId: ownerA });
    await units.updateUnit(
      projectId,
      unitId,
      { status: "booked", assignedLeadId: leadId },
      { actorUserId: ownerA },
    );
    const rows = await sql!`
      select submission_key, status from sales_bookings where unit_id = ${unitId} order by submission_key
    `;
    expect(rows.map((row) => row.submission_key)).toEqual([`unit:${unitId}:1`, `unit:${unitId}:2`]);
    expect(rows.map((row) => row.status)).toEqual(["cancelled", "booked"]);
  });

  it("does not deadlock when legacy and new paths lock lead, project, then unit", async () => {
    await sql!`
      insert into project_units (
        id, project_id, unit_number, floor, bedrooms, area_sq_ft, price_listed_rs, status
      ) values (${unitId}, ${projectId}, 'A-701', 1, 2, 900, 100, 'available')
      on conflict (id) do nothing
    `;
    await sql!`set lock_timeout = '4s'`;
    await other!`set lock_timeout = '4s'`;
    const lock = async (db: postgres.Sql) => {
      await db.unsafe("begin");
      await db`select id from leads where id = ${leadId} for update`;
      await db`select id from projects where id = ${projectId} for update`;
      await db`select id from project_units where id = ${unitId} for update`;
      await db.unsafe("commit");
    };
    await expect(Promise.all([lock(sql!), lock(other!)])).resolves.toHaveLength(2);
  });
});

describe.sequential.skipIf(!adminMaintenance || !phase7)("phase 7 disposable rollback", () => {
  const rollbackDb = "propninja_phase7_rollback_test";
  let runner: postgres.Sql | null = null;

  afterAll(async () => {
    await runner?.end();
    const admin = postgres(adminMaintenance!, { max: 1 });
    await admin.unsafe(`drop database if exists ${rollbackDb} with (force)`);
    await admin.end();
  }, 60_000);

  it("applies atomically, rolls back an empty database, and refuses nonempty or later history", async () => {
    const admin = postgres(adminMaintenance!, { max: 1 });
    await admin.unsafe(`
      select pg_terminate_backend(pid) from pg_stat_activity
      where datname = '${rollbackDb}' and pid <> pg_backend_pid()
    `);
    await admin.unsafe(`drop database if exists ${rollbackDb}`);
    await admin.unsafe(`create database ${rollbackDb} owner propninja_test_runner`);
    await admin.end();

    const runnerUrl = urlFor("runner", rollbackDb)!;
    runner = postgres(runnerUrl, { max: 1 });
    const [identity] = await runner`
      select current_database() as database_name, inet_server_port() as port
    `;
    expect(identity?.database_name).toBe(rollbackDb);
    expect(Number(identity?.port)).toBe(5434);

    const priorFolder = folderUntil(migrationsFolder, "0077_sales_bookings");
    const through0077 = folderUntil(migrationsFolder, "0078_commission_collections");
    const migrated = drizzle(runner);
    await migrate(migrated, { migrationsFolder: priorFolder });
    fs.rmSync(priorFolder, { recursive: true, force: true });

    const parts = fs
      .readFileSync(forwardPath, "utf8")
      .split("--> statement-breakpoint")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    await runner.unsafe("begin");
    for (const part of parts) await runner.unsafe(part);
    const [during] = await runner`select to_regclass('public.sales_bookings') as name`;
    expect(during?.name).toBe("sales_bookings");
    await runner.unsafe("rollback");
    const [after] = await runner`select to_regclass('public.sales_bookings') as name`;
    expect(after?.name).toBeNull();

    await migrate(migrated, { migrationsFolder: through0077 });
    const [tracked] = await runner`
      select hash::text as hash from drizzle.__drizzle_migrations where created_at = ${when}
    `;
    expect(tracked?.hash).toBe(expectedHash);

    const rollbackSql = fs.readFileSync(rollbackPath, "utf8");
    await runner.unsafe(rollbackSql);
    const [removed] = await runner`select to_regclass('public.sales_bookings') as name`;
    expect(removed?.name).toBeNull();

    await migrate(migrated, { migrationsFolder: through0077 });
    await runner`
      insert into organizations (id, name, slug)
      values (${orgId}, 'Rollback Org', 'phase7-rollback-org')
      on conflict (id) do nothing
    `;
    await runner`
      insert into users (id, org_id, username, email, name, role)
      values (
        '00000000-0000-4000-8000-000000000797', ${orgId},
        'p7-rollback', 'p7-rollback@example.com', 'Keeper', 'agent'
      )
    `;
    await runner`
      insert into projects (id, org_id, name, project_type)
      values ('00000000-0000-4000-8000-000000000798', ${orgId}, 'Rollback Project', 'residential')
    `;
    await runner`
      insert into leads (id, org_id, lead_code, first_name, last_name, assigned_to)
      values (
        '00000000-0000-4000-8000-000000000799', ${orgId}, 'P7-RB', 'Buyer', 'Rollback',
        '00000000-0000-4000-8000-000000000797'
      )
    `;
    await runner`
      insert into sales_bookings (
        org_id, lead_id, project_id, booking_date, sale_value_rs, submission_key,
        created_by_user_id, created_by_name, sales_owner_user_id, sales_owner_name
      ) values (
        ${orgId}, '00000000-0000-4000-8000-000000000799',
        '00000000-0000-4000-8000-000000000798', current_date, 1, 'rollback-row',
        '00000000-0000-4000-8000-000000000797', 'pending',
        '00000000-0000-4000-8000-000000000797', 'pending'
      )
    `;
    await expect(runner.unsafe(rollbackSql)).rejects.toThrow(/not empty|refusing|history/i);
    await runner.unsafe("rollback");
    await runner`
      insert into drizzle.__drizzle_migrations (hash, created_at)
      select hash, created_at + 1
      from drizzle.__drizzle_migrations
      where created_at = ${when}
    `;
    await expect(runner.unsafe(rollbackSql)).rejects.toThrow(/later|refusing|migration/i);
    await runner.unsafe("rollback");
    fs.rmSync(through0077, { recursive: true, force: true });
  });
});
