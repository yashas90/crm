import { getIstDayBounds } from "@propninja/types/ist";
import { Hono } from "hono";
import { z } from "zod";
import {
  CALL_OUTCOMES,
  EMPTY_CALLING_DATA_MESSAGE,
  PIPELINE_STAGES,
} from "../lib/contactPool/outcomeRules.js";
import { getDb } from "../lib/db.js";
import { AppError, badRequest } from "../lib/errors.js";
import { incrementRateLimit } from "../lib/rateLimitStore.js";
import { jsonError, jsonOk } from "../lib/response.js";
import { clearCachesAfterCallMutation, clearMorningBriefCache } from "../lib/responseCache.js";
import { validate } from "../lib/validate.js";
import type { AuthUser } from "../middleware/auth.js";
import {
  addLeadActivity,
  agentLeadStats,
  callingStats,
  getAgentLead,
  listAgentLeads,
  listCallbacks,
  listCallingData,
  logOutcome,
  updateLeadStage,
} from "../services/callingDataService.js";
import { agentRangeReport } from "../services/contactPoolReports.js";
import { getDailyStatus, requestCallingData } from "../services/contactPoolService.js";
import { NOTIFICATION_TYPES, createNotificationService } from "../services/notificationService.js";

export const contactPoolAgentRoutes = new Hono();

function requireAgent(authUser: AuthUser | undefined) {
  if (!authUser) return jsonErrorShape("UNAUTHORIZED", "Missing or invalid token", 401);
  if (authUser.role !== "agent") return jsonErrorShape("FORBIDDEN", "Agent access required", 403);
  return null;
}

function jsonErrorShape(code: string, message: string, status: 401 | 403) {
  return { code, message, status };
}

contactPoolAgentRoutes.use("*", async (c, next) => {
  const authUser = c.get("authUser") as AuthUser | undefined;
  const denied = requireAgent(authUser);
  if (denied) return jsonError(c, denied.code, denied.message, denied.status);
  await next();
});

const filtersSchema = z.object({
  city: z.string().max(80).optional().nullable(),
  minBudget: z.number().nonnegative().optional().nullable(),
  maxBudget: z.number().nonnegative().optional().nullable(),
  propertyType: z.enum(["apartment", "villa", "plot"]).optional().nullable(),
  bedrooms: z.string().max(10).optional().nullable(),
  idempotencyKey: z.string().min(8).max(80).optional().nullable(),
});

function allocationErrorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : "";
  if (/phone already a lead/i.test(text)) return EMPTY_CALLING_DATA_MESSAGE;
  if (text && text.length < 180 && !/select |insert |update |password|secret/i.test(text)) {
    return text;
  }
  return "Calling data could not be allocated. Try again.";
}

contactPoolAgentRoutes.post("/request-data", validate("json", filtersSchema), async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const hits = await incrementRateLimit(`agent-request-data:${authUser.id}`, 60_000);
  if (hits > 5) {
    return jsonError(c, "RATE_LIMITED", "Max 5 data requests per minute", 429);
  }
  const body = c.req.valid("json");
  let result: Awaited<ReturnType<typeof requestCallingData>>;
  try {
    result = await requestCallingData({
      agentId: authUser.id,
      filters: body,
      idempotencyKey: body.idempotencyKey,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw badRequest(allocationErrorMessage(error));
  }
  if (result.contactsAssigned > 0) {
    const notifications = createNotificationService(getDb());
    await notifications.createNotification(authUser.id, NOTIFICATION_TYPES.CONTACTS_ASSIGNED, {
      title: "Contacts assigned",
      message: `${result.contactsAssigned} contacts assigned to you. Start calling!`,
      count: result.contactsAssigned,
    });
  }
  return jsonOk(c, result);
});

contactPoolAgentRoutes.get("/daily-status", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  return jsonOk(c, await getDailyStatus(authUser.id));
});

contactPoolAgentRoutes.get("/my-contacts", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  return jsonOk(c, await listCallingData({ agentId: authUser.id, search: c.req.query("search") }));
});

contactPoolAgentRoutes.get("/calling-data/stats", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  return jsonOk(c, await callingStats(authUser.id));
});

contactPoolAgentRoutes.get("/calling-data", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  return jsonOk(c, await listCallingData({ agentId: authUser.id, search: c.req.query("search") }));
});

const outcomeSchema = z.object({
  recordId: z.string().uuid().optional(),
  record_id: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  outcome: z.enum(CALL_OUTCOMES),
  notes: z.string().max(2000).optional().nullable(),
  callbackTime: z.string().optional().nullable(),
  callback_time: z.string().optional().nullable(),
  durationSeconds: z
    .number()
    .int()
    .nonnegative()
    .max(8 * 60 * 60)
    .optional(),
  followUpAt: z.string().optional().nullable(),
  follow_up_at: z.string().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  project_id: z.string().uuid().optional().nullable(),
});

contactPoolAgentRoutes.post("/log-outcome", validate("json", outcomeSchema), async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const body = c.req.valid("json");
  const recordId = body.recordId ?? body.record_id;
  if (!recordId) return jsonError(c, "BAD_REQUEST", "record_id is required", 400);
  const result = await logOutcome({
    agentId: authUser.id,
    recordId,
    outcome: body.outcome,
    notes: body.notes,
    callbackTime: body.callbackTime ?? body.callback_time,
    followUpAt: body.followUpAt ?? body.follow_up_at,
    durationSeconds: body.durationSeconds,
    projectId: body.projectId ?? body.project_id,
  });
  clearCachesAfterCallMutation(authUser.id);
  clearMorningBriefCache();
  return jsonOk(c, result);
});

contactPoolAgentRoutes.post("/log-call", validate("json", outcomeSchema), async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const body = c.req.valid("json");
  const recordId = body.recordId ?? body.record_id;
  if (!recordId) return jsonError(c, "BAD_REQUEST", "record_id is required", 400);
  const result = await logOutcome({
    agentId: authUser.id,
    recordId,
    outcome: body.outcome,
    notes: body.notes,
    callbackTime: body.callbackTime ?? body.callback_time,
    followUpAt: body.followUpAt ?? body.follow_up_at,
    durationSeconds: body.durationSeconds,
    projectId: body.projectId ?? body.project_id,
  });
  clearCachesAfterCallMutation(authUser.id);
  clearMorningBriefCache();
  return jsonOk(c, result);
});

contactPoolAgentRoutes.post(
  "/create-lead",
  validate("json", z.object({ recordId: z.string().uuid() })),
  async (c) => {
    const authUser = c.get("authUser") as AuthUser;
    const body = c.req.valid("json");
    const created = await logOutcome({
      agentId: authUser.id,
      recordId: body.recordId,
      outcome: "interested",
    });
    clearCachesAfterCallMutation(authUser.id);
    clearMorningBriefCache();
    return jsonOk(c, created);
  },
);

contactPoolAgentRoutes.get("/callbacks", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const { end } = getIstDayBounds(0);
  const items = await listCallbacks(authUser.id);
  return jsonOk(c, {
    items,
    due: items.filter(
      (item) => item.callbackScheduledAt && new Date(item.callbackScheduledAt) <= end,
    ),
  });
});

contactPoolAgentRoutes.get("/leads/stats", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  return jsonOk(c, await agentLeadStats(authUser.id));
});

contactPoolAgentRoutes.get("/leads", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const limitRaw = Number(c.req.query("limit"));
  const offsetRaw = Number(c.req.query("offset"));
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(100, Math.floor(limitRaw)) : undefined;
  const offset =
    Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.min(100_000, Math.floor(offsetRaw)) : 0;
  return jsonOk(
    c,
    await listAgentLeads({
      agentId: authUser.id,
      stage: c.req.query("stage"),
      priority: c.req.query("priority"),
      search: c.req.query("search"),
      limit,
      offset,
    }),
  );
});

contactPoolAgentRoutes.get("/leads/:leadId", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  return jsonOk(c, await getAgentLead(authUser.id, c.req.param("leadId")));
});

contactPoolAgentRoutes.put(
  "/leads/:leadId/stage",
  validate(
    "json",
    z.object({
      stage: z.enum(PIPELINE_STAGES),
      priority: z.enum(["hot", "warm", "cold"]).optional(),
    }),
  ),
  async (c) => {
    const authUser = c.get("authUser") as AuthUser;
    const body = c.req.valid("json");
    return jsonOk(
      c,
      await updateLeadStage({
        agentId: authUser.id,
        leadId: c.req.param("leadId"),
        stage: body.stage,
        priority: body.priority,
      }),
    );
  },
);

contactPoolAgentRoutes.post(
  "/leads/:leadId/activity",
  validate(
    "json",
    z.object({
      type: z.enum(["call", "note", "meeting", "site_visit", "follow_up"]),
      notes: z.string().max(2000).optional(),
    }),
  ),
  async (c) => {
    const authUser = c.get("authUser") as AuthUser;
    const body = c.req.valid("json");
    return jsonOk(
      c,
      await addLeadActivity({
        agentId: authUser.id,
        leadId: c.req.param("leadId"),
        type: body.type,
        notes: body.notes,
      }),
    );
  },
);

contactPoolAgentRoutes.get("/report", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const range = c.req.query("range");
  const preset = range === "week" || range === "month" ? range : "day";
  return jsonOk(c, await agentRangeReport(authUser.id, preset));
});
