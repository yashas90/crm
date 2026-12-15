import { Hono } from "hono";
import { db } from "../lib/db.js";
import { jsonError, jsonOk } from "../lib/response.js";
import type { AuthUser } from "../middleware/auth.js";
import { teamCallingQuota } from "../services/contactPoolService.js";
import { createReportingHierarchyService } from "../services/reportingHierarchyService.js";

export const callingDataWorkspaceRoutes = new Hono();

callingDataWorkspaceRoutes.get("/team", async (c) => {
  const authUser = c.get("authUser") as AuthUser | undefined;
  if (!authUser) return jsonError(c, "UNAUTHORIZED", "Missing or invalid token", 401);
  if (authUser.role !== "manager" && authUser.role !== "admin") {
    return jsonError(c, "FORBIDDEN", "Team calling data is limited to managers", 403);
  }
  const userIds =
    authUser.role === "manager"
      ? await createReportingHierarchyService(db).visibleUserIds(authUser.id, "manager")
      : undefined;
  const data = await teamCallingQuota(new Date(), userIds);
  return jsonOk(c, data);
});
