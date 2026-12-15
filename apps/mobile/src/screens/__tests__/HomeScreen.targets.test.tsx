import { useQuery } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react-native";
import { HomeScreen } from "../HomeScreen";

jest.mock("@/hooks/use-role", () => ({
  useIsAgent: () => true,
  useIsManager: () => false,
  useIsAdmin: () => false,
}));

jest.mock("@/providers/network-provider", () => ({
  useNetwork: () => ({ isOnline: true }),
}));

jest.mock("@/lib/apiClient", () => ({
  apiGet: jest.fn(),
  apiPost: jest.fn(),
}));

jest.mock("@/lib/queryClient", () => ({
  queryClient: { invalidateQueries: jest.fn() },
}));

jest.mock("@/lib/phoneActions", () => ({
  dialPhoneNumber: jest.fn(),
}));

jest.mock("@react-navigation/native", () => ({
  useIsFocused: () => true,
}));

jest.mock("@tanstack/react-query", () => ({
  useQuery: jest.fn(),
  useMutation: () => ({ mutate: jest.fn() }),
}));

const mockUseQuery = useQuery as jest.Mock;

const brief = {
  data: {
    greeting: "Hello",
    name: "Agent",
    date: "2026-12-08",
    trackingStatus: { on: true, label: "On", health: null },
    quoteOfDay: { text: "Close carefully." },
    target: {
      achievedLabel: "0",
      amountLabel: "0",
      dailyNeededLabel: "0",
      daysRemaining: 1,
      percent: 0,
      unlocked: false,
      aboveTargetPercent: 0,
    },
    teamTarget: null,
    callbacks: { overdue: [], today: [], count: 0 },
    leaderboard: {
      rank: 1,
      previousRank: null,
      trend: "same",
      nameAbove: null,
      neighborBelow: null,
      gapToNextLabel: "",
    },
    callingData: { pending: 0, calledToday: 0, interestedToday: 0, remaining: 0 },
    leads: { hot: 0, warm: 0, cold: 0, siteVisit: 0, negotiation: 0, urgent: 0 },
    teamFeed: { items: [], viewAll: { label: "All", surface: "announcements" } },
    schedule: { items: [] },
    appraisal: {
      quarterLabel: "Q4",
      sales: 0,
      units: 0,
      minSales: null,
      minUnits: null,
      hikePercent: 0,
      eligible: false,
      hikeAmountLabel: "0",
      mapped: false,
    },
  },
  isLoading: false,
  isError: false,
  isRefetching: false,
  dataUpdatedAt: Date.now(),
  refetch: jest.fn(),
};

function workspace(state: "loading" | "error" | "ready") {
  if (state === "loading") {
    return { isLoading: true, isError: false, data: undefined, refetch: jest.fn() };
  }
  if (state === "error") {
    return { isLoading: false, isError: true, data: undefined, refetch: jest.fn() };
  }
  return {
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
    data: {
      kpis: {
        unattended: 0,
        overdueFollowUps: 0,
        followUpsToday: 0,
        callsLoggedToday: 0,
        eligibleTalkSecondsToday: 0,
      },
      queue: { items: [], total: 0 },
      targets: {
        mandatoryDailyAssessment: false,
        pendingDaily: "2026-12-15",
        dailyCalls: { configured: false, actual: 2, target: null, state: "unconfigured" },
        monthlyCalls: { configured: true, actual: 0, target: 0, state: "explicit_zero" },
        monthlyBookings: { actualState: "unavailable", target: 4, configured: true },
      },
    },
  };
}

function renderHome(state: "loading" | "error" | "ready") {
  mockUseQuery.mockImplementation((options: { queryKey: string[] }) =>
    options.queryKey[0] === "morning-brief" ? brief : workspace(state),
  );
  return render(<HomeScreen navigation={{ navigate: jest.fn() } as never} />);
}

describe("HomeScreen workspace targets", () => {
  it("shows a loading state before the workspace payload arrives", () => {
    renderHome("loading");
    expect(screen.queryByTestId("workspace-targets")).toBeNull();
  });

  it("shows an error state without inventing achievements", () => {
    renderHome("error");
    expect(screen.getByText("The queue could not be loaded.")).toBeTruthy();
    expect(screen.queryByTestId("workspace-targets")).toBeNull();
  });

  it("renders the API payload for Monday, zero, and unavailable bookings", () => {
    renderHome("ready");
    const text = screen.getByTestId("workspace-targets").props.children;
    expect(text).toContain("Daily attempts not set");
    expect(text).toContain("Monthly calls 0/0");
    expect(text).toContain("Monday actuals are shown");
    expect(text).toContain("Booking achievement unavailable");
    expect(text).toContain("Next daily 2026-12-15");
  });
});
