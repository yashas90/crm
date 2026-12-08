import { readOutgoingCall, waitForOutgoingCall } from "@/lib/callLogNative";
import { NativeModules, PermissionsAndroid, Platform } from "react-native";

describe("readOutgoingCall", () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    jest.spyOn(PermissionsAndroid, "check").mockResolvedValue(true);
  });

  afterEach(() => {
    Platform.OS = originalOs;
    NativeModules.CallLogModule = undefined;
    jest.restoreAllMocks();
  });

  it("reports a missing native module without a duration", async () => {
    Platform.OS = "android";
    NativeModules.CallLogModule = undefined;
    await expect(readOutgoingCall("9876543210", 1)).resolves.toEqual({ kind: "unavailable" });
  });

  it("reports permission denied and permission revoked as denied", async () => {
    Platform.OS = "android";
    NativeModules.CallLogModule = { matchOutgoingCall: jest.fn() };
    jest.spyOn(PermissionsAndroid, "check").mockResolvedValue(false);
    await expect(readOutgoingCall("9876543210", 1)).resolves.toEqual({
      kind: "permission_denied",
    });
    expect(NativeModules.CallLogModule.matchOutgoingCall).not.toHaveBeenCalled();
  });

  it("reports a native read failure", async () => {
    Platform.OS = "android";
    NativeModules.CallLogModule = {
      matchOutgoingCall: jest.fn().mockRejectedValue(new Error("resolver")),
    };
    await expect(readOutgoingCall("9876543210", 1)).resolves.toEqual({ kind: "read_failed" });
  });

  it.each(["no_match", "ambiguous", "permission_denied", "read_failed"] as const)(
    "passes through %s without inventing a duration",
    async (kind) => {
      Platform.OS = "android";
      NativeModules.CallLogModule = {
        matchOutgoingCall: jest.fn().mockResolvedValue({ kind }),
      };
      await expect(readOutgoingCall("9876543210", 1)).resolves.toEqual({ kind });
    },
  );

  it("returns an outgoing duration only when the native result says outgoing", async () => {
    Platform.OS = "android";
    NativeModules.CallLogModule = {
      matchOutgoingCall: jest.fn().mockResolvedValue({ kind: "outgoing", durationSeconds: 12 }),
    };
    await expect(readOutgoingCall("9876543210", 1)).resolves.toEqual({
      kind: "outgoing",
      durationSeconds: 12,
      callLogId: "",
    });
  });

  it("keeps the matched outgoing call log id for the authorized session", async () => {
    Platform.OS = "android";
    NativeModules.CallLogModule = {
      matchOutgoingCall: jest.fn().mockResolvedValue({
        kind: "outgoing",
        durationSeconds: 4,
        callLogId: "row-1",
      }),
    };
    await expect(readOutgoingCall("9876543210", 1)).resolves.toEqual({
      kind: "outgoing",
      durationSeconds: 4,
      callLogId: "row-1",
    });
  });

  it("keeps a zero-duration outgoing row as zero and not as a missing read", async () => {
    Platform.OS = "android";
    NativeModules.CallLogModule = {
      matchOutgoingCall: jest.fn().mockResolvedValue({ kind: "outgoing", durationSeconds: 0 }),
    };
    await expect(readOutgoingCall("9876543210", 1)).resolves.toEqual({
      kind: "outgoing",
      durationSeconds: 0,
      callLogId: "",
    });
  });
});

describe("waitForOutgoingCall", () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    jest.spyOn(PermissionsAndroid, "check").mockResolvedValue(true);
  });

  afterEach(() => {
    Platform.OS = originalOs;
    NativeModules.CallLogModule = undefined;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("retries only a missing row", async () => {
    jest.useFakeTimers();
    Platform.OS = "android";
    const match = jest
      .fn()
      .mockResolvedValueOnce({ kind: "no_match" })
      .mockResolvedValueOnce({ kind: "outgoing", durationSeconds: 0 });
    NativeModules.CallLogModule = { matchOutgoingCall: match };

    const pending = waitForOutgoingCall("9876543210", 1, [2000, 2500]);
    await jest.advanceTimersByTimeAsync(2000);
    await jest.advanceTimersByTimeAsync(2500);
    await expect(pending).resolves.toEqual({ kind: "outgoing", durationSeconds: 0, callLogId: "" });
    expect(match).toHaveBeenCalledTimes(2);
  });

  it("does not retry permission denial, read failure, or an ambiguous match", async () => {
    jest.useFakeTimers();
    Platform.OS = "android";
    const match = jest.fn().mockResolvedValue({ kind: "ambiguous" });
    NativeModules.CallLogModule = { matchOutgoingCall: match };

    const pending = waitForOutgoingCall("9876543210", 1, [2000, 2500]);
    await jest.advanceTimersByTimeAsync(2000);
    await expect(pending).resolves.toEqual({ kind: "ambiguous" });
    expect(match).toHaveBeenCalledTimes(1);
  });

  it("stops when a new dial aborts the read", async () => {
    jest.useFakeTimers();
    Platform.OS = "android";
    const match = jest.fn().mockResolvedValue({ kind: "no_match" });
    NativeModules.CallLogModule = { matchOutgoingCall: match };
    const abort = new AbortController();

    const pending = waitForOutgoingCall("9876543210", 1, [2000, 2500], abort.signal);
    await jest.advanceTimersByTimeAsync(500);
    abort.abort();
    await jest.advanceTimersByTimeAsync(5000);
    await expect(pending).resolves.toEqual({ kind: "no_match" });
    expect(match).not.toHaveBeenCalled();
  });
});
