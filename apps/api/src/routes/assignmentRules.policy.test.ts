import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const writeGlobalAssignmentPolicy = vi.hoisted(() =>
  vi.fn(async () => ({ mode: "round_robin", employeeId: null })),
);
const readStoredAssignmentPolicy = vi.hoisted(() =>
  vi.fn(async () => ({ mode: "admin", employeeId: null })),
);
const assertEligibleEmployees = vi.hoisted(() => vi.fn(async () => null));
const listEmployeeWorkload = vi.hoisted(() => vi.fn(async () => []));

vi.mock("../services/inboundLeadAssignment.js", () => ({
  writeGlobalAssignmentPolicy,
  readStoredAssignmentPolicy,
  assertEligibleEmployees,
  listEmployeeWorkload,
}));

const manager = {
  id: "00000000-0000-4000-8000-000000000002",
  email: "manager@demo.test",
  name: "Manager",
  role: "manager" as const,
};
const agent = {
  id: "00000000-0000-4000-8000-000000000003",
  email: "agent@demo.test",
  name: "Agent",
  role: "agent" as const,
};
const admin = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "admin@demo.test",
  name: "PropNinja Admin",
  role: "admin" as const,
};

async function appFor(user: typeof admin) {
  const { assignmentRulesRoutes } = await import("./assignmentRules.js");
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("authUser", user);
    c.set("db", {});
    await next();
  });
  app.route("/api/assignment-rules", assignmentRulesRoutes);
  return app;
}

describe("assignment settings authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects a manager changing assignment settings", async () => {
    const app = await appFor(manager);
    const res = await app.request("/api/assignment-rules/policy", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "round_robin" }),
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("FORBIDDEN");
    expect(writeGlobalAssignmentPolicy).not.toHaveBeenCalled();
  });

  it("rejects an agent changing assignment settings", async () => {
    const app = await appFor(agent);
    const res = await app.request("/api/assignment-rules/policy", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "admin" }),
    });
    expect(res.status).toBe(403);
    expect(writeGlobalAssignmentPolicy).not.toHaveBeenCalled();
  });

  it("lets an admin turn round robin on without a code change", async () => {
    const app = await appFor(admin);
    const res = await app.request("/api/assignment-rules/policy", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "round_robin" }),
    });
    expect(res.status).toBe(200);
    expect(writeGlobalAssignmentPolicy).toHaveBeenCalledWith(expect.anything(), {
      mode: "round_robin",
      employeeId: null,
    });
  });
});
