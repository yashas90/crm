import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeModules, Platform } from "react-native";
import { apiGet, apiPost } from "./apiClient";
import { hasCallLogPermission } from "./callLogNative";

const CURSOR_KEY = "propninja_customer_call_cursor_ms";
const QUEUE_KEY = "propninja_customer_call_queue";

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

export async function syncCustomerCalls(): Promise<"synced" | "permission_denied" | "unavailable"> {
  if (Platform.OS !== "android" || !NativeModules.CallLogModule?.matchCustomerCalls) {
    return "unavailable";
  }
  const granted = await hasCallLogPermission();
  if (!granted) return "permission_denied";

  const keys = await apiGet<{ keys: string[] }>("/api/calls/customer-match-keys");
  const sinceRaw = await AsyncStorage.getItem(CURSOR_KEY);
  const since = sinceRaw ? Number(sinceRaw) : Date.now() - 2 * 24 * 60 * 60 * 1000;
  const rows = (await NativeModules.CallLogModule.matchCustomerCalls(
    JSON.stringify(keys.keys ?? []),
    Number.isFinite(since) ? since : 0,
  )) as MatchedCall[];
  if (rows.some((row) => row.kind === "permission_denied")) return "permission_denied";

  const queuedRaw = await AsyncStorage.getItem(QUEUE_KEY);
  const queued = queuedRaw ? (JSON.parse(queuedRaw) as QueuedCall[]) : [];
  const fresh: QueuedCall[] = rows
    .filter((row) => row.kind === "matched" && row.callLogId && row.phoneKey)
    .map((row) => ({
      callLogId: String(row.callLogId),
      phoneKey: String(row.phoneKey),
      callType: Number(row.callType),
      durationSeconds: Math.max(0, Math.floor(Number(row.durationSeconds) || 0)),
      startedAt: new Date(Number(row.startedAtMs) || Date.now()).toISOString(),
    }));
  const pending = [...queued, ...fresh].slice(-100);
  if (pending.length === 0) {
    await AsyncStorage.setItem(CURSOR_KEY, String(Date.now() - 60_000));
    return "synced";
  }
  try {
    await apiPost("/api/calls/customer-device-evidence", {
      deviceId: "android",
      calls: pending,
    });
    await AsyncStorage.removeItem(QUEUE_KEY);
    await AsyncStorage.setItem(CURSOR_KEY, String(Date.now() - 60_000));
    return "synced";
  } catch {
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(pending));
    return "synced";
  }
}
