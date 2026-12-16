import { ApiRequestError } from "@/lib/apiClient";
import { syncCustomerCalls } from "@/lib/customerCallSync";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeModules, Platform } from "react-native";

jest.mock("@/lib/callLogNative", () => ({
  hasCallLogPermission: jest.fn(async () => true),
}));

jest.mock("@/lib/auth", () => ({
  getToken: jest.fn(() => "session-token"),
}));

jest.mock("@/lib/apiClient", () => {
  class ApiRequestError extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  }
  return {
    ApiRequestError,
    apiGet: jest.fn(),
    apiPost: jest.fn(),
  };
});

const apiGet = jest.requireMock("@/lib/apiClient").apiGet as jest.Mock;
const apiPost = jest.requireMock("@/lib/apiClient").apiPost as jest.Mock;
const hasCallLogPermission = jest.requireMock("@/lib/callLogNative")
  .hasCallLogPermission as jest.Mock;
const getToken = jest.requireMock("@/lib/auth").getToken as jest.Mock;

const matched = {
  kind: "matched",
  callLogId: "handset-38",
  phoneKey: "9876543210",
  callType: 2,
  durationSeconds: 0,
  startedAtMs: Date.parse("2026-12-15T10:05:00.000Z"),
};

beforeEach(async () => {
  await AsyncStorage.clear();
  apiGet.mockReset();
  apiPost.mockReset();
  hasCallLogPermission.mockResolvedValue(true);
  getToken.mockReturnValue("session-token");
  Platform.OS = "android";
  apiGet.mockResolvedValue({ keys: ["9876543210"] });
  NativeModules.CallLogModule = {
    matchCustomerCalls: jest.fn(async () => [matched, { ...matched }]),
  };
});

afterEach(() => {
  NativeModules.CallLogModule = undefined;
});

describe("syncCustomerCalls", () => {
  it("does not upload call logs before a session exists", async () => {
    getToken.mockReturnValue(null);
    const result = await syncCustomerCalls();
    expect(result.status).toBe("unavailable");
    expect(result.uploaded).toBe(0);
    expect(apiGet).not.toHaveBeenCalled();
    expect(apiPost).not.toHaveBeenCalled();
    expect(NativeModules.CallLogModule.matchCustomerCalls).not.toHaveBeenCalled();
  });

  it("keeps the handset row when the server has not confirmed receipt", async () => {
    apiPost.mockRejectedValue(new ApiRequestError("NETWORK_ERROR", "offline"));
    const result = await syncCustomerCalls();
    expect(result.status).toBe("pending");
    expect(result.pending).toBe(1);
    expect(result.confirmedAt).toBeNull();
    const stored = JSON.parse(
      (await AsyncStorage.getItem("propninja_customer_call_queue")) ?? "[]",
    );
    expect(stored).toHaveLength(1);
    expect(stored[0].callLogId).toBe("handset-38");
    expect(await AsyncStorage.getItem("propninja_customer_call_confirmed_ms")).toBeNull();
  });

  it("clears the queue only after the server confirms and does not upload the same id twice", async () => {
    apiPost.mockResolvedValue({ confirmed: true, accepted: 1, skipped: 0 });
    const first = await syncCustomerCalls();
    expect(first.status).toBe("synced");
    expect(first.pending).toBe(0);
    const firstBody = apiPost.mock.calls[0]?.[1] as { calls: { callLogId: string }[] };
    expect(firstBody.calls.map((row) => row.callLogId)).toEqual(["handset-38"]);
    expect(await AsyncStorage.getItem("propninja_customer_call_queue")).toBeNull();

    apiPost.mockClear();
    const second = await syncCustomerCalls();
    expect(second.status).toBe("synced");
    const secondBody = apiPost.mock.calls[0]?.[1] as { calls: { callLogId: string }[] };
    expect(secondBody.calls.filter((row) => row.callLogId === "handset-38")).toHaveLength(1);
    const since = (NativeModules.CallLogModule.matchCustomerCalls as jest.Mock).mock
      .calls[1]?.[1] as number;
    expect(since).toBeLessThanOrEqual(Date.now() - 29 * 60 * 1000);
  });

  it("names missing handset history and still uploads the calls the phone still has", async () => {
    NativeModules.CallLogModule.matchCustomerCalls = jest.fn(async () => [
      matched,
      {
        kind: "handset_history_unavailable",
        oldestAvailableMs: Date.parse("2026-12-12T00:00:00.000Z"),
      },
    ]);
    apiPost.mockResolvedValue({ confirmed: true, accepted: 1, skipped: 0 });
    const result = await syncCustomerCalls();
    expect(result.uploaded).toBe(1);
    expect(result.status).toBe("synced");
    expect(result.failure).toBe(
      "Handset call history before 2026-12-12T00:00:00.000Z is not on this phone.",
    );
  });

  it("keeps the checkpoint at the last confirmed call when the handset batch is unfinished", async () => {
    const older = {
      ...matched,
      callLogId: "old",
      startedAtMs: Date.parse("2026-12-01T00:00:00.000Z"),
    };
    const newer = {
      ...matched,
      callLogId: "new",
      startedAtMs: Date.parse("2026-12-14T00:00:00.000Z"),
    };
    NativeModules.CallLogModule.matchCustomerCalls = jest.fn(async () => [
      older,
      newer,
      { kind: "batch_limited", resumeAfterMs: Date.parse("2026-12-14T00:01:00.000Z") },
    ]);
    apiPost.mockResolvedValue({ confirmed: true, accepted: 2, skipped: 0 });
    const result = await syncCustomerCalls();
    expect(result.status).toBe("pending");
    expect(result.uploaded).toBe(2);
    expect(await AsyncStorage.getItem("propninja_customer_call_confirmed_ms")).toBe(
      String(Date.parse("2026-12-14T00:00:00.000Z")),
    );
  });

  it("keeps an unconfirmed row when the server accepts only part of the batch", async () => {
    const older = {
      ...matched,
      callLogId: "old-partial",
      startedAtMs: Date.parse("2026-12-01T00:00:00.000Z"),
    };
    const newer = {
      ...matched,
      callLogId: "new-partial",
      startedAtMs: Date.parse("2026-12-10T00:00:00.000Z"),
    };
    NativeModules.CallLogModule.matchCustomerCalls = jest.fn(async () => [older, newer]);
    apiPost.mockResolvedValue({
      confirmed: true,
      accepted: 1,
      skipped: 0,
      acceptedCallLogIds: ["old-partial"],
    });
    const result = await syncCustomerCalls();
    expect(result.status).toBe("pending");
    expect(result.uploaded).toBe(1);
    const stored = JSON.parse(
      (await AsyncStorage.getItem("propninja_customer_call_queue")) ?? "[]",
    );
    expect(stored.map((row: { callLogId: string }) => row.callLogId)).toEqual(["new-partial"]);
    const checkpoint = Number(await AsyncStorage.getItem("propninja_customer_call_confirmed_ms"));
    expect(checkpoint).toBeLessThan(newer.startedAtMs);
  });

  it("keeps the queue after an interrupted upload and sends it again after restart", async () => {
    apiPost.mockRejectedValueOnce(new ApiRequestError("NETWORK_ERROR", "upload stopped"));
    const first = await syncCustomerCalls();
    expect(first.status).toBe("pending");
    expect(await AsyncStorage.getItem("propninja_customer_call_confirmed_ms")).toBeNull();
    apiPost.mockResolvedValue({ confirmed: true, accepted: 1, skipped: 0 });
    const second = await syncCustomerCalls();
    expect(second.status).toBe("synced");
    expect(second.uploaded).toBe(1);
  });

  it("does not upload a handset row the native matcher left unmatched", async () => {
    NativeModules.CallLogModule.matchCustomerCalls = jest.fn(async () => [
      matched,
      { kind: "personal", callLogId: "home", phoneKey: "9000000000" },
    ]);
    apiPost.mockResolvedValue({ confirmed: true, accepted: 1, skipped: 0 });
    await syncCustomerCalls();
    const body = apiPost.mock.calls[0]?.[1] as { calls: { callLogId: string }[] };
    expect(body.calls.map((row) => row.callLogId)).toEqual(["handset-38"]);
  });

  it("does not mark the phone synced when the server declines the batch", async () => {
    apiPost.mockResolvedValue({ confirmed: false, accepted: 0, skipped: 1 });
    const result = await syncCustomerCalls();
    expect(result.status).toBe("pending");
    expect(result.failure).toBe("The server did not confirm this phone.");
    expect(await AsyncStorage.getItem("propninja_customer_call_confirmed_ms")).toBeNull();
  });
});
