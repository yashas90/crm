import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextActionRequiredError } from "../lib/nextActionRequirement.js";

const routeMocks = vi.hoisted(() => ({
  createLead: vi.fn(),
  updateLead: vi.fn(),
  updateFollowUp: vi.fn(),
  getLeadById: vi.fn(),
  listLeads: vi.fn(),
  autoAssignLead: vi.fn(),
}));

vi.mock("../services/auditService.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/auditService.js")>();
  return { ...actual, auditFromContext: vi.fn().mockResolvedValue(undefined) };
});

vi.mock("../services/leadService.js", () => ({
  leadService: {
    createLead: routeMocks.createLead,
    updateLead: routeMocks.updateLead,
    updateFollowUp: routeMocks.updateFollowUp,
    getLeadById: routeMocks.getLeadById,
    listLeads: routeMocks.listLeads,
    getStageCounts: vi.fn(),
    assignLead: vi.fn(),
    softDeleteLead: vi.fn(),
  },
  LeadDuplicatePhoneError: class LeadDuplicatePhoneError extends Error {
    code = "LEAD_DUPLICATE_PHONE";
  },
}));

vi.mock("../services/leadAssignmentService.js", () => ({
  getAssignmentHistory: vi.fn().mockResolvedValue([]),
}));

vi.mock("../services/notificationService.js", () => ({
  NOTIFICATION_TYPES: { LEAD_ASSIGNED: "lead_assigned" },
  createNotificationService: () => ({ createNotification: vi.fn() }),
}));

vi.mock("../services/documentService.js", () => ({
  documentService: { listLeadDocuments: vi.fn().mockResolvedValue([]) },
}));

vi.mock("../services/whatsappService.js", () => ({
  whatsappService: { listMessagesForLead: vi.fn().mockResolvedValue([]) },
}));

vi.mock("../middleware/rateLimit.js", () => ({
  leadsCreateRateLimit: async (_c: unknown, next: () => Promise<void>) => next(),
  leadsPatchRateLimit: async (_c: unknown, next: () => Promise<void>) => next(),
  writeRateLimit: async (_c: unknown, next: () => Promise<void>) => next(),
}));

vi.mock("./assignmentRules.js", () => ({
  autoAssignLead: routeMocks.autoAssignLead,
}));

const AGENT_ID = "00000000-0000-4000-8000-0000000000a1";
const OTHER_AGENT = "00000000-0000-4000-8000-0000000000a2";
const LEAD_ID = "00000000-0000-4000-8000-0000000000b1";
const FUTURE = "2099-01-01T00:00:00.000Z";

describe("mandatory next action routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routeMocks.listLeads.mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0 });
    routeMocks.createLead.mockResolvedValue({
      id: LEAD_ID,
      firstName: "Synthetic",
      lastName: "Lead",
      phone: "+919000000001",
      leadStatus: "qualified",
    });
    routeMocks.autoAssignLead.mockResolvedValue(null);
  });

  async function app(role: "admin" | "manager" | "agent", userId = AGENT_ID) {
    const { Hono } = await import("hono");
    const { leadsRoute } = await import("./leads.js");
    const application = new Hono();
    application.use("*", async (c, next) => {
      c.set("db", {});
      c.set("authUser", {
        id: userId,
        role,
        email: `${role}@demo.test`,
        name: role,
      });
      await next();
    });
    application.route("/api/leads", leadsRoute);
    return application;
  }

  it("rejects a qualified create before assignment or insert", async () => {
    const application = await app("admin");
    const res = await application.request("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Synthetic",
        lastName: "Lead",
        phone: "+919000000001",
        leadStatus: "qualified",
      }),
    });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("NEXT_ACTION_REQUIRED");
    expect(routeMocks.createLead).not.toHaveBeenCalled();
    expect(routeMocks.autoAssignLead).not.toHaveBeenCalled();
  });

  it("accepts a qualified create that includes a future follow-up", async () => {
    const application = await app("admin");
    const res = await application.request("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Synthetic",
        lastName: "Lead",
        phone: "+919000000001",
        leadStatus: "qualified",
        nextFollowupAt: FUTURE,
      }),
    });
    expect(res.status).toBe(201);
    expect(routeMocks.createLead).toHaveBeenCalled();
  });

  it("rejects a blank or unsupported exception without creating the lead", async () => {
    const application = await app("manager");
    const blank = await application.request("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Synthetic",
        lastName: "Lead",
        phone: "+919000000001",
        leadStatus: "qualified",
        nextFollowupAt: FUTURE,
        exceptionReason: "   ",
      }),
    });
    expect(blank.status).toBe(422);
    expect(((await blank.json()) as { error: { code: string } }).error.code).toBe(
      "EXCEPTION_REASON_REQUIRED",
    );

    const unsupported = await application.request("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Synthetic",
        lastName: "Lead",
        phone: "+919000000001",
        leadStatus: "qualified",
        exceptionReason: "Customer asked to pause",
      }),
    });
    expect(unsupported.status).toBe(201);
    expect(routeMocks.createLead).toHaveBeenCalled();
    expect(routeMocks.autoAssignLead).not.toHaveBeenCalled();
  });

  it("returns the service rejection for follow-up completion and does not report success", async () => {
    routeMocks.getLeadById.mockResolvedValue({
      id: LEAD_ID,
      assignedTo: AGENT_ID,
      leadStatus: "qualified",
    });
    routeMocks.updateFollowUp.mockRejectedValue(
      new NextActionRequiredError(
        "NEXT_ACTION_REQUIRED",
        "Completing this follow-up needs a future follow-up or an upcoming scheduled site visit.",
      ),
    );
    const application = await app("agent");
    const res = await application.request(`/api/leads/${LEAD_ID}/follow-up`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nextFollowupAt: "2020-01-01T00:00:00.000Z", markComplete: true }),
    });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "NEXT_ACTION_REQUIRED",
    );
  });

  it("does not complete another executive's follow-up", async () => {
    routeMocks.getLeadById.mockResolvedValue({
      id: LEAD_ID,
      assignedTo: OTHER_AGENT,
      leadStatus: "qualified",
    });
    const application = await app("agent");
    const res = await application.request(`/api/leads/${LEAD_ID}/follow-up`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nextFollowupAt: FUTURE, markComplete: true }),
    });
    expect(res.status).toBe(404);
    expect(routeMocks.updateFollowUp).not.toHaveBeenCalled();
  });

  it("keeps manager review organization-wide and scopes an executive to owned leads", async () => {
    const manager = await app("manager", OTHER_AGENT);
    const managerRes = await manager.request("/api/leads?missingNextAction=true");
    expect(managerRes.status).toBe(200);
    expect(routeMocks.listLeads).toHaveBeenCalledWith(
      expect.objectContaining({ missingNextAction: true, assignedTo: undefined }),
    );

    const agent = await app("agent", AGENT_ID);
    const agentRes = await agent.request("/api/leads?missingNextAction=true");
    expect(agentRes.status).toBe(200);
    expect(routeMocks.listLeads).toHaveBeenLastCalledWith(
      expect.objectContaining({ missingNextAction: true, assignedTo: AGENT_ID }),
    );
  });

  it("returns EXCEPTION_ALREADY_ACTIVE in the API error envelope", async () => {
    routeMocks.createLead.mockRejectedValue(
      new NextActionRequiredError(
        "EXCEPTION_ALREADY_ACTIVE",
        "This lead already has an active exception.",
      ),
    );
    const application = await app("admin");
    const res = await application.request("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Synthetic",
        phone: "+919000000099",
        leadStatus: "qualified",
        exceptionReason: "Already covered",
        assignedTo: AGENT_ID,
      }),
    });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { ok: boolean; error: { code: string; message: string } };
    expect(body).toEqual({
      ok: false,
      error: {
        code: "EXCEPTION_ALREADY_ACTIVE",
        message: "This lead already has an active exception.",
      },
    });
  });
});
