import { ApiRequestError } from "@/lib/apiClient";
import {
  flushPendingDataCentreOutcomes,
  queuePendingDataCentreOutcome,
} from "@/lib/pendingDataCentreOutcome";
import AsyncStorage from "@react-native-async-storage/async-storage";

jest.mock("@/lib/apiClient", () => {
  class ApiRequestError extends Error {
    code: string;
    status?: number;
    constructor(code: string, message: string, _details?: unknown, status?: number) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  return { ApiRequestError, apiPost: jest.fn(), apiGet: jest.fn() };
});

jest.mock("@/lib/queryClient", () => ({
  queryClient: {
    refetchQueries: jest.fn(async () => undefined),
    invalidateQueries: jest.fn(async () => undefined),
  },
}));

const apiPost = jest.requireMock("@/lib/apiClient").apiPost as jest.Mock;
const apiGet = jest.requireMock("@/lib/apiClient").apiGet as jest.Mock;

const pending = {
  recordId: "11111111-1111-4111-8111-111111111111",
  outcome: "callback",
  notes: null,
  callbackTime: "2026-12-17T08:00:00.000Z",
  followUpAt: null,
};

beforeEach(async () => {
  await AsyncStorage.clear();
  apiPost.mockReset();
  apiGet.mockReset();
  apiGet.mockResolvedValue([{ recordId: pending.recordId, status: "pending", callAttempts: 0 }]);
});

it("sends a queued data centre outcome once after reconnect", async () => {
  apiPost.mockRejectedValueOnce(new ApiRequestError("NETWORK_ERROR", "offline", undefined, 0));
  await queuePendingDataCentreOutcome(pending);
  await queuePendingDataCentreOutcome({ ...pending, notes: "later" });
  await expect(flushPendingDataCentreOutcomes()).resolves.toBe(0);
  expect(apiPost).toHaveBeenCalledTimes(1);

  apiPost.mockResolvedValueOnce({
    message: "Callback scheduled.",
    leadCode: null,
    removed: false,
    callingStatus: "callback",
    callAttempts: 1,
  });
  await expect(flushPendingDataCentreOutcomes()).resolves.toBe(1);
  await expect(flushPendingDataCentreOutcomes()).resolves.toBe(0);
  expect(apiPost).toHaveBeenCalledTimes(2);
  const body = apiPost.mock.calls[1]?.[1] as { record_id: string; notes: string };
  expect(body.record_id).toBe(pending.recordId);
  expect(body.notes).toBe("later");
});

it("does not post a second lead when the authorized contact is already gone", async () => {
  apiGet.mockResolvedValue([]);
  await queuePendingDataCentreOutcome({ ...pending, outcome: "interested", notes: null });
  await expect(flushPendingDataCentreOutcomes()).resolves.toBe(0);
  expect(apiPost).not.toHaveBeenCalled();
});

it("does not post a second call when the server already marked the contact retry", async () => {
  apiGet.mockResolvedValue([{ recordId: pending.recordId, status: "retry", callAttempts: 1 }]);
  await queuePendingDataCentreOutcome({
    ...pending,
    outcome: "no_answer",
    callbackTime: null,
    attemptsBefore: 0,
  });
  await expect(flushPendingDataCentreOutcomes()).resolves.toBe(0);
  expect(apiPost).not.toHaveBeenCalled();
});
