jest.mock("@/lib/customerCallSync", () => ({
  syncCustomerCalls: jest.fn(async () => ({
    status: "synced",
    pending: 0,
    confirmedAt: "2026-12-15T12:00:00.000Z",
    failure: null,
    uploaded: 1,
  })),
}));

jest.mock("@/lib/queryClient", () => ({
  queryClient: { invalidateQueries: jest.fn() },
}));

jest.mock("expo-task-manager", () => ({
  defineTask: jest.fn(),
  isTaskRegisteredAsync: jest.fn(async () => false),
}));

jest.mock("expo-background-fetch", () => ({
  BackgroundFetchResult: { NewData: 1, NoData: 2, Failed: 3 },
  BackgroundFetchStatus: { Available: 3, Denied: 1, Restricted: 2 },
  getStatusAsync: jest.fn(async () => 3),
  registerTaskAsync: jest.fn(async () => undefined),
}));

import { syncCustomerCalls } from "@/lib/customerCallSync";
import { requestCustomerCallSync } from "@/lib/customerCallSyncScheduler";

const sync = syncCustomerCalls as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  sync.mockClear();
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("customer call sync scheduling", () => {
  it("shares one upload while a sync is already running", async () => {
    let release: (value: unknown) => void = () => undefined;
    sync.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const first = requestCustomerCallSync("manual");
    const second = requestCustomerCallSync("online");
    expect(sync).toHaveBeenCalledTimes(1);
    release({
      status: "pending",
      pending: 2,
      confirmedAt: null,
      failure: "offline",
      uploaded: 0,
    });
    await Promise.all([first, second]);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("scans again after a call so a delayed handset row is uploaded", async () => {
    sync.mockResolvedValue({
      status: "synced",
      pending: 0,
      confirmedAt: "2026-12-15T12:00:00.000Z",
      failure: null,
      uploaded: 0,
    });
    await requestCustomerCallSync("call-finished");
    expect(sync).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(8_000);
    expect(sync).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(17_000);
    expect(sync).toHaveBeenCalledTimes(3);
  });
});
