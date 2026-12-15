import {
  CUSTOMER_CALL_SYNC_MAX_LOOKBACK_MS,
  CUSTOMER_CALL_SYNC_OVERLAP_MS,
  customerCallScanSinceMs,
  customerCallSyncDelays,
  mergeCustomerCallQueue,
  takeOldestCustomerCallBatch,
} from "@/lib/customerCallSyncPlan";

describe("customer call sync plan", () => {
  const now = Date.parse("2026-12-15T12:00:00.000Z");

  it("reads two days when this phone has never had a confirmed sync", () => {
    expect(customerCallScanSinceMs(now, null)).toBe(now - CUSTOMER_CALL_SYNC_MAX_LOOKBACK_MS);
  });

  it.each([3, 7, 14])("keeps a %s-day checkpoint instead of stopping at two days", (days) => {
    const confirmedAt = now - days * 24 * 60 * 60 * 1000;
    expect(customerCallScanSinceMs(now, confirmedAt)).toBe(
      confirmedAt - CUSTOMER_CALL_SYNC_OVERLAP_MS,
    );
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

  it("uploads the oldest hundred and keeps every older pending row", () => {
    const pending = Array.from({ length: 101 }, (_, index) => ({
      callLogId: `id-${index}`,
      startedAt: new Date(Date.parse("2026-12-01T00:00:00.000Z") + index * 60_000).toISOString(),
    }));
    const batch = takeOldestCustomerCallBatch(pending);
    expect(batch).toHaveLength(100);
    expect(batch[0]?.callLogId).toBe("id-0");
    expect(batch[99]?.callLogId).toBe("id-99");
    expect(pending).toHaveLength(101);
  });
});
