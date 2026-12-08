import { describe, expect, it } from "vitest";
import {
  planVisitChange,
  resolveVisitAgentScope,
  summarizeVisitOperations,
  visitDayPresentation,
} from "./siteVisitPhase6.js";

describe("visit changes", () => {
  it("confirms a scheduled visit without changing its status", () => {
    expect(
      planVisitChange({ status: "scheduled", confirmedByClient: false }, { confirm: true }),
    ).toEqual({ kind: "confirm" });
  });

  it("treats a second confirmation as idempotent", () => {
    expect(
      planVisitChange({ status: "reminder_sent", confirmedByClient: true }, { confirm: true }),
    ).toEqual({ kind: "idempotent" });
  });

  it("does not confirm a completed visit", () => {
    expect(() =>
      planVisitChange({ status: "completed", confirmedByClient: false }, { confirm: true }),
    ).toThrow("VISIT_CONFIRM_STATUS");
  });

  it("completes once and then ignores the same completion", () => {
    expect(
      planVisitChange({ status: "scheduled", confirmedByClient: true }, { status: "completed" }),
    ).toEqual({ kind: "apply", nextStatus: "completed", completing: true });
    expect(
      planVisitChange({ status: "completed", confirmedByClient: true }, { status: "completed" }),
    ).toEqual({ kind: "idempotent" });
  });

  it("rejects overwriting a completed visit and allows a remark correction", () => {
    expect(() =>
      planVisitChange(
        { status: "completed", confirmedByClient: true },
        { status: "scheduled", visitDate: "2026-12-20" },
      ),
    ).toThrow("VISIT_LOCKED");
    expect(
      planVisitChange(
        { status: "completed", confirmedByClient: true },
        { outcomeNote: "Customer asked for a smaller unit" },
      ),
    ).toEqual({ kind: "remarks" });
  });

  it("allows cancel and reschedule reasons on an open visit", () => {
    expect(
      planVisitChange(
        { status: "scheduled", confirmedByClient: false },
        { status: "cancelled", outcomeNote: "Customer travelling" },
      ).kind,
    ).toBe("apply");
    expect(
      planVisitChange(
        { status: "scheduled", confirmedByClient: false },
        { status: "rescheduled", outcomeNote: "Moved to Sunday" },
      ).kind,
    ).toBe("apply");
    expect(
      planVisitChange({ status: "scheduled", confirmedByClient: false }, { status: "no_show" })
        .kind,
    ).toBe("apply");
  });
});

describe("visit operations", () => {
  it("uses every visit in the period as the denominator and skips booking conversion", () => {
    const summary = summarizeVisitOperations([
      { status: "completed", leadId: "l1", projectId: "p1", agentId: "a1" },
      { status: "completed", leadId: "l1", projectId: "p1", agentId: "a1" },
      { status: "cancelled", leadId: "l2", projectId: "p2", agentId: "a2" },
      { status: "no_show", leadId: "l3", projectId: null, agentId: "a1" },
      { status: "rescheduled", leadId: "l4", projectId: "p1", agentId: "a2" },
    ]);
    expect(summary.total).toBe(5);
    expect(summary.completed).toBe(2);
    expect(summary.completionRate).toBe(2 / 5);
    expect(summary.cancellationRate).toBe(1 / 5);
    expect(summary.noShowRate).toBe(1 / 5);
    expect(summary.rescheduled).toBe(1);
    expect(summary.repeatCustomerLeads).toBe(1);
    expect(summary.bookingConversion).toBeNull();
    expect(summary.completedByAgent).toEqual([{ id: "a1", visits: 2 }]);
  });
});

describe("visit calendar days", () => {
  it("keeps Monday manageable and marks the weekend", () => {
    expect(visitDayPresentation("2026-12-14")).toEqual({
      weekend: false,
      weeklyOff: true,
      manageable: true,
    });
    expect(visitDayPresentation("2026-12-13").weekend).toBe(true);
    expect(visitDayPresentation("2026-12-12").weekend).toBe(true);
  });
});

describe("visit authorization scope", () => {
  it("keeps an executive on their own visits and a manager inside the team", () => {
    expect(
      resolveVisitAgentScope({
        role: "agent",
        viewerId: "agent-1",
        requestedAgentId: "agent-2",
      }),
    ).toEqual({ agentId: "agent-1" });
    expect(
      resolveVisitAgentScope({
        role: "manager",
        viewerId: "manager-1",
        requestedAgentId: "outsider",
        teamAgentIds: ["manager-1", "agent-1"],
      }),
    ).toEqual({ forbidden: true });
    expect(resolveVisitAgentScope({ role: "admin", viewerId: "admin-1" })).toEqual({});
  });
});
