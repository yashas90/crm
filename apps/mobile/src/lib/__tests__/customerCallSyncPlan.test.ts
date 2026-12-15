import {
  CUSTOMER_CALL_SYNC_MAX_LOOKBACK_MS,
  CUSTOMER_CALL_SYNC_OVERLAP_MS,
  customerCallScanSinceMs,
  customerCallSyncDelays,
  mergeCustomerCallQueue,
} from "@/lib/customerCallSyncPlan";

describe("customer call sync plan", () => {
  const now = Date.parse("2026-12-15T12:00:00.000Z");

  it("reads two days when this phone has never had a confirmed sync", () => {
    expect(customerCallScanSinceMs(now, null)).toBe(now - CUSTOMER_CALL_SYNC_MAX_LOOKBACK_MS);
  });

  it("includes a handset row written after the previous confirmation", () => {
    const confirmedAt = now;
    const later = confirmedAt + 3 * 60 * 1000;
    const since = customerCallScanSinceMs(later, confirmedAt);
    const lateHandsetRow = confirmedAt + 90 * 1000;
    expect(since).toBe(confirmedAt - CUSTOMER_CALL_SYNC_OVERLAP_MS);
    expect(lateHandsetRow).toBeGreaterThanOrEqual(since);
    expect(lateHandsetRow).toBeGreaterThan(confirmedAt);
  });

  it("schedules follow-up scans after a call and when the app returns", () => {
    expect(customerCallSyncDelays("call-finished")).toEqual([0, 8_000, 25_000]);
    expect(customerCallSyncDelays("foreground")).toEqual([0, 8_000, 25_000]);
    expect(customerCallSyncDelays("online")).toEqual([0]);
    expect(customerCallSyncDelays("background")).toEqual([0]);
    expect(customerCallSyncDelays("manual")).toEqual([0]);
  });

  it("collapses duplicate call-log ids and keeps an unsent row", () => {
    const merged = mergeCustomerCallQueue(
      [
        { callLogId: "queued", phoneKey: "9876543210" },
        { callLogId: "both", phoneKey: "9876543211" },
      ],
      [
        { callLogId: "both", phoneKey: "9876543211" },
        { callLogId: "fresh", phoneKey: "9876543212" },
        { callLogId: "fresh", phoneKey: "9876543212" },
      ],
    );
    expect(merged.map((row) => row.callLogId)).toEqual(["queued", "both", "fresh"]);
  });
});
