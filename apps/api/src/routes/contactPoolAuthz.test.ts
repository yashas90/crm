import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/contactPoolService.js", () => ({
  listPool: vi.fn(async () => ({ items: [], total: 0 })),
  poolStats: vi.fn(async () => ({ total: 0 })),
  agentPerformance: vi.fn(async () => []),
  getPoolSettings: vi.fn(async () => ({})),
  listBatches: vi.fn(async () => []),
  getBatch: vi.fn(async () => null),
  exportContactsCsv: vi.fn(async () => "a,b\n"),
  invalidRowsCsv: vi.fn(async () => "a\n"),
  deleteBatch: vi.fn(async () => ({})),
  updateBatch: vi.fn(async () => ({})),
  setAgentLimit: vi.fn(async () => ({})),
  setPause: vi.fn(async () => ({})),
  bulkPoolAction: vi.fn(async () => ({})),
  updatePoolSettings: vi.fn(async () => ({})),
  blacklistPhone: vi.fn(async () => ({})),
  reclaimContacts: vi.fn(async () => ({})),
  getDailyStatus: vi.fn(async () => ({ remaining: 0 })),
  requestCallingData: vi.fn(async () => ({ contactsAssigned: 0 })),
}));

vi.mock("../services/callingDataService.js", () => ({
  adminCallingOverview: vi.fn(async () => ({ totals: {} })),
  adminLeadsOverview: vi.fn(async () => ({ leads: 0 })),
  exportLeadsCsv: vi.fn(async () => "a\n"),
  listAgentLeads: vi.fn(async () => []),
  listCallingData: vi.fn(async () => []),
  reassignLead: vi.fn(async () => ({})),
  agentLeadStats: vi.fn(async () => ({})),
  callingStats: vi.fn(async () => ({})),
  getAgentLead: vi.fn(async () => null),
  listCallbacks: vi.fn(async () => []),
  logOutcome: vi.fn(async () => ({})),
  updateLeadStage: vi.fn(async () => ({})),
  addLeadActivity: vi.fn(async () => ({})),
}));

vi.mock("../services/contactPoolReports.js", () => ({
  poolReport: vi.fn(async () => ({})),
  overallReport: vi.fn(async () => ({})),
  agentRangeReport: vi.fn(async () => ({})),
}));

vi.mock("../services/contactUploadService.js", () => ({
  acceptContactUpload: vi.fn(async () => ({ batchId: "b1" })),
}));

vi.mock("../lib/multipartUpload.js", () => ({
  parseDocumentMultipart: vi.fn(),
  MultipartValidationError: class extends Error {},
  MultipartFileTooLargeError: class extends Error {},
}));

vi.mock("../lib/db.js", () => ({
  getDb: () => ({}),
}));

vi.mock("../services/notificationService.js", () => ({
  NOTIFICATION_TYPES: { CONTACTS_ASSIGNED: "contacts_assigned" },
  createNotificationService: () => ({
    createNotification: vi.fn(),
  }),
}));

vi.mock("../lib/rateLimitStore.js", () => ({
  incrementRateLimit: vi.fn(async () => 1),
}));

import { contactPoolAdminRoutes } from "./contactPoolAdmin.js";
import { contactPoolAgentRoutes } from "./contactPoolAgent.js";

function appWithRole(role: "admin" | "manager" | "agent" | null) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    if (role) {
      c.set("authUser", {
        id: "11111111-1111-1111-1111-111111111111",
        role,
        email: "u@test.com",
        name: "Test",
        orgId: "00000000-0000-0000-0000-0000000000aa",
        isFirstLogin: false,
      });
    }
    await next();
  });
  app.route("/api/admin", contactPoolAdminRoutes);
  app.route("/api/agent", contactPoolAgentRoutes);
  return app;
}

describe("calling-data / contact-pool authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated admin calling overview", async () => {
    const app = appWithRole(null);
    expect((await app.request("/api/admin/calling-overview")).status).toBe(403);
  });

  it("rejects agent on admin calling overview", async () => {
    const app = appWithRole("agent");
    expect((await app.request("/api/admin/calling-overview")).status).toBe(403);
  });

  it("rejects manager on admin calling overview", async () => {
    const app = appWithRole("manager");
    expect((await app.request("/api/admin/calling-overview")).status).toBe(403);
  });

  it("allows admin calling overview", async () => {
    const app = appWithRole("admin");
    expect((await app.request("/api/admin/calling-overview")).status).toBe(200);
  });

  it("rejects admin on agent request-data", async () => {
    const app = appWithRole("admin");
    const res = await app.request("/api/agent/request-data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(403);
  });

  it("allows agent daily-status", async () => {
    const app = appWithRole("agent");
    expect((await app.request("/api/agent/daily-status")).status).toBe(200);
  });

  it("scopes agent my-contacts to authenticated agent identity", async () => {
    const { listCallingData } = await import("../services/callingDataService.js");
    const app = appWithRole("agent");
    await app.request("/api/agent/my-contacts");
    expect(listCallingData).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: "11111111-1111-1111-1111-111111111111" }),
    );
  });
});
