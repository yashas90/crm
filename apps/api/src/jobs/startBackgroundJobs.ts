import { db } from "../lib/db.js";
import { clearAllIpBlocks, clearExpiredIpBlocks } from "../lib/ipBlocklist.js";
import { startDurableJobQueue } from "../lib/jobQueue.js";
import { logger } from "../lib/logger.js";
import { clearAllLoginRateLimits } from "../lib/loginBruteForce.js";
import { clearAllRateLimits, pruneExpiredRateLimitBuckets } from "../lib/rateLimitStore.js";
import {
  BULLMQ_OVERLAP_JOB_IDS,
  IN_PROCESS_ONLY_JOB_IDS,
  resolveSchedulerPlan,
} from "../lib/schedulerMode.js";
import { pruneSecurityWindows } from "../middleware/securityMonitoring.js";
import { syncPagesFormsAndSubscribe } from "../services/metaPageSyncService.js";
import { purgeExpiredRefreshSessions } from "../services/refreshTokenService.js";
import { startAgeOutNewLeadsJob } from "./ageOutNewLeadsJob.js";
import { startApprovalJob } from "./approvalJob.js";
import { startContactPoolJob } from "./contactPoolJob.js";
import { startDailyFollowUpJobs } from "./dailyFollowUpJob.js";
import { startFollowupReminderJob } from "./followUpReminderJob.js";
import { startLeadScoringJob } from "./leadScoringJob.js";
import { startLeaderboardJob } from "./leaderboardJob.js";
import { startMetaLeadContinuity } from "./metaLeadContinuityJob.js";
import { startNaPoolJob } from "./naPoolJob.js";
import { startPersonalSimEscalationJob } from "./personalSimEscalationJob.js";
import { startPurgeExpiredLeadsJob } from "./purgeExpiredLeadsJob.js";
import { startPurgeExpiredTrackingJob } from "./purgeExpiredTrackingJob.js";
import { reclassifyZeroDurationAnsweredCalls } from "./reclassifyZeroDurationCalls.js";
import { startSiteVisitReminderJob } from "./siteVisitReminderJob.js";
import { startSlaBreachJob } from "./slaBreachJob.js";
import { startTaskDueNotificationJob } from "./taskDueNotificationJob.js";
import { startTrackingHealthJob } from "./trackingHealthJob.js";
import { startWhatsAppBlasterJob } from "./whatsappBlasterJob.js";

function startInProcessOnlyJobs() {
  startWhatsAppBlasterJob();
  startContactPoolJob();
  startApprovalJob();
  startLeaderboardJob();
}

function startOverlappingLegacyJobs() {
  startAgeOutNewLeadsJob();
  startPurgeExpiredLeadsJob();
  startPurgeExpiredTrackingJob();
  startTrackingHealthJob();
  startSlaBreachJob();
  startPersonalSimEscalationJob();
  startTaskDueNotificationJob();
}

function startLegacyExclusiveJobs() {
  startFollowupReminderJob();
  startSiteVisitReminderJob();
  startLeadScoringJob();
  startDailyFollowUpJobs();
  startNaPoolJob();
  setInterval(
    () => {
      void syncPagesFormsAndSubscribe().catch((err) => {
        logger.warn("In-process Meta asset sync failed", {
          err: err instanceof Error ? err.message : String(err),
        });
      });
    },
    5 * 60 * 1000,
  ).unref();
  setInterval(
    () => {
      void purgeExpiredRefreshSessions(db).catch((err) => {
        logger.warn("Refresh session cleanup failed", {
          err: err instanceof Error ? err.message : String(err),
        });
      });
    },
    6 * 60 * 60 * 1000,
  );
}

function startMemoryPruneTimers() {
  const PRUNE_INTERVAL = 15 * 60 * 1000;
  setInterval(() => {
    pruneSecurityWindows();
    pruneExpiredRateLimitBuckets();
    clearExpiredIpBlocks();
  }, PRUNE_INTERVAL).unref();
}

/** Use BullMQ when Redis is configured; otherwise fall back to in-process timers. */
export async function startBackgroundJobs() {
  const clearedBlocks = await clearAllIpBlocks();
  if (clearedBlocks > 0) {
    logger.info("Cleared stale IP blocks on startup", { clearedBlocks });
  }

  const clearedRateLimits = clearAllRateLimits();
  const clearedLoginLimits = clearAllLoginRateLimits();
  if (clearedRateLimits > 0 || clearedLoginLimits > 0) {
    logger.info("Cleared stale rate-limit counters on startup", {
      clearedRateLimits,
      clearedLoginLimits,
    });
  }

  const plan = resolveSchedulerPlan(process.env.SCHEDULER_MODE);
  logger.info("Scheduler ownership plan", {
    configuredMode: plan.configuredMode,
    activeMode: plan.activeMode,
    useBullmq: plan.useBullmq,
    startOverlappingLegacy: plan.startOverlappingLegacy,
    startInProcessOnlyJobs: plan.startInProcessOnlyJobs,
    startMetaContinuity: plan.startMetaContinuity,
    bullmqOverlapJobIds: BULLMQ_OVERLAP_JOB_IDS,
    inProcessOnlyJobIds: IN_PROCESS_ONLY_JOB_IDS,
    error: plan.error,
  });

  if (plan.error) {
    logger.error("Scheduler configuration refused", { error: plan.error });
  }

  if (plan.activeMode === "disabled") {
    logger.info("Background job schedulers disabled");
    return;
  }

  void reclassifyZeroDurationAnsweredCalls().catch((err) => {
    logger.warn("Zero-duration call reclassify failed", {
      err: err instanceof Error ? err.message : String(err),
    });
  });

  // Meta lead intake must not depend on Redis. Kept independent so a stalled
  // BullMQ worker cannot stop webhook-driven lead pull continuity.
  if (plan.startMetaContinuity) {
    startMetaLeadContinuity();
  }

  if (plan.useBullmq) {
    const durable = await startDurableJobQueue();
    if (durable) {
      logger.info("Background jobs running via BullMQ + Redis (no overlapping legacy schedules)", {
        overlapJobsOwnedByBullmq: BULLMQ_OVERLAP_JOB_IDS,
      });
      if (plan.startInProcessOnlyJobs) {
        startInProcessOnlyJobs();
      }
      startMemoryPruneTimers();
      return;
    }

    // BullMQ startup failed. Fail closed when SCHEDULER_MODE=bullmq; otherwise
    // fall back to full legacy ownership so operations continue without Redis.
    if (plan.configuredMode === "bullmq") {
      logger.error(
        "BullMQ startup failed under SCHEDULER_MODE=bullmq; not starting legacy overlap",
      );
      return;
    }
    logger.warn("BullMQ startup failed; falling back to full in-process legacy schedulers");
  }

  startLegacyExclusiveJobs();
  startOverlappingLegacyJobs();
  if (plan.startInProcessOnlyJobs) {
    startInProcessOnlyJobs();
  }
  startMemoryPruneTimers();
  logger.info("Background jobs running via in-process legacy schedulers");
}
