import { adLeads, auditLogs, facebookForms, leadActivities, leads } from "@propninja/db";
import { and, eq, sql } from "drizzle-orm";
import { allocateAssigneeInTransaction } from "../lib/allocateAssignee.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { sqlRows } from "../lib/contactPool/sql.js";
import type { Database } from "../lib/db.js";
import { db } from "../lib/db.js";
import { formatLeadCode, isLeadCodeUniqueViolation } from "../lib/leadCode.js";
import { normalizeStoredPhone, phoneLast10Digits } from "../lib/leadPhone.js";
import { type MetaInboundDecision, classifyMetaInboundEnquiry } from "../lib/metaInboundEnquiry.js";
import type { NormalizedAdLead } from "./adLeadService.js";
import { applyEpisodeChange } from "./followUpExceptionService.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type LeadRow = typeof leads.$inferSelect;

export type MetaEnquiryIngestResult =
  | {
      kind: "lead";
      lead: LeadRow;
      decision: MetaInboundDecision["kind"];
      assignedTo: string | null;
    }
  | {
      kind: "admin_review";
      reason: "inactive_executive" | "conflicting_ownership" | "ineligible_contact";
    };

const CONVERSION_REASON = "inbound Meta enquiry";

export async function ingestApprovedMetaEnquiry(
  input: NormalizedAdLead,
  options: { failBeforeCommit?: boolean } = {},
): Promise<MetaEnquiryIngestResult> {
  const phone = normalizeStoredPhone(input.phone?.trim() ?? "");
  const phoneKey = phoneLast10Digits(phone);
  if (!phoneKey) {
    throw new Error("Meta enquiry has no usable phone");
  }

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`meta-phone:${SINGLE_TENANT_ORG_ID}:${phoneKey}`}))`,
    );
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`meta-lead:${input.source}:${input.externalLeadId}`}))`,
    );

    const existing = await findLinkedLead(tx, input);
    if (existing) {
      return {
        kind: "lead" as const,
        lead: existing,
        decision: "existing_lead" as const,
        assignedTo: existing.assignedTo,
      };
    }

    await tx.execute(sql`
      SELECT ac.record_id
      FROM agent_calling_data ac
      WHERE ac.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        AND ac.deleted_at IS NULL
        AND right(regexp_replace(ac.phone, '\\D', '', 'g'), 10) = ${phoneKey}
      FOR UPDATE OF ac
    `);
    const poolRows = sqlRows(
      await tx.execute(sql`
        SELECT contact_id, status, name, email, city, locality, property_type, bedrooms, budget, notes
        FROM contact_pool
        WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
          AND right(regexp_replace(phone, '\\D', '', 'g'), 10) = ${phoneKey}
        FOR UPDATE
      `),
    );
    const leadRows = sqlRows(
      await tx.execute(sql`
        SELECT id, assigned_to, source_contact_pool_id
        FROM leads
        WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
          AND deleted_at IS NULL
          AND (
            phone_key = ${phoneKey}
            OR right(regexp_replace(coalesce(secondary_phone, ''), '\\D', '', 'g'), 10) = ${phoneKey}
          )
        ORDER BY created_at ASC, id ASC
        FOR UPDATE
      `),
    );
    const allocationRows = sqlRows(
      await tx.execute(sql`
        SELECT ac.record_id, ac.contact_pool_id, ac.agent_id, u.is_active
        FROM agent_calling_data ac
        JOIN users u ON u.id = ac.agent_id
        WHERE ac.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
          AND ac.deleted_at IS NULL
          AND right(regexp_replace(ac.phone, '\\D', '', 'g'), 10) = ${phoneKey}
        FOR UPDATE OF ac
      `),
    );

    const poolIds = poolRows.map((row) => String(row.contact_id));
    const openLeadIds = leadRows.map((row) => String(row.id));
    const convertedRows =
      poolIds.length === 0
        ? []
        : sqlRows(
            await tx.execute(sql`
              SELECT id, assigned_to
              FROM leads
              WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
                AND deleted_at IS NULL
                AND source_contact_pool_id = ANY(${sql`ARRAY[${sql.join(
                  poolIds.map((id) => sql`${id}::uuid`),
                  sql`, `,
                )}]::uuid[]`})
                ${
                  openLeadIds.length > 0
                    ? sql`AND NOT (id = ANY(${sql`ARRAY[${sql.join(
                        openLeadIds.map((id) => sql`${id}::uuid`),
                        sql`, `,
                      )}]::uuid[]`}))`
                    : sql``
                }
              ORDER BY created_at ASC, id ASC
              LIMIT 1
              FOR UPDATE
            `),
          );

    const allocation = allocationRows[0]
      ? {
          recordId: String(allocationRows[0].record_id),
          contactId: String(allocationRows[0].contact_pool_id),
          agentId: String(allocationRows[0].agent_id),
          agentActive: allocationRows[0].is_active !== false && allocationRows[0].is_active !== "f",
        }
      : null;
    const pool = poolRows[0]
      ? { contactId: String(poolRows[0].contact_id), status: String(poolRows[0].status) }
      : null;
    const decision = classifyMetaInboundEnquiry({
      openLeads: leadRows.map((row) => ({
        id: String(row.id),
        assignedTo: row.assigned_to ? String(row.assigned_to) : null,
      })),
      activeAllocation: allocation,
      pool,
      convertedLead: convertedRows[0]
        ? {
            id: String(convertedRows[0].id),
            assignedTo: convertedRows[0].assigned_to ? String(convertedRows[0].assigned_to) : null,
          }
        : null,
    });

    if (decision.kind === "admin_review") {
      return { kind: "admin_review" as const, reason: decision.reason };
    }

    if (decision.kind === "existing_lead" || decision.kind === "previously_converted") {
      const linked = await linkExistingEnquiry(tx, input, decision.leadId);
      return {
        kind: "lead" as const,
        lead: linked,
        decision: decision.kind,
        assignedTo: linked.assignedTo,
      };
    }

    if (decision.kind === "convert_allocated" || decision.kind === "convert_unallocated") {
      await withdrawFromRawInventory(tx, decision, poolRows[0] ?? null);
    }

    const created = await insertMetaLead(tx, input, phone, {
      contactId:
        decision.kind === "convert_allocated" || decision.kind === "convert_unallocated"
          ? decision.contactId
          : null,
      sourceAgentId: decision.kind === "convert_allocated" ? decision.agentId : null,
      poolName: poolRows[0]?.name ? String(poolRows[0].name) : null,
    });

    const assigneeId =
      decision.kind === "convert_allocated"
        ? decision.agentId
        : await chooseRoundRobinAssignee(tx, input, created);
    const assigned = assigneeId
      ? await applyEpisodeChange(
          tx,
          {
            id: created.id,
            assignedTo: created.assignedTo,
            assignmentEpisodeId: created.assignmentEpisodeId,
          },
          {
            nextAssignedTo: assigneeId,
            mode: "explicit_assign",
            actor: "system",
            userId: null,
            at: new Date(),
          },
        )
      : created;
    const lead = assigned ?? created;
    await recordEnquiry(tx, input, lead.id, decision.kind);
    if (decision.kind === "convert_allocated") {
      await tx.insert(auditLogs).values({
        userId: decision.agentId,
        action: "CALLING_DATA_DELETED",
        entityType: "agent_calling_data",
        entityId: decision.recordId,
        entityName: poolRows[0]?.name ? String(poolRows[0].name) : phoneKey,
        metadata: {
          reason: "converted_to_lead",
          conversion: CONVERSION_REASON,
          leadId: lead.id,
        },
      });
    }

    if (options.failBeforeCommit) {
      throw new Error("forced rollback");
    }

    return {
      kind: "lead" as const,
      lead,
      decision: decision.kind,
      assignedTo: lead.assignedTo,
    };
  });
}

async function findLinkedLead(tx: Tx, input: NormalizedAdLead): Promise<LeadRow | null> {
  const rows = sqlRows(
    await tx.execute(sql`
      SELECT l.*
      FROM ad_leads a
      JOIN leads l ON l.id = a.lead_id
      WHERE a.source = ${input.source}
        AND a.external_lead_id = ${input.externalLeadId}
        AND l.deleted_at IS NULL
      LIMIT 1
    `),
  );
  if (!rows[0]) return null;
  const [lead] = await tx
    .select()
    .from(leads)
    .where(eq(leads.id, String(rows[0].id)))
    .limit(1);
  return lead ?? null;
}

async function linkExistingEnquiry(tx: Tx, input: NormalizedAdLead, leadId: string) {
  const [current] = await tx.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!current || current.deletedAt) {
    throw new Error("Existing lead disappeared during Meta linking");
  }
  const [updated] = await tx
    .update(leads)
    .set({
      tags: mergeTags(current.tags, tagsFor(input)),
      customFields: customFieldsFor(input, current.customFields),
      updatedAt: new Date(),
    })
    .where(and(eq(leads.id, leadId), eq(leads.orgId, SINGLE_TENANT_ORG_ID)))
    .returning();
  const lead = updated ?? current;
  await recordEnquiry(tx, input, lead.id, "existing_lead");
  await tx.insert(leadActivities).values({
    orgId: SINGLE_TENANT_ORG_ID,
    leadId: lead.id,
    userId: null,
    type: "status_change",
    metadata: { kind: "re_enquiry", source: input.source, reason: CONVERSION_REASON },
  });
  return lead;
}

async function withdrawFromRawInventory(
  tx: Tx,
  decision: Extract<MetaInboundDecision, { kind: "convert_allocated" | "convert_unallocated" }>,
  _pool: Record<string, unknown> | null,
) {
  if (decision.kind === "convert_allocated") {
    await tx.execute(sql`
      UPDATE agent_calling_data
      SET deleted_at = now(), deleted_reason = 'converted_to_lead'
      WHERE record_id = ${decision.recordId}::uuid
        AND org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        AND deleted_at IS NULL
    `);
  }
  await tx.execute(sql`
    UPDATE contact_pool
    SET status = 'interested',
        call_outcome = 'meta_enquiry',
        called_at = now()
    WHERE contact_id = ${decision.contactId}::uuid
      AND org_id = ${SINGLE_TENANT_ORG_ID}::uuid
      AND status <> 'dnc'
      AND status <> 'invalid'
  `);
}

async function insertMetaLead(
  tx: Tx,
  input: NormalizedAdLead,
  phone: string,
  source: { contactId: string | null; sourceAgentId: string | null; poolName: string | null },
) {
  const { firstName, lastName } = splitName(input, source.poolName);
  for (let attempt = 0; attempt < 8; attempt++) {
    const leadCode = await nextLeadCode(tx, attempt);
    try {
      await tx.execute(sql`SAVEPOINT meta_lead_insert`);
      const [created] = await tx
        .insert(leads)
        .values({
          orgId: SINGLE_TENANT_ORG_ID,
          leadCode,
          firstName,
          lastName,
          email: input.email?.trim().toLowerCase() || null,
          phone,
          city: input.city?.trim() || null,
          leadSource: "Meta Ads",
          leadStatus: "new",
          tags: tagsFor(input),
          customFields: customFieldsFor(input, null),
          sourceContactPoolId: source.contactId,
          sourceAgentId: source.sourceAgentId,
        })
        .returning();
      await tx.execute(sql`RELEASE SAVEPOINT meta_lead_insert`);
      if (!created) throw new Error("Could not create the Meta lead");
      return created;
    } catch (error) {
      await tx.execute(sql`ROLLBACK TO SAVEPOINT meta_lead_insert`);
      await tx.execute(sql`RELEASE SAVEPOINT meta_lead_insert`);
      if (!isLeadCodeUniqueViolation(error)) throw error;
    }
  }
  throw new Error("Could not allocate a unique lead ID");
}

async function nextLeadCode(tx: Tx, offset: number) {
  const rows = sqlRows(
    await tx.execute(sql`
      SELECT COALESCE(MAX(
        CASE WHEN lead_code ~ '^PROP-[0-9]+$'
          THEN cast(substring(lead_code from 6) as integer)
          ELSE NULL END
      ), 0)::int AS max_seq
      FROM leads
      WHERE org_id = ${SINGLE_TENANT_ORG_ID}::uuid
    `),
  );
  return formatLeadCode(Number(rows[0]?.max_seq ?? 0) + 1 + offset);
}

async function chooseRoundRobinAssignee(tx: Tx, input: NormalizedAdLead, lead: LeadRow) {
  const formAssignee = await pickFormAssignee(tx, input.formId);
  if (formAssignee) return formAssignee;
  return allocateAssigneeInTransaction(tx, {
    leadSource: lead.leadSource,
    city: lead.city,
    zone: lead.zone,
  });
}

async function pickFormAssignee(tx: Tx, metaFormId: string | undefined) {
  const formId = metaFormId?.trim();
  if (!formId) return null;
  const [form] = await tx
    .select({
      id: facebookForms.id,
      assigneeIds: facebookForms.assigneeIds,
      assignmentStrategy: facebookForms.assignmentStrategy,
      lastAssignedIndex: facebookForms.lastAssignedIndex,
    })
    .from(facebookForms)
    .where(and(eq(facebookForms.orgId, SINGLE_TENANT_ORG_ID), eq(facebookForms.formId, formId)))
    .limit(1);
  const assignees = (form?.assigneeIds ?? []).filter(Boolean);
  if (!form || assignees.length === 0) return null;
  if (form.assignmentStrategy === "first" || assignees.length === 1) {
    return assignees[0] ?? null;
  }
  await tx.execute(sql`select id from facebook_forms where id = ${form.id} for update`);
  const index = ((form.lastAssignedIndex ?? -1) + 1) % assignees.length;
  await tx
    .update(facebookForms)
    .set({ lastAssignedIndex: index, updatedAt: new Date() })
    .where(eq(facebookForms.id, form.id));
  return assignees[index] ?? null;
}

async function recordEnquiry(tx: Tx, input: NormalizedAdLead, leadId: string, decision: string) {
  await tx.insert(adLeads).values({
    source: input.source,
    externalLeadId: input.externalLeadId,
    leadId,
    rawPayload:
      typeof input.rawPayload === "object" && input.rawPayload !== null
        ? (input.rawPayload as Record<string, unknown>)
        : { value: input.rawPayload },
  });
  await tx.insert(leadActivities).values({
    orgId: SINGLE_TENANT_ORG_ID,
    leadId,
    userId: null,
    type: "note",
    metadata: {
      kind: "ad_lead",
      text: `New Meta Ads lead: ${input.campaignName?.trim() || "Unknown campaign"}`,
      source: input.source,
      externalLeadId: input.externalLeadId,
      campaignId: input.campaignId ?? null,
      campaignName: input.campaignName ?? null,
      formId: input.formId ?? null,
      formName: input.formName ?? null,
      pageName: null,
      decision,
      reason: CONVERSION_REASON,
    },
  });
}

function tagsFor(input: NormalizedAdLead) {
  const tags = ["ad_lead", input.source];
  if (input.campaignName?.trim()) tags.push(input.campaignName.trim());
  if (input.formName?.trim()) tags.push(input.formName.trim());
  return tags;
}

function customFieldsFor(
  input: NormalizedAdLead,
  existing: Record<string, unknown> | null | undefined,
) {
  const adLead = {
    source: input.source,
    externalLeadId: input.externalLeadId,
    campaignId: input.campaignId ?? null,
    campaignName: input.campaignName ?? null,
    adsetId: input.adsetId ?? null,
    adsetName: input.adsetName ?? null,
    adId: input.adId ?? null,
    adName: input.adName ?? null,
    formId: input.formId ?? null,
    formName: input.formName ?? null,
    rawPayload: input.rawPayload,
  };
  return {
    ...(existing ?? {}),
    adLead,
    lastAdLead: { ...adLead, ingestedAt: new Date().toISOString() },
    campaignName: input.campaignName ?? null,
    campaign: input.campaignName ?? null,
  };
}

function mergeTags(existing: string[] | null | undefined, incoming: string[]) {
  return [...new Set([...(existing ?? []), ...incoming])];
}

function splitName(input: NormalizedAdLead, poolName: string | null) {
  const full = input.fullName?.trim() || poolName || "";
  let firstName = input.firstName?.trim() ?? "";
  let lastName = input.lastName?.trim() ?? "";
  if (!firstName && full) {
    const parts = full.split(/\s+/);
    firstName = parts[0] ?? "";
    lastName = parts.slice(1).join(" ");
  }
  return { firstName: firstName || "Unknown", lastName };
}
