import { apiGet } from "@/lib/apiClient";
import { requestCustomerCallSync } from "@/lib/customerCallSyncScheduler";
import { TodayScreen } from "@/screens/TodayScreen";
import { NavigationContainer } from "@react-navigation/native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react-native";
import { type ReactNode, useEffect, useState } from "react";
import { RefreshControl } from "react-native";

jest.mock("@/lib/apiClient", () => {
  class RequestError extends Error {
    code: string;
    status?: number;
    constructor(code: string, message: string, _details?: unknown, status?: number) {
      super(message);
      this.name = "ApiRequestError";
      this.code = code;
      this.status = status;
    }
  }
  return {
    apiGet: jest.fn(),
    apiPost: jest.fn(async () => ({})),
    apiPatch: jest.fn(async () => ({})),
    apiPut: jest.fn(async () => ({})),
    apiDelete: jest.fn(async () => ({})),
    getApiUrl: () => "https://crm-production-e81d.up.railway.app",
    ApiRequestError: RequestError,
  };
});

jest.mock("@/lib/auth", () => {
  const actual = jest.requireActual("@/lib/auth");
  const user = { id: "user-1", name: "Agent", email: "agent@example.com", role: "agent" };
  return {
    ...actual,
    getUser: () => user,
    getCurrentUserId: () => user.id,
    isAuthenticated: () => true,
  };
});

jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { id: "user-1", name: "Agent", email: "agent@example.com", role: "agent" },
    login: jest.fn(),
    logout: jest.fn(),
  }),
}));

jest.mock("@/lib/customerCallSyncScheduler", () => ({
  requestCustomerCallSync: jest.fn(async () => ({ status: "skipped" })),
}));

jest.mock("@react-navigation/native", () => {
  const actual = jest.requireActual("@react-navigation/native");
  return {
    ...actual,
    useIsFocused: () => true,
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  };
});

const mockApiGet = apiGet as jest.MockedFunction<typeof apiGet>;
const mockSync = requestCustomerCallSync as jest.MockedFunction<typeof requestCustomerCallSync>;

const row = {
  id: "row-1",
  firstName: "Asha",
  lastName: "Rao",
  name: "Asha Rao",
  phone: "+919800000001",
  status: "pending",
  stage: "new",
  priority: "warm",
  createdAt: "2026-12-16T04:00:00.000Z",
  nextFollowupAt: "2026-12-16T10:00:00.000Z",
  visitTime: "10:00",
  scheduledAt: "2026-12-16T10:00:00.000Z",
};

function payload(path: string): unknown {
  return {
    items: [row],
    data: [row],
    total: 1,
    page: 1,
    pageSize: 20,
    totals: {
      outgoingTotal: 1,
      outgoingAnswered: 1,
      totalTalkTimeSeconds: 30,
      siteVisitsBooked: 0,
      siteVisitsConducted: 0,
    },
    byStage: { site_visit_scheduled: 0, site_visit_done: 0, new: 1 },
    users: [],
    ...row,
  };
}

function Harness({ children, mounts }: { children: ReactNode; mounts: { n: number } }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: Number.POSITIVE_INFINITY } },
      }),
  );
  useEffect(() => {
    mounts.n += 1;
  }, [mounts]);
  return (
    <NavigationContainer>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </NavigationContainer>
  );
}

describe("Today idle refresh", () => {
  beforeEach(() => {
    mockApiGet.mockReset();
    mockSync.mockClear();
    jest.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  it("keeps Today quiet for five faked minutes", async () => {
    const counts = new Map<string, number>();
    const active = new Map<string, number>();
    let maxConcurrent = 0;
    let inFlight = 0;
    let overlaps = 0;
    const overlapped = new Set<string>();
    mockApiGet.mockImplementation(async (path: string) => {
      const key = path;
      inFlight += 1;
      active.set(key, (active.get(key) ?? 0) + 1);
      if ((active.get(key) ?? 0) > 1) {
        overlaps += 1;
        overlapped.add(key);
      }
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      await Promise.resolve();
      inFlight -= 1;
      active.set(key, (active.get(key) ?? 1) - 1);
      return payload(path);
    });

    const mounts = { n: 0 };
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    render(
      <Harness mounts={mounts}>
        <TodayScreen
          navigation={navigation as never}
          route={{ key: "today", name: "Today" } as never}
        />
      </Harness>,
    );

    for (
      let step = 0;
      step < 30 && screen.queryAllByText(/Report updated/).length === 0;
      step += 1
    ) {
      await act(async () => {
        await Promise.resolve();
      });
      act(() => {
        jest.advanceTimersByTime(1);
      });
    }
    if (screen.queryAllByText(/Report updated/).length === 0) {
      throw new Error(
        `Today stayed on the initial load after ${mockApiGet.mock.calls.length} requests`,
      );
    }
    const initial = mockApiGet.mock.calls.length;
    expect(initial).toBeGreaterThan(0);
    expect(screen.queryByText("Refreshing")).toBeNull();

    for (let minute = 0; minute < 5; minute += 1) {
      await act(async () => {
        await Promise.resolve();
      });
      act(() => {
        jest.advanceTimersByTime(60_000);
      });
      await act(async () => {
        await Promise.resolve();
      });
      const controls = screen.UNSAFE_getAllByType(RefreshControl);
      expect(controls.every((control) => control.props.refreshing === false)).toBe(true);
    }

    const perEndpoint = Object.fromEntries(counts);
    expect(mockApiGet.mock.calls.length).toBe(36);
    expect(initial).toBe(11);
    expect(overlaps).toBe(0);
    expect(overlapped.size).toBe(0);
    expect(maxConcurrent).toBeLessThanOrEqual(8);
    for (const [path, count] of Object.entries(perEndpoint)) {
      const polls =
        path.startsWith("/api/calls") ||
        path.startsWith("/api/reports/calls") ||
        path.startsWith("/api/agent/calling-data/stats");
      expect(count).toBe(polls ? 6 : 1);
    }
    expect(maxConcurrent).toBeLessThanOrEqual(12);
    expect(mockSync).not.toHaveBeenCalled();
    expect(screen.queryByText("Refreshing")).toBeNull();
    expect(mounts.n).toBe(1);
    for (const count of counts.values()) {
      expect(count).toBeLessThanOrEqual(8);
    }
    expect(perEndpoint).toEqual(expect.any(Object));
  });
});
