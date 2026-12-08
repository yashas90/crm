import { isRedisEnabled } from "./redis.js";

/**
 * Deterministic scheduler ownership for Phase 1B.
 *
 * - `auto` (default): BullMQ when REDIS_URL is set, otherwise in-process legacy timers
 * - `bullmq`: require Redis; do not start overlapping legacy schedules
 * - `legacy`: in-process only (ignore Redis for scheduling ownership)
 * - `disabled`: do not start background schedulers
 */
export type SchedulerMode = "auto" | "bullmq" | "legacy" | "disabled";

export type ResolvedSchedulerPlan = {
  configuredMode: SchedulerMode;
  activeMode: "bullmq" | "legacy" | "disabled";
  /** Attempt BullMQ durable queue registration. */
  useBullmq: boolean;
  /** Start in-process timers for jobs that BullMQ also owns (must be false when BullMQ owns them). */
  startOverlappingLegacy: boolean;
  /** Start in-process-only jobs (WhatsApp blaster, contact pool, approval, leaderboard). */
  startInProcessOnlyJobs: boolean;
  /** Meta lead continuity (independent of Redis; skipped only when disabled). */
  startMetaContinuity: boolean;
  error?: string;
};

const VALID_MODES = new Set<SchedulerMode>(["auto", "bullmq", "legacy", "disabled"]);

export function parseSchedulerMode(raw: string | undefined): SchedulerMode {
  const value = (raw ?? "auto").trim().toLowerCase();
  if (VALID_MODES.has(value as SchedulerMode)) {
    return value as SchedulerMode;
  }
  return "auto";
}

/**
 * Resolve which schedulers may start. Invalid `bullmq` without Redis fails closed
 * (disabled) rather than silently overlapping legacy timers.
 */
export function resolveSchedulerPlan(
  rawMode?: string,
  options?: { redisEnabled?: boolean; vitest?: boolean },
): ResolvedSchedulerPlan {
  const configuredMode = parseSchedulerMode(rawMode);
  const redisEnabled = options?.redisEnabled ?? isRedisEnabled();
  const vitest = options?.vitest ?? process.env.VITEST === "true";

  if (vitest || configuredMode === "disabled") {
    return {
      configuredMode: vitest ? configuredMode : "disabled",
      activeMode: "disabled",
      useBullmq: false,
      startOverlappingLegacy: false,
      startInProcessOnlyJobs: false,
      startMetaContinuity: false,
    };
  }

  if (configuredMode === "legacy") {
    return {
      configuredMode,
      activeMode: "legacy",
      useBullmq: false,
      startOverlappingLegacy: true,
      startInProcessOnlyJobs: true,
      startMetaContinuity: true,
    };
  }

  if (configuredMode === "bullmq") {
    if (!redisEnabled) {
      return {
        configuredMode,
        activeMode: "disabled",
        useBullmq: false,
        startOverlappingLegacy: false,
        startInProcessOnlyJobs: false,
        startMetaContinuity: false,
        error:
          "SCHEDULER_MODE=bullmq requires REDIS_URL; refusing to start overlapping legacy jobs",
      };
    }
    return {
      configuredMode,
      activeMode: "bullmq",
      useBullmq: true,
      startOverlappingLegacy: false,
      startInProcessOnlyJobs: true,
      startMetaContinuity: true,
    };
  }

  // auto
  if (redisEnabled) {
    return {
      configuredMode: "auto",
      activeMode: "bullmq",
      useBullmq: true,
      startOverlappingLegacy: false,
      startInProcessOnlyJobs: true,
      startMetaContinuity: true,
    };
  }

  return {
    configuredMode: "auto",
    activeMode: "legacy",
    useBullmq: false,
    startOverlappingLegacy: true,
    startInProcessOnlyJobs: true,
    startMetaContinuity: true,
  };
}

/** Jobs registered by both BullMQ and the former dual-start path. */
export const BULLMQ_OVERLAP_JOB_IDS = [
  "age-out-new-leads",
  "purge-expired-leads",
  "purge-expired-tracking",
  "tracking-health-eval",
  "sla-breach-sync",
  "personal-sim-escalation",
  "task-due-notifications",
] as const;

/** In-process only (not registered on the BullMQ repeatable set). */
export const IN_PROCESS_ONLY_JOB_IDS = [
  "whatsapp-blaster",
  "contact-pool",
  "approval",
  "leaderboard",
] as const;
