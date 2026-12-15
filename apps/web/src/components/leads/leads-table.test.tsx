import { LeadsTable } from "@/components/leads/leads-table";
import type { LeadRow } from "@/hooks/use-leads";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/hooks/use-session", () => ({
  useSession: () => ({
    ready: true,
    isAdmin: true,
    session: { id: "u1", role: "admin", email: "admin@test", name: "Admin" },
  }),
}));

const freshCreatedAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();

const mockLeads: LeadRow[] = [
  {
    id: "lead-1",
    leadCode: "PROP-0001",
    firstName: "Aarav",
    lastName: "Sharma",
    email: "aarav@example.com",
    phone: "+919876543210",
    city: "Mumbai",
    leadStatus: "new",
    temperature: "hot",
    leadSource: "website",
    lastContactedAt: null,
    createdAt: freshCreatedAt,
    assignedUser: { id: "u1", name: "Demo Agent", email: "demo@propninja.local" },
  },
  {
    id: "lead-2",
    leadCode: "PROP-0002",
    firstName: "Priya",
    lastName: "Patel",
    email: null,
    phone: "+919876543211",
    city: "Pune",
    leadStatus: "contacted",
    temperature: "warm",
    leadSource: "referral",
    lastContactedAt: "2025-06-01T10:00:00.000Z",
    createdAt: "2025-01-02T00:00:00.000Z",
    assignedUser: null,
  },
];

describe("LeadsTable", () => {
  it("renders lead rows from mocked data", () => {
    render(<LeadsTable leads={mockLeads} onEdit={vi.fn()} />);

    expect(screen.getByText("Enquiry Date and Time")).toBeInTheDocument();
    expect(screen.getByText("CRM Received Date and Time")).toBeInTheDocument();
    expect(screen.getByText("Lead Source")).toBeInTheDocument();
    expect(screen.getByText("Campaign")).toBeInTheDocument();
    expect(screen.getByText("Assigned Employee")).toBeInTheDocument();
    expect(screen.getByText("Lead Status")).toBeInTheDocument();
    expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
    expect(screen.getByText("Priya Patel")).toBeInTheDocument();
    expect(screen.getByText("Website")).toBeInTheDocument();
    expect(screen.getByText("Referral")).toBeInTheDocument();
    expect(screen.getByLabelText("Select Aarav Sharma")).toBeInTheDocument();
    expect(screen.getAllByText("New").length).toBeGreaterThan(0);
  });

  it("shows inactivity column for SLA scope", () => {
    const stale = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    render(
      <LeadsTable
        leads={[{ ...mockLeads[1]!, lastActivityAt: stale, slaBreachedAt: stale }]}
        onEdit={vi.fn()}
        showSlaColumn
      />,
    );

    expect(screen.getByText("Inactive")).toBeInTheDocument();
    expect(screen.getByText(/SLA breach/i)).toBeInTheDocument();
  });

  it("opens a lead from the row and ignores checkbox and inline actions", () => {
    const onFocusLead = vi.fn();
    const onEdit = vi.fn();
    render(
      <LeadsTable leads={mockLeads} onEdit={onEdit} onFocusLead={onFocusLead} focusedId={null} />,
    );

    fireEvent.click(screen.getByLabelText("Select Aarav Sharma"));
    fireEvent.click(screen.getByLabelText("Edit lead Aarav Sharma"));
    expect(onFocusLead).not.toHaveBeenCalled();
    expect(onEdit).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Aarav Sharma"));
    expect(onFocusLead).toHaveBeenCalledWith("lead-1");
  });
});
