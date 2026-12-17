import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDb } from "@propninja/db";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { createApprovalService } from "./approvalService.js";
import { recordCollection } from "./commissionCollectionService.js";

const when = 1780632546766;
const database = "propninja_phase9_mig_test";
const orgId = "00000000-0000-4000-8000-000000000901";
const otherOrg = "00000000-0000-4000-8000-000000000904";
const adminId = "00000000-0000-4000-8000-000000000902";
const employeeA = "00000000-0000-4000-8000-000000000903";
const employeeB = "00000000-0000-4000-8000-000000000906";
const employeeC = "00000000-0000-4000-8000-000000000907";
const outsider = "00000000-0000-4000-8000-000000000905";
const closureId = "00000000-0000-4000-8000-000000000910";
const legacyId = "00000000-0000-4000-8000-000000000911";
const projectId = "00000000-0000-4000-8000-000000000920";
const leadId = "00000000-0000-4000-8000-000000000921";

function folderThrough(source: string, lastTag: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p9-mig-"));
  fs.cpSync(source, dir, { recursive: true });
  const journalPath = path.join(dir, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
    entries: Array<{ tag: string }>;
  };
  const last = journal.entries.findIndex((entry) => entry.tag === lastTag);
  if (last < 0) throw new Error(`missing migration ${lastTag}`);
  const dropped = journal.entries.slice(last + 1);
  journal.entries = journal.entries.slice(0, last + 1);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  for (const entry of dropped) fs.rmSync(path.join(dir, `${entry.tag}.sql`), { force: true });
  return dir;
}

function repoRoot() {
  const fromApi = path.resolve(process.cwd(), "../..");
  if (fs.existsSync(path.join(fromApi, "packages/db/migrations"))) return fromApi;
  return process.cwd();
}

const root = repoRoot();
const forwardPath = path.join(root, "docs/crm-development/phase-9/0078_commission_collections.sql");
const rollbackPath = path.join(
  root,
  "docs/crm-development/phase-9/0078_commission_collections_rollback.sql",
);
const forwardSql = fs.readFileSync(forwardPath, "utf8");
const rollbackSql = fs.readFileSync(rollbackPath, "utf8");
const forwardHash = createHash("sha256").update(fs.readFileSync(forwardPath)).digest("hex");

function secret(name: string) {
  const file = path.join("D:/Development/PostgreSQL/CRM-Test/secrets", name);
  if (!fs.existsSync(file)) return null;
  const value = fs.readFileSync(file, "utf8").trim();
  return value.length > 0 ? value : null;
}

function urlFor(role: "runner" | "admin", databaseName: string) {
  const password = secret(role === "runner" ? "runner.pwd" : "admin.pwd");
  if (!password) return null;
  const user = role === "runner" ? "propninja_test_runner" : "propninja_test_admin";
  return `postgresql://${user}:${encodeURIComponent(password)}@127.0.0.1:5434/${databaseName}`;
}

const runnerUrl = urlFor("runner", database);
const adminUrl = urlFor("admin", "postgres");
const phase9Url = urlFor("runner", "propninja_phase9_test");

async function recreate() {
  const admin = postgres(adminUrl!, { max: 1 });
  await admin`
    select pg_terminate_backend(pid)
    from pg_stat_activity
    where datname = ${database} and pid <> pg_backend_pid()
  `;
  await admin.unsafe(`drop database if exists ${database}`);
  await admin.unsafe(`create database ${database} owner propninja_test_runner`);
  await admin.end();
}

describe.sequential.skipIf(!runnerUrl || !adminUrl)("phase 9 financial integrity", () => {
  let sql: postgres.Sql;

  beforeAll(async () => {
    await recreate();
    const migrating = postgres(runnerUrl!, { max: 1 });
    await migrate(drizzle(migrating), {
      migrationsFolder: folderThrough(
        path.join(root, "packages/db/migrations"),
        "0078_commission_collections",
      ),
    });
    await migrating.end();
    sql = postgres(runnerUrl!, { max: 1 });
  }, 180000);

  afterAll(async () => {
    if (sql) await sql.end();
    const admin = postgres(adminUrl!, { max: 1 });
    await admin`
      select pg_terminate_backend(pid)
      from pg_stat_activity
      where datname = ${database} and pid <> pg_backend_pid()
    `;
    await admin.unsafe(`drop database if exists ${database}`);
    await admin.end();
    if (!phase9Url) return;
    const phase9 = postgres(phase9Url, { max: 1 });
    const [identity] = await phase9<{ collections: string | null; tracked: number }[]>`
      select to_regclass('public.commission_collections')::text as collections,
        (select count(*) from drizzle.__drizzle_migrations where created_at = ${when})::int as tracked
    `;
    await phase9.end();
    expect(identity?.collections).toBe("commission_collections");
    expect(identity?.tracked).toBeGreaterThan(0);
  }, 60000);

  it("applies the candidate atomically and rolls an empty database back", async () => {
    expect(rollbackSql).toContain(forwardHash);
    const [identity] = await sql<{ db: string; role: string; super: boolean; port: number }[]>`
      select current_database() as db, current_user as role, rolsuper as super,
        inet_server_port() as port
      from pg_roles where rolname = current_user
    `;
    expect(identity?.db).toBe(database);
    expect(identity?.role).toBe("propninja_test_runner");
    expect(identity?.super).toBe(false);
    expect(Number(identity?.port)).toBe(5434);

    const [applied] = await sql<{ rel: string | null; hash: string | null }[]>`
      select to_regclass('public.commission_collections')::text as rel,
        (select hash from drizzle.__drizzle_migrations where created_at = ${when}) as hash
    `;
    expect(applied?.rel).toBe("commission_collections");
    expect(applied?.hash).toBe(forwardHash);

    await sql.unsafe(rollbackSql);
    const [empty] = await sql<{ rel: string | null; tracked: number }[]>`
      select to_regclass('public.commission_collections')::text as rel,
        (select count(*) from drizzle.__drizzle_migrations where created_at = ${when})::int as tracked
    `;
    expect(empty?.rel).toBeNull();
    expect(empty?.tracked).toBe(0);
    const [preserved] = await sql<{ rel: string | null }[]>`
      select to_regclass('public.transaction_closures')::text as rel
    `;
    expect(preserved?.rel).not.toBeNull();
    await sql.unsafe(forwardSql);
    const gateOrg = "00000000-0000-4000-8000-000000000931";
    const gateUser = "00000000-0000-4000-8000-000000000932";
    await sql`
      insert into organizations (id, name, slug)
      values (${gateOrg}, 'Phase 9 gate', 'phase9-gate')
    `;
    await sql`
      insert into users (id, org_id, username, email, name, role)
      values (${gateUser}, ${gateOrg}, 'p9-gate', 'p9-gate@example.com', 'Gate', 'agent')
    `;
    await sql`
      insert into incentive_approvals (
        org_id, user_id, month_key, quarter_key, employee_name, status
      ) values (
        ${gateOrg}, ${gateUser}, '2026-03', '2026-JFM', 'Gate', 'pending_admin_approval'
      )
    `;
    await sql`
      insert into drizzle.__drizzle_migrations (hash, created_at)
      values (${forwardHash}, ${when})
    `;
    await expect(sql.unsafe(rollbackSql)).rejects.toThrow(/history/);
    await sql.unsafe("rollback");
    await sql`delete from incentive_approvals where user_id = ${gateUser}`;
    await sql`delete from users where id = ${gateUser}`;
    await sql`delete from organizations where id = ${gateOrg}`;
    await sql`delete from drizzle.__drizzle_migrations where created_at = ${when}`;
  }, 180000);

  it("keeps collections exact under replay, conflict, legacy payment, and concurrency", async () => {
    await sql`
      insert into organizations (id, name, slug) values
        (${orgId}, 'Phase 9 mig', 'phase9-mig'),
        (${otherOrg}, 'Phase 9 other', 'phase9-mig-other')
    `;
    await sql`
      insert into users (id, org_id, username, email, name, role) values
        (${adminId}, ${orgId}, 'p9-admin', 'p9-admin@example.com', 'P9 Admin', 'admin'),
        (${employeeA}, ${orgId}, 'p9-a', 'p9-a@example.com', 'Employee A', 'agent'),
        (${employeeB}, ${orgId}, 'p9-b', 'p9-b@example.com', 'Employee B', 'manager'),
        (${employeeC}, ${orgId}, 'p9-c', 'p9-c@example.com', 'Employee C', 'agent'),
        (${outsider}, ${otherOrg}, 'p9-out', 'p9-out@example.com', 'Outsider', 'admin')
    `;
    await sql`
      insert into transaction_closures (id, org_id, tcf_code, status, invoice_status, net_revenue)
      values
        (${closureId}, ${orgId}, 'P9-100', 'approved', 'raised', 100),
        (${legacyId}, ${orgId}, 'P9-LEGACY', 'approved', 'collected', 1000)
    `;
    await sql`
      insert into transaction_closure_shares (tcf_id, user_id, employee_name, share_percent)
      values (${closureId}, ${employeeA}, 'Employee A', 100)
    `;
    const db = createDb(runnerUrl!);
    const actor = {
      id: adminId,
      role: "admin" as const,
      email: "p9-admin@example.com",
      name: "P9 Admin",
      orgId,
      isFirstLogin: false,
    };
    await expect(
      recordCollection(
        db,
        { ...actor, role: "manager" },
        {
          tcfId: closureId,
          amountRs: 600000,
          collectedOn: "2026-05-01",
          idempotencyKey: "manager-hidden",
        },
      ),
    ).rejects.toMatchObject({ status: 403, message: "You cannot record a collection" });
    await expect(
      recordCollection(db, actor, {
        tcfId: legacyId,
        amountRs: 1000,
        collectedOn: "2026-05-01",
        idempotencyKey: "legacy-1",
      }),
    ).rejects.toThrow(/closed/);
    const first = await recordCollection(db, actor, {
      tcfId: closureId,
      amountRs: 40,
      collectedOn: "2026-05-02",
      idempotencyKey: "inst-40",
    });
    const replay = await recordCollection(db, actor, {
      tcfId: closureId,
      amountRs: 40,
      collectedOn: "2026-05-02",
      idempotencyKey: "inst-40",
    });
    expect(replay.replay).toBe(true);
    expect(replay.id).toBe(first.id);
    await expect(
      recordCollection(db, actor, {
        tcfId: closureId,
        amountRs: 41,
        collectedOn: "2026-05-02",
        idempotencyKey: "inst-40",
      }),
    ).rejects.toMatchObject({ status: 409 });
    await db.$client.end();

    const left = postgres(runnerUrl!, { max: 1 });
    const right = postgres(runnerUrl!, { max: 1 });
    const raced = await Promise.allSettled([
      left`
        insert into commission_collections (
          org_id, tcf_id, amount_rs, collected_on, idempotency_key, created_by
        ) values (
          ${orgId}, ${closureId}, 60, '2026-05-03', 'race-left', ${adminId}
        )
      `,
      right`
        insert into commission_collections (
          org_id, tcf_id, amount_rs, collected_on, idempotency_key, created_by
        ) values (
          ${orgId}, ${closureId}, 60, '2026-05-03', 'race-right', ${adminId}
        )
      `,
    ]);
    await left.end();
    await right.end();
    expect(raced.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    const [collected] = await sql<{ total: string }[]>`
      select coalesce(sum(amount_rs), 0)::text as total
      from commission_collections where tcf_id = ${closureId}
    `;
    expect(Number(collected?.total)).toBeLessThanOrEqual(100);

    await expect(sql`
      insert into commission_collections (
        org_id, tcf_id, amount_rs, collected_on, idempotency_key, created_by
      ) values (${otherOrg}, ${closureId}, 1, '2026-05-04', 'cross-org', ${outsider})
    `).rejects.toThrow(/organization/);
    await expect(sql`
      insert into commission_collections (
        org_id, tcf_id, amount_rs, collected_on, idempotency_key, created_by
      ) values (${orgId}, ${closureId}, 'NaN', '2026-05-04', 'nan-amount', ${adminId})
    `).rejects.toThrow(/NaN|unsupported|check/i);
    await expect(sql`
      update transaction_closures set net_revenue = 50 where id = ${closureId}
    `).rejects.toThrow(/historical/);
    await expect(sql`
      update transaction_closure_shares set share_percent = 50 where tcf_id = ${closureId}
    `).rejects.toThrow(/historical/);
    await sql`update transaction_closures set product_name = 'Kept' where id = ${closureId}`;
    await expect(sql`delete from transaction_closures where id = ${closureId}`).rejects.toThrow(
      /historical/,
    );
    const movableId = "00000000-0000-4000-8000-000000000913";
    await sql`
      insert into transaction_closures (id, org_id, tcf_code, status, invoice_status, net_revenue)
      values (${movableId}, ${orgId}, 'P9-MOVE', 'approved', 'raised', 100)
    `;
    await sql`
      insert into transaction_closure_shares (tcf_id, user_id, employee_name, share_percent)
      values (${movableId}, ${employeeA}, 'Employee A', 100)
    `;
    await expect(sql`
      update transaction_closure_shares set tcf_id = ${legacyId} where tcf_id = ${movableId}
    `).rejects.toThrow(/historical/);
    await expect(sql`
      update transaction_closure_shares set tcf_id = ${movableId} where tcf_id = ${closureId}
    `).rejects.toThrow(/historical/);
    await expect(sql`
      update transaction_closures set deal_closure_date = '2026-01-15' where id = ${legacyId}
    `).rejects.toThrow(/historical/);
    await expect(sql`
      update transaction_closures set booking_id = ${leadId} where id = ${legacyId}
    `).rejects.toThrow(/historical|foreign|violates/i);
  }, 60000);

  it("requires a real source and an approved transition for adjustments", async () => {
    await expect(sql`
      insert into financial_adjustments (
        org_id, source_table, source_id, amount_rs, reason, actor_id, idempotency_key
      ) values (
        ${orgId}, 'transaction_closures', '00000000-0000-4000-8000-000000000999',
        10, 'Missing source', ${adminId}, 'adj-missing'
      )
    `).rejects.toThrow(/not found/);
    await expect(sql`
      insert into financial_adjustments (
        org_id, source_table, source_id, amount_rs, reason, actor_id, status, idempotency_key
      ) values (
        ${orgId}, 'transaction_closures', ${legacyId}, -5, 'Approved immediately',
        ${adminId}, 'approved', 'adj-direct'
      )
    `).rejects.toThrow(/pending/);
    await expect(sql`
      insert into financial_adjustments (
        org_id, source_table, source_id, amount_rs, reason, actor_id, idempotency_key
      ) values (
        ${orgId}, 'transaction_closures', ${legacyId}, 5, '   ', ${adminId}, 'adj-blank'
      )
    `).rejects.toThrow(/reason|check/i);
    const [adjustment] = await sql<{ id: string }[]>`
      insert into financial_adjustments (
        org_id, source_table, source_id, amount_rs, reason, actor_id, idempotency_key
      ) values (
        ${orgId}, 'transaction_closures', ${legacyId}, -5, 'Reconcile legacy collection',
        ${adminId}, 'adj-legacy'
      ) returning id
    `;
    await expect(sql`
      update financial_adjustments set amount_rs = -6 where id = ${adjustment?.id}
    `).rejects.toThrow(/rewritten/);
    await expect(sql`
      update financial_adjustments
      set status = 'approved', decided_by = ${outsider}
      where id = ${adjustment?.id}
    `).rejects.toThrow(/actor|organization/);
    await sql`
      update financial_adjustments
      set status = 'approved', decided_by = ${adminId}
      where id = ${adjustment?.id}
    `;
    await expect(sql`
      update financial_adjustments set status = 'pending_approval' where id = ${adjustment?.id}
    `).rejects.toThrow(/reopened/);
    await expect(
      sql`delete from financial_adjustments where id = ${adjustment?.id}`,
    ).rejects.toThrow(/deleted/);
    await expect(sql`
      update transaction_closures
      set collection_reconciled_at = clock_timestamp()
      where id = ${legacyId}
    `).rejects.toThrow(/closed/);
    await expect(sql`
      insert into commission_collections (
        org_id, tcf_id, amount_rs, collected_on, idempotency_key, created_by
      ) values (${orgId}, ${legacyId}, 1000, '2026-05-01', 'legacy-reconciled', ${adminId})
    `).rejects.toThrow(/closed/);
  });

  it("keeps salary and membership history half-open, exclusive, and immutable", async () => {
    await sql`
      insert into employee_finance_periods (
        org_id, user_id, effective_from, effective_to, monthly_gross, designation, created_by
      ) values (
        ${orgId}, ${employeeA}, '2026-01-01', '2026-04-01', 100000, 'Sales Manager', ${adminId}
      )
    `;
    await expect(sql`
      insert into employee_finance_periods (
        org_id, user_id, effective_from, monthly_gross, designation, created_by
      ) values (${orgId}, ${employeeA}, '2026-03-01', 130000, 'Sales Manager', ${adminId})
    `).rejects.toThrow(/overlap/);
    await expect(sql`
      update employee_finance_periods
      set monthly_gross = 1
      where user_id = ${employeeA}
    `).rejects.toThrow(/rewritten/);
    await sql`
      update employee_finance_periods
      set effective_to = '2026-04-01'
      where user_id = ${employeeA} and effective_to = '2026-04-01'
    `;
    const left = postgres(runnerUrl!, { max: 1 });
    const right = postgres(runnerUrl!, { max: 1 });
    const raced = await Promise.allSettled([
      left`
        insert into employee_finance_periods (
          org_id, user_id, effective_from, monthly_gross, created_by
        ) values (${orgId}, ${employeeB}, '2026-01-01', 80000, ${adminId})
      `,
      right`
        insert into employee_finance_periods (
          org_id, user_id, effective_from, monthly_gross, created_by
        ) values (${orgId}, ${employeeB}, '2026-02-01', 90000, ${adminId})
      `,
    ]);
    await left.end();
    await right.end();
    expect(raced.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    const [periods] = await sql<{ total: number }[]>`
      select count(*)::int as total from employee_finance_periods where user_id = ${employeeB}
    `;
    expect(periods?.total).toBe(1);

    await sql`
      insert into employee_finance_periods (
        org_id, user_id, effective_from, monthly_gross, designation, created_by
      ) values (${orgId}, ${employeeC}, '2026-01-01', 50000, 'Consultant', ${adminId})
    `;
    await sql`delete from users where id = ${employeeC}`;
    const [survived] = await sql<{ total: number }[]>`
      select count(*)::int as total from employee_finance_periods where user_id = ${employeeC}
    `;
    expect(survived?.total).toBe(1);
    await expect(sql`
      delete from employee_finance_periods where user_id = ${employeeC}
    `).rejects.toThrow(/deleted/);

    await expect(sql`
      insert into team_membership_periods (
        org_id, user_id, leader_user_id, effective_from, created_by
      ) values (${orgId}, ${adminId}, ${adminId}, '2026-01-01', ${adminId})
    `).rejects.toThrow(/self membership/);
    await sql`
      insert into team_membership_periods (
        org_id, user_id, leader_user_id, effective_from, effective_to, created_by
      ) values (${orgId}, ${employeeA}, ${adminId}, '2026-01-01', '2026-04-01', ${adminId})
    `;
    await expect(sql`
      insert into team_membership_periods (
        org_id, user_id, leader_user_id, effective_from, created_by
      ) values (${orgId}, ${employeeA}, ${employeeB}, '2026-03-01', ${adminId})
    `).rejects.toThrow(/overlap/);
    await expect(sql`
      update team_membership_periods set leader_user_id = ${employeeB} where user_id = ${employeeA}
    `).rejects.toThrow(/rewritten/);
    await expect(
      sql`delete from team_membership_periods where user_id = ${employeeA}`,
    ).rejects.toThrow(/deleted/);
  });

  it("prevents duplicate release, disbursement, and Gold Sheet credit", async () => {
    await sql`
      insert into incentive_approvals (
        org_id, user_id, month_key, quarter_key, employee_name,
        total_payable, cash_amount, esop_amount, status
      ) values (
        ${orgId}, ${employeeA}, '2026-01', '2026-JFM', 'Employee A', 100, 80, 20, 'approved'
      )
    `;
    await expect(sql`
      insert into incentive_approvals (
        org_id, user_id, month_key, quarter_key, employee_name, status
      ) values (
        ${orgId}, ${employeeA}, '2026-01', '2026-JFM', 'Employee A', 'pending_admin_approval'
      )
    `).rejects.toThrow(/duplicate|unique/i);
    await expect(sql`
      update incentive_approvals set total_payable = 1
      where user_id = ${employeeA} and month_key = '2026-01'
    `).rejects.toThrow(/rewritten/);
    await sql`
      insert into incentive_disbursements (
        org_id, user_id, quarter_key, earned_amount, cash_amount, esop_amount, disbursed_by
      ) values (${orgId}, ${employeeA}, '2026-JFM', 100, 80, 20, ${adminId})
    `;
    await expect(sql`
      insert into incentive_disbursements (
        org_id, user_id, quarter_key, earned_amount, cash_amount, esop_amount, disbursed_by
      ) values (${orgId}, ${employeeA}, '2026-JFM', 100, 80, 20, ${adminId})
    `).rejects.toThrow(/exceeds|duplicate|unique/i);
    await expect(sql`
      update incentive_disbursements set earned_amount = 90
      where user_id = ${employeeA} and quarter_key = '2026-JFM'
    `).rejects.toThrow(/rewritten/);
    const left = postgres(runnerUrl!, { max: 1 });
    const right = postgres(runnerUrl!, { max: 1 });
    await sql`
      insert into incentive_approvals (
        org_id, user_id, month_key, quarter_key, employee_name,
        total_payable, cash_amount, esop_amount, status
      ) values (
        ${orgId}, ${employeeB}, '2026-02', '2026-JFM', 'Employee B', 50, 40, 10, 'approved'
      )
    `;
    const raced = await Promise.allSettled([
      left`
        insert into incentive_disbursements (
          org_id, user_id, quarter_key, earned_amount, cash_amount, esop_amount, disbursed_by
        ) values (${orgId}, ${employeeB}, '2026-JFM', 50, 40, 10, ${adminId})
      `,
      right`
        insert into incentive_disbursements (
          org_id, user_id, quarter_key, earned_amount, cash_amount, esop_amount, disbursed_by
        ) values (${orgId}, ${employeeB}, '2026-JFM', 50, 40, 10, ${adminId})
      `,
    ]);
    await left.end();
    await right.end();
    expect(raced.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    await expect(sql`
      insert into incentive_approvals (
        org_id, user_id, month_key, quarter_key, employee_name,
        total_payable, cash_amount, esop_amount, status
      ) values (
        ${orgId}, ${employeeA}, '2026-01', '2026-AMJ', 'Employee A', 100, 80, 20, 'approved'
      )
    `).rejects.toThrow(/duplicate|unique/i);
    await expect(sql`
      insert into incentive_disbursements (
        org_id, user_id, quarter_key, earned_amount, cash_amount, esop_amount, disbursed_by
      ) values (${orgId}, ${employeeA}, '2026-AMJ', 100, 80, 20, ${adminId})
    `).rejects.toThrow(/exceeds/);
    await expect(sql`
      delete from incentive_approvals where user_id = ${employeeA} and month_key = '2026-01'
    `).rejects.toThrow(/deleted/);
    await expect(sql`
      delete from incentive_disbursements where user_id = ${employeeA} and quarter_key = '2026-JFM'
    `).rejects.toThrow(/deleted/);
    await expect(sql`
      insert into incentive_approvals (
        org_id, user_id, month_key, quarter_key, employee_name, status
      ) values (
        ${otherOrg}, ${employeeA}, '2026-05', '2026-AMJ', 'Employee A', 'pending_admin_approval'
      )
    `).rejects.toThrow(/organization/);

    await sql`
      insert into incentive_profiles (user_id, org_id, monthly_basic)
      values (${employeeA}, ${orgId}, 100000)
    `;
    await sql`
      insert into appraisal_approvals (
        org_id, user_id, quarter_key, employee_name, designation, current_salary,
        hike_percent, new_salary, increment_amount, eligible
      ) values (
        ${orgId}, ${employeeA}, '2026-JFM', 'Employee A', 'Sales Manager',
        100000, 0.1, 110000, 10000, true
      )
    `;
    await expect(sql`
      insert into appraisal_approvals (
        org_id, user_id, quarter_key, employee_name
      ) values (${orgId}, ${employeeA}, '2026-JFM', 'Employee A')
    `).rejects.toThrow(/duplicate|unique/i);
    await sql`
      update appraisal_approvals set status = 'approved', approved_by = ${adminId}
      where user_id = ${employeeA} and quarter_key = '2026-JFM'
    `;
    await sql`
      update appraisal_approvals set status = 'salary_applied'
      where user_id = ${employeeA} and quarter_key = '2026-JFM'
    `;
    const [salary] = await sql<{ basic: string }[]>`
      select monthly_basic::text as basic from incentive_profiles where user_id = ${employeeA}
    `;
    expect(salary?.basic).toBe("100000.00");

    await sql`
      insert into projects (id, org_id, name, project_type)
      values (${projectId}, ${orgId}, 'Phase 9 project', 'residential')
    `;
    await sql`
      insert into leads (id, org_id, lead_code, first_name, last_name, assigned_to)
      values (${leadId}, ${orgId}, 'P9-LEAD', 'Buyer', 'One', ${employeeA})
    `;
    const [booking] = await sql<{ id: string }[]>`
      insert into sales_bookings (
        org_id, lead_id, project_id, booking_date, sale_value_rs, submission_key,
        created_by_user_id, created_by_name, sales_owner_user_id, sales_owner_name
      ) values (
        ${orgId}, ${leadId}, ${projectId}, '2026-02-01', 100, 'p9-booking',
        ${adminId}, 'P9 Admin', ${employeeA}, 'Employee A'
      ) returning id
    `;
    await expect(sql`
      insert into appraisal_sale_credits (
        org_id, booking_id, user_id, quarter_key, created_by
      ) values (${orgId}, ${booking?.id}, ${employeeA}, '2026-JFM', ${adminId})
    `).rejects.toThrow(/not established/);
    const creditClosure = "00000000-0000-4000-8000-000000000914";
    await sql`
      insert into transaction_closures (
        id, org_id, tcf_code, status, invoice_status, net_revenue, booking_id
      ) values (
        ${creditClosure}, ${orgId}, 'P9-CREDIT', 'approved', 'raised', 100, ${booking?.id}
      )
    `;
    await expect(sql`
      insert into appraisal_sale_credits (
        org_id, booking_id, user_id, quarter_key, created_by
      ) values (${orgId}, ${booking?.id}, ${employeeA}, '2026-JFM', ${adminId})
    `).rejects.toThrow(/full collection/);
    await sql`
      update transaction_closures set invoice_status = 'collected' where id = ${creditClosure}
    `;
    await sql`
      insert into appraisal_sale_credits (
        org_id, booking_id, user_id, quarter_key, created_by
      ) values (${orgId}, ${booking?.id}, ${employeeA}, '2026-JFM', ${adminId})
    `;
    await expect(sql`
      insert into commission_collections (
        org_id, tcf_id, amount_rs, collected_on, idempotency_key, created_by
      ) values (${orgId}, ${creditClosure}, 100, '2026-05-01', 'credit-legacy', ${adminId})
    `).rejects.toThrow(/closed/);
    await expect(sql`
      insert into appraisal_sale_credits (
        org_id, booking_id, user_id, quarter_key, created_by
      ) values (${orgId}, ${booking?.id}, ${employeeB}, '2026-JFM', ${adminId})
    `).rejects.toThrow(/owner|duplicate|unique/i);
  });

  it("locks the closure before the financial actor", async () => {
    const lockId = "00000000-0000-4000-8000-000000000912";
    await sql`
      insert into transaction_closures (id, org_id, tcf_code, status, invoice_status, net_revenue)
      values (${lockId}, ${orgId}, 'P9-LOCK', 'approved', 'raised', 100)
    `;
    const holder = postgres(runnerUrl!, { max: 1 });
    const writer = postgres(runnerUrl!, { max: 1 });
    await holder`begin`;
    await holder`select id from transaction_closures where id = ${lockId} for update`;
    const pending = writer`
      insert into commission_collections (
        org_id, tcf_id, amount_rs, collected_on, idempotency_key, created_by
      ) values (${orgId}, ${lockId}, 10, '2026-05-06', 'lock-order', ${adminId})
    `;
    await new Promise((resolve) => setTimeout(resolve, 250));
    await holder.unsafe("set lock_timeout = '2s'");
    await holder`select id from users where id = ${adminId} for update`;
    await holder`rollback`;
    await pending;
    await holder.end();
    await writer.end();
    const [row] = await sql<{ total: string }[]>`
      select coalesce(sum(amount_rs), 0)::text as total
      from commission_collections where tcf_id = ${lockId}
    `;
    expect(row?.total).toBe("10.00");
  });

  it("refuses rollback after history exists and after a later migration", async () => {
    await sql`
      insert into drizzle.__drizzle_migrations (hash, created_at)
      values (${forwardHash}, ${when})
    `;
    await expect(sql.unsafe(rollbackSql)).rejects.toThrow(/history/);
    await sql.unsafe("rollback");
    const [still] = await sql<{ rel: string | null; rows: number }[]>`
      select to_regclass('public.commission_collections')::text as rel,
        (select count(*) from commission_collections)::int as rows
    `;
    expect(still?.rel).not.toBeNull();
    expect(still?.rows).toBeGreaterThan(0);
    await sql`
      insert into drizzle.__drizzle_migrations (hash, created_at)
      select hash, created_at + 1
      from drizzle.__drizzle_migrations
      where created_at = ${when}
    `;
    await expect(sql.unsafe(rollbackSql)).rejects.toThrow(/later/);
    await sql.unsafe("rollback");
    const [closures] = await sql<{ total: number }[]>`
      select count(*)::int as total from transaction_closures
    `;
    expect(closures?.total).toBeGreaterThan(0);
  });

  it("leaves a missing salary off the incentive sheet", async () => {
    const pendingUser = "00000000-0000-4000-8000-0000000009c2";
    const coveredUser = "00000000-0000-4000-8000-0000000009c3";
    const sheetAdmin = "00000000-0000-4000-8000-0000000009c1";
    await sql`
      insert into organizations (id, name, slug)
      values (${SINGLE_TENANT_ORG_ID}, 'PropNinja', 'propninja')
      on conflict (id) do nothing
    `;
    await sql`
      insert into users (id, org_id, username, email, name, role) values
        (${sheetAdmin}, ${SINGLE_TENANT_ORG_ID}, 'p9-sheet-admin', 'p9-sheet-admin@example.com', 'Sheet Admin', 'admin'),
        (${pendingUser}, ${SINGLE_TENANT_ORG_ID}, 'p9-sheet-pending', 'p9-sheet-pending@example.com', 'Pending Salary', 'agent'),
        (${coveredUser}, ${SINGLE_TENANT_ORG_ID}, 'p9-sheet-covered', 'p9-sheet-covered@example.com', 'Covered Salary', 'agent')
    `;
    await sql`
      insert into employee_finance_periods (
        org_id, user_id, effective_from, monthly_gross, designation, created_by
      ) values (
        ${SINGLE_TENANT_ORG_ID}, ${coveredUser}, '2026-12-01', 45000, 'Real Estate Consultant', ${sheetAdmin}
      )
    `;
    const db = createDb(runnerUrl!);
    const result = await createApprovalService(db).calculateIncentives(
      {
        id: sheetAdmin,
        role: "admin",
        email: "p9-sheet-admin@example.com",
        name: "Sheet Admin",
        orgId: SINGLE_TENANT_ORG_ID,
        isFirstLogin: false,
      },
      "2026-11",
    );
    const rows = await sql<{ user_id: string; total_payable: string }[]>`
      select user_id, total_payable::text
      from incentive_approvals
      where month_key = '2026-11'
        and user_id in (${pendingUser}, ${coveredUser}, ${sheetAdmin})
    `;
    expect(result.eligibleEmployees).toBe(0);
    expect(rows.map((row) => row.user_id)).toEqual([coveredUser]);
    expect(rows[0]?.total_payable).toBe("0.00");
  });
});
