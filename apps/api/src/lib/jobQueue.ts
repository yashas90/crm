import { type ConnectionOptions, type JobsOptions, Queue, Worker } from "bullmq";
import { syncAgeOutNewLeads } from "../jobs/ageOutNewLeadsJob.js";
import { syncDailyFollowUpJobs } from "../jobs/dailyFollowUpJob.js";
import { syncFollowupReminders } from "../jobs/followUpReminderJob.js";
import { syncLeadScores } from "../jobs/leadScoringJob.js";
import { syncNaPoolUnassignments } from "../jobs/naPoolJob.js";
import { syncPersonalSimEscalations } from "../jobs/personalSimEscalationJob.js";
import { syncPurgeExpiredLeads } from "../jobs/purgeExpiredLeadsJob.js";
import { syncPurgeExpiredTracking } from "../jobs/purgeExpiredTrackingJob.js";
import { syncSiteVisitReminders } from "../jobs/siteVisitReminderJob.js";
import { syncSlaBreachFlags } from "../jobs/slaBreachJob.js";
import { syncTaskDueNotifications } from "../jobs/taskDueNotificationJob.js";
import { syncTrackingHealthEvaluation } from "../jobs/trackingHealthJob.js";
import { sendPendingConversionEvents } from "../services/metaConversionService.js";
import { backfillMetaLeads } from "../services/metaLeadBackfillService.js";
import {
  type MetaLeadIngestJobPayload,
  processLeadgenWebhook,
} from "../services/metaLeadIngestService.js";
import { resyncAssets } from "../services/metaOAuthService.js";
import { syncPagesFormsAndSubscribe } from "../services/metaPageSyncService.js";
import { syncCampaigns, syncInsights } from "../services/metaSyncService.js";
import { refreshLongLivedUserToken } from "../services/metaTokenService.js";
import { purgeExpiredRefreshSessions } from "../services/refreshTokenService.js";
import { db } from "./db.js";
import { env } from "./env.js";
import { logger } from "./logger.js";
import { isRedisEnabled } from "./redis.js";

export const JOB_QUEUE_NAME = "propninja-jobs";

export const JOB_NAMES = {
  LEAD_SCORING: "lead-scoring",
  FOLLOWUP_REMINDERS: "followup-reminders",
  SITE_VISIT_REMINDERS: "site-visit-reminders",
  DAILY_FOLLOWUP: "daily-followup",
  REFRESH_SESSION_CLEANUP: "refresh-session-cleanup",
  NA_POOL_RELEASE: "na-pool-release",
  AGE_OUT_NEW_LEADS: "age-out-new-leads",
  PURGE_EXPIRED_LEADS: "purge-expired-leads",
  PURGE_EXPIRED_TRACKING: "purge-expired-tracking",
  TRACKING_HEALTH_EVAL: "tracking-health-eval",
  SLA_BREACH_SYNC: "sla-breach-sync",
  PERSONAL_SIM_ESCALATION: "personal-sim-escalation",
  TASK_DUE_NOTIFICATIONS: "task-due-notifications",
  META_LEAD_INGEST: "meta-lead-ingest",
  /** Alias job name used by webhook enqueue (same handler as META_LEAD_INGEST). */
  META_WEBHOOK: "meta-webhook",
  META_CAPI_SEND: "meta-capi-send",
  META_INSIGHTS_SYNC: "meta-insights-sync",
  META_ASSET_SYNC: "meta-asset-sync",
  META_SYNC: "meta-sync",
  META_LEAD_BACKFILL: "meta-lead-backfill",
  META_RECONCILIATION: "meta-reconciliation",
  META_TOKEN_REFRESH: "meta-token-refresh",
} as const;

let queue: Queue | null = null;
let worker: Worker | null = null;

function connectionOptions(): ConnectionOptions {
  return {
    url: env.REDIS_URL!,
    // Workers must not use finite maxRetriesPerRequest (BullMQ requirement).
    maxRetriesPerRequest: null,
    enableOfflineQueue: true,
    family: 0,
    keepAlive: 10_000,
  };
}

async function runJob(name: string, data?: Record<string, unknown>) {
  switch (name) {
    case JOB_NAMES.LEAD_SCORING:
      return syncLeadScores();
    case JOB_NAMES.FOLLOWUP_REMINDERS:
      return syncFollowupReminders();
    case JOB_NAMES.SITE_VISIT_REMINDERS:
      return syncSiteVisitReminders();
    case JOB_NAMES.DAILY_FOLLOWUP:
      return syncDailyFollowUpJobs();
    case JOB_NAMES.REFRESH_SESSION_CLEANUP:
      return purgeExpiredRefreshSessions(db);
    case JOB_NAMES.NA_POOL_RELEASE:
      return syncNaPoolUnassignments();
    case JOB_NAMES.AGE_OUT_NEW_LEADS:
      return syncAgeOutNewLeads();
    case JOB_NAMES.PURGE_EXPIRED_LEADS:
      return syncPurgeExpiredLeads();
    case JOB_NAMES.PURGE_EXPIRED_TRACKING:
      return syncPurgeExpiredTracking();
    case JOB_NAMES.TRACKING_HEALTH_EVAL:
      return syncTrackingHealthEvaluation();
    case JOB_NAMES.SLA_BREACH_SYNC:
      return syncSlaBreachFlags();
    case JOB_NAMES.PERSONAL_SIM_ESCALATION:
      return syncPersonalSimEscalations();
    case JOB_NAMES.TASK_DUE_NOTIFICATIONS:
      return syncTaskDueNotifications();
    case JOB_NAMES.META_LEAD_INGEST:
    case JOB_NAMES.META_WEBHOOK: {
      const payload = data as unknown as MetaLeadIngestJobPayload | undefined;
      if (!payload?.change?.leadgen_id) {
        logger.warn("META webhook ingest job missing change payload");
        return;
      }
      return processLeadgenWebhook(payload.change, {
        orgId: payload.orgId,
        webhookId: payload.webhookId ?? undefined,
        via: "webhook",
      });
    }
    case JOB_NAMES.META_CAPI_SEND:
      return sendPendingConversionEvents();
    case JOB_NAMES.META_INSIGHTS_SYNC:
      return syncInsights();
    case JOB_NAMES.META_ASSET_SYNC:
    case JOB_NAMES.META_SYNC:
      return runMetaAutoSync().catch((error) => {
        logger.warn("Scheduled Meta auto-sync failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    case JOB_NAMES.META_LEAD_BACKFILL:
    case JOB_NAMES.META_RECONCILIATION: {
      const sinceDays = typeof data?.sinceDays === "number" ? data.sinceDays : 1;
      const includeUnselected = data?.includeUnselected === true;
      return backfillMetaLeads(undefined, { sinceDays, includeUnselected }).catch((error) => {
        logger.warn("Scheduled Meta lead reconciliation failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }
    case JOB_NAMES.META_TOKEN_REFRESH:
      return refreshLongLivedUserToken().catch((error) => {
        logger.warn("Scheduled Meta token refresh failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    default:
      logger.warn("Unknown durable job", { name });
  }
}

/** 5‑minute asset sync: pages/forms/subscribe + campaigns; preserves isSelected flags. */
async function runMetaAutoSync() {
  await resyncAssets().catch(async (error) => {
    logger.warn("Meta OAuth asset resync failed; falling back to pages/forms", {
      error: error instanceof Error ? error.message : String(error),
    });
    await syncPagesFormsAndSubscribe();
  });
  await syncCampaigns().catch((error) => {
    logger.warn("Meta campaign sync during auto-sync failed", {
      error: error instanceof Error ? error.message : String(error),
    });
  });
}

export function isDurableJobsEnabled(): boolean {
  return isRedisEnabled();
}

/** Register BullMQ repeatable jobs and worker (requires REDIS_URL). */
export async function startDurableJobQueue(): Promise<boolean> {
  if (!isRedisEnabled() || process.env.VITEST === "true" || queue) {
    return false;
  }

  try {
    queue = new Queue(JOB_QUEUE_NAME, { connection: connectionOptions() });
    await removeLegacyMetaReconciliationSchedule(queue);

    await queue.add(
      JOB_NAMES.LEAD_SCORING,
      {},
      { repeat: { every: 6 * 60 * 60 * 1000 }, jobId: JOB_NAMES.LEAD_SCORING },
    );
    await queue.add(
      JOB_NAMES.FOLLOWUP_REMINDERS,
      {},
      { repeat: { every: 2 * 60 * 1000 }, jobId: JOB_NAMES.FOLLOWUP_REMINDERS },
    );
    await queue.add(
      JOB_NAMES.SITE_VISIT_REMINDERS,
      {},
      { repeat: { every: 5 * 60 * 1000 }, jobId: JOB_NAMES.SITE_VISIT_REMINDERS },
    );
    await queue.add(
      JOB_NAMES.DAILY_FOLLOWUP,
      {},
      { repeat: { every: 15 * 60 * 1000 }, jobId: JOB_NAMES.DAILY_FOLLOWUP },
    );
    await queue.add(
      JOB_NAMES.REFRESH_SESSION_CLEANUP,
      {},
      { repeat: { every: 6 * 60 * 60 * 1000 }, jobId: JOB_NAMES.REFRESH_SESSION_CLEANUP },
    );
    await queue.add(
      JOB_NAMES.NA_POOL_RELEASE,
      {},
      { repeat: { every: 30 * 1000 }, jobId: JOB_NAMES.NA_POOL_RELEASE },
    );
    await queue.add(
      JOB_NAMES.AGE_OUT_NEW_LEADS,
      {},
      { repeat: { every: 5 * 60 * 1000 }, jobId: JOB_NAMES.AGE_OUT_NEW_LEADS },
    );
    await queue.add(
      JOB_NAMES.PURGE_EXPIRED_LEADS,
      {},
      { repeat: { every: 15 * 60 * 1000 }, jobId: JOB_NAMES.PURGE_EXPIRED_LEADS },
    );
    await queue.add(
      JOB_NAMES.PURGE_EXPIRED_TRACKING,
      {},
      // ~daily; 02:00 IST ≈ 20:30 UTC prior day — interval is sufficient and idempotent.
      { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: JOB_NAMES.PURGE_EXPIRED_TRACKING },
    );
    await queue.add(
      JOB_NAMES.TRACKING_HEALTH_EVAL,
      {},
      { repeat: { every: 5 * 60 * 1000 }, jobId: JOB_NAMES.TRACKING_HEALTH_EVAL },
    );
    await queue.add(
      JOB_NAMES.SLA_BREACH_SYNC,
      {},
      { repeat: { every: 15 * 60 * 1000 }, jobId: JOB_NAMES.SLA_BREACH_SYNC },
    );
    await queue.add(
      JOB_NAMES.PERSONAL_SIM_ESCALATION,
      {},
      { repeat: { every: 60 * 1000 }, jobId: JOB_NAMES.PERSONAL_SIM_ESCALATION },
    );
    await queue.add(
      JOB_NAMES.TASK_DUE_NOTIFICATIONS,
      {},
      { repeat: { every: 5 * 60 * 1000 }, jobId: JOB_NAMES.TASK_DUE_NOTIFICATIONS },
    );
    await queue.add(
      JOB_NAMES.META_CAPI_SEND,
      {},
      { repeat: { every: 2 * 60 * 1000 }, jobId: JOB_NAMES.META_CAPI_SEND },
    );
    await queue.add(
      JOB_NAMES.META_INSIGHTS_SYNC,
      {},
      { repeat: { every: 6 * 60 * 60 * 1000 }, jobId: JOB_NAMES.META_INSIGHTS_SYNC },
    );
    // Asset sync stays on the queue. Lead pulling + leadgen resubscribe run
    // in-process (see metaLeadContinuityJob) so a stalled worker cannot stop intake.
    await queue.add(
      JOB_NAMES.META_SYNC,
      {},
      { repeat: { every: 5 * 60 * 1000 }, jobId: JOB_NAMES.META_SYNC },
    );
    await queue.add(
      JOB_NAMES.META_TOKEN_REFRESH,
      {},
      { repeat: { every: 60 * 60 * 1000 }, jobId: JOB_NAMES.META_TOKEN_REFRESH },
    );

    queue.on("error", (error: Error) => {
      logger.error("BullMQ queue error", { message: error.message });
    });

    worker = new Worker(
      JOB_QUEUE_NAME,
      async (job: { name: string; data?: Record<string, unknown> }) => {
        await runJob(job.name, job.data);
      },
      {
        connection: connectionOptions(),
        // Graph asset sync can run for minutes. The 30s default lock marks the
        // job stalled and wedges the single worker, which also stops every other repeatable.
        lockDuration: 10 * 60 * 1000,
      },
    );

    worker.on("failed", (job: { name?: string } | undefined, error: Error) => {
      logger.error("Durable job failed", {
        name: job?.name,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    // Missing error handler = unhandled 'error' event = process crash
    worker.on("error", (error: Error) => {
      logger.error("BullMQ worker error", { message: error.message });
    });

    logger.info("BullMQ durable job queue started", { queue: JOB_QUEUE_NAME });
    return true;
  } catch (error) {
    await stopDurableJobQueue();
    logger.error("BullMQ startup failed; falling back to in-process schedulers", {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/** Drop the old 5-minute BullMQ lead scan so it cannot double-hit Graph next to the in-process loop. */
async function removeLegacyMetaReconciliationSchedule(activeQueue: Queue) {
  try {
    const repeatable = await activeQueue.getRepeatableJobs();
    for (const job of repeatable) {
      if (job.name !== JOB_NAMES.META_RECONCILIATION) continue;
      await activeQueue.removeRepeatableByKey(job.key);
      logger.info("Removed legacy Meta reconciliation schedule", { key: job.key });
    }
  } catch (error) {
    logger.warn("Failed to list legacy Meta reconciliation schedules", {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    await activeQueue.removeJobScheduler(JOB_NAMES.META_RECONCILIATION);
  } catch (error) {
    logger.warn("Failed to remove Meta reconciliation job scheduler", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function stopDurableJobQueue(): Promise<void> {
  await worker?.close();
  await queue?.close();
  worker = null;
  queue = null;
}

const DEFAULT_META_LEAD_OPTS: JobsOptions = {
  attempts: 5,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: 1_000,
  removeOnFail: 5_000,
};

/** Enqueue a Meta leadgen ingest job. Returns false when Redis/BullMQ is unavailable. */
export async function enqueueMetaLeadIngest(
  payload: MetaLeadIngestJobPayload,
  opts?: JobsOptions,
): Promise<boolean> {
  if (!queue) return false;
  const jobId = `meta-lead-${payload.change.leadgen_id}`;
  await queue.add(JOB_NAMES.META_WEBHOOK, payload, {
    ...DEFAULT_META_LEAD_OPTS,
    jobId,
    ...opts,
  });
  return true;
}

/** Enqueue an immediate CAPI flush (also runs on a 2-minute schedule). */
export async function enqueueMetaCapiSend(opts?: JobsOptions): Promise<boolean> {
  if (!queue) return false;
  await queue.add(JOB_NAMES.META_CAPI_SEND, {}, { ...opts });
  return true;
}
