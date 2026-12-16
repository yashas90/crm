import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "propninja_data_centre_recovery";

export type DataCentreRecoveryPhase = "idle" | "dialling" | "outcome-open";

/** Local restore snapshot. Notes stay here and are never copied into the diagnostic export. */
export type DataCentreRecovery = {
  userId: string;
  screen: "CallingTab" | null;
  phase: DataCentreRecoveryPhase;
  sessionId: string | null;
  recordId: string | null;
  outcome: string | null;
  attemptsBefore: number | null;
  notes: string | null;
  callbackAt: string | null;
  scrollOffset: number;
  savedAt: number;
};

export type RecoveryPlan =
  | { kind: "none" }
  | { kind: "drop-customer" }
  | {
      kind: "restore";
      phase: DataCentreRecoveryPhase;
      sessionId: string | null;
      recordId: string;
      outcome: string | null;
      notes: string | null;
      callbackAt: string | null;
    };

const REMOVING = new Set(["interested", "not_interested", "invalid", "dnc"]);
const RETRY = new Set(["no_answer", "busy"]);

let memory: DataCentreRecovery | null = null;
let loaded = false;

function empty(userId: string): DataCentreRecovery {
  return {
    userId,
    screen: null,
    phase: "idle",
    sessionId: null,
    recordId: null,
    outcome: null,
    attemptsBefore: null,
    notes: null,
    callbackAt: null,
    scrollOffset: 0,
    savedAt: Date.now(),
  };
}

function parse(raw: string | null): DataCentreRecovery | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as DataCentreRecovery;
    if (!parsed || typeof parsed.userId !== "string" || !parsed.userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function preloadDataCentreRecovery(): Promise<void> {
  if (loaded) return;
  memory = parse(await AsyncStorage.getItem(STORAGE_KEY));
  loaded = true;
}

export function peekDataCentreRecovery(userId: string): DataCentreRecovery | null {
  if (!loaded || !userId || !memory || memory.userId !== userId) return null;
  return memory;
}

export async function persistDataCentreSnapshot(snapshot: DataCentreRecovery): Promise<void> {
  if (!snapshot.userId) return;
  const notes = snapshot.notes ? snapshot.notes.slice(0, 500) : null;
  const scroll = Number.isFinite(snapshot.scrollOffset)
    ? Math.max(0, Math.min(100_000, snapshot.scrollOffset))
    : 0;
  memory = { ...snapshot, notes, scrollOffset: scroll, savedAt: Date.now() };
  loaded = true;
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
}

export async function rememberDataCentreScreen(userId: string, visible: boolean): Promise<void> {
  if (!userId) return;
  await preloadDataCentreRecovery();
  const current = memory?.userId === userId ? memory : null;
  const keep = current?.phase === "dialling" || current?.phase === "outcome-open";
  const screen = visible || keep ? "CallingTab" : null;
  if (!current && !visible) return;
  if (current && current.screen === screen) return;
  await persistDataCentreSnapshot({ ...(current ?? empty(userId)), userId, screen });
}

export async function clearDataCentreRecovery(): Promise<void> {
  memory = null;
  loaded = true;
  await AsyncStorage.removeItem(STORAGE_KEY);
}

export function recoveryScrollOffset(userId: string): number {
  return peekDataCentreRecovery(userId)?.scrollOffset ?? 0;
}

/**
 * Restores a customer only when that row is still in this employee's authorized list.
 * A missing row is dropped instead of shown from another employee's cache.
 */
export function planDataCentreRecovery(
  userId: string,
  rows: readonly { recordId: string }[],
): RecoveryPlan {
  const snap = peekDataCentreRecovery(userId);
  if (!snap?.recordId || snap.phase === "idle") return { kind: "none" };
  const stillAuthorized = rows.some((row) => row.recordId === snap.recordId);
  if (!stillAuthorized) return { kind: "drop-customer" };
  return {
    kind: "restore",
    phase: snap.phase,
    sessionId: snap.sessionId,
    recordId: snap.recordId,
    outcome: snap.outcome,
    notes: snap.notes,
    callbackAt: snap.callbackAt,
  };
}

/**
 * True only when the server row does not already show this outcome.
 * A missing row means the contact is gone or no longer authorized, so the save is not repeated.
 */
export function shouldSubmitRestoredOutcome(
  row: { recordId: string; status: string; callAttempts?: number } | undefined,
  outcome: string,
  attemptsBefore: number | null,
): boolean {
  if (!row) return false;
  if (REMOVING.has(outcome)) return true;
  if (outcome === "callback") return row.status !== "callback";
  if (RETRY.has(outcome)) {
    if (row.status === "retry") return false;
    if (attemptsBefore != null && (row.callAttempts ?? 0) > attemptsBefore) return false;
    return row.status === "pending";
  }
  return false;
}

export function resetDataCentreRecoveryForTests(): void {
  memory = null;
  loaded = false;
}
