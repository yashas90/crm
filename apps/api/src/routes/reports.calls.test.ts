import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getCallsReport = vi.fn();
const getCallsReportPerUser = vi.fn();
const listManagerTeamUserIds = vi.fn();

vi.mock("../services/reportService.js", () => ({
  reportService: {
    getCallsReport,
    getCallsReportPerUser,
    listManagerTeamUserIds,
    getTeamToday: vi.fn(),
    getDashboard: vi.fn(),
    getOverviewStats: vi.fn(),
    getProjects: vi.fn(),
  },
}));

const managerUser = {
  id: "00000000-0000-0000-0000-000000000004",
  email: "manager@demo.propninja",
  name: "Manager",
  role: "manager" as const,
  orgId: "00000000-0000-0000-0000-000000000001",
  isFirstLogin: false,
};

const adminUser = {
  ...managerUser,
  id: "00000000-0000-0000-0000-000000000002",
  role: "admin" as const,
  email: "admin@propninja.local",
  name: "Admin",
};

const agentId = "00000000-0000-4000-8000-000000000010";

function buildApp(user: {
  id: string;
  email: string;
  name: string;
  role: "admin" | "manager" | "agent";
  orgId: string;
  isFirstLogin: boolean;
}) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("authUser", user);
    await next();
  });
  return app;
}

describe("GET /api/reports/calls manager scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listManagerTeamUserIds.mockResolvedValue([managerUser.id]);
    getCallsReportPerUser.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 50,
      totals: {},
    });
    getCallsReport.mockResolvedValue({
      calls_over_time: [],
      disposition_breakdown: [],
      direction_breakdown: [],
      activity_on_leads_over_time: [],
    });
  });

  it("limits an ordinary manager to the authorized team", async () => {
    listManagerTeamUserIds.mockResolvedValue([managerUser.id, agentId]);
    const { reportsRoutes } = await import("./reports.js");
    const app = buildApp(managerUser);
    app.route("/api/reports", reportsRoutes);

    const res = await app.request("/api/reports/calls?group_by=user&with_team=true");
    expect(res.status).toBe(200);
    expect(listManagerTeamUserIds).toHaveBeenCalledWith(managerUser.id);
    expect(getCallsReportPerUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: [managerUser.id, agentId],
      }),
    );
  });

  it("rejects a manager filter outside the authorized team", async () => {
    const { reportsRoutes } = await import("./reports.js");
    const app = buildApp(managerUser);
    app.route("/api/reports", reportsRoutes);

    const outsider = "00000000-0000-4000-8000-000000000099";
    const res = await app.request(`/api/reports/calls?group_by=user&user_ids=${outsider}`);
    expect(res.status).toBe(403);
    expect(getCallsReportPerUser).not.toHaveBeenCalled();
  });

  it("keeps a manager filter that belongs to the team", async () => {
    listManagerTeamUserIds.mockResolvedValue([managerUser.id, agentId]);
    const { reportsRoutes } = await import("./reports.js");
    const app = buildApp(managerUser);
    app.route("/api/reports", reportsRoutes);

    const res = await app.request(`/api/reports/calls?group_by=user&user_ids=${agentId}`);
    expect(res.status).toBe(200);
    expect(getCallsReportPerUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: [agentId],
      }),
    );
  });

  it("does not team-scope admins", async () => {
    const { reportsRoutes } = await import("./reports.js");
    const app = buildApp(adminUser);
    app.route("/api/reports", reportsRoutes);

    const res = await app.request("/api/reports/calls?group_by=user");
    expect(res.status).toBe(200);
    expect(listManagerTeamUserIds).not.toHaveBeenCalled();
    expect(getCallsReportPerUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: undefined,
      }),
    );
  });

  it("shows an employee only their own calling report", async () => {
    const { reportsRoutes } = await import("./reports.js");
    const app = buildApp({
      ...managerUser,
      id: agentId,
      role: "agent",
      email: "agent@demo.propninja",
      name: "Agent",
    });
    app.route("/api/reports", reportsRoutes);

    const res = await app.request(
      `/api/reports/calls?group_by=user&with_team=true&user_ids=${managerUser.id}`,
    );
    expect(res.status).toBe(200);
    expect(getCallsReportPerUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: [agentId],
        withTeam: false,
      }),
    );
  });

  it("keeps team and export reports closed to employees", async () => {
    const { reportsRoutes } = await import("./reports.js");
    const app = buildApp({
      ...managerUser,
      id: agentId,
      role: "agent",
      email: "agent@demo.propninja",
      name: "Agent",
    });
    app.route("/api/reports", reportsRoutes);

    const team = await app.request("/api/reports/team-today");
    const exported = await app.request("/api/reports/calls/export?group_by=user");
    expect(team.status).toBe(403);
    expect(exported.status).toBe(403);
    expect(getCallsReportPerUser).not.toHaveBeenCalled();
  });
});
