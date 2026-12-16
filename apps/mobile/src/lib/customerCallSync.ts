import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { NativeModules, Platform } from "react-native";
import { apiGet, apiPost } from "./apiClient";
import { getToken } from "./auth";
import { hasCallLogPermission } from "./callLogNative";
import {
  customerCallScanSinceMs,
  mergeCustomerCallQueue,
  takeOldestCustomerCallBatch,
} from "./customerCallSyncPlan";

const CONFIRMED_KEY = "propninja_customer_call_confirmed_ms";
const QUEUE_KEY = "propninja_customer_call_queue";
const FAILURE_KEY = "propninja_customer_call_sync_failure";
const DEVICE_ID_KEY = "propninja_tracking_device_id";

type MatchedCall = {
  kind: string;
  callLogId?: string;
  phoneKey?: string;
  callType?: number;
  durationSeconds?: number;
  startedAtMs?: number;
};

type QueuedCall = {
  callLogId: string;
  phoneKey: string;
  callType: number;
  durationSeconds: number;
  startedAt: string;
};

export type CustomerCallSyncSnapshot = {
  status: "unknown" | "synced" | "pending" | "permission_denied" | "unavailable";
  pending: number;
  confirmedAt: string | null;
  failure: string | null;
  uploaded: number;
};

export type CustomerCallSyncResult = CustomerCallSyncSnapshot;

const listeners = new Set<() => void>();
let snapshot: CustomerCallSyncSnapshot = {
  status: "unknown",
  pending: 0,
  confirmedAt: null,
  failure: null,
  uploaded: 0,
};

function publish(next: CustomerCallSyncSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

export function getCustomerCallSyncSnapshot(): CustomerCallSyncSnapshot {
  return snapshot;
}

export function subscribeCustomerCallSync(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCustomerCallSyncStatus(): CustomerCallSyncSnapshot {
  return useSyncExternalStore(
    subscribeCustomerCallSync,
    getCustomerCallSyncSnapshot,
    getCustomerCallSyncSnapshot,
  );
}

async function readQueue(): Promise<QueuedCall[]> {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as QueuedCall[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function readConfirmedMs(): Promise<number | null> {
  const raw = await AsyncStorage.getItem(CONFIRMED_KEY);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

async function readConfirmedIso(): Promise<string | null> {
  const value = await readConfirmedMs();
  return value == null ? null : new Date(value).toISOString();
}

function toQueuedCall(row: MatchedCall): QueuedCall | null {
  if (row.kind !== "matched" || !row.callLogId || !row.phoneKey) return null;
  return {
    callLogId: String(row.callLogId),
    phoneKey: String(row.phoneKey),
    callType: Number(row.callType),
    durationSeconds: Math.max(0, Math.floor(Number(row.durationSeconds) || 0)),
    startedAt: new Date(Number(row.startedAtMs) || Date.now()).toISOString(),
  };
}

/**
 * Upload lead-matched handset rows only.
 * Pending rows stay on the phone until the server confirms receipt.
 */
export async function syncCustomerCalls(): Promise<CustomerCallSyncResult> {
  const queued = await readQueue();
  const confirmedAt = await readConfirmedIso();

  if (!getToken()) {
    const next: CustomerCallSyncResult = {
      status: "unavailable",
      pending: queued.length,
      confirmedAt,
      failure: null,
      uploaded: 0,
    };
    publish(next);
    return next;
  }

  if (Platform.OS !== "android" || !NativeModules.CallLogModule?.matchCustomerCalls) {
    const next: CustomerCallSyncResult = {
      status: "unavailable",
      pending: queued.length,
      confirmedAt,
      failure: null,
      uploaded: 0,
    };
    publish(next);
    return next;
  }

  const granted = await hasCallLogPermission();
  if (!granted) {
    const next: CustomerCallSyncResult = {
      status: "permission_denied",
      pending: queued.length,
      confirmedAt,
      failure: "Call log permission is off, so incoming and unanswered calls cannot sync.",
      uploaded: 0,
    };
    publish(next);
    return next;
  }

  let fresh: QueuedCall[] = [];
  let handsetGap: string | null = null;
  let batchLimited = false;
  try {
    const keys = await apiGet<{ keys: string[] }>("/api/calls/customer-match-keys");
    const since = customerCallScanSinceMs(Date.now(), await readConfirmedMs());
    const rows = (await NativeModules.CallLogModule.matchCustomerCalls(
      JSON.stringify(keys.keys ?? []),
      since,
    )) as MatchedCall[];
    if (rows.some((row) => row.kind === "permission_denied")) {
      const next: CustomerCallSyncResult = {
        status: "permission_denied",
        pending: queued.length,
        confirmedAt,
        failure: "Call log permission is off, so incoming and unanswered calls cannot sync.",
        uploaded: 0,
      };
      publish(next);
      return next;
    }
    const gap = rows.find((row) => row.kind === "handset_history_unavailable");
    const gapMs = Number((gap as { oldestAvailableMs?: number } | undefined)?.oldestAvailableMs);
    if (Number.isFinite(gapMs) && gapMs > 0) {
      handsetGap = `Handset call history before ${new Date(gapMs).toISOString()} is not on this phone.`;
    }
    batchLimited = rows.some((row) => row.kind === "batch_limited");
    fresh = rows.flatMap((row) => {
      const queuedRow = toQueuedCall(row);
      return queuedRow ? [queuedRow] : [];
    });
  } catch (error) {
    const failure =
      error instanceof Error ? error.message : "Call evidence is still waiting to sync.";
    await AsyncStorage.setItem(FAILURE_KEY, failure);
    const next: CustomerCallSyncResult = {
      status: "pending",
      pending: queued.length,
      confirmedAt,
      failure,
      uploaded: 0,
    };
    publish(next);
    return next;
  }

  const pending = mergeCustomerCallQueue(queued, fresh);
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(pending));

  try {
    const storedDeviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
    const batch = takeOldestCustomerCallBatch(pending);
    const data = await apiPost<{
      accepted: number;
      skipped: number;
      confirmed: boolean;
      acceptedCallLogIds?: string[];
      rejectedCallLogIds?: string[];
    }>("/api/calls/customer-device-evidence", {
      deviceId: storedDeviceId || "android",
      calls: batch,
    });
    if (!data?.confirmed) {
      const failure = handsetGap ?? "The server did not confirm this phone.";
      await AsyncStorage.setItem(FAILURE_KEY, failure);
      const next: CustomerCallSyncResult = {
        status: "pending",
        pending: pending.length,
        confirmedAt,
        failure,
        uploaded: 0,
      };
      publish(next);
      return next;
    }
    const explicit = Array.isArray(data.acceptedCallLogIds);
    const acceptedIds = explicit
      ? new Set(data.acceptedCallLogIds)
      : new Set(batch.map((row) => row.callLogId));
    const rejectedIds = new Set(data.rejectedCallLogIds ?? []);
    const remaining = pending.filter(
      (row) => !acceptedIds.has(row.callLogId) && !rejectedIds.has(row.callLogId),
    );
    const acceptedRows = batch.filter((row) => acceptedIds.has(row.callLogId));
    const latestAccepted = acceptedRows.reduce(
      (latest, row) => Math.max(latest, Date.parse(row.startedAt)),
      0,
    );
    const unresolved = batch.filter(
      (row) => !acceptedIds.has(row.callLogId) && !rejectedIds.has(row.callLogId),
    );
    const oldestUnresolved = unresolved.reduce(
      (oldest, row) => Math.min(oldest, Date.parse(row.startedAt)),
      Number.POSITIVE_INFINITY,
    );
    const previousConfirmed = await readConfirmedMs();
    const moreRemain = remaining.length > 0 || batchLimited;
    let confirmedMs: number;
    if (unresolved.length > 0 && Number.isFinite(oldestUnresolved)) {
      const ceiling = oldestUnresolved - 1;
      confirmedMs = previousConfirmed == null ? ceiling : Math.min(previousConfirmed, ceiling);
    } else if (moreRemain) {
      confirmedMs = latestAccepted > 0 ? latestAccepted : (previousConfirmed ?? Date.now());
    } else {
      confirmedMs = Date.now();
    }
    if (remaining.length > 0) {
      await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
    } else {
      await AsyncStorage.removeItem(QUEUE_KEY);
    }
    if (handsetGap) await AsyncStorage.setItem(FAILURE_KEY, handsetGap);
    else await AsyncStorage.removeItem(FAILURE_KEY);
    await AsyncStorage.setItem(CONFIRMED_KEY, String(confirmedMs));
    const next: CustomerCallSyncResult = {
      status: moreRemain ? "pending" : "synced",
      pending: remaining.length,
      confirmedAt: new Date(confirmedMs).toISOString(),
      failure: handsetGap,
      uploaded: explicit ? acceptedRows.length : batch.length,
    };
    publish(next);
    return next;
  } catch (error) {
    const failure =
      error instanceof Error ? error.message : "Call evidence is still waiting to sync.";
    await AsyncStorage.setItem(FAILURE_KEY, failure);
    const next: CustomerCallSyncResult = {
      status: "pending",
      pending: pending.length,
      confirmedAt,
      failure,
      uploaded: 0,
    };
    publish(next);
    return next;
  }
}
