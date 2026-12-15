import { assignmentRuleState, leadAssignmentRules } from "@propninja/db";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { allocateAssigneeInTransaction } from "../lib/allocateAssignee.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { canChangeAssignmentSettings } from "../lib/leadAssignmentPolicy.js";
import { validate } from "../lib/validate.js";
import type { AuthUser } from "../middleware/auth.js";
import { writeRateLimit } from "../middleware/rateLimit.js";
import {
  assertEligibleEmployees,
  listEmployeeWorkload,
  readStoredAssignmentPolicy,
  writeGlobalAssignmentPolicy,
} from "../services/inboundLeadAssignment.js";

export const assignmentRulesRoutes = new Hono();

const ruleSchema = z.object({
  name: z.string().min(1).max(100),
  strategy: z.enum(["round_robin", "by_source", "by_area"]).default("round_robin"),
  conditions: z
    .object({
      sources: z.array(z.string()).optional(),
      cities: z.array(z.string()).optional(),
      zones: z.array(z.string()).optional(),
    })
    .default({}),
  assigneeIds: z.array(z.string().uuid()).min(1, "At least one assignee required"),
  priority: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

assignmentRulesRoutes.get("/", async (c) => {
  const db = c.get("db");
  const rules = await db
    .select()
    .from(leadAssignmentRules)
    .where(eq(leadAssignmentRules.orgId, SINGLE_TENANT_ORG_ID));
  return c.json({ ok: true, data: rules });
});

assignmentRulesRoutes.get("/policy", async (c) => {
  const db = c.get("db");
  const policy = await readStoredAssignmentPolicy(db);
  return c.json({ ok: true, data: policy });
});

assignmentRulesRoutes.get("/workload", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (authUser.role === "agent") {
    return c.json({ ok: false, error: { code: "FORBIDDEN", message: "Access denied" } }, 403);
  }
  const db = c.get("db");
  const rows = await listEmployeeWorkload(db);
  return c.json({ ok: true, data: rows });
});

const policySchema = z.object({
  mode: z.enum(["admin", "round_robin", "specific_employee"]),
  employeeId: z.string().uuid().nullable().optional(),
});

assignmentRulesRoutes.put(
  "/policy",
  async (c, next) => {
    const authUser = c.get("authUser") as AuthUser;
    if (!canChangeAssignmentSettings(authUser?.role)) {
      return c.json(
        {
          ok: false,
          error: { code: "FORBIDDEN", message: "Only an admin can change assignment settings" },
        },
        403,
      );
    }
    await next();
  },
  writeRateLimit,
  validate("json", policySchema),
  async (c) => {
    const db = c.get("db");
    const body = c.req.valid("json");
    const employeeId = body.mode === "specific_employee" ? (body.employeeId ?? null) : null;
    if (body.mode === "specific_employee") {
      if (!employeeId) {
        return c.json(
          {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Select one sales executive" },
          },
          400,
        );
      }
      const invalid = await assertEligibleEmployees(db, [employeeId]);
      if (invalid) {
        return c.json({ ok: false, error: { code: "VALIDATION_ERROR", message: invalid } }, 400);
      }
    }
    const policy = await writeGlobalAssignmentPolicy(db, { mode: body.mode, employeeId });
    return c.json({ ok: true, data: policy });
  },
);

assignmentRulesRoutes.post("/", writeRateLimit, validate("json", ruleSchema), async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (authUser.role !== "admin") {
    return c.json(
      {
        ok: false,
        error: { code: "FORBIDDEN", message: "Only an admin can change assignment settings" },
      },
      403,
    );
  }
  const db = c.get("db");
  const body = c.req.valid("json");

  const [rule] = await db
    .insert(leadAssignmentRules)
    .values({
      orgId: SINGLE_TENANT_ORG_ID,
      name: body.name,
      strategy: body.strategy,
      conditions: body.conditions,
      assigneeIds: body.assigneeIds,
      priority: body.priority,
      isActive: body.isActive,
      createdBy: authUser.id,
    })
    .returning();

  await db.insert(assignmentRuleState).values({ ruleId: rule.id }).onConflictDoNothing();

  return c.json({ ok: true, data: rule }, 201);
});

assignmentRulesRoutes.patch("/:id", writeRateLimit, async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (authUser.role !== "admin") {
    return c.json(
      {
        ok: false,
        error: { code: "FORBIDDEN", message: "Only an admin can change assignment settings" },
      },
      403,
    );
  }
  const db = c.get("db");
  const id = c.req.param("id")!;
  const body = await c.req.json();
  const parsed = ruleSchema.partial().safeParse(body);
  if (!parsed.success) {
    return c.json({ ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid body" } }, 400);
  }

  const [rule] = await db
    .update(leadAssignmentRules)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(leadAssignmentRules.id, id), eq(leadAssignmentRules.orgId, SINGLE_TENANT_ORG_ID)))
    .returning();

  if (!rule)
    return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Rule not found" } }, 404);
  return c.json({ ok: true, data: rule });
});

assignmentRulesRoutes.delete("/:id", writeRateLimit, async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (authUser.role !== "admin") {
    return c.json(
      {
        ok: false,
        error: { code: "FORBIDDEN", message: "Only an admin can change assignment settings" },
      },
      403,
    );
  }
  const db = c.get("db");
  const id = c.req.param("id")!;
  await db
    .delete(leadAssignmentRules)
    .where(
      and(eq(leadAssignmentRules.id, id), eq(leadAssignmentRules.orgId, SINGLE_TENANT_ORG_ID)),
    );
  return c.json({ ok: true, data: { id } });
});

/** Preview helper. Lead creation must call `allocateAssigneeInTransaction` inside its own transaction. */
export async function autoAssignLead(
  db: ReturnType<typeof import("../lib/db.js").getDb>,
  lead: { leadSource?: string | null; city?: string | null; zone?: string | null },
): Promise<string | null> {
  return db.transaction((tx) => allocateAssigneeInTransaction(tx, lead));
}
