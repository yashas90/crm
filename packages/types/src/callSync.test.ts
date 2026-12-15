import { describe, expect, it } from "vitest";
import { callCountAvailability, callCountLabel } from "./callSync.js";

describe("call count availability", () => {
  it("does not present a missing report as zero calls", () => {
    expect(
      callCountAvailability({ totalCalls: 0, loaded: false, lastSuccessfulSyncAt: null }),
    ).toBe("unavailable");
    expect(callCountLabel("unavailable", 0)).toBe("—");
  });

  it("does not present an unsynchronized employee as a confirmed zero", () => {
    expect(callCountAvailability({ totalCalls: 0, loaded: true, lastSuccessfulSyncAt: null })).toBe(
      "unsynchronized",
    );
    expect(callCountLabel("unsynchronized", 0)).toBe("—");
  });

  it("shows zero only after a successful sync and keeps a counted snapshot", () => {
    expect(
      callCountAvailability({
        totalCalls: 0,
        loaded: true,
        lastSuccessfulSyncAt: "2026-12-15T10:00:00.000Z",
      }),
    ).toBe("zero");
    expect(callCountLabel("zero", 0)).toBe("0");
    expect(
      callCountAvailability({
        totalCalls: 87,
        loaded: true,
        lastSuccessfulSyncAt: "2026-12-15T11:00:00.000Z",
      }),
    ).toBe("counted");
    expect(callCountLabel("counted", 87)).toBe("87");
  });

  it("keeps an aggregate total of zero when it is not one employee's device", () => {
    expect(callCountAvailability({ totalCalls: 0, loaded: true })).toBe("zero");
  });
});
