import { describe, expect, it } from "vitest";
import {
  ATTENTION_REASONS,
  attentionRank,
  dedupeAttentionQueue,
  workspaceScopeAllowed,
} from "./workspaceQueue.js";

describe("sales workspace queue", () => {
  it("orders attention by the approved deadline and status sequence", () => {
    const ranks = ATTENTION_REASONS.map((reason) => attentionRank(reason));
    expect(ranks).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(attentionRank("escalation")).toBeLessThan(attentionRank("overdue_follow_up"));
    expect(attentionRank("overdue_follow_up")).toBeLessThan(attentionRank("due_today"));
    expect(attentionRank("due_today")).toBeLessThan(attentionRank("missing_next_action"));
    expect(attentionRank("unknown")).toBeGreaterThan(attentionRank("new_assigned"));
  });

  it("keeps one row per lead and the more urgent reason", () => {
    const rows = dedupeAttentionQueue([
      { leadId: "b", reason: "due_today" },
      { leadId: "a", reason: "new_assigned" },
      { leadId: "a", reason: "escalation" },
      { leadId: "a", reason: "overdue_follow_up" },
      { leadId: "b", reason: "site_visit_today" },
    ]);
    expect(rows.map((row) => `${row.leadId}:${row.reason}`)).toEqual([
      "a:escalation",
      "b:due_today",
    ]);
  });

  it("does not let an agent open the team scope", () => {
    expect(workspaceScopeAllowed("agent", "team")).toBe(false);
    expect(workspaceScopeAllowed("agent", "personal")).toBe(true);
    expect(workspaceScopeAllowed("manager", "team")).toBe(true);
    expect(workspaceScopeAllowed("admin", "team")).toBe(true);
  });
});
