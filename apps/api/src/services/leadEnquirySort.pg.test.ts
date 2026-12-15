import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LATEST_CRM_RECEIVED_AT_SQL, LATEST_ENQUIRY_AT_SQL } from "../lib/leadEnquiryTime.js";
import { maskLeadList } from "../lib/leadMasking.js";

function secret(name: string) {
  const file = path.join("D:/Development/PostgreSQL/CRM-Test/secrets", name);
  if (!fs.existsSync(file)) return null;
  const value = fs.readFileSync(file, "utf8").trim();
  return value.length > 0 ? value : null;
}

const password = secret("runner.pwd");
const database = "propninja_phase9_test";
const url = password
  ? `postgresql://propninja_test_runner:${encodeURIComponent(password)}@127.0.0.1:5434/${database}`
  : null;
const sql = url ? postgres(url, { max: 1 }) : null;

const orgId = "00000000-0000-4000-8000-00000000e501";
const adminId = "00000000-0000-4000-8000-00000000e511";
const managerId = "00000000-0000-4000-8000-00000000e512";
const agentId = "00000000-0000-4000-8000-00000000e513";
const teammateId = "00000000-0000-4000-8000-00000000e514";

const reId = "00000000-0000-4000-8000-00000000e521";
const newId = "00000000-0000-4000-8000-00000000e522";
const midId = "00000000-0000-4000-8000-00000000e523";
const manualId = "00000000-0000-4000-8000-00000000e524";
const oldId = "00000000-0000-4000-8000-00000000e525";

const enquiry = sql?.unsafe(LATEST_ENQUIRY_AT_SQL);
const received = sql?.unsafe(LATEST_CRM_RECEIVED_AT_SQL);

async function ordered(limit: number, offset: number, where = sql``) {
  return sql!<{ id: string; lead_code: string; enquiry_at: Date; received_at: Date }[]>`
    select id::text as id,
      lead_code,
      ${enquiry!} as enquiry_at,
      ${received!} as received_at
    from leads
    where org_id = ${orgId}
      and lead_code like 'ENQ-SORT-%'
      and deleted_at is null
      ${where}
    order by ${enquiry!} desc, id asc
    limit ${limit} offset ${offset}
  `;
}

describe.skipIf(!sql)("enquiry time sort on the disposable database", () => {
  beforeAll(async () => {
    const [identity] = await sql!<{ db: string }[]>`
      select current_database() as db
    `;
    if (identity?.db !== database) throw new Error("refusing non-disposable database");

    await sql!`delete from facebook_leads where org_id = ${orgId}`;
    await sql!`delete from leads where org_id = ${orgId}`;
    await sql!`delete from users where org_id = ${orgId}`;
    await sql!`delete from organizations where id = ${orgId}`;

    await sql!`
      insert into organizations (id, name, slug)
      values (${orgId}, 'Enquiry sort fixture', 'enq-sort-fixture')
    `;
    await sql!`
      insert into users (id, org_id, username, email, name, role) values
        (${adminId}, ${orgId}, 'enq-sort-admin', 'enq-sort-admin@example.com', 'Enquiry Admin', 'admin'),
        (${managerId}, ${orgId}, 'enq-sort-manager', 'enq-sort-manager@example.com', 'Enquiry Manager', 'manager'),
        (${agentId}, ${orgId}, 'enq-sort-agent', 'enq-sort-agent@example.com', 'Enquiry Agent', 'agent'),
        (${teammateId}, ${orgId}, 'enq-sort-team', 'enq-sort-team@example.com', 'Enquiry Teammate', 'agent')
    `;

    await sql!`
      insert into leads (
        id, org_id, lead_code, first_name, last_name, phone, lead_status, lead_source,
        assigned_to, created_at, updated_at
      ) values
        (
          ${reId}, ${orgId}, 'ENQ-SORT-RE', 'Reenquiry', 'Fixture', '+919000000521',
          'contacted', 'Meta Ads', ${agentId},
          '2026-12-01T04:00:00Z', '2026-12-01T04:00:00Z'
        ),
        (
          ${newId}, ${orgId}, 'ENQ-SORT-NEW', 'Newest', 'Fixture', '+919000000522',
          'new', 'Meta Ads', ${agentId},
          '2026-12-15T01:00:00Z', '2026-12-15T01:00:00Z'
        ),
        (
          ${midId}, ${orgId}, 'ENQ-SORT-MID', 'Middle', 'Fixture', '+919000000523',
          'new', 'Meta Ads', ${teammateId},
          '2026-12-13T01:00:00Z', '2026-12-13T01:00:00Z'
        ),
        (
          ${manualId}, ${orgId}, 'ENQ-SORT-MANUAL', 'Manual', 'Fixture', '+919000000524',
          'new', 'Walk-in', ${agentId},
          '2026-12-14T04:00:00Z', '2026-12-14T04:00:00Z'
        ),
        (
          ${oldId}, ${orgId}, 'ENQ-SORT-OLD', 'Delayed', 'Fixture', '+919000000525',
          'new', 'Meta Ads', null,
          '2026-12-15T05:00:00Z', '2026-12-15T05:00:00Z'
        )
    `;

    await sql!`
      insert into facebook_leads (
        org_id, lead_id, leadgen_id, created_time, ingested_at, campaign_name
      ) values
        (
          ${orgId}, ${reId}, 'enq-sort-lg-re-old',
          '2026-12-02T04:00:00Z', '2026-12-02T04:05:00Z', 'Old campaign'
        ),
        (
          ${orgId}, ${reId}, 'enq-sort-lg-re-new',
          '2026-12-15T03:00:00Z', '2026-12-15T04:30:00Z', 'Latest campaign'
        ),
        (
          ${orgId}, ${newId}, 'enq-sort-lg-new',
          '2026-12-15T02:00:00Z', '2026-12-15T02:10:00Z', 'New campaign'
        ),
        (
          ${orgId}, ${midId}, 'enq-sort-lg-mid',
          '2026-12-14T08:00:00Z', '2026-12-14T08:20:00Z', 'Mid campaign'
        ),
        (
          ${orgId}, ${oldId}, 'enq-sort-lg-old',
          '2026-12-10T04:00:00Z', '2026-12-15T05:00:00Z', 'Delayed campaign'
        )
    `;
  });

  afterAll(async () => {
    if (!sql) return;
    await sql`delete from facebook_leads where org_id = ${orgId}`;
    await sql`delete from leads where org_id = ${orgId}`;
    await sql`delete from users where org_id = ${orgId}`;
    await sql`delete from organizations where id = ${orgId}`;
    await sql.end();
  });

  it("uses the disposable phase 9 database", async () => {
    const [identity] = await sql!<{ db: string }[]>`select current_database() as db`;
    expect(identity?.db).toBe(database);
    expect(database.endsWith("_test")).toBe(true);
  });

  it("orders every enquiry by submission time before pagination", async () => {
    const page1 = await ordered(2, 0);
    const page2 = await ordered(2, 2);
    const page3 = await ordered(2, 4);
    expect(page1.map((row) => row.lead_code)).toEqual(["ENQ-SORT-RE", "ENQ-SORT-NEW"]);
    expect(page2.map((row) => row.lead_code)).toEqual(["ENQ-SORT-MID", "ENQ-SORT-MANUAL"]);
    expect(page3.map((row) => row.lead_code)).toEqual(["ENQ-SORT-OLD"]);
  });

  it("keeps a delayed Meta sync behind newer enquiries and shows the ingest delay", async () => {
    const [old] = await ordered(1, 4);
    expect(old?.lead_code).toBe("ENQ-SORT-OLD");
    expect(new Date(old!.enquiry_at).toISOString()).toBe("2026-12-10T04:00:00.000Z");
    expect(new Date(old!.received_at).toISOString()).toBe("2026-12-15T05:00:00.000Z");
  });

  it("uses the latest Meta submission for a re-enquiry and keeps the original creation time", async () => {
    const [lead] = await sql!<{ created_at: Date; enquiry_at: Date; received_at: Date }[]>`
      select created_at, ${enquiry!} as enquiry_at, ${received!} as received_at
      from leads
      where id = ${reId}
    `;
    expect(new Date(lead!.created_at).toISOString()).toBe("2026-12-01T04:00:00.000Z");
    expect(new Date(lead!.enquiry_at).toISOString()).toBe("2026-12-15T03:00:00.000Z");
    expect(new Date(lead!.received_at).toISOString()).toBe("2026-12-15T04:30:00.000Z");
  });

  it("does not move a lead when status and updated_at change", async () => {
    const before = (await ordered(5, 0)).map((row) => row.lead_code);
    await sql!`
      update leads
      set lead_status = 'qualified', updated_at = '2026-12-15T06:00:00Z', notes = 'called'
      where id = ${oldId}
    `;
    const after = (await ordered(5, 0)).map((row) => row.lead_code);
    expect(after).toEqual(before);
    const [old] = await sql!<{ enquiry_at: Date; created_at: Date }[]>`
      select created_at, ${enquiry!} as enquiry_at from leads where id = ${oldId}
    `;
    expect(new Date(old!.created_at).toISOString()).toBe("2026-12-15T05:00:00.000Z");
    expect(new Date(old!.enquiry_at).toISOString()).toBe("2026-12-10T04:00:00.000Z");
  });

  it("keeps newest-first inside a search and an agent book", async () => {
    const searched = await ordered(10, 0, sql`and first_name in ('Newest', 'Delayed')`);
    expect(searched.map((row) => row.lead_code)).toEqual(["ENQ-SORT-NEW", "ENQ-SORT-OLD"]);

    const own = await ordered(10, 0, sql`and assigned_to = ${agentId}`);
    expect(own.map((row) => row.lead_code)).toEqual([
      "ENQ-SORT-RE",
      "ENQ-SORT-NEW",
      "ENQ-SORT-MANUAL",
    ]);
  });

  it("does not insert a second row for the same Meta lead id", async () => {
    const inserted = await sql!`
      insert into facebook_leads (org_id, lead_id, leadgen_id, created_time, ingested_at)
      values (
        ${orgId}, ${newId}, 'enq-sort-lg-new',
        '2026-12-15T09:00:00Z', '2026-12-15T09:05:00Z'
      )
      on conflict (org_id, leadgen_id) do nothing
      returning id
    `;
    expect(inserted).toHaveLength(0);
    const [count] = await sql!<{ n: number }[]>`
      select count(*)::int as n
      from facebook_leads
      where org_id = ${orgId} and leadgen_id = 'enq-sort-lg-new'
    `;
    expect(count?.n).toBe(1);
    const [lead] = await sql!<{ enquiry_at: Date }[]>`
      select ${enquiry!} as enquiry_at from leads where id = ${newId}
    `;
    expect(new Date(lead!.enquiry_at).toISOString()).toBe("2026-12-15T02:00:00.000Z");
  });

  it("hides contact from managers and leaves it for admins", async () => {
    const [row] = await sql!<{ phone: string }[]>`
      select phone from leads where id = ${newId}
    `;
    const manager = maskLeadList(
      { id: managerId, orgId, role: "manager", email: "m@example.com", name: "Manager" },
      [{ phone: row!.phone, email: "lead@example.com", secondaryPhone: row!.phone }],
    );
    expect(manager[0]?.phone).toBeNull();
    expect(manager[0]?.email).toBeNull();
    expect(manager[0]?.secondaryPhone).toBeNull();

    const admin = maskLeadList(
      { id: adminId, orgId, role: "admin", email: "a@example.com", name: "Admin" },
      [{ phone: row!.phone, email: "lead@example.com" }],
    );
    expect(admin[0]?.phone).toBe(row!.phone);
  });
});
