import { Hono } from "hono";
import { jsonError, jsonOk } from "../lib/response.js";
import type { AuthUser } from "../middleware/auth.js";
import { teamCallingQuota } from "../services/contactPoolService.js";

export const callingDataWorkspaceRoutes = new Hono();

callingDataWorkspaceRoutes.get("/team", async (c) => {
  const authUser = c.get("authUser") as AuthUser | undefined;
  if (!authUser) return jsonError(c, "UNAUTHORIZED", "Missing or invalid token", 401);
  if (authUser.role !== "manager" && authUser.role !== "admin") {
    return jsonError(c, "FORBIDDEN", "Team calling data is limited to managers", 403);
  }
  const data = await teamCallingQuota();
  return jsonOk(c, data);
});
