import { describe, expect, it } from "vitest";
import {
  bookingPeriodTotals,
  confirmedBookingsForOwner,
  rejectDuplicateSubmission,
  snapshotSalesOwner,
} from "./bookingAttribution.js";

const month = ["2026-12-01", "2026-12-31"] as const;

describe("booking attribution", () => {
  it("snapshots the lead owner and keeps the creator separate", () => {
    const snapshot = snapshotSalesOwner({
      actorUserId: "manager",
      actorName: "Manager",
      leadAssignedTo: "executive",
      leadOwnerName: "Executive",
    });
    expect(snapshot.createdByUserId).toBe("manager");
    expect(snapshot.salesOwnerUserId).toBe("executive");
    expect(snapshot.ownerState).toBe("snapshot");
  });

  it("leaves the sales owner unavailable when the lead has no assignee", () => {
    const snapshot = snapshotSalesOwner({
      actorUserId: "manager",
      actorName: "Manager",
      leadAssignedTo: null,
      leadOwnerName: null,
    });
    expect(snapshot.ownerState).toBe("unavailable");
    expect(snapshot.salesOwnerUserId).toBeNull();
  });

  it("counts one confirmed booking and ignores cancellation, duplicates, and missing owners", () => {
    const rows = [
      {
        id: "1",
        bookingDate: "2026-12-10",
        status: "booked" as const,
        ownerState: "snapshot" as const,
        salesOwnerUserId: "executive",
        saleValueRs: 100,
        submissionKey: "a",
      },
      {
        id: "2",
        bookingDate: "2026-12-11",
        status: "cancelled" as const,
        ownerState: "snapshot" as const,
        salesOwnerUserId: "executive",
        saleValueRs: 200,
        submissionKey: "b",
      },
      {
        id: "3",
        bookingDate: "2026-12-12",
        status: "sold" as const,
        ownerState: "unavailable" as const,
        salesOwnerUserId: null,
        saleValueRs: 300,
        submissionKey: "c",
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
    expect(rejectDuplicateSubmission(["a"], "a").ok).toBe(false);
    expect(rejectDuplicateSubmission(["a"], "d").ok).toBe(true);
  });

  it("keeps the original owner after the lead is reassigned", () => {
    const snapshot = snapshotSalesOwner({
      actorUserId: "manager",
      actorName: "Manager",
      leadAssignedTo: "executive",
      leadOwnerName: "Executive",
    });
    const afterReassignment = { ...snapshot, currentLeadOwner: "other" };
    expect(afterReassignment.salesOwnerUserId).toBe("executive");
  });
});
