import { createHash } from "node:crypto";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { ingestApprovedMetaEnquiry } from "./metaInboundConversion.js";

const url = process.env.DATABASE_URL ?? "";
const isolated =
  /^postgresql:\/\/propninja_test_runner:[^@]+@127\.0\.0\.1:5434\/propninja_phase9_test$/.test(url);

describe.skipIf(!isolated)("approved Meta inbound conversion", () => {
  const sql = postgres(url, { max: 4 });
  const stamp = Date.now().toString().slice(-7);
  let seq = 0;
  const userIds: string[] = [];
  const contactIds: string[] = [];
  const leadIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (leadIds.length > 0) {
      await sql`delete from lead_activities where lead_id = any(${leadIds}::uuid[])`;
      await sql`delete from ad_leads where lead_id = any(${leadIds}::uuid[])`;
      await sql`delete from lead_assignments where lead_id = any(${leadIds}::uuid[])`;
      await sql`delete from lead_follow_up_exceptions where lead_id = any(${leadIds}::uuid[])`;
      await sql`delete from leads where id = any(${leadIds}::uuid[])`;
    }
    if (contactIds.length > 0) {
      await sql`delete from audit_logs where entity_id = any(${contactIds}::uuid[])`;
      await sql`delete from contact_call_logs where contact_id = any(${contactIds}::uuid[])`;
      await sql`delete from agent_calling_data where contact_pool_id = any(${contactIds}::uuid[])`;
      await sql`delete from contact_pool where contact_id = any(${contactIds}::uuid[])`;
    }
    if (userIds.length > 0) {
      await sql`delete from agent_daily_limits where agent_id = any(${userIds}::uuid[])`;
      await sql`delete from audit_logs where user_id = any(${userIds}::uuid[])`;
      await sql`delete from users where id = any(${userIds}::uuid[])`;
    }
    if (orgIds.length > 0) {
      await sql`delete from organizations where id = any(${orgIds}::uuid[])`;
    }
    await sql.end();
  });

  function phone() {
    seq += 1;
    return `7${stamp.slice(-6)}${String(seq).padStart(3, "0")}`;
  }

  function enquiry(number: string, externalLeadId: string) {
    return {
      source: "facebook_ads" as const,
      externalLeadId,
      campaignId: "camp-1",
      campaignName: "Birla Trimaya",
      formId: "form-1",
      formName: "BIRLA TRIMAYA -4",
      fullName: "Meta Fixture",
      phone: number,
      rawPayload: { sanitized: true },
    };
  }

  async function agent(active = true) {
    const n = `${stamp}-${seq}-${Math.floor(Math.random() * 1000)}`;
    const [row] = await sql<{ id: string }[]>`
      insert into users (org_id, username, email, name, role, is_active, password_hash)
      values (
        ${SINGLE_TENANT_ORG_ID},
        ${`meta${n}`},
        ${`meta${n}@example.test`},
        'Meta Fixture',
        'agent',
        ${active},
        'fixture'
      )
      returning id
    `;
    userIds.push(row!.id);
    return row!.id;
  }

  async function pool(number: string, status = "unassigned", agentId: string | null = null) {
    const stored = `+91${number}`;
    const [row] = await sql<{ contact_id: string }[]>`
      insert into contact_pool (
        org_id, name, phone, phone_hash, status, assigned_to_agent_id
      ) values (
        ${SINGLE_TENANT_ORG_ID},
        'Pool Fixture',
        ${stored},
        ${createHash("sha256").update(stored).digest("hex")},
        ${status},
        ${agentId}
      )
      returning contact_id
    `;
    contactIds.push(row!.contact_id);
    return row!.contact_id;
  }

  async function allocation(contactId: string, agentId: string, number: string) {
    const [row] = await sql<{ record_id: string }[]>`
      insert into agent_calling_data (
        org_id, contact_pool_id, agent_id, name, phone, status
      ) values (
        ${SINGLE_TENANT_ORG_ID},
        ${contactId},
        ${agentId},
        'Pool Fixture',
        ${`+91${number}`},
        'pending'
      )
      returning record_id
    `;
    return row!.record_id;
  }

  async function remember(result: Awaited<ReturnType<typeof ingestApprovedMetaEnquiry>>) {
    if (result.kind === "lead") leadIds.push(result.lead.id);
    return result;
  }

  it("creates one new sales lead and keeps campaign details", async () => {
    const number = phone();
    const result = await remember(
      await ingestApprovedMetaEnquiry(enquiry(number, `new-${number}`)),
    );
    expect(result.kind).toBe("lead");
    if (result.kind !== "lead") return;
    expect(result.decision).toBe("new_customer");
    expect(result.lead.leadStatus).toBe("new");
    expect(result.lead.leadSource).toBe("Meta Ads");
    expect(result.lead.phone).toBe(`+91${number}`);
    const [row] = await sql<{ campaign: string | null }[]>`
      select custom_fields->>'campaignName' as campaign from leads where id = ${result.lead.id}
    `;
    expect(row?.campaign).toBe("Birla Trimaya");
  });

  it("links a second enquiry to the existing lead without a duplicate", async () => {
    const number = phone();
    const first = await remember(
      await ingestApprovedMetaEnquiry(enquiry(number, `exist-a-${number}`)),
    );
    if (first.kind !== "lead") throw new Error("expected a lead");
    const owner = first.lead.assignedTo;
    const second = await remember(
      await ingestApprovedMetaEnquiry(enquiry(number, `exist-b-${number}`)),
    );
    expect(second.kind).toBe("lead");
    if (second.kind !== "lead") return;
    expect(second.lead.id).toBe(first.lead.id);
    expect(second.lead.assignedTo).toBe(owner);
    const [count] = await sql<{ n: number }[]>`
      select count(*)::int as n from leads
      where phone_key = ${number} and deleted_at is null
    `;
    expect(count?.n).toBe(1);
  });

  it("converts an allocated contact to that executive without an interested call", async () => {
    const number = phone();
    const agentId = await agent();
    const contactId = await pool(number, "assigned", agentId);
    await allocation(contactId, agentId, number);
    await sql`
      insert into agent_daily_limits (org_id, agent_id, date, contacts_called_today)
      values (${SINGLE_TENANT_ORG_ID}, ${agentId}, (now() at time zone 'Asia/Kolkata')::date, 3)
    `;
    const result = await remember(
      await ingestApprovedMetaEnquiry(enquiry(number, `alloc-${number}`)),
    );
    expect(result.kind).toBe("lead");
    if (result.kind !== "lead") return;
    expect(result.decision).toBe("convert_allocated");
    expect(result.assignedTo).toBe(agentId);
    expect(result.lead.sourceContactPoolId).toBe(contactId);
    const [state] = await sql<
      { status: string; deleted: Date | null; calls: number; used: number }[]
    >`
      select p.status,
        ac.deleted_at as deleted,
        (select count(*)::int from contact_call_logs where contact_id = p.contact_id) as calls,
        d.contacts_called_today as used
      from contact_pool p
      join agent_calling_data ac on ac.contact_pool_id = p.contact_id
      join agent_daily_limits d on d.agent_id = ${agentId}
      where p.contact_id = ${contactId}
    `;
    expect(state?.status).toBe("interested");
    expect(state?.deleted).toBeTruthy();
    expect(state?.calls).toBe(0);
    expect(state?.used).toBe(3);
  });

  it("converts an unallocated contact and removes it from raw inventory", async () => {
    const number = phone();
    const contactId = await pool(number, "unassigned");
    const result = await remember(
      await ingestApprovedMetaEnquiry(enquiry(number, `raw-${number}`)),
    );
    expect(result.kind).toBe("lead");
    if (result.kind !== "lead") return;
    expect(result.decision).toBe("convert_unallocated");
    expect(result.lead.sourceContactPoolId).toBe(contactId);
    const [state] = await sql<{ status: string }[]>`
      select status from contact_pool where contact_id = ${contactId}
    `;
    expect(state?.status).toBe("interested");
  });

  it("links a previously converted contact instead of converting again", async () => {
    const number = phone();
    const agentId = await agent();
    const contactId = await pool(number, "assigned", agentId);
    await allocation(contactId, agentId, number);
    const first = await remember(
      await ingestApprovedMetaEnquiry(enquiry(number, `prev-a-${number}`)),
    );
    if (first.kind !== "lead") throw new Error("expected the converted lead");
    const moved = `988${number.slice(3)}`;
    await sql`update leads set phone = ${`+91${moved}`} where id = ${first.lead.id}`;
    const second = await remember(
      await ingestApprovedMetaEnquiry(enquiry(number, `prev-b-${number}`)),
    );
    expect(second.kind).toBe("lead");
    if (second.kind !== "lead") return;
    expect(second.decision).toBe("previously_converted");
    expect(second.lead.id).toBe(first.lead.id);
    expect(second.lead.assignedTo).toBe(agentId);
  });

  it("flags an inactive executive and keeps the allocation", async () => {
    const number = phone();
    const agentId = await agent(false);
    const contactId = await pool(number, "assigned", agentId);
    await allocation(contactId, agentId, number);
    const result = await ingestApprovedMetaEnquiry(enquiry(number, `inactive-${number}`));
    expect(result).toEqual({ kind: "admin_review", reason: "inactive_executive" });
    const [state] = await sql<{ deleted: Date | null; leads: number }[]>`
      select ac.deleted_at as deleted,
        (select count(*)::int from leads where phone_key = ${number} and deleted_at is null) as leads
      from agent_calling_data ac
      where ac.contact_pool_id = ${contactId}
    `;
    expect(state?.deleted).toBeNull();
    expect(state?.leads).toBe(0);
  });

  it("flags conflicting ownership and changes neither record", async () => {
    const number = phone();
    const owner = await agent();
    const other = await agent();
    const contactId = await pool(number, "assigned", other);
    await allocation(contactId, other, number);
    const otherNumber = phone();
    const [created] = await sql<{ id: string }[]>`
      insert into leads (
        org_id, lead_code, first_name, last_name, phone, secondary_phone, lead_status, assigned_to
      ) values (
        ${SINGLE_TENANT_ORG_ID},
        ${`META-${stamp}-${seq}`},
        'Existing',
        'Owner',
        ${`+91${otherNumber}`},
        ${`+91${number}`},
        'new',
        ${owner}
      )
      returning id
    `;
    leadIds.push(created!.id);
    const result = await ingestApprovedMetaEnquiry(enquiry(number, `conflict-${number}`));
    expect(result).toEqual({ kind: "admin_review", reason: "conflicting_ownership" });
    const [lead] = await sql<{ assigned_to: string; deleted: Date | null }[]>`
      select l.assigned_to, ac.deleted_at as deleted
      from leads l
      join agent_calling_data ac on ac.contact_pool_id = ${contactId}
      where l.id = ${created!.id}
    `;
    expect(lead?.assigned_to).toBe(owner);
    expect(lead?.deleted).toBeNull();
  });

  it("treats a duplicate delivery as the same lead", async () => {
    const number = phone();
    const external = `dup-${number}`;
    const first = await remember(await ingestApprovedMetaEnquiry(enquiry(number, external)));
    const second = await remember(await ingestApprovedMetaEnquiry(enquiry(number, external)));
    expect(first.kind).toBe("lead");
    expect(second.kind).toBe("lead");
    if (first.kind !== "lead" || second.kind !== "lead") return;
    expect(second.lead.id).toBe(first.lead.id);
    const [count] = await sql<{ n: number }[]>`
      select count(*)::int as n from ad_leads where external_lead_id = ${external}
    `;
    expect(count?.n).toBe(1);
  });

  it("rolls back the conversion when a later step fails", async () => {
    const number = phone();
    const agentId = await agent();
    const contactId = await pool(number, "assigned", agentId);
    await allocation(contactId, agentId, number);
    await expect(
      ingestApprovedMetaEnquiry(enquiry(number, `rollback-${number}`), { failBeforeCommit: true }),
    ).rejects.toThrow("forced rollback");
    const [state] = await sql<{ status: string; deleted: Date | null; leads: number }[]>`
      select p.status, ac.deleted_at as deleted,
        (select count(*)::int from leads where phone_key = ${number} and deleted_at is null) as leads
      from contact_pool p
      join agent_calling_data ac on ac.contact_pool_id = p.contact_id
      where p.contact_id = ${contactId}
    `;
    expect(state?.status).toBe("assigned");
    expect(state?.deleted).toBeNull();
    expect(state?.leads).toBe(0);
  });

  it("does not convert a contact that belongs to another organization", async () => {
    const number = phone();
    const [org] = await sql<{ id: string }[]>`
      insert into organizations (name, slug)
      values (${`Other ${stamp}`}, ${`other-${stamp}-${seq}`})
      returning id
    `;
    orgIds.push(org!.id);
    const [otherUser] = await sql<{ id: string }[]>`
      insert into users (org_id, username, email, name, role, password_hash)
      values (
        ${org!.id},
        ${`other${stamp}${seq}`},
        ${`other${stamp}${seq}@example.test`},
        'Other Org',
        'agent',
        'fixture'
      )
      returning id
    `;
    userIds.push(otherUser!.id);
    const stored = `+91${number}`;
    const [otherPool] = await sql<{ contact_id: string }[]>`
      insert into contact_pool (org_id, name, phone, phone_hash, status, assigned_to_agent_id)
      values (
        ${org!.id},
        'Other Pool',
        ${stored},
        ${createHash("sha256").update(`other${stored}`).digest("hex")},
        'assigned',
        ${otherUser!.id}
      )
      returning contact_id
    `;
    contactIds.push(otherPool!.contact_id);
    const result = await remember(
      await ingestApprovedMetaEnquiry(enquiry(number, `org-${number}`)),
    );
    expect(result.kind).toBe("lead");
    if (result.kind !== "lead") return;
    expect(result.decision).toBe("new_customer");
    expect(result.lead.orgId).toBe(SINGLE_TENANT_ORG_ID);
    const [untouched] = await sql<{ status: string }[]>`
      select status from contact_pool where contact_id = ${otherPool!.contact_id}
    `;
    expect(untouched?.status).toBe("assigned");
  });

  it("keeps one lead when two enquiries for the same phone arrive together", async () => {
    const number = phone();
    const agentId = await agent();
    const contactId = await pool(number, "assigned", agentId);
    await allocation(contactId, agentId, number);
    const [first, second] = await Promise.all([
      ingestApprovedMetaEnquiry(enquiry(number, `race-a-${number}`)),
      ingestApprovedMetaEnquiry(enquiry(number, `race-b-${number}`)),
    ]);
    if (first.kind === "lead") leadIds.push(first.lead.id);
    if (second.kind === "lead" && second.lead.id !== (first.kind === "lead" ? first.lead.id : "")) {
      leadIds.push(second.lead.id);
    }
    expect(first.kind).toBe("lead");
    expect(second.kind).toBe("lead");
    if (first.kind !== "lead" || second.kind !== "lead") return;
    expect(second.lead.id).toBe(first.lead.id);
    expect(first.assignedTo).toBe(agentId);
  });
});
