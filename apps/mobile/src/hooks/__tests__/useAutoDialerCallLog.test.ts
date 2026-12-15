jest.mock("@/lib/customerCallSyncScheduler", () => ({
  requestCustomerCallSync: jest.fn(async () => ({ status: "unavailable", pending: 0 })),
}));

jest.mock("@/lib/callLogNative", () => ({
  waitForOutgoingCall: jest.fn(),
  requestCallLogPermission: jest.fn().mockResolvedValue(false),
}));

jest.mock("@/hooks/useCallDurationTracking", () => ({
  useCallDurationTracking: jest.fn(({ onReturn }: { onReturn: (info: unknown) => void }) => ({
    beginCall: jest.fn(),
    clearCallSession: jest.fn(),
    __onReturn: onReturn,
  })),
}));

import { useAutoDialerCallLog } from "@/hooks/useAutoDialerCallLog";
import { useCallDurationTracking } from "@/hooks/useCallDurationTracking";
import { waitForOutgoingCall } from "@/lib/callLogNative";
import { requestCustomerCallSync } from "@/lib/customerCallSyncScheduler";
import { act, renderHook, waitFor } from "@testing-library/react-native";

describe("useAutoDialerCallLog auto-record", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (waitForOutgoingCall as jest.Mock).mockResolvedValue({
      kind: "outgoing",
      durationSeconds: 12,
    });
  });

  function startDial(logCall: jest.Mock) {
    const { result } = renderHook(() => useAutoDialerCallLog({ logCall }));
    act(() => {
      result.current.beginCall({
        leadId: "lead-1",
        leadName: "Test",
        phoneNumber: "+918971558855",
      });
    });
    const tracking = (useCallDurationTracking as jest.Mock).mock.results.at(-1)?.value as {
      __onReturn: (info: { calledAt: string; durationMinutes: number }) => void;
    };
    return { result, tracking };
  }

  it("automatically logs answered + talk seconds without agent confirm", async () => {
    const logCall = jest.fn().mockResolvedValue({ ok: true });
    const onLogged = jest.fn();

    const { result } = renderHook(() =>
      useAutoDialerCallLog({
        logCall,
        onLogged,
      }),
    );

    act(() => {
      result.current.beginCall({
        leadId: "lead-1",
        leadName: "Test",
        phoneNumber: "+918971558855",
      });
    });

    const tracking = (useCallDurationTracking as jest.Mock).mock.results.at(-1)?.value as {
      __onReturn: (info: { calledAt: string; durationMinutes: number }) => void;
    };

    act(() => {
      tracking.__onReturn({
        calledAt: new Date(Date.now() - 30_000).toISOString(),
        durationMinutes: 0,
      });
    });

    await waitFor(() => {
      expect(logCall).toHaveBeenCalled();
    });
    expect(requestCustomerCallSync).toHaveBeenCalledWith("call-finished");

    expect(logCall).toHaveBeenCalledWith(
      expect.objectContaining({
        lead_id: "lead-1",
        phone_number: "+918971558855",
        duration_seconds: 12,
        outcome: "answered",
        source: "mobile-auto",
      }),
    );
    expect(onLogged).toHaveBeenCalledWith(
      "answered",
      expect.objectContaining({
        leadId: "lead-1",
        durationSeconds: 12,
        outcome: "answered",
      }),
    );
    expect(result.current.autoLoggedCall?.outcome).toBe("answered");
    expect(result.current.isPendingLog).toBe(false);
    expect(result.current.pendingLog).toBeNull();
  });

  it("logs a zero-duration outgoing row as dialled and not connected", async () => {
    (waitForOutgoingCall as jest.Mock).mockResolvedValue({
      kind: "outgoing",
      durationSeconds: 0,
      callLogId: "row-0",
    });
    const logCall = jest.fn().mockResolvedValue({ ok: true });
    const { tracking } = startDial(logCall);
    act(() => {
      tracking.__onReturn({
        calledAt: new Date(Date.now() - 20_000).toISOString(),
        durationMinutes: 0,
      });
    });
    await waitFor(() => {
      expect(logCall).toHaveBeenCalledWith(
        expect.objectContaining({ duration_seconds: 0, outcome: "no_answer" }),
      );
    });
  });

  it.each([
    ["missing row", { kind: "no_match" }],
    ["incoming or other rejected direction", { kind: "ambiguous" }],
    ["permission denied", { kind: "permission_denied" }],
    ["read failure", { kind: "read_failed" }],
    ["missing module", { kind: "unavailable" }],
  ] as const)("does not invent a call record for %s", async (_label, read) => {
    (waitForOutgoingCall as jest.Mock).mockResolvedValue(read);
    const logCall = jest.fn().mockResolvedValue({ ok: true });
    const { tracking } = startDial(logCall);

    act(() => {
      tracking.__onReturn({
        calledAt: new Date(Date.now() - 20_000).toISOString(),
        durationMinutes: 1,
      });
    });

    await act(async () => {
      await Promise.resolve();
    });
    expect(logCall).not.toHaveBeenCalled();
  });

  it("submits one outgoing row to the explicit session and does not also log a call", async () => {
    (waitForOutgoingCall as jest.Mock).mockResolvedValue({
      kind: "outgoing",
      durationSeconds: 4,
      callLogId: "row-9",
    });
    const logCall = jest.fn().mockResolvedValue({ ok: true });
    const onLogged = jest.fn();
    const submitDeviceEvidence = jest.fn().mockResolvedValue({
      eligible: true,
      unverified: false,
      callRecordId: "call-1",
    });
    const { result } = renderHook(() =>
      useAutoDialerCallLog({ logCall, submitDeviceEvidence, onLogged }),
    );
    act(() => {
      result.current.beginCall(
        { leadId: "lead-1", leadName: "Test", phoneNumber: "+918971558855" },
        "session-1",
      );
    });
    const tracking = (useCallDurationTracking as jest.Mock).mock.results.at(-1)?.value as {
      __onReturn: (info: { calledAt: string; durationMinutes: number }) => void;
    };
    act(() => {
      tracking.__onReturn({
        calledAt: new Date(Date.now() - 20_000).toISOString(),
        durationMinutes: 0,
      });
    });
    await waitFor(() => {
      expect(submitDeviceEvidence).toHaveBeenCalledWith(
        expect.objectContaining({ sessionId: "session-1", callLogId: "row-9", durationSeconds: 4 }),
      );
    });
    expect(logCall).not.toHaveBeenCalled();
    expect(onLogged).toHaveBeenCalledWith(
      "answered",
      expect.objectContaining({ leadId: "lead-1", counted: true, durationSeconds: 4 }),
    );
    expect(result.current.verificationMessage).toMatch(/does not prove a person answered/);
  });

  it("opens the lead status sheet when the call log cannot be matched and does not invent a count", async () => {
    (waitForOutgoingCall as jest.Mock).mockResolvedValue({ kind: "no_match" });
    const logCall = jest.fn().mockResolvedValue({ ok: true });
    const onLogged = jest.fn();
    const { result } = renderHook(() =>
      useAutoDialerCallLog({
        logCall,
        onLogged,
        submitDeviceEvidence: jest.fn(),
      }),
    );
    act(() => {
      result.current.beginCall(
        { leadId: "lead-1", leadName: "Test", phoneNumber: "+918971558855" },
        "session-1",
      );
    });
    const tracking = (useCallDurationTracking as jest.Mock).mock.results.at(-1)?.value as {
      __onReturn: (info: { calledAt: string; durationMinutes: number }) => void;
    };
    act(() => {
      tracking.__onReturn({
        calledAt: new Date(Date.now() - 20_000).toISOString(),
        durationMinutes: 0,
      });
    });
    await waitFor(() => {
      expect(onLogged).toHaveBeenCalledWith(
        "no_answer",
        expect.objectContaining({ leadId: "lead-1", counted: false }),
      );
    });
    expect(logCall).not.toHaveBeenCalled();
  });

  it("keeps the explicit session and asks for a retry when evidence submission fails", async () => {
    (waitForOutgoingCall as jest.Mock).mockResolvedValue({
      kind: "outgoing",
      durationSeconds: 4,
      callLogId: "row-9",
    });
    const logCall = jest.fn().mockResolvedValue({ ok: true });
    const submitDeviceEvidence = jest.fn().mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useAutoDialerCallLog({ logCall, submitDeviceEvidence }));
    act(() => {
      result.current.beginCall(
        { leadId: "lead-1", leadName: "Test", phoneNumber: "+918971558855" },
        "session-1",
      );
    });
    const tracking = (useCallDurationTracking as jest.Mock).mock.results.at(-1)?.value as {
      __onReturn: (info: { calledAt: string; durationMinutes: number }) => void;
    };
    act(() => {
      tracking.__onReturn({
        calledAt: new Date(Date.now() - 20_000).toISOString(),
        durationMinutes: 0,
      });
    });
    await waitFor(() => {
      expect(result.current.verificationMessage).toMatch(/retry from the lead/);
    });
    expect(submitDeviceEvidence).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "session-1", callLogId: "row-9" }),
    );
    expect(logCall).not.toHaveBeenCalled();
  });
});
