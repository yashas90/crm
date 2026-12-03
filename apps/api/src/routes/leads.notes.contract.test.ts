import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const addNote = vi.fn();
const getLeadById = vi.fn();

vi.mock("../services/leadService.js", () => ({
  leadService: {
    addNote,
    getLeadById,
    listOverdueLeads: vi.fn(),
    listColdLeads: vi.fn(),
    updateFollowUp: vi.fn(),
  },
  LeadDuplicatePhoneError: class LeadDuplicatePhoneError extends Error {},
}));

const agentUser = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "agent@demo.test",
  name: "Agent",
  role: "agent" as const,
};

const leadId = "00000000-0000-4000-8000-000000000099";

describe("POST /api/leads/:id/notes", () => {
  let app: Hono;

  beforeEach(async () => {
    vi.clearAllMocks();
    getLeadById.mockResolvedValue({
      id: leadId,
      assignedTo: agentUser.id,
      leadStatus: "new",
    });
    const { leadsRoute } = await import("../routes/leads.js");
    app = new Hono();
    app.use("*", async (c, next) => {
      c.set("authUser", agentUser);
      await next();
    });
    app.route("/api/leads", leadsRoute);
  });

  it("accepts the product path used by web and mobile", async () => {
    addNote.mockResolvedValue({ id: "act-1", type: "note", text: "Called back" });

    const res = await app.request(`/api/leads/${leadId}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Called back" }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(addNote).toHaveBeenCalledWith({
      leadId,
      userId: agentUser.id,
      text: "Called back",
    });
  });

  it("does not register POST /api/leads/:id/activities", async () => {
    const res = await app.request(`/api/leads/${leadId}/activities`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "wrong path" }),
    });
    expect(res.status).toBe(404);
    expect(addNote).not.toHaveBeenCalled();
  });

  it("rejects an empty note", async () => {
    const res = await app.request(`/api/leads/${leadId}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "" }),
    });
    expect(res.status).toBe(400);
    expect(addNote).not.toHaveBeenCalled();
  });
});
