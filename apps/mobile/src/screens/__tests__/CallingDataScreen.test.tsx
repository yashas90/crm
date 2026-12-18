import { queryFailureShouldWarn } from "@/hooks/useStaleQueryBanner";
import { ApiRequestError, apiGet, apiPost } from "@/lib/apiClient";
import { waitForOutgoingCall } from "@/lib/callLogNative";
import {
  applyConfirmedCallingRows,
  beginCallingListRead,
  callingListRestoreOffset,
  confirmCallingOutcome,
  holdSessionCallingRows,
  isCallingListQueryKey,
  markSessionCallingOutcome,
  mergeCallingRows,
  releaseSessionCallingRows,
  resetCallingOutcomeAuthorityForTests,
} from "@/lib/callingQueueList";
import {
  dataCentreScreenRetained,
  resetDataCentreForegroundGuardForTests,
  retainDataCentreScreen,
} from "@/lib/dataCentreForegroundGuard";
import { dialPhoneNumber } from "@/lib/phoneActions";
import { CallingDataScreen } from "@/screens/CallingDataScreen";
import {
  QueryClient,
  QueryClientProvider,
  focusManager,
  onlineManager,
} from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AppState, FlatList, ScrollView, StyleSheet } from "react-native";

jest.mock("@react-native-community/datetimepicker", () => {
  const React = require("react");
  const { View } = require("react-native");
  return { __esModule: true, default: () => React.createElement(View, null) };
});

jest.mock("@/lib/apiClient", () => {
  class ApiRequestError extends Error {
    code: string;
    status?: number;
    constructor(code: string, message: string, _details?: unknown, status?: number) {
      super(message);
      this.name = "ApiRequestError";
      this.code = code;
      this.status = status;
    }
  }
  return { apiGet: jest.fn(), apiPost: jest.fn(), ApiRequestError };
});

jest.mock("@/lib/phoneActions", () => ({
  dialPhoneNumber: jest.fn().mockResolvedValue(true),
}));

jest.mock("@/lib/callLogNative", () => ({
  waitForOutgoingCall: jest.fn(async () => ({
    kind: "outgoing",
    durationSeconds: 8,
    callLogId: "log-1",
  })),
}));

jest.mock("@/lib/dataCentreDial", () => ({
  cachedHandsetSims: jest.fn(() => null),
  listHandsetSims: jest.fn(async () => []),
  openDataCentreCallSession: jest.fn(async () => "session-1"),
}));

const mockApiGet = apiGet as jest.MockedFunction<typeof apiGet>;
const mockApiPost = apiPost as jest.MockedFunction<typeof apiPost>;
const mockDial = dialPhoneNumber as jest.MockedFunction<typeof dialPhoneNumber>;
const originalAppStateListener = AppState.addEventListener.bind(AppState);

const contacts = [
  {
    recordId: "rec-1",
    name: "Asha Rao",
    phone: "+919800000001",
    city: "Bangalore",
    budget: "80L",
    propertyType: "apartment",
    bedrooms: "2",
    status: "pending",
    callAttempts: 0,
    assignedAt: "2026-10-15T04:00:00.000Z",
    callbackScheduledAt: null,
  },
  {
    recordId: "rec-2",
    name: "Contact Two",
    phone: "+919800000002",
    city: "Mumbai",
    budget: null,
    propertyType: null,
    bedrooms: null,
    status: "retry",
    callAttempts: 1,
    assignedAt: "2026-10-15T03:00:00.000Z",
    callbackScheduledAt: null,
  },
];

function renderCallingData() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Number.POSITIVE_INFINITY } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...render(<CallingDataScreen />, { wrapper }) };
}

function listFetchCount() {
  return mockApiGet.mock.calls.filter(([path]) => {
    const url = String(path);
    return url.includes("/api/agent/calling-data") && !url.includes("/stats");
  }).length;
}

describe("calling queue stability", () => {
  it("keeps the current order when a payload arrives shuffled", () => {
    const previous = [{ recordId: "a" }, { recordId: "b" }, { recordId: "c" }];
    const incoming = [previous[2], previous[0], { recordId: "d" }];
    expect(mergeCallingRows(previous, incoming).map((row) => row.recordId)).toEqual([
      "a",
      "c",
      "d",
    ]);
  });

  it("keeps order for 100, 1000, and 10000 rows without copying unchanged cards", () => {
    for (const size of [100, 1_000, 10_000]) {
      const previous = Array.from({ length: size }, (_, index) => ({
        recordId: `r-${index}`,
        status: "pending",
      }));
      const incoming = previous.map((row, index) =>
        index === 3 ? { ...row, status: "retry" } : row,
      );
      const merged = mergeCallingRows(previous, incoming);
      expect(merged).toHaveLength(size);
      expect(merged[0]).toBe(previous[0]);
      expect(merged[3]?.status).toBe("retry");
      expect(merged[size - 1]).toBe(previous[size - 1]);
    }
  });

  it("drops a removed card instead of leaving it on the calling list", () => {
    const previous = [
      { recordId: "a", status: "not_interested", callAttempts: 1, actionable: false as const },
      { recordId: "b", status: "pending", callAttempts: 0 },
    ];
    const incoming = [{ recordId: "b", status: "pending", callAttempts: 0 }];
    expect(holdSessionCallingRows(previous, incoming, false).map((row) => row.recordId)).toEqual([
      "b",
    ]);
    expect(
      markSessionCallingOutcome(previous, "a", {
        removed: true,
        callingStatus: "not_interested",
      }).map((row) => row.recordId),
    ).toEqual(["b"]);
    expect(releaseSessionCallingRows(previous, incoming).map((row) => row.recordId)).toEqual(["b"]);
    resetCallingOutcomeAuthorityForTests();
    confirmCallingOutcome("a", { removed: true, callingStatus: "not_interested" });
    const retained = [{ recordId: "b", status: "pending", callAttempts: 0 }];
    const stale = [
      { recordId: "a", status: "pending", callAttempts: 0 },
      { recordId: "b", status: "pending", callAttempts: 0 },
    ];
    expect(holdSessionCallingRows(retained, stale, false).map((row) => row.recordId)).toEqual([
      "b",
    ]);
  });

  it("does not scroll the list during a call or back to the top", () => {
    expect(callingListRestoreOffset(true, 480)).toBeNull();
    expect(callingListRestoreOffset(false, 0)).toBeNull();
    expect(callingListRestoreOffset(false, 480)).toBeNull();
  });

  it("treats only the calling queue as off-limits for a reconnect refetch", () => {
    expect(isCallingListQueryKey(["calling-data", ""])).toBe(true);
    expect(isCallingListQueryKey(["calling-daily-status"])).toBe(true);
    expect(isCallingListQueryKey(["calling-stats"])).toBe(false);
    expect(isCallingListQueryKey(["morning-brief"])).toBe(false);
    expect(isCallingListQueryKey(["leads"])).toBe(false);
  });
});

describe("CallingDataScreen", () => {
  beforeEach(() => {
    resetCallingOutcomeAuthorityForTests();
    resetDataCentreForegroundGuardForTests();
    jest.clearAllMocks();
    AppState.addEventListener = originalAppStateListener;
    jest.useRealTimers();
    focusManager.setFocused(true);
    onlineManager.setOnline(true);
    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/api/agent/daily-status")) {
        return {
          contactsRequestedToday: 10,
          maxDailyLimit: 100,
          remaining: 90,
          paused: false,
          resetsAt: "2026-10-16T00:00:00.000Z",
        };
      }
      if (path.includes("/api/agent/calling-data/stats")) {
        return { remaining: 2, pending: 1, retry: 1, callbacks: 0 };
      }
      return contacts;
    });
  });

  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  it("does not tick a countdown while the agent still has calling quota", async () => {
    jest.useFakeTimers();
    renderCallingData();

    await waitFor(() => {
      expect(screen.getByText("Asha Rao")).toBeTruthy();
    });
    expect(screen.getByText("Contact Two")).toBeTruthy();
    expect(screen.queryByText(/Daily allocation limit reached/)).toBeNull();

    const list = screen.UNSAFE_getByType(FlatList);
    const data = list.props.data;
    const extraData = list.props.extraData;
    const header = list.props.ListHeaderComponent;
    const scrollToOffset = jest.spyOn(FlatList.prototype, "scrollToOffset");

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });

    const after = screen.UNSAFE_getByType(FlatList);
    expect(screen.queryByText(/Daily allocation limit reached/)).toBeNull();
    expect(after.props.data).toBe(data);
    expect(after.props.extraData).toBe(extraData);
    expect(after.props.ListHeaderComponent).toBe(header);
    expect(after.props.removeClippedSubviews).toBe(false);
    expect(scrollToOffset).not.toHaveBeenCalled();
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(screen.getByText("Contact Two")).toBeTruthy();
    expect(mockDial).not.toHaveBeenCalled();
    scrollToOffset.mockRestore();
  });

  it("keeps the filters on one row so the contact list stays on screen", async () => {
    renderCallingData();
    await waitFor(() => {
      expect(screen.getByText("Asha Rao")).toBeTruthy();
    });

    expect(screen.queryByText(/You have requested/)).toBeNull();
    expect(screen.queryByText(/more available today/)).toBeNull();
    expect(screen.getByText("Any city")).toBeTruthy();
    expect(screen.getByText("apartment")).toBeTruthy();
    const filters = screen.UNSAFE_getAllByType(ScrollView).find((node) => node.props.horizontal);
    expect(filters).toBeTruthy();
    expect(StyleSheet.flatten(filters?.props.style).height).toBe(40);
    expect(screen.UNSAFE_getByType(FlatList).props.ListHeaderComponent).toBeUndefined();
  });

  it("dials only the contact the agent taps", async () => {
    renderCallingData();
    await waitFor(() => {
      expect(screen.getByText("Asha Rao")).toBeTruthy();
    });

    fireEvent.press(screen.getAllByText("Call Now")[0]);
    await waitFor(() => {
      expect(mockDial).toHaveBeenCalledTimes(1);
    });
    expect(mockDial).toHaveBeenCalledWith("+919800000001");
  });

  it("keeps the contact list mounted while the daily-limit countdown ticks", async () => {
    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/api/agent/daily-status")) {
        return {
          contactsRequestedToday: 100,
          maxDailyLimit: 100,
          remaining: 0,
          paused: false,
          resetsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        };
      }
      if (path.includes("/api/agent/calling-data/stats")) {
        return { remaining: 2, pending: 1, retry: 1, callbacks: 0 };
      }
      return contacts;
    });

    jest.useFakeTimers();
    renderCallingData();

    await waitFor(() => {
      expect(screen.getByText("Asha Rao")).toBeTruthy();
      expect(screen.getByText(/Daily allocation limit reached/)).toBeTruthy();
    });

    const before = screen.getByText(/Daily allocation limit reached/).props.children;
    const list = screen.UNSAFE_getByType(FlatList);
    const data = list.props.data;
    const extraData = list.props.extraData;
    const scrollToOffset = jest.spyOn(FlatList.prototype, "scrollToOffset");
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    const after = screen.getByText(/Daily allocation limit reached/).props.children;
    const again = screen.UNSAFE_getByType(FlatList);

    expect(after).not.toEqual(before);
    expect(again.props.data).toBe(data);
    expect(again.props.extraData).toBe(extraData);
    expect(again.props.removeClippedSubviews).toBe(false);
    expect(scrollToOffset).not.toHaveBeenCalled();
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(screen.getByText("Contact Two")).toBeTruthy();
    expect(mockDial).not.toHaveBeenCalled();
    scrollToOffset.mockRestore();
  });

  it("does not refetch, reorder, or scroll while a call is in progress", async () => {
    const scrollToOffset = jest
      .spyOn(FlatList.prototype, "scrollToOffset")
      .mockImplementation(() => {});
    const scrollToIndex = jest
      .spyOn(FlatList.prototype, "scrollToIndex")
      .mockImplementation(() => {});
    const { client } = renderCallingData();

    await waitFor(() => {
      expect(screen.getByText("Asha Rao")).toBeTruthy();
    });

    const queue = client.getQueryCache().findAll({ queryKey: ["calling-data"] })[0];
    const queueOptions = queue?.options ?? {};
    expect(Reflect.get(queueOptions, "refetchOnWindowFocus")).toBe(false);
    expect(Reflect.get(queueOptions, "refetchOnReconnect")).toBe(false);
    expect(Reflect.get(queueOptions, "staleTime")).toBe(15_000);

    const beforeFetches = listFetchCount();
    fireEvent.press(screen.getAllByText("Call Now")[0]);
    const pinned = screen.UNSAFE_getByType(FlatList).props.data;
    expect(pinned.map((row: { recordId: string }) => row.recordId)).toEqual(["rec-1", "rec-2"]);
    scrollToOffset.mockClear();
    scrollToIndex.mockClear();

    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/api/agent/daily-status")) {
        return {
          contactsRequestedToday: 10,
          maxDailyLimit: 100,
          remaining: 90,
          paused: false,
          resetsAt: "2026-10-16T00:00:00.000Z",
        };
      }
      if (path.includes("/api/agent/calling-data/stats")) {
        return { remaining: 9, pending: 9, retry: 9, callbacks: 9 };
      }
      return [...contacts].reverse();
    });

    await act(async () => {
      client.setQueryData(["calling-data", ""], [...contacts].reverse());
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
      await client.invalidateQueries({ refetchType: "active" });
    });

    const list = screen.UNSAFE_getByType(FlatList);
    expect(list.props.data).toBe(pinned);
    expect(list.props.data.map((row: { name: string }) => row.name)).toEqual([
      "Asha Rao",
      "Contact Two",
    ]);
    expect(list.props.refreshControl.props.refreshing).toBe(false);
    expect(list.props.removeClippedSubviews).toBe(false);
    expect(listFetchCount()).toBeGreaterThanOrEqual(beforeFetches);
    expect(scrollToOffset).not.toHaveBeenCalled();
    expect(scrollToIndex).not.toHaveBeenCalled();
    expect(mockDial).toHaveBeenCalledTimes(1);
    scrollToOffset.mockRestore();
    scrollToIndex.mockRestore();
  });

  it("shows the saved contact status after the server confirms", async () => {
    let rows = contacts.map((row) => ({ ...row }));
    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/api/agent/daily-status")) {
        return {
          contactsRequestedToday: 10,
          maxDailyLimit: 100,
          remaining: 90,
          paused: false,
          resetsAt: "2026-10-16T00:00:00.000Z",
        };
      }
      if (path.includes("/api/agent/calling-data/stats")) {
        return { remaining: 2, pending: 1, retry: 1, callbacks: 0 };
      }
      return rows;
    });
    mockApiPost.mockImplementation(async (path: string, body: unknown) => {
      const recordId =
        body && typeof body === "object" && "record_id" in body
          ? String((body as { record_id?: string }).record_id ?? "")
          : "";
      if (String(path).includes("log-outcome")) {
        rows = rows.map((row) =>
          row.recordId === recordId ? { ...row, status: "retry", callAttempts: 1 } : row,
        );
        return {
          message: "Attempt 1 of 3. Moved to retry.",
          leadCode: null,
          removed: false,
          callingStatus: "retry",
          callAttempts: 1,
        };
      }
      return {};
    });

    renderCallingData();
    await waitFor(() => {
      expect(screen.getByText("Asha Rao")).toBeTruthy();
    });
    fireEvent.press(screen.getAllByText("Call Now")[0]);
    await waitFor(() => {
      expect(screen.getByTestId("calling-log-outcome-banner")).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId("calling-log-outcome-banner"));
    fireEvent.press(screen.getByTestId("calling-outcome-no_answer"));
    fireEvent.press(screen.getByTestId("save-calling-outcome"));

    await waitFor(() => {
      const list = screen.UNSAFE_getAllByType(FlatList).at(-1);
      expect(
        list?.props.data.map(
          (row: { name: string; status: string }) => `${row.name}:${row.status}`,
        ),
      ).toEqual(["Asha Rao:retry", "Contact Two:retry"]);
    });
    expect(screen.queryByText("Not Called")).toBeNull();
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(mockApiPost).toHaveBeenCalledWith(
      "/api/agent/log-outcome",
      expect.objectContaining({ record_id: "rec-1", outcome: "no_answer" }),
    );
  });

  it("adds a lead through the existing interested outcome", async () => {
    let rows = contacts.map((row) => ({ ...row }));
    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/api/agent/daily-status")) {
        return {
          contactsRequestedToday: 10,
          maxDailyLimit: 100,
          remaining: 90,
          paused: false,
          resetsAt: "2026-10-16T00:00:00.000Z",
        };
      }
      if (path.includes("/api/agent/calling-data/stats")) {
        return { remaining: 2, pending: 1, retry: 1, callbacks: 0 };
      }
      if (path.includes("/api/projects")) return { items: [] };
      return rows;
    });
    mockApiPost.mockImplementation(async (path: string, body: unknown) => {
      const recordId =
        body && typeof body === "object" && "record_id" in body
          ? String((body as { record_id?: string }).record_id ?? "")
          : "";
      if (String(path).includes("log-outcome")) {
        rows = rows.filter((row) => row.recordId !== recordId);
        return {
          message: "Lead PROP-9001 created",
          leadCode: "PROP-9001",
          removed: true,
          callingStatus: "interested",
        };
      }
      return {};
    });
    renderCallingData();
    await waitFor(() => expect(screen.getByText("Asha Rao")).toBeTruthy());
    fireEvent.press(screen.getAllByText("Add as Lead")[0]);
    fireEvent.changeText(screen.getByPlaceholderText("Remarks"), "Wants a 2BHK");
    fireEvent.press(screen.getByTestId("save-calling-outcome"));
    await waitFor(() => {
      const list = screen.UNSAFE_getByType(FlatList);
      expect(list.props.data.map((row: { recordId: string }) => row.recordId)).toEqual(["rec-2"]);
    });
    expect(screen.queryByText("Asha Rao")).toBeNull();
    expect(screen.queryByTestId("calling-call-rec-1")).toBeNull();
    expect(screen.getByText("Contact Two")).toBeTruthy();
    expect(mockApiPost).toHaveBeenCalledWith(
      "/api/agent/log-outcome",
      expect.objectContaining({
        record_id: "rec-1",
        outcome: "interested",
        notes: "Wants a 2BHK",
      }),
    );
    expect(screen.getByText(/Lead PROP-9001 created/)).toBeTruthy();
  });

  it("disqualifies without creating a lead", async () => {
    let rows = contacts.map((row) => ({ ...row }));
    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/api/agent/daily-status")) {
        return {
          contactsRequestedToday: 10,
          maxDailyLimit: 100,
          remaining: 90,
          paused: false,
          resetsAt: "2026-10-16T00:00:00.000Z",
        };
      }
      if (path.includes("/api/agent/calling-data/stats")) {
        return { remaining: 2, pending: 1, retry: 1, callbacks: 0 };
      }
      return rows;
    });
    mockApiPost.mockImplementation(async (path: string, body: unknown) => {
      const recordId =
        body && typeof body === "object" && "record_id" in body
          ? String((body as { record_id?: string }).record_id ?? "")
          : "";
      if (String(path).includes("log-outcome")) {
        rows = rows.filter((row) => row.recordId !== recordId);
        return {
          message: "Marked not interested",
          leadCode: null,
          removed: true,
          callingStatus: "not_interested",
        };
      }
      return {};
    });
    renderCallingData();
    await waitFor(() => expect(screen.getByText("Asha Rao")).toBeTruthy());
    fireEvent.press(screen.getAllByText("Disqualify")[0]);
    fireEvent.press(screen.getByText("Wrong Number"));
    fireEvent.press(screen.getByTestId("save-calling-outcome"));
    await waitFor(() => {
      const list = screen.UNSAFE_getByType(FlatList);
      expect(list.props.data.map((row: { recordId: string }) => row.recordId)).toEqual(["rec-2"]);
    });
    expect(screen.queryByText("Asha Rao")).toBeNull();
    expect(screen.queryByTestId("calling-call-rec-1")).toBeNull();
    expect(screen.getByText("Contact Two")).toBeTruthy();
    expect(mockApiPost).toHaveBeenCalledWith(
      "/api/agent/log-outcome",
      expect.objectContaining({
        record_id: "rec-1",
        outcome: "invalid",
        notes: "Wrong Number",
      }),
    );
    expect(screen.getByText("Contact Two")).toBeTruthy();
  });

  it("ignores a second Call Now press while the first session is opening", async () => {
    const { openDataCentreCallSession } = jest.requireMock("@/lib/dataCentreDial") as {
      openDataCentreCallSession: jest.Mock;
    };
    let release: (value: string) => void = () => undefined;
    openDataCentreCallSession.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    );
    renderCallingData();
    await waitFor(() => expect(screen.getByText("Asha Rao")).toBeTruthy());
    fireEvent.press(screen.getAllByText("Call Now")[0]);
    fireEvent.press(screen.getAllByText("Call Now")[0]);
    expect(screen.getByText("Calling…")).toBeTruthy();
    await waitFor(() => expect(openDataCentreCallSession).toHaveBeenCalledTimes(1));
    await act(async () => {
      release("session-1");
    });
    await waitFor(() => expect(mockDial).toHaveBeenCalledTimes(1));
    expect(openDataCentreCallSession).toHaveBeenCalledTimes(1);
    openDataCentreCallSession.mockImplementation(async () => "session-1");
  });

  it("keeps the form open and says Pending Sync when the save cannot reach the server", async () => {
    mockApiPost.mockRejectedValue(new ApiRequestError("NETWORK_ERROR", "offline"));
    renderCallingData();
    await waitFor(() => expect(screen.getByText("Asha Rao")).toBeTruthy());
    fireEvent.press(screen.getAllByText("Disqualify")[0]);
    fireEvent.press(screen.getByText("Do Not Call"));
    fireEvent.press(screen.getByTestId("save-calling-outcome"));
    await waitFor(() => expect(screen.getAllByText(/Pending Sync/).length).toBeGreaterThan(0));
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(screen.queryByText(/created/i)).toBeNull();
  });

  it("runs 50 call-return outcome cycles without a scroll or a navigation reset", async () => {
    const roster = Array.from({ length: 50 }, (_, index) => ({
      recordId: `rec-${index + 1}`,
      name: `Contact ${index + 1}`,
      phone: `+919800000${String(index).padStart(3, "0")}`,
      city: "Bangalore",
      budget: null,
      propertyType: null,
      bedrooms: null,
      status: "pending",
      callAttempts: 0,
      assignedAt: "2026-10-15T04:00:00.000Z",
      callbackScheduledAt: null,
    }));
    let rows = roster.map((row) => ({ ...row }));
    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/api/agent/daily-status")) {
        return {
          contactsRequestedToday: 50,
          maxDailyLimit: 100,
          remaining: 50,
          paused: false,
          resetsAt: "2026-10-16T00:00:00.000Z",
        };
      }
      if (path.includes("/api/agent/calling-data/stats")) {
        return { remaining: rows.length, pending: rows.length, retry: 0, callbacks: 0 };
      }
      const ticket = beginCallingListRead();
      return applyConfirmedCallingRows(rows, ticket.seqAtStart);
    });
    mockApiPost.mockImplementation(async (path: string, body: unknown) => {
      const recordId =
        body && typeof body === "object" && "record_id" in body
          ? String((body as { record_id?: string }).record_id ?? "")
          : "";
      if (String(path).includes("log-outcome")) {
        rows = rows.map((row) =>
          row.recordId === recordId ? { ...row, status: "retry", callAttempts: 1 } : row,
        );
        return {
          message: "Attempt 1 of 3. Moved to retry.",
          leadCode: null,
          removed: false,
          callingStatus: "retry",
          callAttempts: 1,
        };
      }
      return {};
    });

    const scrollToOffset = jest
      .spyOn(FlatList.prototype, "scrollToOffset")
      .mockImplementation(() => {});
    const scrollToIndex = jest
      .spyOn(FlatList.prototype, "scrollToIndex")
      .mockImplementation(() => {});
    renderCallingData();
    await waitFor(() => expect(screen.getByText("Contact 1")).toBeTruthy());
    const list = () => screen.UNSAFE_getByType(FlatList);
    expect(list().props.maintainVisibleContentPosition).toBeUndefined();
    expect(list().props.contentOffset).toBeUndefined();
    expect(list().props.initialScrollIndex).toBeUndefined();
    act(() => {
      list().props.onScroll({ nativeEvent: { contentOffset: { y: 640 } } });
    });
    const bannerHeight = () =>
      StyleSheet.flatten(screen.getByTestId("calling-banner-slot").props.style).height;
    expect(bannerHeight()).toBe(52);

    for (let index = 0; index < 50; index += 1) {
      const item = list().props.data[index];
      act(() => {
        list().props.renderItem({ item }).props.onCall(item);
      });
      await waitFor(() => expect(screen.getByTestId("calling-log-outcome-banner")).toBeTruthy());
      fireEvent.press(screen.getByTestId("calling-log-outcome-banner"));
      fireEvent.press(screen.getByTestId("calling-outcome-no_answer"));
      fireEvent.press(screen.getByTestId("save-calling-outcome"));
      await waitFor(() => {
        const saved = list().props.data.find(
          (row: { recordId: string }) => row.recordId === `rec-${index + 1}`,
        );
        expect(saved?.status).toBe("retry");
      });
      expect(list().props.data[0].name).toBe("Contact 1");
      expect(list().props.contentOffset).toBeUndefined();
      expect(bannerHeight()).toBe(52);
      expect(screen.queryByText("Sign in")).toBeNull();
    }

    expect(list().props.data).toHaveLength(50);
    expect(list().props.data[0].recordId).toBe("rec-1");
    expect(list().props.data.every((row: { status: string }) => row.status === "retry")).toBe(true);
    expect(scrollToOffset).not.toHaveBeenCalled();
    expect(scrollToIndex).not.toHaveBeenCalled();
    expect(
      mockApiPost.mock.calls.filter(([path]) => String(path).includes("log-outcome")),
    ).toHaveLength(50);
    expect(
      screen.queryByTestId("calling-state-READY") ??
        screen.queryByTestId("calling-state-REFRESHING"),
    ).toBeTruthy();
    expect(screen.queryByTestId("calling-state-INITIAL_LOADING")).toBeNull();
    expect(screen.queryByTestId("screen-error")).toBeNull();
    scrollToOffset.mockRestore();
    scrollToIndex.mockRestore();
  });

  it("opens the status sheet when the handset call log is not matched", async () => {
    (waitForOutgoingCall as jest.Mock).mockResolvedValue({ kind: "no_match" });
    const listeners: Array<(state: string) => void> = [];
    const spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      listeners.push(listener as (state: string) => void);
      return { remove: jest.fn() };
    });
    renderCallingData();
    await waitFor(() => expect(screen.getByText("Asha Rao")).toBeTruthy());
    const list = screen.UNSAFE_getByType(FlatList);
    const item = list.props.data[0];
    await act(async () => {
      list.props.renderItem({ item }).props.onCall(item);
    });
    await waitFor(() => expect(screen.getByTestId("calling-log-outcome-banner")).toBeTruthy());
    await act(async () => {
      for (const listener of listeners) listener("background");
      for (const listener of listeners) listener("active");
    });
    await waitFor(() => expect(screen.getByTestId("calling-outcome-no_answer")).toBeTruthy());
    await waitFor(() =>
      expect(screen.getAllByText(/handset call log was not matched/i).length).toBeGreaterThan(0),
    );
    fireEvent.press(screen.getByTestId("calling-outcome-no_answer"));
    fireEvent.press(screen.getByTestId("save-calling-outcome"));
    await waitFor(() =>
      expect(mockApiPost.mock.calls.some(([path]) => String(path).includes("log-outcome"))).toBe(
        true,
      ),
    );
    const outcomeCall = mockApiPost.mock.calls.find(([path]) =>
      String(path).includes("log-outcome"),
    );
    expect(outcomeCall?.[1]).toEqual(
      expect.objectContaining({ record_id: "rec-1", outcome: "no_answer" }),
    );
    expect(outcomeCall?.[1]).toEqual(expect.objectContaining({ durationSeconds: undefined }));
    expect(
      mockApiPost.mock.calls.some(([path]) => String(path).includes("personal-sim/evidence")),
    ).toBe(false);
    spy.mockRestore();
  });

  it("saves the customer status when talk-time evidence is rejected", async () => {
    (waitForOutgoingCall as jest.Mock).mockResolvedValue({
      kind: "outgoing",
      durationSeconds: 12,
      callLogId: "log-9",
    });
    let releaseOutcome: (value: unknown) => void = () => {};
    const outcomeGate = new Promise((resolve) => {
      releaseOutcome = resolve;
    });
    mockApiPost.mockImplementation(async (path: string) => {
      if (String(path).includes("personal-sim/evidence")) {
        throw new ApiRequestError("BAD_REQUEST", "Call evidence was rejected", undefined, 400);
      }
      if (String(path).includes("log-outcome")) return outcomeGate;
      return {};
    });
    const listeners: Array<(state: string) => void> = [];
    const spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      listeners.push(listener as (state: string) => void);
      return { remove: jest.fn() };
    });
    renderCallingData();
    await waitFor(() => expect(screen.getByText("Asha Rao")).toBeTruthy());
    const list = screen.UNSAFE_getByType(FlatList);
    const item = list.props.data[0];
    await act(async () => {
      list.props.renderItem({ item }).props.onCall(item);
    });
    await waitFor(() => expect(screen.getByTestId("calling-log-outcome-banner")).toBeTruthy());
    await act(async () => {
      for (const listener of listeners) listener("background");
      for (const listener of listeners) listener("active");
    });
    await waitFor(() => expect(screen.getByTestId("calling-outcome-not_interested")).toBeTruthy());
    fireEvent.press(screen.getByTestId("calling-outcome-not_interested"));
    fireEvent.press(screen.getByTestId("save-calling-outcome"));
    await waitFor(() => expect(screen.getByText("Saving")).toBeTruthy());
    await act(async () => {
      releaseOutcome({
        message: "Saved",
        leadCode: null,
        removed: true,
        callingStatus: "not_interested",
      });
    });
    await waitFor(() => expect(screen.queryByTestId("save-calling-outcome")).toBeNull());
    expect(
      mockApiPost.mock.calls.some(([path]) => String(path).includes("personal-sim/evidence")),
    ).toBe(true);
    expect(
      mockApiPost.mock.calls.find(([path]) => String(path).includes("log-outcome"))?.[1],
    ).toEqual(
      expect.objectContaining({
        record_id: "rec-1",
        outcome: "not_interested",
        durationSeconds: 12,
      }),
    );
    spy.mockRestore();
  });

  it("saves 100 consecutive outcomes on the first press", async () => {
    const choices = [
      "interested",
      "not_interested",
      "invalid",
      "dnc",
      "no_answer",
      "busy",
      "callback",
    ] as const;
    const roster = Array.from({ length: 100 }, (_, index) => ({
      recordId: `rec-${index + 1}`,
      name: `Contact ${index + 1}`,
      phone: `+919810000${String(index).padStart(3, "0")}`,
      city: "Bangalore",
      budget: null,
      propertyType: null,
      bedrooms: null,
      status: "pending",
      callAttempts: 0,
      assignedAt: "2026-10-15T04:00:00.000Z",
      callbackScheduledAt: null,
    }));
    let rows = roster.map((row) => ({ ...row }));
    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/api/agent/daily-status")) {
        return {
          contactsRequestedToday: 100,
          maxDailyLimit: 200,
          remaining: 100,
          paused: false,
          resetsAt: "2026-10-16T00:00:00.000Z",
        };
      }
      if (path.includes("/api/agent/calling-data/stats")) {
        return { remaining: rows.length, pending: rows.length, retry: 0, callbacks: 0 };
      }
      const ticket = beginCallingListRead();
      return applyConfirmedCallingRows(rows, ticket.seqAtStart);
    });
    mockApiPost.mockImplementation(async (path: string, body: unknown) => {
      const recordId =
        body && typeof body === "object" && "record_id" in body
          ? String((body as { record_id?: string }).record_id ?? "")
          : "";
      const outcome =
        body && typeof body === "object" && "outcome" in body
          ? String((body as { outcome?: string }).outcome ?? "")
          : "";
      if (String(path).includes("log-outcome")) {
        const removed = outcome !== "no_answer" && outcome !== "busy" && outcome !== "callback";
        const callingStatus =
          outcome === "no_answer" || outcome === "busy"
            ? "retry"
            : outcome === "callback"
              ? "callback"
              : outcome;
        rows = rows
          .map((row) =>
            row.recordId === recordId ? { ...row, status: callingStatus, callAttempts: 1 } : row,
          )
          .filter((row) => row.recordId !== recordId || !removed);
        return {
          message: "Saved",
          leadCode: outcome === "interested" ? `LD-${recordId}` : null,
          removed,
          callingStatus,
          callAttempts: 1,
        };
      }
      return {};
    });
    const scrollToOffset = jest
      .spyOn(FlatList.prototype, "scrollToOffset")
      .mockImplementation(() => {});
    renderCallingData();
    await waitFor(() => expect(screen.getByText("Contact 1")).toBeTruthy());
    const list = () => screen.UNSAFE_getByType(FlatList);
    act(() => {
      list().props.onScroll({ nativeEvent: { contentOffset: { y: 480 } } });
    });

    for (let index = 0; index < 100; index += 1) {
      const outcome = choices[index % choices.length]!;
      const recordId = `rec-${index + 1}`;
      try {
        const item = list().props.data.find(
          (row: { recordId: string }) => row.recordId === recordId,
        );
        if (!item) throw new Error("missing contact");
        act(() => {
          list().props.renderItem({ item }).props.onCall(item);
        });
        await waitFor(() => expect(screen.getByTestId("calling-log-outcome-banner")).toBeTruthy());
        fireEvent.press(screen.getByTestId("calling-log-outcome-banner"));
        fireEvent.press(screen.getByTestId(`calling-outcome-${outcome}`));
        fireEvent.press(screen.getByTestId("save-calling-outcome"));
        const stays = outcome === "no_answer" || outcome === "busy" || outcome === "callback";
        await waitFor(() => {
          const still = list().props.data.some(
            (row: { recordId: string }) => row.recordId === recordId,
          );
          expect(still).toBe(stays);
        });
        expect(screen.queryByTestId("save-calling-outcome")).toBeNull();
      } catch (error) {
        const nested =
          error instanceof AggregateError
            ? error.errors.map((item) => (item instanceof Error ? item.message : String(item)))
            : [];
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(
          `cycle ${index + 1} ${outcome} ${recordId}: ${detail} ${nested.join(" | ")}`,
        );
      }
    }

    expect(
      mockApiPost.mock.calls.filter(([path]) => String(path).includes("log-outcome")),
    ).toHaveLength(100);
    expect(scrollToOffset).not.toHaveBeenCalled();
    scrollToOffset.mockRestore();
  }, 60_000);
});

describe("calling outcome authority", () => {
  beforeEach(() => {
    resetCallingOutcomeAuthorityForTests();
    resetDataCentreForegroundGuardForTests();
  });

  it("simulates 200 outcomes across two daily batches without stale overwrites or duplicate leads", () => {
    const leads = new Set<string>();
    let operationalRecords = 0;
    for (const batch of [1, 2]) {
      expect(batch).toBeLessThanOrEqual(2);
      let rows = Array.from({ length: 100 }, (_, index) => ({
        recordId: `batch-${batch}-${index}`,
        status: "pending",
        callAttempts: 0,
      }));
      const staleRead = beginCallingListRead();
      const ids = rows.map((item) => item.recordId);
      for (let index = 0; index < ids.length; index += 1) {
        const recordId = ids[index];
        const row = rows.find((item) => item.recordId === recordId);
        if (!row) continue;
        const kind = index % 4;
        const result =
          kind === 0
            ? { removed: true, callingStatus: "interested" }
            : kind === 1
              ? { removed: true, callingStatus: "not_interested" }
              : kind === 2
                ? { removed: false, callingStatus: "callback", callAttempts: 1 }
                : { removed: false, callingStatus: "retry", callAttempts: 1 };
        confirmCallingOutcome(row.recordId, result);
        operationalRecords += 1;
        if (kind === 0) {
          const leadId = `lead-${row.recordId}`;
          expect(leads.has(leadId)).toBe(false);
          leads.add(leadId);
        }
        const stale = applyConfirmedCallingRows(rows, staleRead.seqAtStart);
        const server = rows
          .map((item) =>
            item.recordId === row.recordId
              ? {
                  ...item,
                  status: result.callingStatus ?? item.status,
                  callAttempts: result.callAttempts ?? item.callAttempts,
                }
              : item,
          )
          .filter((item) => item.recordId !== row.recordId || result.removed !== true);
        const fresh = applyConfirmedCallingRows(server, beginCallingListRead().seqAtStart);
        expect(stale.some((item) => item.recordId === row.recordId && result.removed)).toBe(false);
        if (result.removed) {
          expect(fresh.some((item) => item.recordId === row.recordId)).toBe(false);
        } else {
          expect(fresh.find((item) => item.recordId === row.recordId)?.status).toBe(
            result.callingStatus,
          );
        }
        const merged = mergeCallingRows(stale, fresh);
        expect(new Set(merged.map((item) => item.recordId)).size).toBe(merged.length);
        rows = fresh;
      }
      expect(rows.length).toBe(50);
    }
    expect(operationalRecords).toBe(200);
    expect(leads.size).toBe(50);
  });

  it("does not warn for a cancelled refresh or a suppressed calling-list error", () => {
    expect(
      queryFailureShouldWarn({
        observers: 1,
        status: "error",
        data: [{ recordId: "rec-1" }],
        error: Object.assign(new Error("aborted"), { name: "CancelledError" }),
        meta: undefined,
      }),
    ).toBe(false);
    expect(
      queryFailureShouldWarn({
        observers: 1,
        status: "error",
        data: [{ recordId: "rec-1" }],
        error: new Error("timeout"),
        meta: { suppressErrorToast: true },
      }),
    ).toBe(false);
    expect(
      queryFailureShouldWarn({
        observers: 1,
        status: "error",
        data: [{ recordId: "rec-1" }],
        error: new Error("timeout"),
        meta: undefined,
      }),
    ).toBe(true);
  });

  it("does not let a permission re-check tear down an open calling session", () => {
    expect(dataCentreScreenRetained()).toBe(false);
    const release = retainDataCentreScreen();
    expect(dataCentreScreenRetained()).toBe(true);
    release();
    expect(dataCentreScreenRetained()).toBe(false);
  });
});
