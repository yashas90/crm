export type DataCentreCallDirection = "incoming" | "outgoing";

export type DataCentreIneligibilityReason =
  | "zero_duration"
  | "technical_failure"
  | "incoming"
  | "missed";

/**
 * A Data Centre handset row is stored on its own session.
 * Incoming and zero-duration outgoing rows are not eligible talk time and
 * cannot close an outbound escalation. Connected outgoing talk is eligible.
 */
export function dataCentreEvidencePlan(input: {
  direction: DataCentreCallDirection;
  durationSeconds: number;
  technicalFailure: boolean;
}): {
  eligible: boolean;
  ineligibilityReason: DataCentreIneligibilityReason | null;
  recordCall: boolean;
  resolveEscalation: boolean;
} {
  const duration = Math.max(0, Math.floor(input.durationSeconds));
  if (input.direction === "incoming") {
    return {
      eligible: false,
      ineligibilityReason: duration === 0 ? "missed" : "incoming",
      recordCall: true,
      resolveEscalation: false,
    };
  }
  if (input.technicalFailure) {
    return {
      eligible: false,
      ineligibilityReason: "technical_failure",
      recordCall: false,
      resolveEscalation: false,
    };
  }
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
    resolveEscalation: false,
  };
}
