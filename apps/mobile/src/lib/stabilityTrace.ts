import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "propninja_stability_trace";
const MAX_EVENTS = 80;

const ALLOWED_FIELDS = new Set([
  "outcome",
  "sessionId",
  "recordId",
  "pid",
  "state",
  "screen",
  "auth",
  "gate",
  "exitReason",
  "importance",
  "errorName",
  "fatal",
  "pssKb",
  "sdk",
  "offset",
  "contentHeight",
  "viewportHeight",
  "headerHeight",
  "delta",
  "cause",
  "keyboard",
  "sheet",
  "refreshing",
  "order",
  "renderCount",
  "mountCount",
]);

export type StabilityEvent = {
  at: number;
  event: string;
  correlationId: string;
  fields?: Record<string, string>;
  dedupeKey?: string;
};

const events: StabilityEvent[] = [];
let sequence = 0;
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
let persistTail: Promise<void> = Promise.resolve();

/** Drops phones, emails, and tokens. UUIDs and short codes stay. */
export function sanitizeDiagnosticValue(value: string): string | null {
  const trimmed = value.trim().slice(0, 80);
  if (!trimmed) return null;
  if (trimmed.includes("@")) return null;
  if (/bearer\s|eyJ[A-Za-z0-9_-]{8,}/i.test(trimmed)) return null;
  if (/\d{10,}/.test(trimmed)) return null;
  return trimmed;
}

function parseStored(raw: string | null): { sequence: number; events: StabilityEvent[] } {
  if (!raw) return { sequence: 0, events: [] };
  try {
    const parsed = JSON.parse(raw) as { sequence?: number; events?: StabilityEvent[] };
    const stored = Array.isArray(parsed.events) ? parsed.events : [];
    return {
      sequence: Number(parsed.sequence) || 0,
      events: stored.filter((item) => item && typeof item.event === "string" && item.correlationId),
    };
  } catch {
    return { sequence: 0, events: [] };
  }
}

/** Loads the ring that survived the last process. Safe to call more than once. */
export function loadStabilityTrace(): Promise<void> {
  if (hydrated) return Promise.resolve();
  if (!hydratePromise) {
    hydratePromise = (async () => {
      try {
        const stored = parseStored(await AsyncStorage.getItem(STORAGE_KEY));
        const seen = new Set(events.map((item) => item.dedupeKey ?? item.correlationId));
        const prior = stored.events.filter(
          (item) => !seen.has(item.dedupeKey ?? item.correlationId),
        );
        const merged = [...prior, ...events].slice(-MAX_EVENTS);
        events.splice(0, events.length, ...merged);
        sequence = Math.max(sequence, stored.sequence);
      } catch {
        // Keep the in-memory events from this process.
      } finally {
        hydrated = true;
      }
    })();
  }
  return hydratePromise;
}

export function persistStabilityTrace(): Promise<void> {
  const run = persistTail.then(async () => {
    await loadStabilityTrace();
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ sequence, events: events.slice() }));
  });
  persistTail = run.catch(() => undefined);
  return run;
}

/** Bounded diagnostics. Never pass phone numbers, names, tokens, or other customer data. */
export function traceStability(
  event: string,
  fields?: Record<string, string | number | boolean | null>,
  dedupeKey?: string,
): string {
  const safeEvent = sanitizeDiagnosticValue(event) ?? "redacted";
  if (dedupeKey) {
    const existing = events.find((item) => item.dedupeKey === dedupeKey);
    if (existing) return existing.correlationId;
  }
  sequence += 1;
  const correlationId = `dc-${sequence.toString(36)}`;
  const safeFields: Record<string, string> = {};
  if (fields) {
    for (const [key, raw] of Object.entries(fields)) {
      if (!ALLOWED_FIELDS.has(key) || raw == null) continue;
      const safe = sanitizeDiagnosticValue(String(raw));
      if (safe) safeFields[key] = safe;
    }
  }
  events.push({
    at: Date.now(),
    event: safeEvent,
    correlationId,
    ...(Object.keys(safeFields).length > 0 ? { fields: safeFields } : {}),
    ...(dedupeKey ? { dedupeKey } : {}),
  });
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
  void persistStabilityTrace();
  return correlationId;
}

export function stabilityTraceSnapshot(): readonly StabilityEvent[] {
  return events.slice();
}

type ListLayoutSample = {
  offset: number;
  contentHeight: number;
  viewportHeight: number;
  headerHeight: number;
  keyboard: string;
  sheet: string;
  refreshing: string;
  order: string;
  renderCount: number;
  mountCount: number;
};

let lastLayout = {
  offset: Number.NaN,
  contentHeight: Number.NaN,
  viewportHeight: Number.NaN,
  headerHeight: Number.NaN,
};
let lastListCause = "mount";
let employeeScrolling = false;

/** Names the event that should be blamed if the offset moves next. */
export function noteCallingListCause(cause: string): void {
  const safe = sanitizeDiagnosticValue(cause);
  if (!safe) return;
  lastListCause = safe;
}

export function setCallingListEmployeeScroll(active: boolean): void {
  employeeScrolling = active;
}

/**
 * Records a Data Centre layout sample. Employee drags update the baseline
 * without an event. Any other offset move is stored with the preceding cause.
 * Values are sizes and opaque ids only.
 */
export function noteCallingListLayout(sample: ListLayoutSample): void {
  const offset = Math.round(sample.offset);
  const contentHeight = Math.round(sample.contentHeight);
  const viewportHeight = Math.round(sample.viewportHeight);
  const headerHeight = Math.round(sample.headerHeight);
  const first = Number.isNaN(lastLayout.offset);
  const delta = first ? 0 : offset - lastLayout.offset;
  const contentChanged = contentHeight !== lastLayout.contentHeight;
  const viewportChanged = viewportHeight !== lastLayout.viewportHeight;
  const headerChanged = headerHeight !== lastLayout.headerHeight;
  const offsetChanged = Math.abs(delta) >= 2;
  if (!first && !contentChanged && !viewportChanged && !headerChanged && !offsetChanged) return;
  if (
    !first &&
    employeeScrolling &&
    offsetChanged &&
    !contentChanged &&
    !viewportChanged &&
    !headerChanged
  ) {
    lastLayout = { offset, contentHeight, viewportHeight, headerHeight };
    return;
  }
  const spontaneous = !first && offsetChanged && !employeeScrolling;
  traceStability(spontaneous ? "list-offset-spontaneous" : "list-layout", {
    offset,
    contentHeight,
    viewportHeight,
    headerHeight,
    delta,
    cause: lastListCause,
    keyboard: sample.keyboard,
    sheet: sample.sheet,
    refreshing: sample.refreshing,
    order: sample.order,
    renderCount: sample.renderCount,
    mountCount: sample.mountCount,
  });
  lastLayout = { offset, contentHeight, viewportHeight, headerHeight };
}

export function buildDiagnosticReport(device: {
  appVersion: string;
  osVersion: string;
  model: string;
}): string {
  const header = [
    "PropNinja diagnostics",
    `app ${sanitizeDiagnosticValue(device.appVersion) ?? "unknown"}`,
    `android ${sanitizeDiagnosticValue(device.osVersion) ?? "unknown"}`,
    `model ${sanitizeDiagnosticValue(device.model) ?? "unknown"}`,
  ];
  const lines = events.map((item) => {
    const when = new Date(item.at).toISOString();
    const extra = item.fields
      ? Object.entries(item.fields)
          .map(([key, value]) => `${key}=${value}`)
          .join(" ")
      : "";
    return `${when} ${item.event} ${item.correlationId}${extra ? ` ${extra}` : ""}`;
  });
  return [...header, ...lines].join("\n").slice(0, 12_000);
}

type ErrorUtilsShape = {
  getGlobalHandler: () => (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => void;
};

let errorHandlerInstalled = false;

export function traceUnhandledError(errorName: string | undefined, fatal: boolean): void {
  traceStability("js-error-unhandled", {
    errorName: errorName || "Error",
    fatal: fatal ? "1" : "0",
  });
}

/** One global handler. The error message is not stored; it can contain customer data. */
export function installUnhandledErrorTrace(): void {
  if (errorHandlerInstalled) return;
  const utils = (globalThis as { ErrorUtils?: ErrorUtilsShape }).ErrorUtils;
  if (!utils) return;
  errorHandlerInstalled = true;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    const name =
      error && typeof error === "object" && "name" in error ? String(error.name) : "Error";
    traceUnhandledError(name, Boolean(isFatal));
    previous(error, isFatal);
  });
}

export async function resetStabilityTraceForTests(): Promise<void> {
  await persistTail;
  events.splice(0, events.length);
  sequence = 0;
  hydrated = false;
  hydratePromise = null;
  errorHandlerInstalled = false;
  lastLayout = {
    offset: Number.NaN,
    contentHeight: Number.NaN,
    viewportHeight: Number.NaN,
    headerHeight: Number.NaN,
  };
  lastListCause = "mount";
  employeeScrolling = false;
  await AsyncStorage.removeItem(STORAGE_KEY);
}
