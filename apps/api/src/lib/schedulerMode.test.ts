import { describe, expect, it } from "vitest";
import {
  BULLMQ_OVERLAP_JOB_IDS,
  IN_PROCESS_ONLY_JOB_IDS,
  parseSchedulerMode,
  resolveSchedulerPlan,
} from "./schedulerMode.js";

describe("schedulerMode", () => {
  it("defaults invalid values to auto", () => {
    expect(parseSchedulerMode(undefined)).toBe("auto");
    expect(parseSchedulerMode("nope")).toBe("auto");
  });

  it("disables all schedulers when mode is disabled", () => {
    const plan = resolveSchedulerPlan("disabled", { redisEnabled: true, vitest: false });
    expect(plan.activeMode).toBe("disabled");
    expect(plan.useBullmq).toBe(false);
    expect(plan.startOverlappingLegacy).toBe(false);
    expect(plan.startMetaContinuity).toBe(false);
  });

  it("disables schedulers under Vitest by default", () => {
    const plan = resolveSchedulerPlan("auto", { redisEnabled: true, vitest: true });
    expect(plan.activeMode).toBe("disabled");
  });

  it("uses BullMQ ownership without overlapping legacy when Redis is present (auto)", () => {
    const plan = resolveSchedulerPlan("auto", { redisEnabled: true, vitest: false });
    expect(plan.activeMode).toBe("bullmq");
    expect(plan.useBullmq).toBe(true);
    expect(plan.startOverlappingLegacy).toBe(false);
    expect(plan.startInProcessOnlyJobs).toBe(true);
    expect(plan.startMetaContinuity).toBe(true);
  });

  it("uses legacy when Redis is absent (auto)", () => {
    const plan = resolveSchedulerPlan("auto", { redisEnabled: false, vitest: false });
    expect(plan.activeMode).toBe("legacy");
    expect(plan.startOverlappingLegacy).toBe(true);
  });

  it("fails closed when bullmq is required without Redis", () => {
    const plan = resolveSchedulerPlan("bullmq", { redisEnabled: false, vitest: false });
    expect(plan.activeMode).toBe("disabled");
    expect(plan.error).toMatch(/REDIS_URL/);
  });

  it("registers personal SIM escalation once, beside the existing SLA job", () => {
    expect(BULLMQ_OVERLAP_JOB_IDS).toContain("personal-sim-escalation");
    expect(BULLMQ_OVERLAP_JOB_IDS).toContain("sla-breach-sync");
    expect(IN_PROCESS_ONLY_JOB_IDS).not.toContain("personal-sim-escalation");
    const bull = resolveSchedulerPlan("auto", { redisEnabled: true, vitest: false });
    const legacy = resolveSchedulerPlan("auto", { redisEnabled: false, vitest: false });
    expect(bull.useBullmq && bull.startOverlappingLegacy).toBe(false);
    expect(legacy.useBullmq && legacy.startOverlappingLegacy).toBe(false);
  });

  it("forces legacy even when Redis is configured", () => {
    const plan = resolveSchedulerPlan("legacy", { redisEnabled: true, vitest: false });
    expect(plan.activeMode).toBe("legacy");
    expect(plan.useBullmq).toBe(false);
    expect(plan.startOverlappingLegacy).toBe(true);
  });
});
