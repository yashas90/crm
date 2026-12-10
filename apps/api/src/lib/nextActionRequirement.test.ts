import { describe, expect, it } from "vitest";
import {
  ACTIVE_QUALIFIED_STATUS,
  type VisitCandidate,
  decideFollowUpCompletion,
  decideNonCompleteFollowUpUpdate,
  decideQualification,
  exceptionDecision,
  isFutureFollowUp,
} from "./nextActionRequirement.js";

const NOW = new Date("2026-12-04T10:00:00.000Z");
const FUTURE = "2026-12-04T10:00:01.000Z";
const PAST = "2026-12-04T09:59:59.000Z";
const LEAD = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";

function visit(overrides: Partial<VisitCandidate> = {}): VisitCandidate {
  return {
    id: "visit-1",
    leadId: LEAD,
    status: "scheduled",
    visitDate: "2026-12-10",
    visitTime: "11:00",
    ...overrides,
  };
}

describe("next action boundary", () => {
  it("treats the exact server instant as not a future follow-up", () => {
    expect(isFutureFollowUp(NOW, NOW)).toBe(false);
    expect(isFutureFollowUp(FUTURE, NOW)).toBe(true);
    expect(isFutureFollowUp(PAST, NOW)).toBe(false);
  });

  it("rejects a visit that starts at the exact server instant", () => {
    const decision = decideQualification({
      resultingStatus: ACTIVE_QUALIFIED_STATUS,
      previousStatus: "contacted",
      leadId: LEAD,
      visits: [
        visit({ scheduledAt: NOW.toISOString(), visitDate: "2026-12-04", visitTime: "15:30" }),
      ],
      now: NOW,
    });
    expect(decision?.ok).toBe(false);
  });
});

describe("qualification", () => {
  it("accepts a future follow-up", () => {
    const decision = decideQualification({
      resultingStatus: "qualified",
      previousStatus: "contacted",
      followUpAt: FUTURE,
      leadId: LEAD,
      now: NOW,
    });
    expect(decision).toMatchObject({ ok: true, satisfiedBy: "follow_up" });
  });

  it("rejects qualification without a next action", () => {
    const decision = decideQualification({
      resultingStatus: "qualified",
      previousStatus: "new",
      leadId: LEAD,
      now: NOW,
    });
    expect(decision).toMatchObject({ ok: false, code: "NEXT_ACTION_REQUIRED" });
  });

  it("accepts an eligible upcoming site visit", () => {
    const decision = decideQualification({
      resultingStatus: "qualified",
      previousStatus: "contacted",
      leadId: LEAD,
      visits: [visit()],
      now: NOW,
    });
    expect(decision).toMatchObject({ ok: true, satisfiedBy: "site_visit", visitId: "visit-1" });
  });

  it("rejects cancelled, completed, and past visits", () => {
    for (const status of [
      "cancelled",
      "completed",
      "no_show",
      "checked_in",
      "in_progress",
      "rescheduled",
    ]) {
      const decision = decideQualification({
        resultingStatus: "qualified",
        previousStatus: "contacted",
        leadId: LEAD,
        visits: [visit({ status })],
        now: NOW,
      });
      expect(decision?.ok).toBe(false);
    }
    const past = decideQualification({
      resultingStatus: "qualified",
      previousStatus: "contacted",
      leadId: LEAD,
      visits: [visit({ scheduledAt: PAST })],
      now: NOW,
    });
    expect(past?.ok).toBe(false);
  });

  it("does not accept another lead's visit", () => {
    const decision = decideQualification({
      resultingStatus: "qualified",
      previousStatus: "contacted",
      leadId: LEAD,
      visits: [visit({ leadId: OTHER })],
      now: NOW,
    });
    expect(decision).toMatchObject({ ok: false, code: "NEXT_ACTION_REQUIRED" });
  });

  it("rejects a blank exception and does not treat a reason as stored", () => {
    expect(
      decideQualification({
        resultingStatus: "qualified",
        previousStatus: "contacted",
        leadId: LEAD,
        exceptionReason: "   ",
        followUpAt: FUTURE,
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "EXCEPTION_REASON_REQUIRED" });
    expect(
      decideQualification({
        resultingStatus: "qualified",
        previousStatus: "contacted",
        leadId: LEAD,
        exceptionReason: "Customer asked to pause",
        followUpAt: PAST,
        now: NOW,
      }),
    ).toMatchObject({ ok: true, satisfiedBy: "exception" });
  });

  it("requires a next action when moving from qualified to negotiation", () => {
    expect(
      decideQualification({
        resultingStatus: "negotiation",
        previousStatus: "qualified",
        leadId: LEAD,
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "NEXT_ACTION_REQUIRED" });
  });

  it("does not enforce when the lead is not being qualified", () => {
    expect(
      decideQualification({
        resultingStatus: "contacted",
        previousStatus: "new",
        leadId: LEAD,
        now: NOW,
      }),
    ).toBeNull();
    expect(
      decideQualification({
        resultingStatus: "qualified",
        previousStatus: "qualified",
        leadId: LEAD,
        now: NOW,
      }),
    ).toBeNull();
  });
});

describe("follow-up completion", () => {
  it("accepts a future follow-up for a qualified lead", () => {
    expect(
      decideFollowUpCompletion({
        leadStatus: "qualified",
        requestedFollowUpAt: FUTURE,
        leadId: LEAD,
        now: NOW,
      }),
    ).toMatchObject({ ok: true, satisfiedBy: "follow_up", persistRequestedFollowUp: true });
  });

  it("rejects a past follow-up with no visit", () => {
    expect(
      decideFollowUpCompletion({
        leadStatus: "qualified",
        requestedFollowUpAt: PAST,
        leadId: LEAD,
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "NEXT_ACTION_REQUIRED" });
    expect(
      decideFollowUpCompletion({
        leadStatus: "qualified",
        requestedFollowUpAt: NOW,
        leadId: LEAD,
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "NEXT_ACTION_REQUIRED" });
  });

  it("accepts an eligible upcoming visit and does not store the past time", () => {
    expect(
      decideFollowUpCompletion({
        leadStatus: "qualified",
        requestedFollowUpAt: PAST,
        visits: [visit()],
        leadId: LEAD,
        now: NOW,
      }),
    ).toMatchObject({ ok: true, satisfiedBy: "site_visit", persistRequestedFollowUp: false });
  });

  it("rejects another lead's follow-up time only when the visit belongs elsewhere", () => {
    expect(
      decideFollowUpCompletion({
        leadStatus: "qualified",
        requestedFollowUpAt: PAST,
        visits: [visit({ leadId: OTHER, id: "other-visit" })],
        leadId: LEAD,
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "NEXT_ACTION_REQUIRED" });
  });

  it("rejects blank and unsupported exceptions without completing", () => {
    expect(
      decideFollowUpCompletion({
        leadStatus: "qualified",
        requestedFollowUpAt: FUTURE,
        leadId: LEAD,
        exceptionReason: "",
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "EXCEPTION_REASON_REQUIRED" });
    expect(
      decideFollowUpCompletion({
        leadStatus: "qualified",
        requestedFollowUpAt: PAST,
        leadId: LEAD,
        exceptionReason: "Travelling",
        now: NOW,
      }),
    ).toMatchObject({ ok: true, satisfiedBy: "exception" });
  });

  it("rejects a repeated completion of the same next time", () => {
    expect(
      decideFollowUpCompletion({
        leadStatus: "qualified",
        requestedFollowUpAt: FUTURE,
        latestCompletedFollowUpAt: FUTURE,
        leadId: LEAD,
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "DUPLICATE_FOLLOW_UP" });
  });

  it("does not block completion of a lead that is not qualified", () => {
    expect(
      decideFollowUpCompletion({
        leadStatus: "contacted",
        requestedFollowUpAt: PAST,
        leadId: LEAD,
        now: NOW,
      }).ok,
    ).toBe(true);
  });
});

describe("exception decision on a follow-up update", () => {
  it("persists a valid reason instead of dropping it", () => {
    expect(exceptionDecision("Rehearsal window", 48)).toMatchObject({
      ok: true,
      satisfiedBy: "exception",
      exception: { reason: "Rehearsal window", durationHours: 48 },
      persistRequestedFollowUp: false,
    });
  });

  it("uses the default duration when hours are omitted", () => {
    expect(exceptionDecision("Coverage gap")).toMatchObject({
      ok: true,
      satisfiedBy: "exception",
      exception: { reason: "Coverage gap", durationHours: 48 },
    });
  });

  it("returns no decision when the client did not send a reason", () => {
    expect(exceptionDecision(undefined)).toBeNull();
    expect(exceptionDecision(null)).toBeNull();
  });

  it("rejects a blank reason", () => {
    expect(exceptionDecision("   ")).toMatchObject({
      ok: false,
      code: "EXCEPTION_REASON_REQUIRED",
    });
  });

  it("rejects a duration outside 1 to 168 hours", () => {
    expect(exceptionDecision("Coverage gap", 0)).toMatchObject({
      ok: false,
      code: "EXCEPTION_DURATION_INVALID",
    });
    expect(exceptionDecision("Coverage gap", 169)).toMatchObject({
      ok: false,
      code: "EXCEPTION_DURATION_INVALID",
    });
    expect(exceptionDecision("Coverage gap", 168)).toMatchObject({
      ok: true,
      exception: { durationHours: 168 },
    });
  });
});

describe("non-complete follow-up update", () => {
  it("saves a future follow-up and does not open an exception beside it", () => {
    expect(
      decideNonCompleteFollowUpUpdate({
        requestedFollowUpAt: FUTURE,
        exceptionReason: "Rehearsal window",
        exceptionDurationHours: 48,
        now: NOW,
      }),
    ).toMatchObject({ ok: true, satisfiedBy: "follow_up", persistRequestedFollowUp: true });
  });

  it("opens an exception only when the request has no future follow-up", () => {
    expect(
      decideNonCompleteFollowUpUpdate({
        requestedFollowUpAt: PAST,
        exceptionReason: "Rehearsal window",
        now: NOW,
      }),
    ).toMatchObject({
      ok: true,
      satisfiedBy: "exception",
      exception: { reason: "Rehearsal window", durationHours: 48 },
      persistRequestedFollowUp: false,
    });
  });

  it("rejects a blank reason before saving a future follow-up", () => {
    expect(
      decideNonCompleteFollowUpUpdate({
        requestedFollowUpAt: FUTURE,
        exceptionReason: "   ",
        now: NOW,
      }),
    ).toMatchObject({ ok: false, code: "EXCEPTION_REASON_REQUIRED" });
  });

  it("keeps a plain future follow-up when no reason was sent", () => {
    expect(
      decideNonCompleteFollowUpUpdate({
        requestedFollowUpAt: FUTURE,
        now: NOW,
      }),
    ).toMatchObject({ ok: true, satisfiedBy: "follow_up", persistRequestedFollowUp: true });
    expect(
      decideNonCompleteFollowUpUpdate({
        requestedFollowUpAt: PAST,
        now: NOW,
      }),
    ).toBeNull();
  });
});
