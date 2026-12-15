import { beforeEach, describe, expect, it, vi } from "vitest";

const openAssignmentEscalation = vi.hoisted(() => vi.fn(async () => undefined));
const resolveAssignmentEpisode = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("../services/personalSimCallingService.js", () => ({
  openAssignmentEscalation,
  resolveAssignmentEpisode,
}));

const { openEmployeeEscalationIfEligible } = await import("./employeeEscalationGate.js");

function txWithRole(role: string | null) {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (role ? [{ role }] : []),
        }),
      }),
    }),
  };
}

const lead = {
  id: "lead-1",
  orgId: "00000000-0000-0000-0000-0000000000aa",
  assignedTo: "user-1",
  assignmentEpisodeId: "episode-new",
};

describe("employee escalation gate", () => {
  beforeEach(() => {
    openAssignmentEscalation.mockClear();
    resolveAssignmentEpisode.mockClear();
  });

  it("does not start the employee SLA for an Admin-held lead", async () => {
    const result = await openEmployeeEscalationIfEligible(txWithRole("admin") as never, lead, null);
    expect(result).toBe("skipped");
    expect(openAssignmentEscalation).not.toHaveBeenCalled();
    expect(resolveAssignmentEpisode).not.toHaveBeenCalled();
  });

  it("starts the existing timer when the assignee is a sales executive", async () => {
    const result = await openEmployeeEscalationIfEligible(
      txWithRole("agent") as never,
      lead,
      "episode-old",
    );
    expect(result).toBe("started");
    expect(openAssignmentEscalation).toHaveBeenCalledOnce();
    expect(openAssignmentEscalation.mock.calls[0]?.[1]).toMatchObject({
      assignedTo: "user-1",
      assignmentEpisodeId: "episode-new",
    });
    expect(openAssignmentEscalation.mock.calls[0]?.[2]).toBe("episode-old");
  });

  it("resolves the previous episode when the lead moves back to Admin", async () => {
    await openEmployeeEscalationIfEligible(txWithRole("admin") as never, lead, "episode-old");
    expect(openAssignmentEscalation).not.toHaveBeenCalled();
    expect(resolveAssignmentEpisode).toHaveBeenCalledWith(
      expect.anything(),
      "lead-1",
      "episode-old",
      "reassigned",
    );
  });
});
