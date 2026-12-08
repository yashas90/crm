import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const insertReturning = vi.fn();
const insertOnConflict = vi.fn(() => ({ returning: insertReturning }));
const insertOnConflictUpdate = vi.fn().mockResolvedValue(undefined);
const insertValues = vi.fn(() => ({
  onConflictDoNothing: insertOnConflict,
  onConflictDoUpdate: insertOnConflictUpdate,
  returning: insertReturning,
}));
const insert = vi.fn(() => ({ values: insertValues }));
const execute = vi.fn();
const upsertAgentDevice = vi.fn();
const recordSuccessfulLocationOnDevice = vi.fn();
const listOpenTrackingAlerts = vi.fn();

const selectChain: Record<string, ReturnType<typeof vi.fn>> = {
  from: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  leftJoin: vi.fn(),
  limit: vi.fn(),
};
selectChain.from.mockReturnValue(selectChain);
selectChain.where.mockReturnValue(selectChain);
selectChain.orderBy.mockReturnValue(selectChain);
selectChain.leftJoin.mockReturnValue(selectChain);
selectChain.limit.mockResolvedValue([{ trackingPolicyEnabled: true }]);

vi.mock("@propninja/db", () => ({
  agentLocations: {
    id: "id",
    userId: "user_id",
    eventId: "event_id",
    deviceId: "device_id",
    latitude: "latitude",
    longitude: "longitude",
    accuracy: "accuracy",
    batteryLevel: "battery_level",
    networkStatus: "network_status",
    source: "source",
    speed: "speed",
    heading: "heading",
    altitude: "altitude",
    capturedAt: "captured_at",
  },
  agentDevices: {
    id: "id",
    userId: "user_id",
    deviceId: "device_id",
    isCurrent: "is_current",
    lastSeenAt: "last_seen_at",
    lastCallLogSyncAt: "last_call_log_sync_at",
    updatedAt: "updated_at",
  },
  agentCallLogs: {
    id: "id",
    eventId: "event_id",
    userId: "user_id",
    deviceId: "device_id",
    callLogId: "call_log_id",
    phoneNumber: "phone_number",
    callType: "call_type",
    callStartTime: "call_start_time",
    callEndTime: "call_end_time",
    durationSeconds: "duration_seconds",
  },
  trackingAuditLogs: {
    id: "id",
    adminId: "admin_id",
    action: "action",
    agentId: "agent_id",
  },
  trackingSettings: { orgId: "org_id" },
  users: {
    id: "id",
    name: "name",
    email: "email",
    orgId: "org_id",
    role: "role",
    isActive: "is_active",
    trackingPolicyEnabled: "tracking_policy_enabled",
  },
}));

vi.mock("../middleware/rateLimit.js", () => ({
  writeRateLimit: async (_c: unknown, next: () => Promise<void>) => next(),
}));

vi.mock("../lib/trackingConfig.js", async () => {
  const { isWithinTrackingHours } = await import("@propninja/types/tracking");
  const config = {
    enabled: true,
    timezone: "Asia/Kolkata",
    startTime: "09:30",
    endTime: "20:30",
    intervalMinutes: 30,
    retentionDays: 14,
    missingAlertMinutes: 45,
    heartbeatThresholdMinutes: 60,
    possibleUninstallMinutes: 1440,
    activeDays: [0, 1, 2, 3, 4, 5, 6],
    scheduleLabel: "09:30–20:30 IST (Mon–Sun)",
    schedule: {
      startHour: 9,
      startMinute: 30,
      endHour: 20,
      endMinute: 30,
      activeDays: [0, 1, 2, 3, 4, 5, 6],
    },
  };
  return {
    getTrackingConfig: () => config,
    getTrackingConfigForOrg: async () => config,
    isTrackingCaptureAllowed: (capturedAt: Date = new Date(), cfg = config) =>
      cfg.enabled && isWithinTrackingHours(capturedAt, cfg.schedule),
  };
});

vi.mock("../services/deviceTrackingService.js", () => ({
  upsertAgentDevice: (...args: unknown[]) => upsertAgentDevice(...args),
  recordSuccessfulLocationOnDevice: (...args: unknown[]) =>
    recordSuccessfulLocationOnDevice(...args),
}));

vi.mock("../services/trackingAlertService.js", () => ({
  listOpenTrackingAlerts: (...args: unknown[]) => listOpenTrackingAlerts(...args),
}));

import { locationRoutes } from "./locationRoutes.js";

function appWithUser(role: "admin" | "manager" | "agent") {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("authUser", {
      id: "11111111-1111-1111-1111-111111111111",
      role,
      email: "u@test.com",
      name: "Test",
      orgId: "00000000-0000-0000-0000-0000000000aa",
      isFirstLogin: false,
    });
    c.set("db", {
      insert,
      execute,
      select: () => selectChain,
      update: vi.fn(() => ({
        set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })),
      })),
    } as never);
    await next();
  });
  app.route("/api/locations", locationRoutes);
  return app;
}

const withinHoursPing = {
  eventId: "evt_test_001",
  latitude: 12.97,
  longitude: 77.59,
  accuracy: 20,
  capturedAt: "2026-08-20T05:00:00.000Z",
  deviceId: "dev-1",
  networkStatus: "online" as const,
  source: "mobile_background",
};

describe("locationRoutes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    execute.mockResolvedValue([]);
    selectChain.limit.mockResolvedValue([{ trackingPolicyEnabled: true }]);
    selectChain.orderBy.mockResolvedValue([]);
    insertReturning.mockResolvedValue([{ id: "loc-1" }]);
    insertOnConflict.mockImplementation(() => ({ returning: insertReturning }));
    upsertAgentDevice.mockResolvedValue({
      healthStatus: "ACTIVE",
      deviceStatus: "ONLINE",
      lastHeartbeatAt: new Date(),
    });
    listOpenTrackingAlerts.mockResolvedValue([]);
  });

  it("GET /config returns schedule", async () => {
    const app = appWithUser("agent");
    const res = await app.request("/api/locations/config");
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      data: { startTime: string; retentionDays: number; enabled: boolean };
    };
    expect(json.ok).toBe(true);
    expect(json.data.startTime).toBe("09:30");
    expect(json.data.enabled).toBe(true);
  });

  it("rejects ping without eventId", async () => {
    const app = appWithUser("agent");
    const res = await app.request("/api/locations/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        latitude: 12.97,
        longitude: 77.59,
        capturedAt: "2026-08-20T05:00:00.000Z",
      }),
    });
    expect(res.status).toBe(400);
  });

  it("accepts a ping during working hours", async () => {
    const app = appWithUser("agent");
    const res = await app.request("/api/locations/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(withinHoursPing),
    });
    expect(res.status).toBe(201);
    expect(recordSuccessfulLocationOnDevice).toHaveBeenCalled();
  });

  it("rejects ping outside working hours", async () => {
    const app = appWithUser("agent");
    const res = await app.request("/api/locations/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...withinHoursPing,
        eventId: "evt_night",
        capturedAt: "2026-08-20T16:00:00.000Z",
      }),
    });
    expect(res.status).toBe(422);
  });

  it("accepts bulk pings", async () => {
    const app = appWithUser("agent");
    const res = await app.request("/api/locations/ping/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [
          withinHoursPing,
          { ...withinHoursPing, eventId: "evt_test_002", capturedAt: "2026-08-20T05:30:00.000Z" },
        ],
      }),
    });
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      ok: boolean;
      data: { inserted: number; acceptedEventIds: string[] };
    };
    expect(json.data.inserted).toBe(2);
    expect(json.data.acceptedEventIds).toEqual(["evt_test_001", "evt_test_002"]);
  });

  it("bulk pings report outside-hours event ids without treating them as accepted", async () => {
    const app = appWithUser("agent");
    const res = await app.request("/api/locations/ping/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [
          withinHoursPing,
          {
            ...withinHoursPing,
            eventId: "evt_night",
            capturedAt: "2026-08-20T16:00:00.000Z",
          },
        ],
      }),
    });
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      ok: boolean;
      data: {
        inserted: number;
        outsideHours: number;
        acceptedEventIds: string[];
        rejectedOutsideHoursEventIds: string[];
      };
    };
    expect(json.data.inserted).toBe(1);
    expect(json.data.outsideHours).toBe(1);
    expect(json.data.acceptedEventIds).toEqual(["evt_test_001"]);
    expect(json.data.rejectedOutsideHoursEventIds).toEqual(["evt_night"]);
  });

  it("upserts device via service", async () => {
    const app = appWithUser("agent");
    const res = await app.request("/api/locations/device", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: "android-abc",
        platform: "android",
        locationPermissionStatus: "granted",
      }),
    });
    expect(res.status).toBe(200);
    expect(upsertAgentDevice).toHaveBeenCalled();
  });

  it("forbids live for agents", async () => {
    const app = appWithUser("agent");
    expect((await app.request("/api/locations/live")).status).toBe(403);
  });

  it("forbids live for managers", async () => {
    const app = appWithUser("manager");
    expect((await app.request("/api/locations/live")).status).toBe(403);
  });

  const targetUserId = "22222222-2222-2222-2222-222222222222";

  it.each(["agent", "manager"] as const)("forbids history for %s", async (role) => {
    const app = appWithUser(role);
    const res = await app.request(`/api/locations/history?userId=${targetUserId}`);
    expect(res.status).toBe(403);
  });

  it.each(["agent", "manager"] as const)("forbids call-logs for %s", async (role) => {
    const app = appWithUser(role);
    const res = await app.request(`/api/locations/call-logs?userId=${targetUserId}`);
    expect(res.status).toBe(403);
  });

  it.each(["agent", "manager"] as const)("forbids settings read for %s", async (role) => {
    const app = appWithUser(role);
    expect((await app.request("/api/locations/settings")).status).toBe(403);
  });

  it.each(["agent", "manager"] as const)("forbids settings update for %s", async (role) => {
    const app = appWithUser(role);
    const res = await app.request("/api/locations/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    expect(res.status).toBe(403);
  });

  it("forbids enabling tracking mutation for agents", async () => {
    const app = appWithUser("agent");
    const res = await app.request(`/api/locations/agents/${targetUserId}/enable`, {
      method: "POST",
    });
    expect(res.status).toBe(403);
  });

  it("allows live for admins", async () => {
    execute
      .mockResolvedValueOnce([
        {
          user_id: "11111111-1111-1111-1111-111111111111",
          latitude: 12.97,
          longitude: 77.59,
          accuracy: 15,
          captured_at: new Date("2026-08-20T06:25:00.000Z"),
          battery_level: 67,
          network_status: "online",
          name: "Rahul",
          email: "r@test.com",
          location_permission_status: "granted",
          call_log_permission_status: "granted",
          device_platform: "android",
          app_version: "1.0.10",
          tracking_enabled: true,
          health_status: "ACTIVE",
          device_status: "ONLINE",
          last_seen_at: new Date("2026-08-20T06:25:00.000Z"),
          last_heartbeat_at: new Date("2026-08-20T06:25:00.000Z"),
          last_location_at: new Date("2026-08-20T06:25:00.000Z"),
          last_boot_at: null,
          queued_offline_ping_count: 0,
          tracking_policy_enabled: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          user_id: "11111111-1111-1111-1111-111111111111",
          device_id: "dev-1",
          platform: "android",
          app_version: "1.0.10",
          location_permission_status: "granted",
          call_log_permission_status: "granted",
          tracking_enabled: true,
          last_seen_at: new Date("2026-08-20T05:05:00.000Z"),
          network_status: "online",
          battery_level: 67,
          name: "Rahul",
          email: "r@test.com",
        },
      ]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-20T06:30:00.000Z"));
    insert.mockImplementation(() => ({
      values: vi.fn().mockResolvedValue(undefined),
    }));
    const app = appWithUser("admin");
    const res = await app.request("/api/locations/live");
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      data: {
        agents: Array<{
          name: string;
          locationLabel?: string;
          agentStatus?: string;
          batteryLevel: number | null;
          locationPermissionStatus: string | null;
        }>;
        devices: Array<{ name: string; appVersion: string | null }>;
      };
    };
    expect(json.ok).toBe(true);
    expect(json.data.agents[0]?.name).toBe("Rahul");
    expect(json.data.agents[0]?.agentStatus).toBe("active");
    expect(json.data.agents[0]?.locationLabel).toBe("CURRENT_LOCATION");
    expect(json.data.agents[0]?.batteryLevel).toBe(67);
    expect(json.data.agents[0]?.locationPermissionStatus).toBe("granted");
    expect(json.data.devices).toHaveLength(1);
    expect(json.data.devices[0]?.appVersion).toBe("1.0.10");
    vi.useRealTimers();
  });

  it("discards authenticated personal call-log uploads", async () => {
    const app = appWithUser("agent");
    const phoneNumber = "9876543210";
    const logs: string[] = [];
    const spy = vi.spyOn(console, "info").mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
    const warn = vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
    const error = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });

    const res = await app.request("/api/locations/call-logs/bulk", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-propninja-app-version": "0.0.1",
        "user-agent": "PropNinja/0.0.1",
      },
      body: JSON.stringify({
        items: [
          {
            eventId: "call_dev_1_99",
            deviceId: "dev-1",
            callLogId: "99",
            phoneNumber,
            callType: "INCOMING",
            callStartTime: "2026-08-20T05:00:00.000Z",
            durationSeconds: 40,
          },
        ],
      }),
    });

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      data: { inserted: number; duplicates: number; skipped: number };
    };
    expect(json.data).toEqual({ inserted: 0, duplicates: 0, skipped: 1 });
    expect(JSON.stringify(json)).not.toContain(phoneNumber);
    expect(insert).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(logs.join("\n")).not.toContain(phoneNumber);
    spy.mockRestore();
    warn.mockRestore();
    error.mockRestore();
  });

  it("rejects a personal call-log upload with no authenticated user", async () => {
    const app = new Hono();
    app.route("/api/locations", locationRoutes);
    const res = await app.request("/api/locations/call-logs/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [
          {
            eventId: "call_dev_1_99",
            deviceId: "dev-1",
            callType: "OUTGOING",
            callStartTime: "2026-08-20T05:00:00.000Z",
          },
        ],
      }),
    });
    expect(res.status).toBe(401);
    expect(insert).not.toHaveBeenCalled();
  });

  it("lists alerts for admins", async () => {
    listOpenTrackingAlerts.mockResolvedValue([
      {
        id: "a1",
        agentId: "11111111-1111-1111-1111-111111111111",
        deviceId: "d1",
        alertType: "DEVICE_OFFLINE",
        severity: "WARNING",
        title: "Device offline",
        message: "offline",
        metadata: {},
        createdAt: new Date(),
        agentName: "Rahul",
        agentEmail: "r@test.com",
      },
    ]);
    const app = appWithUser("admin");
    const res = await app.request("/api/locations/alerts");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: { alerts: unknown[] } };
    expect(json.data.alerts).toHaveLength(1);
  });
});
