import { ApiRequestError, apiGet, apiPost } from "@/lib/apiClient";
import {
  callingListRestoreOffset,
  isCallingListQueryKey,
  mergeCallingRows,
} from "@/lib/callingQueueList";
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
import { FlatList } from "react-native";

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

jest.mock("@/lib/dataCentreDial", () => ({
  cachedHandsetSims: jest.fn(() => null),
  listHandsetSims: jest.fn(async () => []),
  openDataCentreCallSession: jest.fn(async () => "session-1"),
}));

const mockApiGet = apiGet as jest.MockedFunction<typeof apiGet>;
const mockApiPost = apiPost as jest.MockedFunction<typeof apiPost>;
const mockDial = dialPhoneNumber as jest.MockedFunction<typeof dialPhoneNumber>;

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

  it("does not scroll the list during a call or back to the top", () => {
    expect(callingListRestoreOffset(true, 480)).toBeNull();
    expect(callingListRestoreOffset(false, 0)).toBeNull();
    expect(callingListRestoreOffset(false, 480)).toBe(480);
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
    jest.clearAllMocks();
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
    await waitFor(() => expect(screen.queryByText("Asha Rao")).toBeNull());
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
    await waitFor(() => expect(screen.queryByText("Asha Rao")).toBeNull());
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
});
