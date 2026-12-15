import { MIN_TALK_SECONDS } from "@propninja/types/call-metrics";

export type PersonalSimIneligibilityReason =
  | "zero_duration"
  | "technical_failure"
  | "previous_episode";

/**
 * Reporting and verified-contact are different decisions.
 * A recorded outgoing attempt is an operational call even at 0–2 seconds.
 * Verified contact and escalation require connected talk of at least 3 seconds.
 * The evidence check still requires `eligible = true` whenever duration is above 0.
 */
export function personalSimOperationalPlan(input: {
  currentEpisode: boolean;
  previousEpisode: boolean;
  durationSeconds: number;
  technicalFailure: boolean;
}): {
  eligible: boolean;
  ineligibilityReason: PersonalSimIneligibilityReason | null;
  recordCall: boolean;
  resolveEscalation: boolean;
} {
  if (input.previousEpisode) {
    return {
      eligible: false,
      ineligibilityReason: "previous_episode",
      recordCall: false,
      resolveEscalation: false,
    };
  }
  if (!input.currentEpisode || input.technicalFailure) {
    return {
      eligible: false,
      ineligibilityReason: input.technicalFailure ? "technical_failure" : null,
      recordCall: false,
      resolveEscalation: false,
    };
  }
  const duration = Math.max(0, Math.floor(input.durationSeconds));
  if (duration === 0) {
    return {
      eligible: false,
      ineligibilityReason: "zero_duration",
      recordCall: true,
      resolveEscalation: false,
    };
  }
  return {
    eligible: true,
    ineligibilityReason: null,
    recordCall: true,
    resolveEscalation: duration >= MIN_TALK_SECONDS,
  };
}
