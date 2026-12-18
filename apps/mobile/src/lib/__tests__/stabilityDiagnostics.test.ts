import { queryFailureShouldWarn } from "@/hooks/useStaleQueryBanner";
import {
  persistDataCentreSnapshot,
  planDataCentreRecovery,
  preloadDataCentreRecovery,
  resetDataCentreRecoveryForTests,
  shouldSubmitRestoredOutcome,
} from "@/lib/dataCentreRecovery";
import { recordNativeStabilityFacts } from "@/lib/stabilityNative";
import {
  buildDiagnosticReport,
  loadStabilityTrace,
  noteCallingListCause,
  noteCallingListLayout,
  persistStabilityTrace,
  resetStabilityTraceForTests,
  sanitizeDiagnosticValue,
  stabilityTraceSnapshot,
  traceStability,
  traceUnhandledError,
} from "@/lib/stabilityTrace";
import AsyncStorage from "@react-native-async-storage/async-storage";

const USER = "user-1";
const OTHER = "user-2";
const RECORD = "11111111-1111-4111-8111-111111111111";

beforeEach(async () => {
  await AsyncStorage.clear();
  await resetStabilityTraceForTests();
  resetDataCentreRecoveryForTests();
});

it("persists the diagnostic ring without customer data and caps the oldest events", async () => {
  expect(sanitizeDiagnosticValue("9800000001")).toBeNull();
  expect(sanitizeDiagnosticValue("agent@example.com")).toBeNull();
  traceUnhandledError("TypeError", true);
  for (let index = 0; index < 90; index += 1) {
    traceStability("app-state", { state: index % 2 === 0 ? "active" : "background" });
  }
  traceStability("outcome-submit", {
    outcome: "no_answer",
    recordId: RECORD,
    phone: "+919800000001",
    email: "person@example.com",
  });
  await persistStabilityTrace();
  const stored = await AsyncStorage.getItem("propninja_stability_trace");
  await resetStabilityTraceForTests();
  await AsyncStorage.setItem("propninja_stability_trace", stored ?? "");
  await loadStabilityTrace();
  const events = stabilityTraceSnapshot();
  expect(events.length).toBeLessThanOrEqual(80);
  expect(events.length).toBe(80);
  const report = buildDiagnosticReport({
    appVersion: "1.0.46",
    osVersion: "14",
    model: "Pixel",
  });
  expect(report).toContain("app 1.0.46");
  expect(report).toContain("android 14");
  expect(report).toContain("model Pixel");
  expect(report).not.toContain("9800000001");
  expect(report).not.toContain("example.com");
  expect(report).toContain("outcome=no_answer");
  expect(events.some((item) => item.event === "app-state")).toBe(true);
});

it("does not put a recovered customer note or phone into the shared report", async () => {
  await preloadDataCentreRecovery();
  await persistDataCentreSnapshot({
    userId: USER,
    screen: "CallingTab",
    phase: "outcome-open",
    sessionId: "22222222-2222-4222-8222-222222222222",
    recordId: RECORD,
    outcome: "callback",
    attemptsBefore: 0,
    notes: "Call 9800000099 about the flat",
    callbackAt: "2026-12-17T08:00:00.000Z",
    scrollOffset: 640,
    savedAt: Date.now(),
  });
  traceStability("session-restored", { sessionId: "22222222-2222-4222-8222-222222222222" });
  await persistStabilityTrace();
  const report = buildDiagnosticReport({
    appVersion: "1.0.46",
    osVersion: "14",
    model: "Pixel",
  });
  expect(report).not.toContain("9800000099");
  expect(report).not.toContain("flat");
  expect(report).toContain("session-restored");
});

it("records native exit and low-memory facts once", () => {
  const facts = {
    pid: 42,
    sdk: 34,
    exits: [{ reason: "LOW_MEMORY", at: 10, importance: 400, pssKb: 180000 }],
    lifecycle: [
      { event: "activity-create", at: 11 },
      { event: "activity-destroy", at: 12 },
    ],
  };
  recordNativeStabilityFacts(facts);
  recordNativeStabilityFacts(facts);
  const events = stabilityTraceSnapshot();
  expect(events.filter((item) => item.event === "low-memory")).toHaveLength(1);
  expect(events.filter((item) => item.event === "activity-create")).toHaveLength(1);
  expect(events.filter((item) => item.event === "activity-destroy")).toHaveLength(1);
  expect(events.some((item) => item.fields?.pid === "42")).toBe(true);
});

it("restores only the signed-in employee's authorized customer and does not repeat a saved outcome", async () => {
  await preloadDataCentreRecovery();
  await persistDataCentreSnapshot({
    userId: USER,
    screen: "CallingTab",
    phase: "dialling",
    sessionId: "22222222-2222-4222-8222-222222222222",
    recordId: RECORD,
    outcome: null,
    attemptsBefore: 0,
    notes: null,
    callbackAt: null,
    scrollOffset: 480,
    savedAt: Date.now(),
  });
  expect(planDataCentreRecovery(OTHER, [{ recordId: RECORD }])).toEqual({ kind: "none" });
  expect(planDataCentreRecovery(USER, [])).toEqual({ kind: "drop-customer" });
  expect(planDataCentreRecovery(USER, [{ recordId: RECORD }])).toMatchObject({
    kind: "restore",
    phase: "dialling",
    sessionId: "22222222-2222-4222-8222-222222222222",
    recordId: RECORD,
  });
  expect(shouldSubmitRestoredOutcome(undefined, "interested", 0)).toBe(false);
  expect(
    shouldSubmitRestoredOutcome(
      { recordId: RECORD, status: "retry", callAttempts: 1 },
      "no_answer",
      0,
    ),
  ).toBe(false);
  expect(
    shouldSubmitRestoredOutcome(
      { recordId: RECORD, status: "pending", callAttempts: 0 },
      "no_answer",
      0,
    ),
  ).toBe(true);
  expect(
    shouldSubmitRestoredOutcome(
      { recordId: RECORD, status: "callback", callAttempts: 1 },
      "callback",
      0,
    ),
  ).toBe(false);
});

it("records a spontaneous list move with the preceding cause and no customer data", async () => {
  noteCallingListCause("query-refresh");
  noteCallingListLayout({
    offset: 400,
    contentHeight: 2400,
    viewportHeight: 800,
    headerHeight: 320,
    keyboard: "closed",
    sheet: "closed",
    refreshing: "0",
    order: "n2:abc12345.def67890",
    renderCount: 3,
    mountCount: 1,
  });
  noteCallingListCause("content-size");
  noteCallingListLayout({
    offset: 370,
    contentHeight: 2370,
    viewportHeight: 800,
    headerHeight: 320,
    keyboard: "closed",
    sheet: "closed",
    refreshing: "0",
    order: "n2:abc12345.def67890",
    renderCount: 4,
    mountCount: 1,
  });
  await persistStabilityTrace();
  const report = buildDiagnosticReport({
    appVersion: "1.0.53",
    osVersion: "14",
    model: "Pixel",
  });
  expect(report).toContain("list-offset-spontaneous");
  expect(report).toContain("cause=content-size");
  expect(report).toContain("delta=-30");
  expect(report).not.toContain("9800000001");
  expect(stabilityTraceSnapshot().some((item) => item.event === "list-offset-spontaneous")).toBe(
    true,
  );
});

it("does not warn for a cancelled refresh", () => {
  expect(
    queryFailureShouldWarn({
      observers: 1,
      status: "error",
      data: [{ recordId: RECORD }],
      error: Object.assign(new Error("aborted"), { name: "CancelledError" }),
      meta: undefined,
    }),
  ).toBe(false);
});
