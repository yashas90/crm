import { assignmentRuleState, leadAssignmentRules } from "@propninja/db";
import { and, eq, sql } from "drizzle-orm";
import { SINGLE_TENANT_ORG_ID } from "./constants.js";
import type { Database } from "./db.js";

type Queryable = Pick<Database, "select" | "insert" | "execute">;

/**
 * Select the next assignee and advance the durable cursor.
 * Caller must invoke this inside the same transaction as the lead insert.
 * The rule row lock keeps concurrent allocations from losing a cursor update.
 */
export async function allocateAssigneeInTransaction(
  tx: Queryable,
  lead: { leadSource?: string | null; city?: string | null; zone?: string | null },
): Promise<string | null> {
  const rules = await tx
    .select()
    .from(leadAssignmentRules)
    .where(
      and(
        eq(leadAssignmentRules.orgId, SINGLE_TENANT_ORG_ID),
        eq(leadAssignmentRules.isActive, true),
      ),
    )
    .orderBy(leadAssignmentRules.priority);

  for (const rule of rules) {
    const cond = rule.conditions as { sources?: string[]; cities?: string[]; zones?: string[] };
    const sourceMatch =
      !cond.sources?.length || (!!lead.leadSource && cond.sources.includes(lead.leadSource));
    const cityMatch = !cond.cities?.length || (!!lead.city && cond.cities.includes(lead.city));
    const zoneMatch = !cond.zones?.length || (!!lead.zone && cond.zones.includes(lead.zone));
    if (!sourceMatch || !cityMatch || !zoneMatch) continue;

    const assignees = rule.assigneeIds;
    if (!assignees.length) continue;

    if (rule.strategy === "round_robin") {
      await tx.execute(sql`select id from lead_assignment_rules where id = ${rule.id} for update`);
      const [state] = await tx
        .select()
        .from(assignmentRuleState)
        .where(eq(assignmentRuleState.ruleId, rule.id));
      const idx = state ? (state.lastAssignedIndex + 1) % assignees.length : 0;
      await tx
        .insert(assignmentRuleState)
        .values({ ruleId: rule.id, lastAssignedIndex: idx })
        .onConflictDoUpdate({
          target: assignmentRuleState.ruleId,
          set: { lastAssignedIndex: idx, updatedAt: new Date() },
        });
      return assignees[idx] ?? null;
    }

    return assignees[0] ?? null;
  }

  return null;
}
