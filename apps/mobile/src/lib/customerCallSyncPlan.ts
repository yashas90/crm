/** Re-read this much before the last confirmation so a late handset row is not skipped. */
export const CUSTOMER_CALL_SYNC_OVERLAP_MS = 30 * 60 * 1000;

/** First sync, and the oldest row a later sync will still re-check. */
export const CUSTOMER_CALL_SYNC_MAX_LOOKBACK_MS = 2 * 24 * 60 * 60 * 1000;

export const CUSTOMER_CALL_QUEUE_LIMIT = 100;

/** After the dialer returns, scan again once Android has had time to write the call log. */
export const CUSTOMER_CALL_SYNC_FOLLOW_UP_DELAYS_MS = [8_000, 25_000] as const;

export type CustomerCallSyncReason =
  | "call-finished"
  | "foreground"
  | "online"
  | "background"
  | "manual";

export function customerCallScanSinceMs(now: number, lastConfirmedMs: number | null): number {
  if (lastConfirmedMs == null || !Number.isFinite(lastConfirmedMs)) {
    return now - CUSTOMER_CALL_SYNC_MAX_LOOKBACK_MS;
  }
  return lastConfirmedMs - CUSTOMER_CALL_SYNC_OVERLAP_MS;
}

export function customerCallSyncDelays(reason: CustomerCallSyncReason): number[] {
  // Dialler return needs a second read after Android writes the call log.
  // Opening the app or returning to the foreground is one cycle.
  if (reason === "call-finished") {
    return [0, ...CUSTOMER_CALL_SYNC_FOLLOW_UP_DELAYS_MS];
  }
  return [0];
}

export function mergeCustomerCallQueue<T extends { callLogId: string }>(
  queued: T[],
  fresh: T[],
): T[] {
  const byId = new Map<string, T>();
  for (const item of queued) {
    if (item.callLogId) byId.set(item.callLogId, item);
  }
  for (const item of fresh) {
    if (item.callLogId) byId.set(item.callLogId, item);
  }
  return [...byId.values()];
}

export function takeOldestCustomerCallBatch<T extends { startedAt: string }>(
  pending: T[],
  limit = CUSTOMER_CALL_QUEUE_LIMIT,
): T[] {
  return [...pending]
    .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
    .slice(0, limit);
}
