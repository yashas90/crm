import { NativeModules, PermissionsAndroid, Platform } from "react-native";

import type { NativeCallRead } from "./callOutcomeFromTalk";

type CallLogModuleShape = {
  getLastCallDuration: (phoneNumber: string, afterTimestampMs: number) => Promise<number | null>;
  matchOutgoingCall?: (
    phoneNumber: string,
    afterTimestampMs: number,
  ) => Promise<{ kind?: string; durationSeconds?: number; callLogId?: string } | null>;
};

function getCallLogModule(): CallLogModuleShape | undefined {
  return NativeModules.CallLogModule as CallLogModuleShape | undefined;
}

export async function hasCallLogPermission(): Promise<boolean> {
  // Non-Android or builds without the native module cannot use call log — do not block login.
  if (Platform.OS !== "android") return true;
  if (!getCallLogModule()) return true;
  return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CALL_LOG);
}

type RequestOpts = {
  /** When false, negative button still denies — caller must keep blocking the app. */
  allowSkip?: boolean;
};

/** Request READ_CALL_LOG at runtime. Returns true if granted. */
export async function requestCallLogPermission(opts: RequestOpts = {}): Promise<boolean> {
  if (Platform.OS !== "android") return true;
  if (!getCallLogModule()) return true;
  const already = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CALL_LOG);
  if (already) return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CALL_LOG, {
    title: "Phone permission required",
    message:
      "PropNinja can read the call you just placed so the duration is not typed by hand. You can still save a call manually if you deny this.",
    buttonPositive: "Allow",
    buttonNegative: opts.allowSkip === false ? "Deny" : "Not now",
  });
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

function parseTalkSeconds(duration: number | null | undefined): number | null {
  if (duration == null) return null;
  const seconds = Math.floor(Number(duration));
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return seconds;
}

function asReadKind(value: string | undefined): NativeCallRead["kind"] | null {
  if (
    value === "permission_denied" ||
    value === "read_failed" ||
    value === "no_match" ||
    value === "ambiguous" ||
    value === "outgoing"
  ) {
    return value;
  }
  return null;
}

/**
 * One outgoing Android call-log row for this destination after `afterTimestampMs`.
 * A missing module, a denied permission, a read error, no row, and more than one row
 * stay unverified. None of those results is a duration of zero.
 */
export async function readOutgoingCall(
  phoneNumber: string,
  afterTimestampMs: number,
): Promise<NativeCallRead> {
  const CallLogModule = getCallLogModule();
  if (Platform.OS !== "android" || !CallLogModule?.matchOutgoingCall) {
    return { kind: "unavailable" };
  }
  try {
    const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CALL_LOG);
    if (!granted) return { kind: "permission_denied" };
    const raw = await CallLogModule.matchOutgoingCall(phoneNumber, afterTimestampMs);
    const kind = asReadKind(raw?.kind);
    if (!kind) return { kind: "read_failed" };
    if (kind !== "outgoing") return { kind };
    const durationSeconds = parseTalkSeconds(raw?.durationSeconds);
    if (durationSeconds == null) return { kind: "read_failed" };
    const callLogId = typeof raw?.callLogId === "string" ? raw.callLogId : "";
    return { kind: "outgoing", durationSeconds, callLogId };
  } catch {
    return { kind: "read_failed" };
  }
}

/**
 * Android often writes / updates the CallLog row after hangup.
 * A missing row is retried. A completed read is not.
 */
export const NATIVE_TALK_RETRY_DELAYS_MS = [2000, 3000, 4000, 5000, 7000, 10000];

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Wait for the OS call-log row. Only a missing row is retried.
 * Permission, read failure, ambiguity, and an outgoing row — including duration 0 — are final.
 */
export async function waitForOutgoingCall(
  phoneNumber: string,
  afterTimestampMs: number,
  delaysMs: number[] = NATIVE_TALK_RETRY_DELAYS_MS,
  signal?: AbortSignal,
): Promise<NativeCallRead> {
  let last: NativeCallRead = { kind: "no_match" };
  for (const delay of delaysMs) {
    if (signal?.aborted) return last;
    await sleep(delay, signal);
    if (signal?.aborted) return last;
    last = await readOutgoingCall(phoneNumber, afterTimestampMs);
    if (last.kind !== "no_match") return last;
  }
  return last;
}
