import { queryClient } from "@/lib/queryClient";
import * as BackgroundFetch from "expo-background-fetch";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";
import { isCallingReportQuery } from "./callingReportLive";
import { type CustomerCallSyncResult, syncCustomerCalls } from "./customerCallSync";
import { type CustomerCallSyncReason, customerCallSyncDelays } from "./customerCallSyncPlan";

export const CUSTOMER_CALL_SYNC_TASK = "PROPNINJA_CUSTOMER_CALL_SYNC";

let inFlight: Promise<CustomerCallSyncResult> | null = null;
let followUpTimers: ReturnType<typeof setTimeout>[] = [];

function invalidateCallingReports() {
  void queryClient.invalidateQueries({
    predicate: (query) => isCallingReportQuery(query.queryKey),
  });
}

function runSync(): Promise<CustomerCallSyncResult> {
  if (inFlight) return inFlight;
  inFlight = syncCustomerCalls()
    .then((result) => {
      if (result.status === "synced") invalidateCallingReports();
      return result;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

function clearFollowUps() {
  for (const timer of followUpTimers) clearTimeout(timer);
  followUpTimers = [];
}

export function requestCustomerCallSync(
  reason: CustomerCallSyncReason,
): Promise<CustomerCallSyncResult> {
  const delays = customerCallSyncDelays(reason);
  if (delays.length > 1) {
    clearFollowUps();
    for (const delay of delays) {
      if (delay === 0) continue;
      followUpTimers.push(
        setTimeout(() => {
          void runSync();
        }, delay),
      );
    }
  }
  return runSync();
}

TaskManager.defineTask(CUSTOMER_CALL_SYNC_TASK, async () => {
  try {
    const result = await syncCustomerCalls();
    if (result.status === "synced") {
      invalidateCallingReports();
      return BackgroundFetch.BackgroundFetchResult.NewData;
    }
    if (result.status === "pending") return BackgroundFetch.BackgroundFetchResult.Failed;
    return BackgroundFetch.BackgroundFetchResult.NoData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function registerCustomerCallBackgroundSync(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    const status = await BackgroundFetch.getStatusAsync();
    if (
      status === BackgroundFetch.BackgroundFetchStatus.Denied ||
      status === BackgroundFetch.BackgroundFetchStatus.Restricted
    ) {
      return;
    }
    const registered = await TaskManager.isTaskRegisteredAsync(CUSTOMER_CALL_SYNC_TASK);
    if (registered) return;
    await BackgroundFetch.registerTaskAsync(CUSTOMER_CALL_SYNC_TASK, {
      minimumInterval: 15 * 60,
      stopOnTerminate: false,
      startOnBoot: true,
    });
  } catch {
    // Android can refuse background fetch. Foreground and reconnect sync still run.
  }
}

export function startCustomerCallSync(): () => void {
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") void requestCustomerCallSync("foreground");
  });
  void registerCustomerCallBackgroundSync();
  void requestCustomerCallSync("foreground");
  return () => {
    subscription.remove();
    clearFollowUps();
  };
}
