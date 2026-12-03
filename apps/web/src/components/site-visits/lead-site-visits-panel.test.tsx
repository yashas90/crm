"use client";

import { LeadSiteVisitsPanel } from "@/components/site-visits/lead-site-visits-panel";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const useSiteVisits = vi.fn();

vi.mock("@/hooks/use-site-visits", () => ({
  leadSiteVisitsParams: (leadId: string) => ({ leadId, pageSize: 50 }),
  formatVisitTime: (value: string) => value.slice(0, 5),
  visitStatusColor: () => "#059669",
  useSiteVisits: (...args: unknown[]) => useSiteVisits(...args),
}));

vi.mock("@/components/site-visits/schedule-visit-dialog", () => ({
  ScheduleVisitDialog: () => null,
}));

vi.mock("@/components/site-visits/visit-detail-slide-over", () => ({
  VisitDetailSlideOver: () => null,
}));

const leadId = "477bc682-fbe7-4596-a687-bae7accf6a6d";

describe("LeadSiteVisitsPanel", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    useSiteVisits.mockReset();
  });

  it("shows the authorized visit instead of an empty list", () => {
    useSiteVisits.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        items: [
          {
            id: "visit-1",
            status: "scheduled",
            visitDate: "2026-12-10",
            visitTime: "11:00:00",
            propertyLabel: "Horizon Heights",
            agent: { name: "PropNinja Admin" },
          },
        ],
        total: 1,
      },
      refetch: vi.fn(),
    });

    render(<LeadSiteVisitsPanel leadId={leadId} />);

    expect(screen.getByText("1 visit(s) for this lead")).toBeInTheDocument();
    expect(screen.getByText(/Horizon Heights/)).toBeInTheDocument();
    expect(screen.queryByText("No site visits scheduled yet.")).not.toBeInTheDocument();
  });

  it("shows an error instead of zero visits when the list request fails", () => {
    useSiteVisits.mockReturnValue({
      isPending: false,
      isError: true,
      data: undefined,
      refetch: vi.fn(),
    });

    render(<LeadSiteVisitsPanel leadId={leadId} />);

    expect(screen.getByText("Could not load site visits for this lead.")).toBeInTheDocument();
    expect(screen.getByText("Site visits unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText("0 visit(s) for this lead")).not.toBeInTheDocument();
  });

  it("shows the empty state only after a successful list with no visits", () => {
    useSiteVisits.mockReturnValue({
      isPending: false,
      isError: false,
      data: { items: [], total: 0 },
      refetch: vi.fn(),
    });

    render(<LeadSiteVisitsPanel leadId={leadId} />);

    expect(screen.getByText("0 visit(s) for this lead")).toBeInTheDocument();
    expect(screen.getByText("No site visits scheduled yet.")).toBeInTheDocument();
  });
});
