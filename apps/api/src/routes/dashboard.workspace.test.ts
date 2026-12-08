import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getSalesWorkspace = vi.fn();

vi.mock("../services/salesWorkspaceService.js", () => ({
  getSalesWorkspace,
}));

const agent = {
  id: "00000000-0000-0000-0000-000000000003",
  email: "agent@propninja.local",
  name: "Agent One",
  role: "agent" as const,
  orgId: "00000000-0000-0000-0000-0000000000aa",
  isFirstLogin: false,
};

const manager = { ...agent, id: "00000000-0000-0000-0000-000000000004", role: "manager" as const };

const payload = {
  scope: "personal",
  kpis: { activeLeads: 0 },
  queue: { items: [], total: 0, page: 1, pageSize: 20 },
};

function appFor(user: typeof agent) {
  return async () => {
    const { dashboardRoutes } = await import("./dashboard.js");
    const app = new Hono();
    app.use("*", async (c, next) => {
      c.set("authUser", user);
      c.set("db", {} as never);
      await next();
    });
    app.route("/api/dashboard", dashboardRoutes);
    return app;
  };
}

describe("GET /api/dashboard/workspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSalesWorkspace.mockResolvedValue(payload);
  });

  it("returns the signed-in executive workspace", async () => {
    const app = await appFor(agent)();
    const res = await app.request("/api/dashboard/workspace?page=2&pageSize=10");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { scope: string } };
    expect(body.ok).toBe(true);
    expect(body.data.scope).toBe("personal");
    expect(getSalesWorkspace).toHaveBeenCalledWith(
      {},
      agent,
      expect.objectContaining({ scope: "personal", page: 2, pageSize: 10, sort: "priority" }),
    );
  });

  it("rejects an agent team scope before reading another book", async () => {
    const app = await appFor(agent)();
    const res = await app.request("/api/dashboard/workspace?scope=team");
    expect(res.status).toBe(403);
    expect(getSalesWorkspace).not.toHaveBeenCalled();
  });

  it("allows a manager team scope", async () => {
    const app = await appFor(manager)();
    const res = await app.request("/api/dashboard/workspace?scope=team&reason=overdue_follow_up");
    expect(res.status).toBe(200);
    expect(getSalesWorkspace).toHaveBeenCalledWith(
      {},
      manager,
      expect.objectContaining({ scope: "team", reason: "overdue_follow_up" }),
    );
  });

  it("rejects an unknown attention reason", async () => {
    const app = await appFor(agent)();
    const res = await app.request("/api/dashboard/workspace?reason=ai_score");
    expect(res.status).toBe(400);
    expect(getSalesWorkspace).not.toHaveBeenCalled();
  });
});
