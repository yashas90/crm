import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saveTargetRevision = vi.fn();
const assertTargetActor = vi.fn();
const listTargetEmployees = vi.fn();
const resolveEmployeeTargets = vi.fn();

vi.mock("../services/individualTargetService.js", () => ({
  saveTargetRevision,
  assertTargetActor,
  listTargetEmployees,
  resolveEmployeeTargets,
  presentMetric: (target: number | null) => ({ target }),
}));

const agent = {
  id: "00000000-0000-0000-0000-000000000003",
  email: "agent@propninja.local",
  name: "Agent",
  role: "agent" as const,
  orgId: "00000000-0000-0000-0000-0000000000aa",
  isFirstLogin: false,
};

async function appFor(user: typeof agent) {
  const { agentTargetsRoutes } = await import("./agentTargets.js");
  const { errorHandler } = await import("../middleware/errorHandler.js");
  const app = new Hono();
  app.onError(errorHandler);
  app.use("*", async (c, next) => {
    c.set("authUser", user);
    c.set("db", {} as never);
    await next();
  });
  app.route("/api/agent-targets", agentTargetsRoutes);
  return app;
}

describe("target authorization", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects an agent save before a revision is written", async () => {
    const app = await appFor(agent);
    const res = await app.request("/api/agent-targets", {
      method: "PUT",
      headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest" },
      body: JSON.stringify({
        userId: agent.id,
        scope: "daily",
        baseRevisionId: null,
        dailyCallTarget: 1,
      }),
    });
    expect(res.status).toBe(403);
    expect(saveTargetRevision).not.toHaveBeenCalled();
  });

  it("rejects a non-finite revenue value before save", async () => {
    const manager = { ...agent, role: "manager" as const };
    const app = await appFor(manager);
    const res = await app.request("/api/agent-targets", {
      method: "PUT",
      headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest" },
      body: JSON.stringify({
        userId: agent.id,
        scope: "monthly",
        baseRevisionId: null,
        targetRevenue: "NaN",
      }),
    });
    expect(res.status).toBe(400);
    expect(saveTargetRevision).not.toHaveBeenCalled();
  });
});
