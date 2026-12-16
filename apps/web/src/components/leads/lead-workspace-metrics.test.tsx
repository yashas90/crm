import { LeadWorkspaceMetrics } from "@/components/leads/lead-workspace-metrics";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const scopeCounts = {
  all: 12,
  my: 3,
  teams: 0,
  unassigned: 1,
  deleted: 0,
  duplicate: 0,
  "re-enquired": 0,
  naleads: 0,
  sla: 0,
};

const stageCounts = {
  active: 8,
  new: 4,
  pending: 1,
  scheduled: 2,
  overdue: 5,
  eoi: 0,
};

describe("LeadWorkspaceMetrics", () => {
  it("shows authorized counts and selects the overdue follow-up view", () => {
    const onScopeChange = vi.fn();
    const onStageChange = vi.fn();

    render(
      <LeadWorkspaceMetrics
        scope="all"
        stage="active"
        scopeCounts={scopeCounts}
        stageCounts={stageCounts}
        onScopeChange={onScopeChange}
        onStageChange={onStageChange}
      />,
    );

    expect(screen.getByRole("button", { name: /All leads/i })).toHaveTextContent("12");
    expect(screen.getByRole("button", { name: /My leads/i })).toHaveTextContent("3");
    expect(screen.getByRole("button", { name: /^Team/i })).toHaveTextContent("0");
    expect(screen.getByRole("button", { name: /^New/i })).toHaveTextContent("4");
    fireEvent.click(screen.getByRole("button", { name: /My leads/i }));
    expect(onScopeChange).toHaveBeenCalledWith("my");
    fireEvent.click(screen.getByRole("button", { name: /Overdue follow-ups/i }));
    expect(onStageChange).toHaveBeenCalledWith("overdue");
  });
});
