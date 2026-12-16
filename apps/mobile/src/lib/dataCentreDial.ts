import { ApiRequestError, apiPost } from "@/lib/apiClient";
import { cachedRegisteredDevice, registerTrackingDevice } from "@/lib/locationTracking";
import { NativeModules, PermissionsAndroid, Platform } from "react-native";

type SimAccount = { subscriptionId: string; label: string; slot?: number };

const SIM_CACHE_MS = 60_000;
let simCache: { at: number; sims: SimAccount[] } | null = null;

/**
 * Lists the handset SIMs when the phone allows it.
 * An empty list still uses the system dialer, which asks the employee to pick a SIM.
 */
export function cachedHandsetSims(): SimAccount[] | null {
  if (!simCache || Date.now() - simCache.at >= SIM_CACHE_MS) return null;
  return simCache.sims;
}

export async function listHandsetSims(): Promise<SimAccount[]> {
  if (simCache && Date.now() - simCache.at < SIM_CACHE_MS) return simCache.sims;
  const sims = await readHandsetSims();
  simCache = { at: Date.now(), sims };
  return sims;
}

async function readHandsetSims(): Promise<SimAccount[]> {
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

async function postDataCentreSession(
  device: { id: string; installationId: string },
  input: {
    recordId: string;
    destination: string;
    simSubscriptionId?: string | null;
  },
): Promise<string | null> {
  const session = await apiPost<{ sessionId: string }>("/api/calls/personal-sim/sessions", {
    recordId: input.recordId,
    agentDeviceId: device.id,
    installationId: device.installationId,
    destination: input.destination,
    simSubscriptionId: input.simSubscriptionId || undefined,
  });
  return session?.sessionId ?? null;
}

/** Opens an authorized Data Centre personal-SIM session before the system dialer. */
export async function openDataCentreCallSession(input: {
  recordId: string;
  destination: string;
  simSubscriptionId?: string | null;
}): Promise<string | null> {
  if (Platform.OS !== "android") return null;
  const cached = cachedRegisteredDevice();
  let device = cached ?? (await registerTrackingDevice());
  if (!device) return null;
  try {
    return await postDataCentreSession(device, input);
  } catch (error) {
    const staleDevice =
      cached != null &&
      error instanceof ApiRequestError &&
      (error.status === 401 || error.status === 403);
    if (!staleDevice) return null;
    device = await registerTrackingDevice();
    if (!device) return null;
    try {
      return await postDataCentreSession(device, input);
    } catch {
      return null;
    }
  }
}
