import { escalationSchedules, leadAssignmentEscalations, leads, users } from "@propninja/db";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { getDb } from "../lib/db.js";
import type { AuthUser } from "../middleware/auth.js";
import { saveEscalationSchedule } from "../services/personalSimCallingService.js";

export const escalationsRoute = new Hono();

function forbidden(role: string, allowed: string[]) {
  return !allowed.includes(role);
}

escalationsRoute.get("/schedule", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (forbidden(authUser.role, ["admin"])) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: "Admin only" } }, 403);
  }
  const [row] = await getDb()
    .select()
    .from(escalationSchedules)
    .where(eq(escalationSchedules.orgId, SINGLE_TENANT_ORG_ID));
  return c.json({
    ok: true,
    data: row ?? {
      enabled: false,
      timezone: "Asia/Kolkata",
      workingDays: [0, 2, 3, 4, 5, 6],
      opensAt: "10:00",
      closesAt: "19:00",
      deadlineWorkingMinutes: 30,
    },
  });
});

const scheduleSchema = z.object({
  enabled: z.boolean(),
  workingDays: z.array(z.number().int().min(0).max(6)).min(1).optional(),
  opensAt: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  closesAt: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
});

escalationsRoute.put("/schedule", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (forbidden(authUser.role, ["admin"])) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: "Admin only" } }, 403);
  }
  const parsed = scheduleSchema.safeParse(await c.req.json());
  if (!parsed.success) {
    return c.json({ ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid body" } }, 400);
  }
  if (parsed.data.opensAt && parsed.data.closesAt && parsed.data.opensAt >= parsed.data.closesAt) {
    return c.json(
      { ok: false, error: { code: "VALIDATION_ERROR", message: "Opening must be before closing" } },
      400,
    );
  }
  try {
    const row = await saveEscalationSchedule(parsed.data);
    return c.json({ ok: true, data: row });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("escalation_schedules") || message.includes("check")) {
      return c.json(
        { ok: false, error: { code: "VALIDATION_ERROR", message: "Working hours are invalid" } },
        400,
      );
    }
    throw error;
  }
});

escalationsRoute.get("/breaches", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (forbidden(authUser.role, ["admin", "manager"])) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: "Not allowed" } }, 403);
  }
  const rows = await getDb()
    .select({
      episodeId: leadAssignmentEscalations.assignmentEpisodeId,
      leadId: leadAssignmentEscalations.leadId,
      leadCode: leads.leadCode,
      assigneeUserId: leadAssignmentEscalations.assigneeUserId,
      assigneeName: users.name,
      startedAt: leadAssignmentEscalations.startedAt,
      dueAt: leadAssignmentEscalations.dueAt,
      escalatedAt: leadAssignmentEscalations.escalatedAt,
      notificationDeliveredAt: leadAssignmentEscalations.notificationDeliveredAt,
      contactClassification: leadAssignmentEscalations.contactClassification,
      resolvedAt: leadAssignmentEscalations.resolvedAt,
      resolutionReason: leadAssignmentEscalations.resolutionReason,
      missingManagerAt: leadAssignmentEscalations.missingManagerAt,
    })
    .from(leadAssignmentEscalations)
    .innerJoin(leads, eq(leads.id, leadAssignmentEscalations.leadId))
    .innerJoin(users, eq(users.id, leadAssignmentEscalations.assigneeUserId))
    .where(
      and(
        eq(leadAssignmentEscalations.orgId, SINGLE_TENANT_ORG_ID),
        isNotNull(leadAssignmentEscalations.escalatedAt),
        authUser.role === "manager"
          ? eq(leadAssignmentEscalations.escalationManagerId, authUser.id)
          : sql`true`,
      ),
    )
    .orderBy(desc(leadAssignmentEscalations.escalatedAt))
    .limit(100);
  return c.json({ ok: true, data: rows });
});

escalationsRoute.get("/missing-managers", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (forbidden(authUser.role, ["admin"])) {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: "Admin only" } }, 403);
  }
  const rows = await getDb()
    .select({
      episodeId: leadAssignmentEscalations.assignmentEpisodeId,
      leadId: leadAssignmentEscalations.leadId,
      assigneeUserId: leadAssignmentEscalations.assigneeUserId,
      missingManagerAt: leadAssignmentEscalations.missingManagerAt,
      notificationRetryAt: leadAssignmentEscalations.notificationRetryAt,
    })
    .from(leadAssignmentEscalations)
    .where(
      and(
        eq(leadAssignmentEscalations.orgId, SINGLE_TENANT_ORG_ID),
        isNotNull(leadAssignmentEscalations.missingManagerAt),
        isNull(leadAssignmentEscalations.notificationDeliveredAt),
      ),
    )
    .limit(100);
  return c.json({ ok: true, data: rows });
});
