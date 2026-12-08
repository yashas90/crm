export const ATTENTION_REASONS = [
  "escalation",
  "overdue_follow_up",
  "unattended",
  "due_today",
  "missing_next_action",
  "site_visit_today",
  "new_assigned",
] as const;

export type AttentionReason = (typeof ATTENTION_REASONS)[number];

export const ATTENTION_REASON_LABELS: Record<AttentionReason, string> = {
  escalation: "Escalation alert",
  overdue_follow_up: "Overdue follow-up",
  unattended: "Unattended new lead",
  due_today: "Follow-up due today",
  missing_next_action: "Qualified or negotiation lead needs a next action",
  site_visit_today: "Site visit scheduled today",
  new_assigned: "New assigned lead",
};

/** Lower rank is more urgent. Unknown reasons sort last. */
export function attentionRank(reason: string): number {
  const index = ATTENTION_REASONS.indexOf(reason as AttentionReason);
  return index === -1 ? ATTENTION_REASONS.length + 1 : index + 1;
}

export function dedupeAttentionQueue<T extends { leadId: string; reason: string }>(rows: T[]): T[] {
  const best = new Map<string, T>();
  for (const row of rows) {
    const current = best.get(row.leadId);
    if (!current || attentionRank(row.reason) < attentionRank(current.reason)) {
      best.set(row.leadId, row);
    }
  }
  return [...best.values()].sort((left, right) => {
    const byRank = attentionRank(left.reason) - attentionRank(right.reason);
    if (byRank !== 0) return byRank;
    return left.leadId.localeCompare(right.leadId);
  });
}

/** Agents never receive another employee's book through the team scope. */
export function workspaceScopeAllowed(role: string, scope: "personal" | "team"): boolean {
  return !(scope === "team" && role === "agent");
}
