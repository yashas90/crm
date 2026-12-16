import { apiPost } from "@/lib/apiClient";
import { registerTrackingDevice } from "@/lib/locationTracking";
import { NativeModules, PermissionsAndroid, Platform } from "react-native";

type SimAccount = { subscriptionId: string; label: string; slot?: number };

/**
 * Lists the handset SIMs when the phone allows it.
 * An empty list still uses the system dialer, which asks the employee to pick a SIM.
 */
export async function listHandsetSims(): Promise<SimAccount[]> {
  if (Platform.OS !== "android") return [];
  const module = NativeModules.CallLogModule as
    | { listSimSubscriptions?: () => Promise<SimAccount[] | null> }
    | undefined;
  if (!module?.listSimSubscriptions) return [];
  try {
    const already = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE);
    if (!already) {
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
        {
          title: "SIM selection",
          message: "PropNinja can ask which of your SIMs should place this Data Centre call.",
          buttonPositive: "Allow",
          buttonNegative: "Not now",
        },
      );
      if (result !== PermissionsAndroid.RESULTS.GRANTED) return [];
    }
    const rows = await module.listSimSubscriptions();
    return (rows ?? []).flatMap((row) => {
      const subscriptionId = String(row?.subscriptionId ?? "").trim();
      if (!subscriptionId) return [];
      return [
        {
          subscriptionId,
          label: row.label?.trim() || `SIM ${row.slot ?? ""}`.trim(),
        },
      ];
    });
  } catch {
    return [];
  }
}

/** Opens an authorized Data Centre personal-SIM session before the system dialer. */
export async function openDataCentreCallSession(input: {
  recordId: string;
  destination: string;
  simSubscriptionId?: string | null;
}): Promise<string | null> {
  if (Platform.OS !== "android") return null;
  try {
    const device = await registerTrackingDevice();
    if (!device) return null;
    const session = await apiPost<{ sessionId: string }>("/api/calls/personal-sim/sessions", {
      recordId: input.recordId,
      agentDeviceId: device.id,
      installationId: device.installationId,
      destination: input.destination,
      simSubscriptionId: input.simSubscriptionId || undefined,
    });
    return session?.sessionId ?? null;
  } catch {
    return null;
  }
}
