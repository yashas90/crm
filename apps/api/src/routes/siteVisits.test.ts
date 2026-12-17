import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

function futureVisitDate() {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(future);
}

const listToday = vi.fn();
const list = vi.fn();
const create = vi.fn();
const getById = vi.fn();
const update = vi.fn();
const teamAgentIds = vi.fn();

vi.mock("../services/siteVisitService.js", () => ({
  siteVisitService: {
    listToday,
    list,
    create,
    getById,
    calendar: vi.fn(),
    update,
    cancel: vi.fn(),
  },
}));

vi.mock("../services/siteVisitTrackingService.js", () => ({
  siteVisitTrackingService: {
    onScheduled: vi.fn(),
    managerCanAccess: vi.fn(),
    teamAgentIds,
    checkIn: vi.fn(),
  },
}));

vi.mock("../middleware/rateLimit.js", () => ({
  writeRateLimit: async (_c: unknown, next: () => Promise<void>) => next(),
}));

vi.mock("../services/notificationService.js", () => ({
  NOTIFICATION_TYPES: { SITE_VISIT_SCHEDULED: "site_visit_scheduled" },
  createNotificationService: () => ({ createNotification: vi.fn() }),
}));

const getSiteVisitWhatsAppLinks = vi.fn();

vi.mock("../services/siteVisitAutomationService.js", () => ({
  getSiteVisitWhatsAppLinks,
  runSiteVisitAutomation: vi.fn(),
}));

const getLeadById = vi.fn();

vi.mock("../services/leadService.js", () => ({
  leadService: { getLeadById },
}));

const agentUser = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "agent@demo.test",
  name: "Agent",
  role: "agent" as const,
};

describe("GET /api/site-visits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function appFor(role: "admin" | "manager" | "agent") {
    const { siteVisitsRoutes } = await import("../routes/siteVisits.js");
    const app = new Hono();
    app.use("*", async (c, next) => {
      c.set("authUser", { ...agentUser, role });
      c.set("db", {});
      await next();
    });
    app.route("/api/site-visits", siteVisitsRoutes);
    return app;
  }

  it("returns every visit for a lead to an administrator", async () => {
    list.mockResolvedValue({
      items: [
        { id: "visit-1", status: "scheduled", lead: null },
        { id: "visit-2", status: "completed", lead: null },
        { id: "visit-3", status: "cancelled", lead: null },
      ],
      total: 3,
      page: 1,
      pageSize: 50,
    });
    const app = await appFor("admin");
    const res = await app.request(
      "/api/site-visits?leadId=477bc682-fbe7-4596-a687-bae7accf6a6d&pageSize=50",
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.items).toHaveLength(3);
    expect(body.data.total).toBe(3);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: "477bc682-fbe7-4596-a687-bae7accf6a6d",
        pageSize: 50,
        agentId: undefined,
      }),
    );
  });

  it("limits an agent list to that agent's own visits", async () => {
    list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
    const app = await appFor("agent");
    const res = await app.request(
      "/api/site-visits?leadId=477bc682-fbe7-4596-a687-bae7accf6a6d&pageSize=50",
    );
    expect(res.status).toBe(200);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: "477bc682-fbe7-4596-a687-bae7accf6a6d",
        agentId: agentUser.id,
      }),
    );
  });

  it("does not force a manager onto a single agent", async () => {
    teamAgentIds.mockResolvedValue([agentUser.id, "00000000-0000-4000-8000-000000000002"]);
    list.mockResolvedValue({
      items: [{ id: "visit-1", lead: null }],
      total: 1,
      page: 1,
      pageSize: 50,
    });
    const app = await appFor("manager");
    const res = await app.request(
      "/api/site-visits?leadId=477bc682-fbe7-4596-a687-bae7accf6a6d&pageSize=50",
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.total).toBe(1);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: undefined,
        agentIds: [agentUser.id, "00000000-0000-4000-8000-000000000002"],
      }),
    );
  });

  it("omits customer phone, email, and WhatsApp links for a manager", async () => {
    getById.mockResolvedValue({
      id: "visit-1",
      customerEmail: "rahul@gmail.com",
      notes: "Call 9876543210 tomorrow",
      lead: {
        id: "lead-1",
        firstName: "A",
        lastName: "B",
        phone: "9876543210",
        email: "rahul@gmail.com",
      },
      agent: { id: "agent-1", name: "Agent", phone: "9800000111" },
    });
    getSiteVisitWhatsAppLinks.mockResolvedValue({
      customer: {
        prepared: true,
        phone: "9876543210",
        whatsappUrl: "https://wa.me/919876543210",
        body: "Hello",
        recipient: "customer",
      },
      agent: { prepared: false, phone: null, whatsappUrl: null, body: "Hello", recipient: "agent" },
    });

    const app = await appFor("manager");
    const detail = await app.request("/api/site-visits/visit-1");
    expect(detail.status).toBe(200);
    const detailBody = await detail.json();
    expect(detailBody.data.lead.phone).toBeNull();
    expect(detailBody.data.lead.email).toBeNull();
    expect(detailBody.data.customerEmail).toBeNull();
    expect(detailBody.data.notes).toBe("Call [contact hidden] tomorrow");
    expect(JSON.stringify(detailBody)).not.toContain("9876543210");
    expect(JSON.stringify(detailBody)).not.toContain("rahul@gmail.com");

    const links = await app.request("/api/site-visits/visit-1/whatsapp-links");
    expect(links.status).toBe(200);
    const linkBody = await links.json();
    expect(linkBody.data.customer.phone).toBeNull();
    expect(linkBody.data.customer.whatsappUrl).toBeNull();
    expect(JSON.stringify(linkBody)).not.toContain("wa.me/91");
    expect(JSON.stringify(linkBody)).not.toContain("9876543210");
  });
});

describe("GET /api/site-visits/today", () => {
  let app: Hono;

  beforeEach(async () => {
    vi.clearAllMocks();
    const { siteVisitsRoutes } = await import("../routes/siteVisits.js");
    app = new Hono();
    app.use("*", async (c, next) => {
      c.set("authUser", agentUser);
      c.set("db", {});
      await next();
    });
    app.route("/api/site-visits", siteVisitsRoutes);
  });

  it("returns today's visits for the requesting agent", async () => {
    listToday.mockResolvedValue({
      items: [
        {
          id: "visit-1",
          visitDate: "2026-06-16",
          visitTime: "10:00:00",
          status: "scheduled",
        },
      ],
      total: 1,
      page: 1,
      pageSize: 100,
    });

    const res = await app.request("/api/site-visits/today");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.items).toHaveLength(1);
    expect(listToday).toHaveBeenCalledWith(agentUser.id);
  });
});

describe("POST /api/site-visits overlap", () => {
  let app: Hono;

  beforeEach(async () => {
    vi.clearAllMocks();
    getLeadById.mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000010",
      assignedTo: agentUser.id,
      phone: "+919876543210",
    });
    const { siteVisitsRoutes } = await import("../routes/siteVisits.js");
    const { SiteVisitOverlapError } = await import("../lib/siteVisitTime.js");
    create.mockRejectedValue(new SiteVisitOverlapError());

    app = new Hono();
    app.use("*", async (c, next) => {
      c.set("authUser", agentUser);
      c.set("db", {});
      await next();
    });
    app.route("/api/site-visits", siteVisitsRoutes);
  });

  it("returns 409 when visits overlap", async () => {
    const res = await app.request("/api/site-visits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId: "00000000-0000-4000-8000-000000000010",
        visitDate: futureVisitDate(),
        visitTime: "10:00",
      }),
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("VISIT_OVERLAP");
  });
});

describe("PATCH /api/site-visits/:id", () => {
  let app: Hono;

  beforeEach(async () => {
    vi.clearAllMocks();
    const { siteVisitsRoutes } = await import("../routes/siteVisits.js");
    app = new Hono();
    app.use("*", async (c, next) => {
      c.set("authUser", agentUser);
      c.set("db", {});
      await next();
    });
    app.route("/api/site-visits", siteVisitsRoutes);
  });

  it("rejects a reschedule into the past", async () => {
    getById.mockResolvedValue({
      id: "visit-1",
      agentId: agentUser.id,
      visitDate: "2026-12-20",
      visitTime: "10:00:00",
      status: "scheduled",
      confirmedByClient: false,
    });

    const res = await app.request("/api/site-visits/visit-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        visitDate: "2020-01-01",
        visitTime: "10:00",
        outcomeNote: "Customer asked to move",
      }),
    });

    expect(res.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("POST /api/site-visits/:id/check-in", () => {
  let app: Hono;

  beforeEach(async () => {
    vi.clearAllMocks();
    const { siteVisitsRoutes } = await import("../routes/siteVisits.js");
    app = new Hono();
    app.use("*", async (c, next) => {
      c.set("authUser", agentUser);
      c.set("db", {});
      await next();
    });
    app.route("/api/site-visits", siteVisitsRoutes);
  });

  it("returns 403 when an agent checks in another agent's visit", async () => {
    getById.mockResolvedValue({
      id: "visit-1",
      agentId: "00000000-0000-4000-8000-000000000099",
      visitDate: "2026-12-16",
      visitTime: "10:00:00",
      status: "scheduled",
    });

    const res = await app.request("/api/site-visits/visit-1/check-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat: 28.6, lng: 77.2 }),
    });

    expect(res.status).toBe(403);
  });

  it("returns 400 when check-in is earlier than 30 minutes before the visit", async () => {
    getById.mockResolvedValue({
      id: "visit-1",
      agentId: agentUser.id,
      visitDate: "2026-12-20",
      visitTime: "10:00:00",
      status: "scheduled",
    });

    const res = await app.request("/api/site-visits/visit-1/check-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat: 28.6, lng: 77.2 }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("CHECKIN_TOO_EARLY");
  });
});
