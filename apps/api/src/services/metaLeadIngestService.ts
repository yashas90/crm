/**
 * DB-driven Meta lead ingest pipeline (multi-page/multi-form aware), used by:
 *  - the BullMQ `META_LEAD_INGEST` worker (see `lib/jobQueue.ts`), and
 *  - `routes/integrationsMeta.ts` for webhook dedupe recording before enqueue.
 *
 * Legacy single-page webhook processing (`routes/integrationsMeta.ts`'s
 * `processMetaLeadWebhook`) remains the fallback path when Redis/BullMQ is
 * unavailable and continues to use `lib/facebook.ts` + `adLeadService` directly.
 */
import {
  facebookForms,
  facebookLeads,
  facebookPages,
  facebookWebhooks,
  leads,
  projects,
  users,
} from "@propninja/db";
import { and, eq, isNull, sql } from "drizzle-orm";
import { notifyNewAdLeadReceived } from "../lib/adLeadNotifications.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { db } from "../lib/db.js";
import {
  type MetaLeadgenWebhookValue,
  mapFacebookLeadToNormalizedAdLead,
  normalizeMetaLeadgenChange,
} from "../lib/facebook.js";
import { phoneLast10Digits } from "../lib/leadPhone.js";
import { logger } from "../lib/logger.js";
import { META_FAILED_LEAD_MAX_ATTEMPTS } from "../lib/metaFailedLeadRetry.js";
import {
  type GraphLeadDetails,
  getLeadDetails,
  isMetaLeadgenPageRateLimit,
  isMetaPageAccessError,
  isMetaRateLimitError,
  metaRateLimitPauseMs,
} from "../lib/metaGraphClient.js";
import { classifyMetaLeadFailure, isPermanentMetaFailureMessage } from "../lib/metaLeadFailure.js";
import {
  MetaGraphCooldownError,
  isolateMetaPage,
  metaLeadReadPaused,
  pauseMetaGraphPull,
} from "../lib/metaRateLimitPause.js";
import { ensureMetaRateLimitPauseLoaded } from "../lib/metaRateLimitPauseStore.js";
import { publishMetaLiveLead } from "../lib/metaRealtimeBus.js";
import {
  extractPostgresErrorMetaFromChain,
  sanitizeDiagnosticMessage,
} from "../lib/postgresErrorMeta.js";
import { adLeadService } from "./adLeadService.js";
import { enqueueConversionForLeadStatusChange } from "./metaConversionService.js";
import { pickMetaFormAssignee } from "./metaFormAssignment.js";
import { ingestApprovedMetaEnquiry } from "./metaInboundConversion.js";
import { getPageAccessToken } from "./metaTokenService.js";
import { taskService } from "./taskService.js";

function dedupeKeyFor(change: MetaLeadgenWebhookValue): string {
  return `leadgen:${change.leadgen_id}`;
}

export type WebhookDedupeResult = { webhookId: string | null; alreadyProcessed: boolean };

/** Idempotently records a leadgen webhook delivery; used before enqueueing so retried Meta deliveries are skipped. */
export async function recordWebhookDedupe(
  change: MetaLeadgenWebhookValue,
  orgId: string = SINGLE_TENANT_ORG_ID,
): Promise<WebhookDedupeResult> {
  const dedupeKey = dedupeKeyFor(change);

  const [inserted] = await db
    .insert(facebookWebhooks)
    .values({
      orgId,
      metaPageId: change.page_id,
      eventType: "leadgen",
      externalEventId: change.leadgen_id,
      dedupeKey,
      payload: change as unknown as Record<string, unknown>,
      status: "queued",
    })
    .onConflictDoNothing({ target: [facebookWebhooks.orgId, facebookWebhooks.dedupeKey] })
    .returning({ id: facebookWebhooks.id });

  if (inserted) {
    return { webhookId: inserted.id, alreadyProcessed: false };
  }

  const [existing] = await db
    .select({ id: facebookWebhooks.id, status: facebookWebhooks.status })
    .from(facebookWebhooks)
    .where(and(eq(facebookWebhooks.orgId, orgId), eq(facebookWebhooks.dedupeKey, dedupeKey)))
    .limit(1);

  return {
    webhookId: existing?.id ?? null,
    alreadyProcessed: existing?.status === "processed" || existing?.status === "duplicate",
  };
}

/**
 * Keeps a lead Meta handed us but we could not ingest yet (page inactive,
 * token missing, page not connected). The failed-lead loop re-pulls it by id
 * until it lands or the attempt cap is reached.
 */
export async function rememberRejectedMetaLead(
  change: MetaLeadgenWebhookValue,
  reason: string,
  orgId: string = SINGLE_TENANT_ORG_ID,
): Promise<void> {
  const normalized = normalizeMetaLeadgenChange(change);
  if (!normalized) return;

  const record = await recordWebhookDedupe(normalized, orgId);
  if (!record.webhookId || record.alreadyProcessed) return;

  await db
    .update(facebookWebhooks)
    .set({
      status: "failed",
      errorMessage: `Not ingested yet: ${reason}`.slice(0, 500),
    })
    .where(eq(facebookWebhooks.id, record.webhookId));

  logger.warn("Meta lead saved for re-pull", {
    leadgenId: normalized.leadgen_id,
    pageId: normalized.page_id,
    reason,
  });
}

async function resolveProjectId(
  change: MetaLeadgenWebhookValue,
  orgId: string,
): Promise<string | null> {
  if (change.form_id) {
    const [form] = await db
      .select({ projectId: facebookForms.projectId })
      .from(facebookForms)
      .where(and(eq(facebookForms.orgId, orgId), eq(facebookForms.formId, change.form_id)))
      .limit(1);
    if (form?.projectId) return form.projectId;
  }

  const [page] = await db
    .select({ projectId: facebookPages.projectId })
    .from(facebookPages)
    .where(and(eq(facebookPages.orgId, orgId), eq(facebookPages.pageId, change.page_id)))
    .limit(1);

  return page?.projectId ?? null;
}

function fieldValue(fieldData: GraphLeadDetails["field_data"], ...names: string[]) {
  if (!fieldData?.length) return undefined;
  const normalized = new Map(
    fieldData.map((f) => [f.name.trim().toLowerCase(), f.values?.[0]?.trim()]),
  );
  for (const name of names) {
    const value = normalized.get(name.toLowerCase());
    if (value) return value;
  }
  return undefined;
}

async function catalogNames(orgId: string, change: MetaLeadgenWebhookValue) {
  const [page] = await db
    .select({ name: facebookPages.name })
    .from(facebookPages)
    .where(and(eq(facebookPages.orgId, orgId), eq(facebookPages.pageId, change.page_id)))
    .limit(1);
  const formId = change.form_id;
  const [form] = formId
    ? await db
        .select({ name: facebookForms.name })
        .from(facebookForms)
        .where(and(eq(facebookForms.orgId, orgId), eq(facebookForms.formId, formId)))
        .limit(1)
    : [];
  return { pageName: page?.name ?? null, formName: form?.name ?? null };
}

async function upsertFacebookLeadMirror(
  orgId: string,
  change: MetaLeadgenWebhookValue,
  leadDetails: GraphLeadDetails,
  crmLeadId: string | null,
) {
  const fieldData = leadDetails.field_data ?? [];
  const names = await catalogNames(orgId, change);

  await db
    .insert(facebookLeads)
    .values({
      orgId,
      leadId: crmLeadId,
      leadgenId: change.leadgen_id,
      pageId: change.page_id,
      formId: change.form_id ?? leadDetails.form_id ?? null,
      campaignId: change.campaign_id ?? leadDetails.campaign_id ?? null,
      adsetId: change.adgroup_id ?? leadDetails.adset_id ?? null,
      adId: change.ad_id ?? leadDetails.ad_id ?? null,
      pageName: names.pageName,
      formName: names.formName,
      fullName: fieldValue(fieldData, "full_name", "name"),
      email: fieldValue(fieldData, "email", "email_address"),
      phone: fieldValue(fieldData, "phone_number", "phone", "mobile_number"),
      city: fieldValue(fieldData, "city"),
      state: fieldValue(fieldData, "state"),
      country: fieldValue(fieldData, "country"),
      zip: fieldValue(fieldData, "zip", "post_code", "zip_code"),
      fieldData: { field_data: fieldData },
      rawPayload: { webhook: change, graph: leadDetails },
      createdTime: leadDetails.created_time ? new Date(leadDetails.created_time) : null,
    })
    .onConflictDoUpdate({
      target: [facebookLeads.orgId, facebookLeads.leadgenId],
      set: {
        ...(crmLeadId ? { leadId: crmLeadId } : {}),
        ...(names.pageName ? { pageName: names.pageName } : {}),
        ...(names.formName ? { formName: names.formName } : {}),
        ...(leadDetails.created_time ? { createdTime: new Date(leadDetails.created_time) } : {}),
      },
    });
}

export type ProcessLeadgenOptions = {
  orgId?: string;
  webhookId?: string | null;
  via?: "webhook" | "reconciliation" | "manual_pull";
};

export type MetaLeadIngestJobPayload = {
  change: MetaLeadgenWebhookValue;
  orgId?: string;
  webhookId?: string | null;
};

export type LeadgenProcessResult = "ingested" | "deferred" | "skipped" | "permanent_failure";

/**
 * Full DB-driven ingest for a single `leadgen` webhook change: resolves the
 * page access token from `facebook_pages`, fetches lead details from Graph,
 * ingests the CRM lead (dedup by phone/email via `adLeadService`), mirrors the
 * raw Meta lead into `facebook_leads`, auto-assigns if unassigned, and enqueues
 * an initial "Lead" CAPI conversion event.
 */
export async function processLeadgenWebhook(
  changeInput: MetaLeadgenWebhookValue,
  options: ProcessLeadgenOptions = {},
): Promise<LeadgenProcessResult> {
  const change = normalizeMetaLeadgenChange(changeInput);
  if (!change) {
    throw new Error("Meta leadgen payload missing leadgen_id or page_id");
  }
  const orgId = options.orgId ?? SINGLE_TENANT_ORG_ID;
  const via = options.via ?? "webhook";
  const record = options.webhookId
    ? { webhookId: options.webhookId, alreadyProcessed: false }
    : await recordWebhookDedupe(change, orgId);

  if (record.alreadyProcessed) {
    logger.info("Meta leadgen webhook already processed — skipping", {
      leadgenId: change.leadgen_id,
    });
    return "skipped";
  }

  if (record.webhookId) {
    const [prior] = await db
      .select({
        errorMessage: facebookWebhooks.errorMessage,
        retryCount: facebookWebhooks.retryCount,
      })
      .from(facebookWebhooks)
      .where(eq(facebookWebhooks.id, record.webhookId))
      .limit(1);
    const stored = prior?.errorMessage ?? "";
    const constraintFailure = stored.includes("(23514)");
    if (
      isPermanentMetaFailureMessage(stored) ||
      constraintFailure ||
      (prior?.retryCount ?? 0) >= META_FAILED_LEAD_MAX_ATTEMPTS
    ) {
      if (constraintFailure && !isPermanentMetaFailureMessage(stored)) {
        await db
          .update(facebookWebhooks)
          .set({
            status: "failed",
            errorMessage:
              "permanent database constraint: phone still in calling data (23514 leads_no_calling_data_overlap)",
          })
          .where(eq(facebookWebhooks.id, record.webhookId));
      }
      return "permanent_failure";
    }
  }

  let leadDetails: GraphLeadDetails | null = null;

  await ensureMetaRateLimitPauseLoaded();
  if (metaLeadReadPaused(change.page_id)) {
    logger.info("Preserved Meta lead during Graph cooldown", {
      leadgenId: change.leadgen_id,
      pageId: change.page_id,
    });
    return "deferred";
  }

  if (record.webhookId) {
    await db
      .update(facebookWebhooks)
      .set({ status: "processing" })
      .where(eq(facebookWebhooks.id, record.webhookId));
  }

  try {
    const pageAccessToken = await getPageAccessToken(orgId, change.page_id);
    if (!pageAccessToken) {
      throw new Error(`No page access token available for page ${change.page_id}`);
    }

    leadDetails = await getLeadDetails(change.leadgen_id, pageAccessToken);
    const normalized = mapFacebookLeadToNormalizedAdLead(change.leadgen_id, leadDetails, change);
    const projectId = await resolveProjectId(change, orgId);

    const phoneKey = phoneLast10Digits(normalized.phone ?? "");
    let lead: typeof leads.$inferSelect;
    if (phoneKey) {
      const resolved = await ingestApprovedMetaEnquiry(normalized);
      if (resolved.kind === "admin_review") {
        await upsertFacebookLeadMirror(orgId, change, leadDetails, null);
        if (record.webhookId) {
          await db
            .update(facebookWebhooks)
            .set({
              status: "failed",
              errorMessage: `permanent admin review: ${resolved.reason}`,
            })
            .where(eq(facebookWebhooks.id, record.webhookId));
        }
        logger.warn("Meta enquiry preserved for admin review", {
          leadgenId: change.leadgen_id,
          pageId: change.page_id,
          reason: resolved.reason,
        });
        return "permanent_failure";
      }
      lead = resolved.lead;
    } else {
      lead = await adLeadService.ingestAdLead(normalized, { skipNotification: true });
    }

    if (projectId && (!lead.projectId || !lead.projectName?.trim())) {
      const [project] = await db
        .select({ id: projects.id, name: projects.name })
        .from(projects)
        .where(
          and(eq(projects.id, projectId), eq(projects.orgId, orgId), isNull(projects.deletedAt)),
        )
        .limit(1);

      const setProjectId = !lead.projectId;
      const setProjectName = !lead.projectName?.trim() && Boolean(project?.name);
      if (setProjectId || setProjectName) {
        await db
          .update(leads)
          .set({
            ...(setProjectId ? { projectId } : {}),
            ...(setProjectName ? { projectName: project!.name } : {}),
          })
          .where(eq(leads.id, lead.id));
        if (setProjectId) lead.projectId = projectId;
        if (setProjectName && project?.name) lead.projectName = project.name;
      }
    }

    await upsertFacebookLeadMirror(orgId, change, leadDetails, lead.id);

    let assigneeId = lead.assignedTo;
    if (!assigneeId) {
      try {
        const { allocateAssigneeInTransaction } = await import("../lib/allocateAssignee.js");
        const { applyEpisodeChange, lockLead, lockUnresolvedException, readAuthoritativeClock } =
          await import("./followUpExceptionService.js");
        assigneeId = await db.transaction(async (tx) => {
          const locked = await lockLead(tx, lead.id);
          if (!locked || locked.assignedTo) return locked?.assignedTo ?? null;
          const formAssigneeId = await pickMetaFormAssignee(orgId, change.form_id);
          const next =
            formAssigneeId ??
            (await allocateAssigneeInTransaction(tx, {
              leadSource: lead.leadSource,
              city: lead.city,
              zone: lead.zone,
            }));
          if (!next) return null;
          await lockUnresolvedException(tx, lead.id);
          const at = await readAuthoritativeClock(tx);
          await applyEpisodeChange(tx, locked, {
            nextAssignedTo: next,
            mode: "explicit_assign",
            actor: "system",
            userId: null,
            at,
          });
          return next;
        });
      } catch (error) {
        logger.error("Meta lead auto-assign failed", {
          leadId: lead.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // Do not set nextFollowupAt here — that field is reserved for agent-scheduled
    // Call Back / Site Visit. Auto-dating it made untouched New leads show as Overdue.
    const followUpAt = new Date(Date.now() + 60 * 60 * 1000);

    if (assigneeId) {
      void taskService
        .create({
          title: `Follow up Meta lead: ${lead.firstName}`.slice(0, 120),
          description: "Auto-created after Meta Lead Ads ingest",
          dueAt: followUpAt.toISOString(),
          taskType: "follow_up",
          priority: "high",
          leadId: lead.id,
          assignedTo: assigneeId,
          createdBy: assigneeId,
        })
        .catch((error) => {
          logger.warn("Meta lead follow-up task create failed", {
            leadId: lead.id,
            error: error instanceof Error ? error.message : String(error),
          });
        });
    }

    void notifyNewAdLeadReceived(
      db,
      { ...lead, assignedTo: assigneeId },
      {
        source: "facebook_ads",
        campaignName: normalized.campaignName,
      },
    ).catch((error) => {
      logger.error("Failed to notify Meta lead recipients", {
        leadId: lead.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    const [mirror] = await db
      .select({
        fullName: facebookLeads.fullName,
        phone: facebookLeads.phone,
        email: facebookLeads.email,
        campaignName: facebookLeads.campaignName,
        adName: facebookLeads.adName,
        adsetName: facebookLeads.adsetName,
        formName: facebookLeads.formName,
        pageName: facebookLeads.pageName,
        createdTime: facebookLeads.createdTime,
        ingestedAt: facebookLeads.ingestedAt,
      })
      .from(facebookLeads)
      .where(and(eq(facebookLeads.orgId, orgId), eq(facebookLeads.leadgenId, change.leadgen_id)))
      .limit(1);

    let assignedName: string | null = null;
    if (assigneeId) {
      const [agent] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, assigneeId))
        .limit(1);
      assignedName = agent?.name ?? null;
    }

    publishMetaLiveLead({
      type: "meta_lead_ingested",
      at: new Date().toISOString(),
      leadId: lead.id,
      leadgenId: change.leadgen_id,
      fullName: mirror?.fullName ?? `${lead.firstName} ${lead.lastName ?? ""}`.trim(),
      phone: mirror?.phone ?? lead.phone,
      email: mirror?.email ?? lead.email,
      assignedTo: assigneeId,
      assignedName,
      projectName: lead.projectName,
      campaignName: mirror?.campaignName ?? normalized.campaignName ?? null,
      adName: mirror?.adName ?? null,
      adsetName: mirror?.adsetName ?? null,
      formName: mirror?.formName ?? null,
      pageName: mirror?.pageName ?? null,
      source: lead.leadSource ?? "Meta Ads",
      leadStatus: lead.leadStatus,
      createdTime: mirror?.createdTime?.toISOString() ?? null,
      ingestedAt: (mirror?.ingestedAt ?? new Date()).toISOString(),
      via,
    });

    void enqueueConversionForLeadStatusChange(lead.id, lead.leadStatus).catch((error) => {
      logger.error("Failed to enqueue Meta CAPI event for ingested lead", {
        leadId: lead.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    if (record.webhookId) {
      await db
        .update(facebookWebhooks)
        .set({ status: "processed", processedAt: new Date() })
        .where(eq(facebookWebhooks.id, record.webhookId));
    }

    logger.info("Meta lead ingested (DB-driven pipeline)", {
      leadgenId: change.leadgen_id,
      leadId: lead.id,
      pageId: change.page_id,
      via,
    });
    return "ingested";
  } catch (error) {
    if (error instanceof MetaGraphCooldownError) {
      if (record.webhookId) {
        await db
          .update(facebookWebhooks)
          .set({
            status: "queued",
            errorMessage: "Waiting for the Graph lead-read cooldown",
          })
          .where(eq(facebookWebhooks.id, record.webhookId));
      }
      logger.info("Preserved Meta lead during Graph cooldown", {
        leadgenId: change.leadgen_id,
        pageId: change.page_id,
      });
      return "deferred";
    }

    const failure = classifyMetaLeadFailure(error);
    if (failure.permanent) {
      if (leadDetails) {
        await upsertFacebookLeadMirror(orgId, change, leadDetails, null).catch(() => undefined);
      }
      if (record.webhookId) {
        await db
          .update(facebookWebhooks)
          .set({ status: "failed", errorMessage: failure.summary.slice(0, 500) })
          .where(eq(facebookWebhooks.id, record.webhookId));
      }
      logger.warn("Meta lead kept for review; it will not be retried", {
        leadgenId: change.leadgen_id,
        pageId: change.page_id,
        failure: failure.kind,
      });
      return "permanent_failure";
    }

    const message = error instanceof Error ? error.message : String(error);
    const dbError = extractPostgresErrorMetaFromChain(error);
    if (isMetaLeadgenPageRateLimit(error) || isMetaPageAccessError(error)) {
      isolateMetaPage(
        change.page_id,
        isMetaLeadgenPageRateLimit(error) ? metaRateLimitPauseMs(error) : 15 * 60 * 1000,
      );
    } else if (isMetaRateLimitError(error)) {
      pauseMetaGraphPull(metaRateLimitPauseMs(error));
    }
    logger.error("Meta leadgen webhook processing failed", {
      leadgenId: change.leadgen_id,
      pageId: change.page_id,
      error: dbError
        ? "database rejected the lead write"
        : sanitizeDiagnosticMessage(message).slice(0, 300),
      ...(dbError ? { dbError } : {}),
    });

    const storedError = dbError
      ? `database rejected the lead write (${[dbError.code, dbError.constraint, dbError.column]
          .filter(Boolean)
          .join(" ")})`
      : sanitizeDiagnosticMessage(message);
    if (record.webhookId) {
      await db
        .update(facebookWebhooks)
        .set({
          status: "failed",
          errorMessage: storedError.slice(0, 500),
          retryCount: sql`${facebookWebhooks.retryCount} + 1`,
        })
        .where(eq(facebookWebhooks.id, record.webhookId));
    }

    throw error;
  }
}
