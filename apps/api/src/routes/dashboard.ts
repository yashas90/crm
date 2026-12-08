import { Hono } from "hono";
import { z } from "zod";
import { ADMIN_DASHBOARD_PERIODS } from "../lib/adminDashboardPeriod.js";
import { jsonError, jsonOk } from "../lib/response.js";
import { clearMorningBriefCache } from "../lib/responseCache.js";
import { validate } from "../lib/validate.js";
import { ATTENTION_REASONS, workspaceScopeAllowed } from "../lib/workspaceQueue.js";
import { getAdminOverview, listDashboardTeamUserIds } from "../services/adminDashboardService.js";
import { buildMorningBrief, completeMorningCallback } from "../services/morningBriefService.js";
import { getSalesWorkspace } from "../services/salesWorkspaceService.js";

export const dashboardRoutes = new Hono();

const adminOverviewQuerySchema = z.object({
  period: z.enum(ADMIN_DASHBOARD_PERIODS).default("today"),
  source: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => (value ? value : undefined)),
});

const completeSchema = z.object({
  source: z.enum(["lead", "calling"]),
  id: z.string().uuid(),
});

const workspaceQuerySchema = z.object({
  scope: z.enum(["personal", "team"]).default("personal"),
  q: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => (value ? value : undefined)),
  reason: z.enum(ATTENTION_REASONS).optional(),
  sort: z.enum(["priority", "name", "follow_up"]).default("priority"),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

dashboardRoutes.get("/morning-brief", async (c) => {
  const data = await buildMorningBrief(c.get("db"), c.get("authUser"));
  return jsonOk(c, data);
});

dashboardRoutes.post(
  "/morning-brief/callbacks/complete",
  validate("json", completeSchema),
  async (c) => {
    await completeMorningCallback(c.get("db"), c.get("authUser"), c.req.valid("json"));
    clearMorningBriefCache();
    return jsonOk(c, { done: true });
  },
);

/** Org sales dashboard. Admins see the whole book. Managers see their team. Agents are denied. */
dashboardRoutes.get("/admin-overview", async (c) => {
  const authUser = c.get("authUser");
  if (authUser.role !== "admin" && authUser.role !== "manager") {
    return jsonError(c, "FORBIDDEN", "Admin dashboard is limited to admins and managers", 403);
  }

  const parsed = adminOverviewQuerySchema.safeParse({
    period: c.req.query("period") ?? "today",
    source: c.req.query("source") || undefined,
  });
  if (!parsed.success) {
    return jsonError(c, "VALIDATION_ERROR", "Invalid dashboard period", 400);
  }

  const userIds =
    authUser.role === "admin" ? null : await listDashboardTeamUserIds(c.get("db"), authUser.id);

  const data = await getAdminOverview(c.get("db"), {
    period: parsed.data.period,
    source: parsed.data.source,
    userIds,
  });
  return jsonOk(c, data);
});

/** Read-only sales workspace. Follow-up changes stay on the lead routes so Phase 3B still applies. */
dashboardRoutes.get("/workspace", validate("query", workspaceQuerySchema), async (c) => {
  const authUser = c.get("authUser");
  const query = c.req.valid("query");
  if (!workspaceScopeAllowed(authUser.role, query.scope)) {
    return jsonError(c, "FORBIDDEN", "Team workspace is limited to managers and admins", 403);
  }
  const data = await getSalesWorkspace(c.get("db"), authUser, query);
  return jsonOk(c, data);
});
