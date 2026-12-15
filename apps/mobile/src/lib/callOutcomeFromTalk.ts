import { hasMeasurableTalk } from "@propninja/types/call-metrics";
import type { CallOutcome } from "@propninja/types/enums";

/** Connected talk time only — ring/wall-clock must not be passed here. */
export function outcomeFromTalkSeconds(seconds: number): CallOutcome {
  return hasMeasurableTalk(seconds) ? "answered" : "no_answer";
}

export type NativeCallRead = {
  kind: "unavailable" | "permission_denied" | "read_failed" | "no_match" | "ambiguous" | "outgoing";
  durationSeconds?: number;
  callLogId?: string;
};

export type AutoLogDecision =
  | { log: false; reason: NativeCallRead["kind"] | "zero_duration" }
  | { log: true; durationSeconds: number; outcome: CallOutcome };

/**
 * A missing, failed, or ambiguous read does not become an operational call.
 * An outgoing row the handset recorded counts, including 0–2 seconds, as not connected.
 * Connected talk still starts at 3 seconds. A cancelled dialer has no outgoing row.
 */
export function decideAutoLog(read: NativeCallRead): AutoLogDecision {
  if (read.kind !== "outgoing") return { log: false, reason: read.kind };
  const durationSeconds = Math.round(read.durationSeconds ?? 0);
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
    return { log: false, reason: "zero_duration" };
  }
  return {
    log: true,
    durationSeconds,
    outcome: outcomeFromTalkSeconds(durationSeconds),
  };
}
