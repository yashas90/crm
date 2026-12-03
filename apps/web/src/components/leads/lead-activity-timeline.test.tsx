import { LeadActivityTimeline } from "@/components/leads/lead-activity-timeline";
import type { LeadActivity } from "@/hooks/use-leads";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const sharedTime = "2026-12-03T10:00:00.000Z";

const activities: LeadActivity[] = [
  {
    id: "act-c",
    type: "call",
    metadata: { status: "logged" },
    createdAt: "2026-12-03T09:00:00.000Z",
    userName: "Agent Three",
  },
  {
    id: "act-b",
    type: "note",
    metadata: { text: "Second note" },
    createdAt: sharedTime,
    userName: "Agent One",
  },
  {
    id: "act-a",
    type: "status_change",
    metadata: { from: "new", to: "contacted" },
    createdAt: sharedTime,
    userName: "Manager",
  },
  {
    id: "act-d",
    type: "follow_up",
    metadata: { note: "Called back" },
    createdAt: "2026-12-03T11:00:00.000Z",
    userName: "Agent One",
  },
];

function titles() {
  return screen
    .getAllByText(/Follow-up completed|Status changed|Note added|Call — logged/)
    .map((node) => node.textContent);
}

describe("LeadActivityTimeline ordering", () => {
  it("orders stored events by time and then by id", () => {
    const { unmount } = render(<LeadActivityTimeline activities={activities} />);
    expect(titles()).toEqual([
      "Follow-up completed",
      "Status changed",
      "Note added",
      "Call — logged",
    ]);
    expect(screen.getAllByText(/Agent|Manager/)).toHaveLength(4);
    unmount();

    render(<LeadActivityTimeline activities={[...activities].reverse()} />);
    expect(titles()).toEqual([
      "Follow-up completed",
      "Status changed",
      "Note added",
      "Call — logged",
    ]);
  });
});
