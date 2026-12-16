/** Segment chips on the mobile Leads list (aligned with the deployed web stages). */
export type MobileLeadsStage =
  | "all"
  | "active"
  | "overdue"
  | "pending"
  | "new"
  | "follow_up"
  | "hot";

export const MOBILE_LEAD_STAGES: { id: MobileLeadsStage; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "new", label: "New" },
  { id: "pending", label: "Pending" },
  { id: "overdue", label: "Overdue" },
  { id: "follow_up", label: "Follow up" },
  { id: "hot", label: "Hot" },
];

/** Unfiltered book. My Leads then includes every assigned status. */
export function defaultMobileLeadsStage(): MobileLeadsStage {
  return "all";
}

/**
 * Map a segment chip to GET /api/leads query params.
 * New and Pending send exactStatus so the server uses the stored lead_status.
 * Clients that omit exactStatus keep the previous 24-hour New window.
 * Last 24 Hours is a date filter, not a stage.
 */
export function stageToLeadQuery(stage: MobileLeadsStage): Record<string, string> {
  const now = new Date().toISOString();

  switch (stage) {
    case "all":
      return {};
    case "active":
      return { activeOnly: "true", excludeNew: "true" };
    case "overdue":
      return {
        followUpDueBefore: now,
        activeOnly: "true",
        orderByFollowUp: "true",
      };
    case "pending":
      return { status: "contacted", exactStatus: "true" };
    case "new":
      return { status: "new", exactStatus: "true" };
    case "follow_up":
      return {
        followUpDueAfter: now,
        activeOnly: "true",
        orderByFollowUp: "true",
      };
    case "hot":
      return { temperature: "hot" };
    default:
      return {};
  }
}

/** Skip pipeline stage chips while searching — same as web phone lookup. */
export function stageQueryForLeadSearch(
  stage: MobileLeadsStage,
  search: string,
): Record<string, string> {
  if (search.trim()) return {};
  return stageToLeadQuery(stage);
}

/** Status chosen in the filter sheet after an ownership change. */
export function stageForFilterStatus(status: string): MobileLeadsStage {
  if (status === "new") return "new";
  if (status === "contacted") return "pending";
  if (!status) return "all";
  return "active";
}
