import { describe, expect, it } from "vitest";
import {
  ACTIVE_QUALIFIED_STATUS,
  type VisitCandidate,
  decideFollowUpCompletion,
  decideQualification,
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
