import { facebookForms, leads, organizations, users } from "@propninja/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { allocateAssigneeInTransaction } from "../lib/allocateAssignee.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import type { Database } from "../lib/db.js";
import {
  type AssignmentPolicy,
  type InboundOwnership,
  LEAD_ASSIGNMENT_SETTINGS_KEY,
  effectiveAssignmentPolicy,
  isEligibleSalesExecutive,
  nextRoundRobinIndex,
  parseFormAssignmentConfig,
  parseGlobalAssignmentPolicy,
  planInboundAssignment,
} from "../lib/leadAssignmentPolicy.js";

type AssignDb = Pick<Database, "select" | "insert" | "update" | "execute">;

export type InboundAssigneeResult = {
  assignedTo: string | null;
  keepExisting: boolean;
};

const PROP_NINJA_ADMIN_NAME = "propninja admin";

export async function readStoredAssignmentPolicy(db: AssignDb): Promise<AssignmentPolicy> {
  const [org] = await db
    .select({ settings: organizations.settings })
    .from(organizations)
    .where(eq(organizations.id, SINGLE_TENANT_ORG_ID))
    .limit(1);
  return parseGlobalAssignmentPolicy(org?.settings ?? {});
}

export async function writeGlobalAssignmentPolicy(
  db: AssignDb,
  policy: AssignmentPolicy,
): Promise<AssignmentPolicy> {
  const [org] = await db
    .select({ settings: organizations.settings })
    .from(organizations)
    .where(eq(organizations.id, SINGLE_TENANT_ORG_ID))
    .limit(1);
  const bag = { ...((org?.settings ?? {}) as Record<string, unknown>) };
  const stored: AssignmentPolicy = {
    mode: policy.mode,
    employeeId: policy.mode === "specific_employee" ? policy.employeeId : null,
  };
  bag[LEAD_ASSIGNMENT_SETTINGS_KEY] = stored;
  await db
    .update(organizations)
    .set({ settings: bag })
    .where(eq(organizations.id, SINGLE_TENANT_ORG_ID));
  return stored;
}

export async function assertEligibleEmployees(
  db: AssignDb,
  userIds: string[],
): Promise<string | null> {
  if (userIds.length === 0) return "Select at least one sales executive";
  const rows = await db
    .select({ id: users.id, role: users.role, isActive: users.isActive })
    .from(users)
    .where(and(eq(users.orgId, SINGLE_TENANT_ORG_ID), inArray(users.id, userIds)));
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const userId of userIds) {
    const row = byId.get(userId);
    if (!row || !isEligibleSalesExecutive(row.role, row.isActive)) {
      return "Assignment can only use active sales executives";
    }
  }
  return null;
}

export async function listEmployeeWorkload(db: AssignDb) {
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      role: users.role,
      openLeads: sql<number>`count(${leads.id}) filter (where ${leads.deletedAt} is null)::int`,
    })
    .from(users)
    .leftJoin(leads, eq(leads.assignedTo, users.id))
    .where(
      and(
        eq(users.orgId, SINGLE_TENANT_ORG_ID),
        eq(users.isActive, true),
        inArray(users.role, ["admin", "manager", "agent"]),
      ),
    )
    .groupBy(users.id, users.name, users.role)
    .orderBy(
      sql`count(${leads.id}) filter (where ${leads.deletedAt} is null) desc`,
      asc(users.name),
    );
  return rows.map((row) => ({
    userId: row.userId,
    name: row.name,
    role: row.role,
    openLeads: Number(row.openLeads ?? 0),
  }));
}

/**
 * Resolves who should own a new or matched inbound enquiry.
 * Existing owners are returned unchanged. Round-robin uses the current engine
 * only when the effective mode is round robin.
 */
export async function materializeInboundAssignee(
  tx: AssignDb,
  input: {
    ownership: InboundOwnership;
    formId?: string | null;
    leadSource?: string | null;
    city?: string | null;
    zone?: string | null;
  },
): Promise<InboundAssigneeResult> {
  const globalPolicy = await readStoredAssignmentPolicy(tx);
  const form = await readFormConfig(tx, input.formId);
  const policy = effectiveAssignmentPolicy(globalPolicy, form);
  const plan = planInboundAssignment({ ownership: input.ownership, policy });

  if (plan.action === "keep") {
    return { assignedTo: plan.assignedTo, keepExisting: true };
  }
  if (plan.action === "assign_allocated") {
    return { assignedTo: plan.employeeId, keepExisting: false };
  }
  if (plan.action === "assign_specific") {
    const eligible = await eligibleEmployee(tx, plan.employeeId);
    return {
      assignedTo: eligible ?? (await findPropNinjaAdmin(tx)),
      keepExisting: false,
    };
  }
  if (plan.action === "assign_round_robin") {
    const fromForm =
      form?.configured === true ? await advanceFormRoundRobin(tx, input.formId) : null;
    const picked =
      fromForm ??
      (form?.configured
        ? null
        : await allocateAssigneeInTransaction(tx, {
            leadSource: input.leadSource,
            city: input.city,
            zone: input.zone,
          }));
    return { assignedTo: picked ?? (await findPropNinjaAdmin(tx)), keepExisting: false };
  }
  return { assignedTo: await findPropNinjaAdmin(tx), keepExisting: false };
}

async function readFormConfig(tx: AssignDb, formId: string | null | undefined) {
  const id = formId?.trim();
  if (!id) return null;
  const [form] = await tx
    .select({ metadata: facebookForms.metadata })
    .from(facebookForms)
    .where(and(eq(facebookForms.orgId, SINGLE_TENANT_ORG_ID), eq(facebookForms.formId, id)))
    .limit(1);
  if (!form) return null;
  return parseFormAssignmentConfig(form.metadata);
}

async function advanceFormRoundRobin(
  tx: AssignDb,
  formId: string | null | undefined,
): Promise<string | null> {
  const id = formId?.trim();
  if (!id) return null;
  const [form] = await tx
    .select({
      id: facebookForms.id,
      assigneeIds: facebookForms.assigneeIds,
      lastAssignedIndex: facebookForms.lastAssignedIndex,
    })
    .from(facebookForms)
    .where(and(eq(facebookForms.orgId, SINGLE_TENANT_ORG_ID), eq(facebookForms.formId, id)))
    .limit(1);
  const assignees = (form?.assigneeIds ?? []).filter(Boolean);
  if (!form || assignees.length === 0) return null;
  await tx.execute(sql`select id from facebook_forms where id = ${form.id} for update`);
  const index = nextRoundRobinIndex(form.lastAssignedIndex ?? -1, assignees.length);
  await tx
    .update(facebookForms)
    .set({ lastAssignedIndex: index, updatedAt: new Date() })
    .where(eq(facebookForms.id, form.id));
  return assignees[index] ?? null;
}

async function eligibleEmployee(tx: AssignDb, userId: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: users.id, role: users.role, isActive: users.isActive })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.orgId, SINGLE_TENANT_ORG_ID)))
    .limit(1);
  if (!row || !isEligibleSalesExecutive(row.role, row.isActive)) return null;
  return row.id;
}

export async function findPropNinjaAdmin(tx: AssignDb): Promise<string | null> {
  const rows = await tx
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
      isActive: users.isActive,
    })
    .from(users)
    .where(
      and(eq(users.orgId, SINGLE_TENANT_ORG_ID), eq(users.role, "admin"), eq(users.isActive, true)),
    )
    .orderBy(asc(users.createdAt))
    .limit(25);
  const named = rows.find((row) => row.name.trim().toLowerCase() === PROP_NINJA_ADMIN_NAME);
  return named?.id ?? rows[0]?.id ?? null;
}
