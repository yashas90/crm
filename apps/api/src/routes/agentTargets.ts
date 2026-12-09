import { agentTargetVersions } from "@propninja/db";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { badRequest, forbidden } from "../lib/errors.js";
import {
  DAILY_PRESETS,
  MONTHLY_PRESETS,
  istToday,
  parseTargetMoney,
} from "../lib/targetCalendar.js";
import { validate } from "../lib/validate.js";
import type { AuthUser } from "../middleware/auth.js";
import { writeRateLimit } from "../middleware/rateLimit.js";
import {
  assertTargetActor,
  listTargetEmployees,
  presentMetric,
  resolveEmployeeTargets,
  saveTargetRevision,
} from "../services/individualTargetService.js";
import { confirmedBookingCount } from "../services/salesBookingService.js";

export const agentTargetsRoutes = new Hono();

const nullableInt = z.number().int().min(0).max(1_000_000).nullable();
const saveSchema = z.object({
  userId: z.string().uuid(),
  scope: z.enum(["daily", "monthly"]),
  baseRevisionId: z.string().uuid().nullable(),
  targetCalls: nullableInt.optional(),
  targetSiteVisits: nullableInt.optional(),
  targetBookings: nullableInt.optional(),
  targetRevenue: z.union([z.number(), z.string(), z.null()]).optional(),
  dailyCallTarget: nullableInt.optional(),
  dailyTalkMinutes: nullableInt.optional(),
  dailyFollowUpTarget: nullableInt.optional(),
  dailySiteVisitTarget: nullableInt.optional(),
});

const userQuery = z.object({
  userId: z.string().uuid(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

function actor(c: { get: (key: "authUser") => AuthUser }) {
  return c.get("authUser");
}

agentTargetsRoutes.get("/employees", async (c) => {
  const data = await listTargetEmployees(c.get("db"), actor(c));
  return c.json({ ok: true, data });
});

agentTargetsRoutes.get("/presets", (c) => {
  return c.json({ ok: true, data: { daily: DAILY_PRESETS, monthly: MONTHLY_PRESETS } });
});

agentTargetsRoutes.get("/current", validate("query", userQuery), async (c) => {
  const authUser = actor(c);
  const query = c.req.valid("query");
  await assertTargetActor(c.get("db"), authUser, query.userId, "read");
  const date = query.date ?? istToday();
  const resolved = await resolveEmployeeTargets(c.get("db"), query.userId, date);
  const month = date.slice(0, 7);
  const [year, monthNumber] = date.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(year ?? 1970, monthNumber ?? 1, 1)).toISOString().slice(0, 10);
  const bookingCounts = await confirmedBookingCount(
    c.get("db"),
    [query.userId],
    `${month}-01`,
    monthEnd,
  );
  const bookingActual = bookingCounts?.get(query.userId) ?? null;
  return c.json({
    ok: true,
    data: {
      ...resolved,
      metrics: {
        dailyCalls: presentMetric(resolved.dailyCalls, null),
        dailyTalkMinutes: presentMetric(resolved.dailyTalk, null),
        dailyFollowUps: presentMetric(resolved.dailyFollowUps, null),
        dailyVisits: presentMetric(resolved.dailyVisits, null),
        monthlyCalls: presentMetric(resolved.calls, null),
        monthlyVisits: presentMetric(resolved.siteVisits, null),
        monthlyBookings: presentMetric(resolved.bookings, bookingActual, bookingActual == null),
        monthlyRevenue: presentMetric(resolved.revenue, null),
      },
    },
  });
});

agentTargetsRoutes.get("/revisions", validate("query", userQuery), async (c) => {
  const authUser = actor(c);
  const query = c.req.valid("query");
  await assertTargetActor(c.get("db"), authUser, query.userId, "read");
  const rows = await c
    .get("db")
    .select()
    .from(agentTargetVersions)
    .where(
      and(
        eq(agentTargetVersions.orgId, SINGLE_TENANT_ORG_ID),
        eq(agentTargetVersions.userId, query.userId),
      ),
    )
    .orderBy(asc(agentTargetVersions.scope), asc(agentTargetVersions.effectiveOn));
  return c.json({ ok: true, data: rows });
});

agentTargetsRoutes.put("/", writeRateLimit, validate("json", saveSchema), async (c) => {
  const authUser = actor(c);
  if (authUser.role === "agent") throw forbidden("Agents cannot edit targets");
  const body = c.req.valid("json");
  if (body.scope === "monthly") {
    try {
      parseTargetMoney(body.targetRevenue);
    } catch (error) {
      throw badRequest(error instanceof Error ? error.message : "target amount is invalid");
    }
  }
  const row = await saveTargetRevision(c.get("db"), authUser, body);
  return c.json({ ok: true, data: row });
});
