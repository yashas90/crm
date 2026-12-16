import { ApiRequestError, apiGet, apiPost } from "@/lib/apiClient";
import { shouldSubmitRestoredOutcome } from "@/lib/dataCentreRecovery";
import { queryClient } from "@/lib/queryClient";
import { traceStability } from "@/lib/stabilityTrace";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "propninja_pending_data_centre_outcomes";

/** Outcome retry payload. It stores the calling-data record id, not a phone number. */
export type PendingDataCentreOutcome = {
  recordId: string;
  outcome: string;
  notes: string | null;
  callbackTime: string | null;
  followUpAt: string | null;
  durationSeconds?: number;
  projectId?: string | null;
  attemptsBefore?: number | null;
};

export type SyncedDataCentreOutcome = PendingDataCentreOutcome & {
  message: string;
  leadCode: string | null;
  removed?: boolean;
  callingStatus?: string;
  callAttempts?: number;
};

type Listener = (result: SyncedDataCentreOutcome) => void;
const listeners = new Set<Listener>();

export function onDataCentreOutcomeSynced(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function readQueue(): Promise<PendingDataCentreOutcome[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as PendingDataCentreOutcome[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeQueue(items: PendingDataCentreOutcome[]) {
  if (items.length === 0) {
    await AsyncStorage.removeItem(KEY);
    return;
  }
  await AsyncStorage.setItem(KEY, JSON.stringify(items));
}

/** One queued save per contact. A later edit replaces the earlier one. */
export async function queuePendingDataCentreOutcome(item: PendingDataCentreOutcome): Promise<void> {
  if (!item.recordId || !item.outcome) return;
  const queue = await readQueue();
  const withoutDuplicate = queue.filter((existing) => existing.recordId !== item.recordId);
  withoutDuplicate.push(item);
  await writeQueue(withoutDuplicate);
}

function isNetworkError(error: unknown) {
  return error instanceof ApiRequestError && error.code === "NETWORK_ERROR";
}

type ServerCallingRow = { recordId: string; status: string; callAttempts?: number };

/** Drops a queued save when the server already has that outcome or the contact is no longer authorized. */
export async function reconcilePendingDataCentreOutcomes(
  rows: readonly ServerCallingRow[],
): Promise<number> {
  const queue = await readQueue();
  if (queue.length === 0) return 0;
  const kept = queue.filter((item) =>
    shouldSubmitRestoredOutcome(
      rows.find((row) => row.recordId === item.recordId),
      item.outcome,
      item.attemptsBefore ?? null,
    ),
  );
  const dropped = queue.length - kept.length;
  if (dropped > 0) {
    traceStability("outcome-reconciled");
    await writeQueue(kept);
  }
  return dropped;
}

/** Send each saved outcome once. A network failure keeps that outcome and everything after it. */
export async function flushPendingDataCentreOutcomes(): Promise<number> {
  const queue = await readQueue();
  if (queue.length === 0) return 0;
  let rows: ServerCallingRow[] | null = null;
  try {
    rows = (await apiGet<ServerCallingRow[]>("/api/agent/calling-data")) ?? [];
  } catch {
    return 0;
  }
  await reconcilePendingDataCentreOutcomes(rows);
  const pending = await readQueue();
  if (pending.length === 0) return 0;
  const remaining: PendingDataCentreOutcome[] = [];
  let synced = 0;
  for (let index = 0; index < pending.length; index += 1) {
    const item = pending[index];
    try {
      const result = await apiPost<Omit<SyncedDataCentreOutcome, keyof PendingDataCentreOutcome>>(
        "/api/agent/log-outcome",
        {
          record_id: item.recordId,
          outcome: item.outcome,
          notes: item.notes,
          callback_time: item.callbackTime,
          follow_up_at: item.followUpAt,
          durationSeconds: item.durationSeconds,
          project_id: item.projectId ?? null,
        },
      );
      synced += 1;
      const payload: SyncedDataCentreOutcome = { ...item, ...result };
      for (const listener of listeners) listener(payload);
    } catch (error) {
      if (isNetworkError(error)) {
        remaining.push(...pending.slice(index));
        break;
      }
    }
  }
  await writeQueue(remaining);
  if (synced > 0) {
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ["calling-data"], type: "active" }),
      queryClient.refetchQueries({ queryKey: ["calling-stats"], type: "active" }),
      queryClient.invalidateQueries({ queryKey: ["leads"] }),
      queryClient.invalidateQueries({ queryKey: ["my-leads"] }),
      queryClient.invalidateQueries({ queryKey: ["reports"] }),
    ]);
  }
  return synced;
}
