import { users } from "@propninja/db";
import { eq } from "drizzle-orm";
import {
  openAssignmentEscalation,
  resolveAssignmentEpisode,
} from "../services/personalSimCallingService.js";
import type { Database } from "./db.js";
import { shouldStartEmployeeEscalation } from "./leadAssignmentPolicy.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

type EscalationLead = {
  id: string;
  orgId: string;
  assignedTo: string | null;
  assignmentEpisodeId: string | null;
};

/**
 * Starts the existing employee escalation timer only when the assignee is an
 * active sales executive. An Admin-held lead resolves a previous episode and
 * does not open a new employee timer.
 */
export async function openEmployeeEscalationIfEligible(
  tx: Tx,
  lead: EscalationLead,
  previousEpisodeId: string | null,
  resolutionReason: "reassigned" | "unassigned" | "archived" = "reassigned",
): Promise<"started" | "skipped"> {
  const role = lead.assignedTo ? await readAssigneeRole(tx, lead.assignedTo) : null;
  if (shouldStartEmployeeEscalation(role)) {
    await openAssignmentEscalation(tx, lead, previousEpisodeId, resolutionReason);
    return "started";
  }
  if (previousEpisodeId && previousEpisodeId !== lead.assignmentEpisodeId) {
    await resolveAssignmentEpisode(tx, lead.id, previousEpisodeId, resolutionReason);
  }
  return "skipped";
}

async function readAssigneeRole(tx: Tx, userId: string): Promise<string | null> {
  const [row] = await tx
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.role ?? null;
}
