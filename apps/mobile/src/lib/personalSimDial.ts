import { createPersonalSimSession } from "@/hooks/use-calls";
import { type DialPhoneWhich, resolveDialablePhone } from "@/lib/leadDialPhone";
import { registerTrackingDevice } from "@/lib/locationTracking";
import { Platform } from "react-native";

/**
 * Android opens an authorized personal-SIM session before the system dialer.
 * iOS stays manual and does not invent device evidence.
 */
export async function openPersonalSimSession(
  leadId: string,
  destination: string,
): Promise<string | null> {
  if (Platform.OS !== "android") return null;
  const device = await registerTrackingDevice();
  if (!device) return null;
  const session = await createPersonalSimSession({
    leadId,
    agentDeviceId: device.id,
    installationId: device.installationId,
    destination,
  });
  return session.sessionId;
}

/** Resolve a masked lead phone before opening the session, then return that dialable number. */
export async function preparePersonalSimDial(options: {
  leadId: string;
  phone?: string | null;
  which?: DialPhoneWhich;
}): Promise<{ phone: string; sessionId: string | null } | null> {
  const phone = await resolveDialablePhone(options);
  if (!phone) return null;
  const sessionId = await openPersonalSimSession(options.leadId, phone);
  return { phone, sessionId };
}
