import { Hono } from "hono";
import { z } from "zod";
import { resolveCallsReportUserScope } from "../lib/callsReportScope.js";
import { db } from "../lib/db.js";
import { maskPhone, redactManagerCustomerView } from "../lib/leadMasking.js";
import { canExportReports, canViewOrgWideReports, canViewReports } from "../lib/permissions.js";
import {
  type CallsReportQuery,
  callsReportQuerySchema,
  dashboardReportQuerySchema,
  leadsReportQuerySchema,
  overviewReportQuerySchema,
  revenuePipelineQuerySchema,
  sourcesReportQuerySchema,
} from "../lib/validators/reports.js";
import type { AuthUser } from "../middleware/auth.js";
import { sendTestReportEmail } from "../services/reportEmailService.js";
import { reportService } from "../services/reportService.js";
import { createReportingHierarchyService } from "../services/reportingHierarchyService.js";
import { revenuePipelineService } from "../services/revenuePipelineService.js";

export const reportsRoutes = new Hono();

const teamTodayQuerySchema = z.object({
  date_from: z.string().datetime().optional(),
  date_to: z.string().datetime().optional(),
});

function defaultTodayRange() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { dateFrom: start, dateTo: end };
}

// Other report routes still reject agents. If one is opened later, ignore a requested user id.
function resolveReportUserId(authUser: AuthUser, requested?: string) {
  if (authUser.role === "agent") return authUser.id;
  return requested;
}

async function operationalScope<T extends { userId?: string }>(
  authUser: AuthUser,
  query: T,
): Promise<{ query: T & { userIds?: string[] } } | { forbidden: string }> {
  if (authUser.role !== "manager" || canViewOrgWideReports(authUser)) {
    return { query };
  }
  const visible = await createReportingHierarchyService(db).visibleUserIds(authUser.id, "manager");
  if (query.userId && !visible.includes(query.userId)) {
    return { forbidden: "User filter is outside your team" };
  }
  if (query.userId) return { query };
  return { query: { ...query, userIds: visible } };
}

async function managerTeamIds(authUser: AuthUser) {
  if (authUser.role !== "manager" || canViewOrgWideReports(authUser)) return undefined;
  return createReportingHierarchyService(db).visibleUserIds(authUser.id, "manager");
}

// Team, revenue, source, and overview reports stay with managers and admins.
function requireReportsAccess(c: {
  get: (key: "authUser") => AuthUser;
  json: (body: unknown, status?: number) => Response;
}) {
  const authUser = c.get("authUser") as AuthUser;

  if (authUser.role !== "admin" && authUser.role !== "manager") {
    return c.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Reports access denied" } },
      403,
    );
  }

  if (!canViewReports(authUser)) {
    return c.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Reports access denied" } },
      403,
    );
  }
  return null;
}

// Employees may read their own calling report. The user scope below forces their id.
function requireCallsReportAccess(c: {
  get: (key: "authUser") => AuthUser;
  json: (body: unknown, status?: number) => Response;
}) {
  const authUser = c.get("authUser") as AuthUser;
  if (authUser.role === "agent") {
    if (!canViewReports(authUser)) {
      return c.json(
        { ok: false, error: { code: "FORBIDDEN", message: "Reports access denied" } },
        403,
      );
    }
    return null;
  }
  return requireReportsAccess(c);
}

function requireReportsExportAccess(c: {
  get: (key: "authUser") => AuthUser;
  json: (body: unknown, status?: number) => Response;
}) {
  const denied = requireReportsAccess(c);
  if (denied) return denied;

  const authUser = c.get("authUser") as AuthUser;
  if (!canExportReports(authUser)) {
    return c.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Reports export denied" } },
      403,
    );
  }

  return null;
}

reportsRoutes.get("/overview", async (c) => {
  const denied = requireReportsAccess(c);
  if (denied) return denied;

  const authUser = c.get("authUser") as AuthUser;
  const parsed = overviewReportQuerySchema.safeParse(c.req.query());

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const scoped = await operationalScope(authUser, {
    ...parsed.data,
    userId: resolveReportUserId(authUser, parsed.data.userId),
  });
  if ("forbidden" in scoped) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: scoped.forbidden } }, 403);
  }
  const data = await reportService.getOverviewStats(scoped.query);

  if (authUser.role === "manager") {
    return c.json({ ok: true, data: redactManagerCustomerView(authUser, data) });
  }
  if (authUser.role !== "admin" && Array.isArray(data.hot_leads_list)) {
    data.hot_leads_list = data.hot_leads_list.map((row) => ({
      ...row,
      phone: row.phone ? maskPhone(row.phone) : row.phone,
    }));
  }

  return c.json({ ok: true, data });
});

reportsRoutes.get("/projects", async (c) => {
  const denied = requireReportsAccess(c);
  if (denied) return denied;

  const data = await reportService.getProjects();
  return c.json({ ok: true, data });
});

reportsRoutes.get("/dashboard", async (c) => {
  const denied = requireReportsAccess(c);
  if (denied) return denied;
  const authUser = c.get("authUser") as AuthUser;
  const parsed = dashboardReportQuerySchema.safeParse(c.req.query());

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const scoped = await operationalScope(authUser, {
    ...parsed.data,
    userId: resolveReportUserId(authUser, parsed.data.userId),
  });
  if ("forbidden" in scoped) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: scoped.forbidden } }, 403);
  }
  const data = redactManagerCustomerView(authUser, await reportService.getDashboard(scoped.query));

  return c.json({ ok: true, data });
});

async function parseCallsReportRequest(
  authUser: AuthUser,
  query: Record<string, string | string[] | undefined>,
): Promise<
  | { ok: true; scopedQuery: CallsReportQuery; parsed: CallsReportQuery }
  | { ok: false; error: unknown }
  | { ok: false; forbidden: string }
> {
  const parsed = callsReportQuerySchema.safeParse(query);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.flatten() as unknown };
  }

  const canViewAllReports = canViewOrgWideReports(authUser);
  const teamUserIds =
    authUser.role === "manager" && !canViewAllReports
      ? await reportService.listManagerTeamUserIds(authUser.id)
      : [];

  const scopedUsers = resolveCallsReportUserScope({
    viewer: { id: authUser.id, role: authUser.role },
    canViewAllReports,
    teamUserIds,
    userId: parsed.data.userId,
    userIds: parsed.data.userIds,
  });

  if ("forbidden" in scopedUsers) {
    return { ok: false, forbidden: scopedUsers.forbidden };
  }

  const scopedQuery: CallsReportQuery = {
    ...parsed.data,
    userId: scopedUsers.userIds
      ? undefined
      : resolveReportUserId(authUser, scopedUsers.userId ?? parsed.data.userId),
    userIds: scopedUsers.userIds,
    status: parsed.data.status,
    withTeam: authUser.role === "agent" ? false : parsed.data.withTeam,
  };

  return { ok: true, scopedQuery, parsed: parsed.data };
}

function callsReportParseFailure(
  result: Awaited<ReturnType<typeof parseCallsReportRequest>>,
  c: { json: (body: unknown, status?: number) => Response },
): Response | undefined {
  if (result.ok) return undefined;

  if ("forbidden" in result) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: result.forbidden } }, 403);
  }

  return c.json(
    {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid query",
        details: result.error,
      },
    },
    400,
  );
}

/**
 * GET /api/reports/calls
 *
 * Default (no `group_by`): time-series analytics — calls over time, disposition/direction
 * breakdowns, and activity on leads.
 *
 * Per-user tabular report (`group_by=user`): paginated rows of call metrics per agent.
 * Response: `{ items, total, page, pageSize, totals }` where `totals` is the footer
 * aggregate across all matching users.
 *
 * Supported query params (per-user mode):
 * - `date_from`, `date_to` — ISO datetimes (call `started_at` range)
 * - `user_id`, `user_ids` — comma-separated UUIDs
 * - `user_status` — `all` | `active` | `inactive` (filters `users.is_active`)
 * - `user_name` — partial match on `users.name` (ilike)
 * - `source`, `sub_source`, `project_name`, `project_status`, `campaign_name` — lead-linked filters
 * - `with_team=true` — include direct reports of selected user(s) via `users.reporting_to_id`
 * - `page`, `page_size` — pagination (default page 1, size 50)
 *
 * Ordinary managers see their reporting team. Admins (`reports:view_all`) see the
 * organization unless a user filter is applied. A manager cannot pass another
 * employee's id, `with_team`, or an empty filter to widen that team.
 *
 * CSV export: GET /api/reports/calls/export?group_by=user&… (same filters, no pagination).
 */
reportsRoutes.get("/calls/export", async (c) => {
  const denied = requireReportsExportAccess(c);
  if (denied) return denied;
  const authUser = c.get("authUser") as AuthUser;
  const result = await parseCallsReportRequest(authUser, c.req.query());
  const parseError = callsReportParseFailure(result, c);
  if (parseError) return parseError;
  if (!result.ok) {
    return c.json(
      { ok: false, error: { code: "INTERNAL_ERROR", message: "Invalid report request" } },
      500,
    );
  }

  if (result.parsed.groupBy !== "user") {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Export requires group_by=user",
        },
      },
      400,
    );
  }

  const stream = await reportService.exportCallsReportPerUserCsvStream(result.scopedQuery);
  const date = new Date().toISOString().slice(0, 10);

  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="calls-report-${date}.csv"`,
    },
  });
});

reportsRoutes.get("/calls", async (c) => {
  const denied = requireCallsReportAccess(c);
  if (denied) return denied;
  const authUser = c.get("authUser") as AuthUser;
  const result = await parseCallsReportRequest(authUser, c.req.query());
  const parseError = callsReportParseFailure(result, c);
  if (parseError) return parseError;
  if (!result.ok) {
    return c.json(
      { ok: false, error: { code: "INTERNAL_ERROR", message: "Invalid report request" } },
      500,
    );
  }

  if (result.parsed.groupBy === "user") {
    const data = await reportService.getCallsReportPerUser(result.scopedQuery);
    return c.json({ ok: true, data });
  }

  const data = await reportService.getCallsReport(result.scopedQuery);

  return c.json({ ok: true, data });
});

reportsRoutes.get("/sources", async (c) => {
  const denied = requireReportsAccess(c);
  if (denied) return denied;

  const authUser = c.get("authUser") as AuthUser;
  const parsed = sourcesReportQuerySchema.safeParse(c.req.query());

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const scoped = await operationalScope(authUser, {
    ...parsed.data,
    userId: resolveReportUserId(authUser, parsed.data.userId),
  });
  if ("forbidden" in scoped) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: scoped.forbidden } }, 403);
  }
  const data = await reportService.getSourcesReport(scoped.query);

  return c.json({ ok: true, data });
});

reportsRoutes.get("/leads", async (c) => {
  const denied = requireReportsAccess(c);
  if (denied) return denied;
  const authUser = c.get("authUser") as AuthUser;
  const parsed = leadsReportQuerySchema.safeParse(c.req.query());

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const scoped = await operationalScope(authUser, {
    ...parsed.data,
    userId: resolveReportUserId(authUser, parsed.data.userId),
  });
  if ("forbidden" in scoped) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: scoped.forbidden } }, 403);
  }
  const data = await reportService.getLeadsReport(scoped.query);

  return c.json({ ok: true, data });
});

reportsRoutes.get("/team-today", async (c) => {
  const denied = requireReportsAccess(c);
  if (denied) return denied;

  const _authUser = c.get("authUser") as AuthUser;
  const parsed = teamTodayQuerySchema.safeParse(c.req.query());

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const range = defaultTodayRange();
  const dateFrom = parsed.data.date_from ? new Date(parsed.data.date_from) : range.dateFrom;
  const dateTo = parsed.data.date_to ? new Date(parsed.data.date_to) : range.dateTo;

  const data = await reportService.getTeamToday(dateFrom, dateTo, await managerTeamIds(_authUser));

  return c.json({ ok: true, data });
});

reportsRoutes.get("/team-today/export", async (c) => {
  const denied = requireReportsExportAccess(c);
  if (denied) return denied;

  const parsed = teamTodayQuerySchema.safeParse(c.req.query());
  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const range = defaultTodayRange();
  const dateFrom = parsed.data.date_from ? new Date(parsed.data.date_from) : range.dateFrom;
  const dateTo = parsed.data.date_to ? new Date(parsed.data.date_to) : range.dateTo;

  const stream = await reportService.exportTeamTodayCsvStream(
    dateFrom,
    dateTo,
    await managerTeamIds(c.get("authUser") as AuthUser),
  );
  const date = new Date().toISOString().slice(0, 10);

  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="team-performance-${date}.csv"`,
    },
  });
});

reportsRoutes.get("/sources/export", async (c) => {
  const denied = requireReportsExportAccess(c);
  if (denied) return denied;

  const authUser = c.get("authUser") as AuthUser;
  const parsed = sourcesReportQuerySchema.safeParse(c.req.query());
  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const scoped = await operationalScope(authUser, {
    ...parsed.data,
    userId: resolveReportUserId(authUser, parsed.data.userId),
  });
  if ("forbidden" in scoped) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: scoped.forbidden } }, 403);
  }
  const stream = await reportService.exportSourcesReportCsvStream(scoped.query);

  const date = new Date().toISOString().slice(0, 10);
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="lead-sources-${date}.csv"`,
    },
  });
});

reportsRoutes.get("/calls/analytics/export", async (c) => {
  const denied = requireReportsExportAccess(c);
  if (denied) return denied;

  const authUser = c.get("authUser") as AuthUser;
  const result = await parseCallsReportRequest(authUser, c.req.query());
  const parseError = callsReportParseFailure(result, c);
  if (parseError) return parseError;
  if (!result.ok) {
    return c.json(
      { ok: false, error: { code: "INTERNAL_ERROR", message: "Invalid report request" } },
      500,
    );
  }

  if (result.parsed.groupBy === "user") {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Analytics export does not support group_by=user",
        },
      },
      400,
    );
  }

  const stream = await reportService.exportCallsAnalyticsCsvStream(result.scopedQuery);
  const date = new Date().toISOString().slice(0, 10);

  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="calls-analytics-${date}.csv"`,
    },
  });
});

const agentStatsQuerySchema = z.object({
  agentId: z.string().uuid().optional(),
});

reportsRoutes.get("/agent-stats", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const parsed = agentStatsQuerySchema.safeParse(c.req.query());

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const requestedAgentId = parsed.data.agentId;
  if (requestedAgentId && authUser.role === "agent" && requestedAgentId !== authUser.id) {
    return c.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Cannot view another agent's stats" } },
      403,
    );
  }
  if (requestedAgentId && authUser.role === "manager" && !canViewOrgWideReports(authUser)) {
    const visible = await managerTeamIds(authUser);
    if (visible && !visible.includes(requestedAgentId)) {
      return c.json(
        { ok: false, error: { code: "FORBIDDEN", message: "User filter is outside your team" } },
        403,
      );
    }
  }

  const agentId = requestedAgentId ?? authUser.id;
  const data = await reportService.getAgentStats(agentId);
  return c.json({ ok: true, data });
});

reportsRoutes.get("/revenue-pipeline", async (c) => {
  const denied = requireReportsAccess(c);
  if (denied) return denied;

  const parsed = revenuePipelineQuerySchema.safeParse(c.req.query());
  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const data = await revenuePipelineService.getRevenuePipeline(parsed.data);
  return c.json({ ok: true, data });
});

reportsRoutes.get("/revenue-pipeline/export", async (c) => {
  const denied = requireReportsExportAccess(c);
  if (denied) return denied;

  const parsed = revenuePipelineQuerySchema.safeParse(c.req.query());
  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const stream = await revenuePipelineService.exportCsv(parsed.data);
  const date = new Date().toISOString().slice(0, 10);

  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="revenue-pipeline-${date}.csv"`,
    },
  });
});

reportsRoutes.post("/send-test-email", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (authUser.role !== "admin") {
    return c.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Admin access required" } },
      403,
    );
  }

  const result = await sendTestReportEmail({
    id: authUser.id,
    email: authUser.email,
    name: authUser.name,
  });

  if (!result.sent) {
    return c.json(
      {
        ok: false,
        error: {
          code: "EMAIL_NOT_CONFIGURED",
          message: "Email is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL on the API.",
        },
      },
      503,
    );
  }

  return c.json({ ok: true, data: { sent: true } });
});
