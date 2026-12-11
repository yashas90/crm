import { ScheduleVisitDialog } from "@/components/site-visits/schedule-visit-dialog";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const mutateAsync = vi.fn();

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock("@/hooks/use-session", () => ({
  useSession: () => ({ session: { id: "manager-1", role: "manager" } }),
}));

vi.mock("@/hooks/use-leads", () => ({
  useLeads: () => ({ data: { items: [] } }),
  useLead: () => ({
    data: { id: "lead-1", assignedUser: { id: "agent-1", name: "Agent", email: "a@example.test" } },
  }),
}));

vi.mock("@/hooks/use-projects", () => ({
  useProjects: () => ({
    data: [{ id: "project-1", name: "Trimaya", builderName: "Birla" }],
  }),
}));

vi.mock("@/hooks/use-site-visits", () => ({
  formatVisitTime: (value: string) => value,
  useCreateSiteVisit: () => ({ mutateAsync, isPending: false }),
}));

vi.mock("@/lib/toast", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe("ScheduleVisitDialog", () => {
  it("schedules from a lead with project, date, and time only", async () => {
    mutateAsync.mockResolvedValue({
      id: "visit-1",
      visitDate: "2026-12-12",
      visitTime: "10:00",
      duration: 60,
      publicToken: null,
    });
    render(<ScheduleVisitDialog open onOpenChange={vi.fn()} defaultLeadId="lead-1" />);

    expect(screen.getByLabelText("Project")).toBeTruthy();
    expect(screen.getByLabelText("Visit Date")).toBeTruthy();
    expect(screen.getByLabelText("Visit Time")).toBeTruthy();
    expect(screen.queryByLabelText("Customer")).toBeNull();
    expect(screen.queryByText(/meeting location/i)).toBeNull();
    expect(screen.queryByText(/address/i)).toBeNull();
    expect(screen.queryByText(/gps/i)).toBeNull();
    expect(screen.queryByText(/sales executive/i)).toBeNull();

    fireEvent.change(screen.getByLabelText("Project"), {
      target: { value: "project-1" },
    });
    fireEvent.change(screen.getByLabelText("Visit Date"), { target: { value: "2026-12-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Schedule Site Visit" }));

    expect(mutateAsync).toHaveBeenCalledWith({
      leadId: "lead-1",
      projectId: "project-1",
      visitDate: "2026-12-12",
      visitTime: "10:00",
      agentId: "agent-1",
    });
  });
});
