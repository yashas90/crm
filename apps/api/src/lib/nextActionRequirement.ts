import { isEligibleUpcomingVisit } from "@propninja/types/site-visit-tracking";

/** Existing `lead_status` value for an active qualified lead. Negotiation is a later status. */
export const ACTIVE_QUALIFIED_STATUS = "qualified" as const;

export type NextActionCode =
  | "NEXT_ACTION_REQUIRED"
  | "EXCEPTION_REASON_REQUIRED"
  | "EXCEPTION_NOT_SUPPORTED"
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
  satisfiedBy: "follow_up" | "site_visit";
  visitId?: string;
  /** When false, do not replace the stored follow-up with a non-future value. */
  persistRequestedFollowUp: boolean;
};

export type NextActionRejection = {
  ok: false;
  code: NextActionCode;
  message: string;
};

export type NextActionDecision = NextActionOk | NextActionRejection;

const QUALIFICATION_MESSAGE =
  "A qualified lead needs a future follow-up or an upcoming scheduled site visit.";
const COMPLETION_MESSAGE =
  "Completing this follow-up needs a future follow-up or an upcoming scheduled site visit.";
const BLANK_EXCEPTION_MESSAGE = "An exception reason cannot be blank.";
const UNSUPPORTED_EXCEPTION_MESSAGE =
  "Exception reasons are not saved yet. A durable exception record has not been approved.";
const DUPLICATE_MESSAGE = "This follow-up completion was already recorded.";

export function isFutureFollowUp(
  value: string | Date | null | undefined,
  now = new Date(),
): boolean {
  if (value == null || value === "") return false;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(time) && time > now.getTime();
}

export function exceptionDecision(reason: string | null | undefined): NextActionRejection | null {
  if (reason === undefined || reason === null) return null;
  if (reason.trim().length === 0) {
    return { ok: false, code: "EXCEPTION_REASON_REQUIRED", message: BLANK_EXCEPTION_MESSAGE };
  }
  return { ok: false, code: "EXCEPTION_NOT_SUPPORTED", message: UNSUPPORTED_EXCEPTION_MESSAGE };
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

export function decideQualification(input: {
  resultingStatus: string | undefined;
  previousStatus?: string | null;
  followUpAt?: string | Date | null;
  visits?: VisitCandidate[];
  leadId: string;
  exceptionReason?: string | null;
  now?: Date;
}): NextActionDecision | null {
  if (input.resultingStatus !== ACTIVE_QUALIFIED_STATUS) return null;
  if (input.previousStatus === ACTIVE_QUALIFIED_STATUS) return null;

  const exception = exceptionDecision(input.exceptionReason);
  if (exception) return exception;

  const now = input.now ?? new Date();
  if (isFutureFollowUp(input.followUpAt, now)) {
    return { ok: true, satisfiedBy: "follow_up", persistRequestedFollowUp: true };
  }
  const visit = eligibleVisitForLead(input.visits ?? [], input.leadId, now);
  if (visit) {
    return {
      ok: true,
      satisfiedBy: "site_visit",
      visitId: visit.id,
      persistRequestedFollowUp: isFutureFollowUp(input.followUpAt, now),
    };
  }
  return rejection("NEXT_ACTION_REQUIRED", QUALIFICATION_MESSAGE);
}

export function decideFollowUpCompletion(input: {
  leadStatus: string;
  requestedFollowUpAt: string | Date;
  visits?: VisitCandidate[];
  leadId: string;
  exceptionReason?: string | null;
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

  if (input.leadStatus !== ACTIVE_QUALIFIED_STATUS) {
    return { ok: true, satisfiedBy: "follow_up", persistRequestedFollowUp: true };
  }

  const exception = exceptionDecision(input.exceptionReason);
  if (exception) return exception;

  if (isFutureFollowUp(input.requestedFollowUpAt, now)) {
    return { ok: true, satisfiedBy: "follow_up", persistRequestedFollowUp: true };
  }
  const visit = eligibleVisitForLead(input.visits ?? [], input.leadId, now);
  if (visit) {
    return {
      ok: true,
      satisfiedBy: "site_visit",
      visitId: visit.id,
      persistRequestedFollowUp: false,
    };
  }
  return rejection("NEXT_ACTION_REQUIRED", COMPLETION_MESSAGE);
}

export function assertNextAction(decision: NextActionDecision | null): void {
  if (decision && !decision.ok) {
    throw new NextActionRequiredError(decision.code, decision.message);
  }
}
