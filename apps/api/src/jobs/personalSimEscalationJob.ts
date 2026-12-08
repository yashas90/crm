import { runExclusiveJob } from "../lib/jobExecutionLock.js";
import { logger } from "../lib/logger.js";
import {
  evaluatePersonalSimEscalations,
  expirePersonalSimSessions,
} from "../services/personalSimCallingService.js";

const INTERVAL_MS = 60 * 1000;
let timer: ReturnType<typeof setInterval> | undefined;

export async function syncPersonalSimEscalations() {
  return runExclusiveJob("personal-sim-escalation", async () => {
    await expirePersonalSimSessions();
    const result = await evaluatePersonalSimEscalations();
    if (result.notified > 0) {
      logger.info("Personal SIM escalation notices recorded", result);
    }
    return result;
  });
}

export function startPersonalSimEscalationJob() {
  if (timer) return;
  timer = setInterval(() => {
    void syncPersonalSimEscalations().catch((err) => {
      logger.warn("Personal SIM escalation evaluation failed", {
        err: err instanceof Error ? err.message : String(err),
      });
    });
  }, INTERVAL_MS);
  timer.unref();
}
