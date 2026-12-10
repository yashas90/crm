import { ApiRequestError, apiPost } from "@/lib/apiClient";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "propninja_pending_personal_sim_evidence";

/** Evidence retry payload. It has no phone number. */
export type PendingPersonalSimEvidence = {
  sessionId: string;
  callLogId: string;
  durationSeconds: number;
  deviceObservedAt: string;
  normalizedCallStart: string;
  technicalFailure: boolean;
};

async function readQueue(): Promise<PendingPersonalSimEvidence[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as PendingPersonalSimEvidence[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeQueue(items: PendingPersonalSimEvidence[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(items));
}

export async function queuePendingPersonalSimEvidence(
  item: PendingPersonalSimEvidence,
): Promise<void> {
  const queue = await readQueue();
  const withoutDuplicate = queue.filter((existing) => existing.sessionId !== item.sessionId);
  withoutDuplicate.push(item);
  await writeQueue(withoutDuplicate);
}

export async function pendingPersonalSimEvidenceCount(): Promise<number> {
  return (await readQueue()).length;
}

function shouldKeep(error: unknown): boolean {
  return error instanceof ApiRequestError && error.code === "NETWORK_ERROR";
}

/** Upload each saved evidence record once. A network failure stops the rest. */
export async function flushPendingPersonalSimEvidence(): Promise<number> {
  const queue = await readQueue();
  if (queue.length === 0) return 0;
  const remaining: PendingPersonalSimEvidence[] = [];
  let synced = 0;
  for (let index = 0; index < queue.length; index += 1) {
    const item = queue[index];
    try {
      await apiPost("/api/calls/personal-sim/evidence", item);
      synced += 1;
    } catch (error) {
      if (shouldKeep(error)) {
        remaining.push(...queue.slice(index));
        break;
      }
    }
  }
  await writeQueue(remaining);
  return synced;
}
