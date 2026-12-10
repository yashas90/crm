import { ApiRequestError } from "@/lib/apiClient";
import {
  flushPendingPersonalSimEvidence,
  pendingPersonalSimEvidenceCount,
  queuePendingPersonalSimEvidence,
} from "@/lib/pendingPersonalSimEvidence";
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
  return {
    ApiRequestError,
    apiPost: jest.fn(),
  };
});

const apiPost = jest.requireMock("@/lib/apiClient").apiPost as jest.Mock;

const evidence = {
  sessionId: "session-1",
  callLogId: "row-1",
  durationSeconds: 15,
  deviceObservedAt: "2026-12-10T12:00:00.000Z",
  normalizedCallStart: "2026-12-10T11:59:40.000Z",
  technicalFailure: false,
};

beforeEach(async () => {
  await AsyncStorage.clear();
  apiPost.mockReset();
});

describe("pending personal SIM evidence", () => {
  it("keeps one record per session and does not store a phone number", async () => {
    await queuePendingPersonalSimEvidence(evidence);
    await queuePendingPersonalSimEvidence({ ...evidence, durationSeconds: 18 });
    expect(await pendingPersonalSimEvidenceCount()).toBe(1);
    const raw = await AsyncStorage.getItem("propninja_pending_personal_sim_evidence");
    expect(raw).not.toContain("+91");
    expect(raw).toContain("18");
  });

  it("uploads a saved record once after the network returns", async () => {
    await queuePendingPersonalSimEvidence(evidence);
    apiPost.mockRejectedValueOnce(new ApiRequestError("NETWORK_ERROR", "offline"));
    expect(await flushPendingPersonalSimEvidence()).toBe(0);
    expect(await pendingPersonalSimEvidenceCount()).toBe(1);

    apiPost.mockResolvedValueOnce({
      evidenceId: "e1",
      eligible: true,
      callRecordId: "c1",
      unverified: false,
    });
    expect(await flushPendingPersonalSimEvidence()).toBe(1);
    expect(await pendingPersonalSimEvidenceCount()).toBe(0);
    expect(await flushPendingPersonalSimEvidence()).toBe(0);
    expect(apiPost).toHaveBeenCalledTimes(2);
  });

  it("drops a record the server has already accepted", async () => {
    await queuePendingPersonalSimEvidence(evidence);
    apiPost.mockRejectedValueOnce(
      new ApiRequestError("CONFLICT", "already stored", undefined, 409),
    );
    expect(await flushPendingPersonalSimEvidence()).toBe(0);
    expect(await pendingPersonalSimEvidenceCount()).toBe(0);
  });
});
