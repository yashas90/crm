import { isEligibleUpcomingVisit } from "@propninja/types/site-visit-tracking";

/** Existing `lead_status` value for an active qualified lead. */
export const ACTIVE_QUALIFIED_STATUS = "qualified" as const;

export const COVERED_LEAD_STATUSES = ["qualified", "negotiation"] as const;

export function isCoveredLeadStatus(status: string | null | undefined): boolean {
  return status === "qualified" || status === "negotiation";
}

export type NextActionCode =
  | "NEXT_ACTION_REQUIRED"
  | "EXCEPTION_REASON_REQUIRED"
  | "EXCEPTION_NOT_SUPPORTED"
  | "EXCEPTION_DURATION_INVALID"
  | "EXCEPTION_ALREADY_ACTIVE"
  | "EXCEPTION_ASSIGNMENT_EPISODE_INVALID"
  | "DUPLICATE_FOLLOW_UP";

export class NextActionRequiredError extends Error {
  readonly code: NextActionCode;

  constructor(code: NextActionCode, message: string) {
    super(message);
    this.name = "NextActionRequiredError";
    this.code = code;
  }
}

export type VisitCandidate = {
  id?: string;
  leadId?: string | null;
  status: string;
  visitDate: string;
  visitTime: string;
  scheduledAt?: string | Date | null;
};

export type NextActionOk = {
  ok: true;
  satisfiedBy: "follow_up" | "site_visit" | "exception" | "existing_exception";
  visitId?: string;
  exception?: { reason: string; durationHours: number };
  /** When false, do not replace the stored follow-up with a non-future value. */
  persistRequestedFollowUp: boolean;
};

export type NextActionRejection = {
  ok: false;
  code: NextActionCode;
  message: string;
};

export type NextActionDecision = NextActionOk | NextActionRejection;

const BLANK_EXCEPTION_MESSAGE = "An exception reason cannot be blank.";
const DURATION_MESSAGE = "Exception duration must be a whole number of hours from 1 to 168.";
const QUALIFICATION_MESSAGE =
  "A qualified or negotiation lead needs a future follow-up, an upcoming scheduled site visit, or a temporary exception.";
const COMPLETION_MESSAGE =
  "Completing this follow-up needs a future follow-up, an upcoming scheduled site visit, or a temporary exception.";
const DUPLICATE_MESSAGE = "This follow-up completion was already recorded.";

export const DEFAULT_EXCEPTION_HOURS = 48;

export function parseExceptionRequest(input: {
  reason?: string | null;
  durationHours?: number | null;
}): NextActionRejection | { reason: string; durationHours: number } | null {
  const reasonProvided = input.reason !== undefined && input.reason !== null;
  if (!reasonProvided) return null;
  const reason = input.reason!.trim();
  if (reason.length === 0 || reason.length > 1000) {
    return { ok: false, code: "EXCEPTION_REASON_REQUIRED", message: BLANK_EXCEPTION_MESSAGE };
  }
  const duration = input.durationHours == null ? DEFAULT_EXCEPTION_HOURS : input.durationHours;
  if (!Number.isInteger(duration) || duration < 1 || duration > 168) {
    return { ok: false, code: "EXCEPTION_DURATION_INVALID", message: DURATION_MESSAGE };
  }
  return { reason, durationHours: duration };
}

export function isFutureFollowUp(
  value: string | Date | null | undefined,
  now = new Date(),
): boolean {
  if (value == null || value === "") return false;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(time) && time > now.getTime();
}

export function exceptionDecision(
  reason: string | null | undefined,
  durationHours?: number | null,
): NextActionDecision | null {
  const parsed = parseExceptionRequest({ reason, durationHours });
  if (!parsed) return null;
  if ("ok" in parsed) return parsed;
  return {
    ok: true,
    satisfiedBy: "exception",
    exception: parsed,
    persistRequestedFollowUp: false,
  };
}

/**
 * Non-complete follow-up update.
 * A future follow-up in the request is the saved next action, matching qualification
 * and completion. It does not also open an exception. An exception is opened only
 * when the request has a valid reason and no future follow-up.
 */
export function decideNonCompleteFollowUpUpdate(input: {
  requestedFollowUpAt: string | Date;
  exceptionReason?: string | null;
  exceptionDurationHours?: number | null;
  now?: Date;
}): NextActionDecision | null {
  const now = input.now ?? new Date();
  const parsed = parseExceptionRequest({
    reason: input.exceptionReason,
    durationHours: input.exceptionDurationHours,
  });
  if (parsed && "ok" in parsed) return parsed;
  if (isFutureFollowUp(input.requestedFollowUpAt, now)) {
    return { ok: true, satisfiedBy: "follow_up", persistRequestedFollowUp: true };
  }
  return exceptionDecision(input.exceptionReason, input.exceptionDurationHours);
}

export function eligibleVisitForLead(
  visits: VisitCandidate[],
  leadId: string,
  now = new Date(),
): VisitCandidate | null {
  return (
    visits.find(
      (visit) => isEligibleUpcomingVisit(visit, leadId, now) && visit.leadId === leadId,
    ) ?? null
  );
}

function rejection(code: NextActionCode, message: string): NextActionRejection {
  return { ok: false, code, message };
}

function needsCoveredNextAction(
  resultingStatus: string | undefined,
  previousStatus?: string | null,
): boolean {
  if (!isCoveredLeadStatus(resultingStatus)) return false;
  if (previousStatus == null) return true;
  return previousStatus !== resultingStatus;
}

function satisfyCovered(input: {
  followUpAt?: string | Date | null;
  visits?: VisitCandidate[];
  leadId: string;
  exceptionReason?: string | null;
  exceptionDurationHours?: number | null;
  hasEffectiveException?: boolean;
  now: Date;
  message: string;
}): NextActionDecision {
  const parsed = parseExceptionRequest({
    reason: input.exceptionReason,
    durationHours: input.exceptionDurationHours,
  });
  if (parsed && "ok" in parsed) return parsed;

  if (isFutureFollowUp(input.followUpAt, input.now)) {
    return { ok: true, satisfiedBy: "follow_up", persistRequestedFollowUp: true };
  }
  const visit = eligibleVisitForLead(input.visits ?? [], input.leadId, input.now);
  if (visit) {
    return {
      ok: true,
      satisfiedBy: "site_visit",
      visitId: visit.id,
      persistRequestedFollowUp: isFutureFollowUp(input.followUpAt, input.now),
    };
  }
  if (parsed && "reason" in parsed) {
    return {
      ok: true,
      satisfiedBy: "exception",
      exception: parsed,
      persistRequestedFollowUp: false,
    };
  }
  if (input.hasEffectiveException) {
    return { ok: true, satisfiedBy: "existing_exception", persistRequestedFollowUp: false };
  }
  return rejection("NEXT_ACTION_REQUIRED", input.message);
}

export function decideQualification(input: {
  resultingStatus: string | undefined;
  previousStatus?: string | null;
  followUpAt?: string | Date | null;
  visits?: VisitCandidate[];
  leadId: string;
  exceptionReason?: string | null;
  exceptionDurationHours?: number | null;
  hasEffectiveException?: boolean;
  now?: Date;
}): NextActionDecision | null {
  if (!needsCoveredNextAction(input.resultingStatus, input.previousStatus)) return null;
  return satisfyCovered({
    ...input,
    now: input.now ?? new Date(),
    message: QUALIFICATION_MESSAGE,
  });
}

export function decideFollowUpCompletion(input: {
  leadStatus: string;
  requestedFollowUpAt: string | Date;
  visits?: VisitCandidate[];
  leadId: string;
  exceptionReason?: string | null;
  exceptionDurationHours?: number | null;
  hasEffectiveException?: boolean;
  latestCompletedFollowUpAt?: string | null;
  now?: Date;
}): NextActionDecision {
  const now = input.now ?? new Date();
  const requestedIso = new Date(input.requestedFollowUpAt).toISOString();
  if (
    input.latestCompletedFollowUpAt &&
    new Date(input.latestCompletedFollowUpAt).toISOString() === requestedIso
  ) {
    return rejection("DUPLICATE_FOLLOW_UP", DUPLICATE_MESSAGE);
  }

  if (!isCoveredLeadStatus(input.leadStatus)) {
    return { ok: true, satisfiedBy: "follow_up", persistRequestedFollowUp: true };
  }

  return satisfyCovered({
    followUpAt: input.requestedFollowUpAt,
    visits: input.visits,
    leadId: input.leadId,
    exceptionReason: input.exceptionReason,
    exceptionDurationHours: input.exceptionDurationHours,
    hasEffectiveException: input.hasEffectiveException,
    now,
    message: COMPLETION_MESSAGE,
  });
}

export function assertNextAction(decision: NextActionDecision | null): void {
  if (decision && !decision.ok) {
    throw new NextActionRequiredError(decision.code, decision.message);
  }
}
