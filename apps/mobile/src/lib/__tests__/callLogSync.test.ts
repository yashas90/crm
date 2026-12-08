jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/lib/apiClient", () => ({
  apiPost: jest.fn(() => Promise.resolve({ ok: true })),
}));

import { apiPost } from "@/lib/apiClient";
import { getOsCallLogPermissionStatus, syncOsCallLogMetadata } from "@/lib/callLogSync";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeModules, Platform } from "react-native";

describe("getOsCallLogPermissionStatus", () => {
  it("returns UNAVAILABLE on iOS", () => {
    const original = Platform.OS;
    Platform.OS = "ios";
    expect(getOsCallLogPermissionStatus(true)).toBe("UNAVAILABLE");
    Platform.OS = original;
  });
});

describe("syncOsCallLogMetadata", () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Platform.OS = "android";
    NativeModules.CallLogModule = {
      getRecentCalls: jest.fn().mockResolvedValue([
        {
          callLogId: "99",
          phoneNumber: "9876543210",
          callType: "OUTGOING",
          callStartTimeMs: Date.now(),
          durationSeconds: 40,
        },
      ]),
    };
  });

  afterEach(() => {
    Platform.OS = originalOs;
    NativeModules.CallLogModule = undefined;
  });

  it("does not upload personal call history on resume or from a pending cursor", async () => {
    const result = await syncOsCallLogMetadata();
    expect(result).toEqual({ status: "disabled", uploaded: 0 });
    expect(apiPost).not.toHaveBeenCalled();
    expect(NativeModules.CallLogModule.getRecentCalls).not.toHaveBeenCalled();
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith("propninja_call_log_sync_cursor_ms");
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });
});
