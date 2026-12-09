import { describe, expect, it } from "vitest";
import {
  assertBookingCreator,
  assertSafeInr,
  bookingPeriodTotals,
  confirmedAchievementCount,
  confirmedBookingsForOwner,
  confirmedSalesBookingCount,
  normalizeUnitReference,
  planCancellation,
  rejectDuplicateSubmission,
  resolveSubmissionRetry,
  snapshotSalesOwner,
  validateSubmissionKey,
} from "./bookingAttribution.js";

const month = ["2026-12-01", "2026-12-31"] as const;

describe("booking attribution", () => {
  it("snapshots the lead assignee and keeps the creator separate", () => {
    const result = snapshotSalesOwner({
      actorUserId: "manager",
      actorName: "Manager",
      leadAssignedTo: "executive",
      leadOwnerName: "Executive",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.createdByUserId).toBe("manager");
    expect(result.snapshot.salesOwnerUserId).toBe("executive");
  });

  it("refuses confirmation when the lead has no assignee", () => {
    const result = snapshotSalesOwner({
      actorUserId: "manager",
      actorName: "Manager",
      leadAssignedTo: null,
      leadOwnerName: null,
    });
    expect(result).toEqual({ ok: false, code: "LEAD_UNASSIGNED" });
  });

  it("drops a cancelled booking from the original month and keeps its owner", () => {
    const rows = [
      {
        id: "1",
        bookingDate: "2026-12-10",
        status: "booked" as const,
        salesOwnerUserId: "executive",
        saleValueRs: 100,
        submissionKey: "a",
      },
      {
        id: "2",
        bookingDate: "2026-12-11",
        status: "cancelled" as const,
        salesOwnerUserId: "executive",
        saleValueRs: 200,
        submissionKey: "b",
      },
    ];
    expect(confirmedBookingsForOwner(rows, "executive", ...month)).toHaveLength(1);
    expect(confirmedBookingsForOwner(rows, "manager", ...month)).toHaveLength(0);
    expect(bookingPeriodTotals(rows, ...month)).toEqual({
      confirmedBookings: 1,
      propertySaleValueRs: 100,
      cancelledBookings: 1,
      recognizedRevenueRs: null,
    });
    const cancelled = planCancellation({
      bookingDate: "2026-12-11",
      salesOwnerUserId: "executive",
      actorUserId: "manager",
      actorName: "Manager",
      reason: "Customer withdrew",
    });
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;
    expect(cancelled.bookingDate).toBe("2026-12-11");
    expect(cancelled.salesOwnerUserId).toBe("executive");
    expect(cancelled.status).toBe("cancelled");
    expect(rejectDuplicateSubmission(["a"], "a").ok).toBe(false);
  });

  it("keeps the original owner after the lead is reassigned", () => {
    const result = snapshotSalesOwner({
      actorUserId: "manager",
      actorName: "Manager",
      leadAssignedTo: "executive",
      leadOwnerName: "Executive",
    });
    if (!result.ok) throw new Error("expected a snapshot");
    const afterReassignment = { ...result.snapshot, currentLeadOwner: "other" };
    expect(afterReassignment.salesOwnerUserId).toBe("executive");
  });

  it("rejects a mismatched creator, a blank submission key, and a blank unit reference", () => {
    expect(assertBookingCreator("manager", "executive").ok).toBe(false);
    expect(validateSubmissionKey("  ").ok).toBe(false);
    expect(validateSubmissionKey("\t\n").ok).toBe(false);
    expect(validateSubmissionKey("a".repeat(129)).ok).toBe(false);
    expect(normalizeUnitReference(" \tA-1\n")).toBe("A-1");
    expect(normalizeUnitReference("\t")).toBeNull();
    expect(confirmedSalesBookingCount([])).toBe(0);
    expect(assertSafeInr(9007199254740992).ok).toBe(false);
    expect(assertSafeInr(0).ok).toBe(true);
  });

  it("returns the original booking on replay and hides it from another agent", () => {
    const existing = {
      id: "booking-1",
      leadId: "lead-1",
      projectId: "project-1",
      unitId: "unit-1",
      unitReference: "A-101",
      configuration: null,
      bookingDate: "2026-12-10",
      saleValueRs: 100,
      bookingAmountRs: null,
      createdByUserId: "creator",
      salesOwnerUserId: "original-owner",
      salesOwnerName: "Original Owner",
    };
    const incoming = {
      leadId: existing.leadId,
      projectId: existing.projectId,
      unitId: existing.unitId,
      unitReference: existing.unitReference,
      configuration: null,
      bookingDate: existing.bookingDate,
      saleValueRs: existing.saleValueRs,
      bookingAmountRs: null,
    };
    const replay = resolveSubmissionRetry({
      actor: { userId: "creator", role: "agent" },
      existing,
      incoming,
    });
    expect(replay.code).toBe("REPLAY");
    if (replay.code !== "REPLAY") return;
    expect(replay.booking.salesOwnerUserId).toBe("original-owner");
    expect(
      resolveSubmissionRetry({
        actor: { userId: "other", role: "agent" },
        existing,
        incoming,
      }).code,
    ).toBe("FORBIDDEN");
    expect(
      resolveSubmissionRetry({
        actor: { userId: "creator", role: "agent" },
        existing,
        incoming: { ...incoming, saleValueRs: 5 },
      }),
    ).toEqual({ code: "CONFLICT" });
    expect(confirmedAchievementCount(1)).toBe(1);
  });
});
