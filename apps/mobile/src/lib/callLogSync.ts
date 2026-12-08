import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeModules, Platform } from "react-native";

const { CallLogModule } = NativeModules;

/** Obsolete upload bookmark. Removing it does not delete the phone's call history. */
const SYNC_CURSOR_KEY = "propninja_call_log_sync_cursor_ms";

export type OsCallLogPermissionStatus = "granted" | "denied" | "UNAVAILABLE";

/** iOS and Expo Go builds cannot read OS call logs. */
export function getOsCallLogPermissionStatus(hasPermission: boolean): OsCallLogPermissionStatus {
  if (Platform.OS !== "android" || !CallLogModule?.getRecentCalls) {
    return "UNAVAILABLE";
  }
  return hasPermission ? "granted" : "denied";
}

/**
 * Broad personal call-log upload is disabled.
 * This does not read the phone call history and does not send it to the server.
 * The obsolete cursor is removed so a later build cannot resume an old upload window.
 */
export async function syncOsCallLogMetadata(): Promise<{
  status: "disabled";
  uploaded: 0;
}> {
  try {
    await AsyncStorage.removeItem(SYNC_CURSOR_KEY);
  } catch {
    // The cursor is not the phone call history.
  }
  return { status: "disabled", uploaded: 0 };
}
