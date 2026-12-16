import type { LeadsScope } from "@/lib/leads-scope";
import type { LeadsUrlFilters } from "@/lib/leads-url-filters";

/** Pipeline stage chips shown below scope tabs on the leads list. */
export type LeadsStage = "all" | "active" | "new" | "pending" | "scheduled" | "overdue" | "eoi";

/** Counted pipeline chips. "all" is the unfiltered stage and has no badge. */
export type LeadStageCounts = Record<Exclude<LeadsStage, "all">, number> & {
  needsFollowUpReview?: number;
};

export const LEAD_STAGES: {
  id: Exclude<LeadsStage, "all">;
  label: string;
  chipClass: string;
}[] = [
  {
    id: "active",
    label: "Active Leads",
    chipClass:
      "border-emerald-300 bg-emerald-100 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100",
  },
  {
    id: "new",
    label: "New",
    chipClass:
      "border-sky-300 bg-sky-100 text-sky-950 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-100",
  },
  {
    id: "pending",
    label: "Pending",
    chipClass:
      "border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100",
  },
  {
    id: "scheduled",
    label: "Callback",
    chipClass:
      "border-violet-300 bg-violet-100 text-violet-950 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-100",
  },
  {
    id: "overdue",
    label: "Overdue",
    chipClass:
      "border-rose-300 bg-rose-100 text-rose-950 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-100",
  },
  {
    id: "eoi",
    label: "Expression of Interest",
    chipClass:
      "border-teal-300 bg-teal-100 text-teal-950 dark:border-teal-700 dark:bg-teal-950/50 dark:text-teal-100",
  },
];

export function defaultLeadsStage(): LeadsStage {
  return "all";
}

/** Inverse of stageFromUrlFilters — writes bookmarkable query params. */
export function stageToUrlParams(stage: LeadsStage): {
  status?: string;
  active?: string;
  followUp?: string;
} {
  switch (stage) {
    case "all":
      return {};
    case "active":
      return { active: "true" };
    case "new":
      return { status: "new" };
    case "pending":
      return { status: "contacted" };
    case "scheduled":
      return { followUp: "upcoming" };
    case "overdue":
      return { followUp: "overdue" };
    case "eoi":
      return { status: "qualified" };
    default:
      return {};
  }
}

export function stageFromUrlFilters(filters: LeadsUrlFilters): LeadsStage {
  if (filters.activeOnly) return "active";
  if (filters.status === "new") return "new";
  if (filters.status === "contacted") return "pending";
  if (filters.status === "qualified") return "eoi";
  if (filters.followUpFilter === "overdue") return "overdue";
  if (filters.followUpFilter === "upcoming" || filters.followUpFilter === "due_today") {
    return "scheduled";
  }
  return "all";
}

type StageQuerySlice = {
  status?: string;
  activeOnly?: string;
  excludeNew?: string;
  /** Web New/Pending use the stored lead status. Mobile omits this and keeps the 24h window. */
  exactStatus?: string;
  followUpDueBefore?: string;
  followUpDueAfter?: string;
  orderByFollowUp?: string;
};

/**
 * Map a stage chip to list API filters.
 * - Active = open pipeline excluding untouched `new` (worked / updated leads).
 * - Unassigned + Active = all open unassigned including `new` (pool is mostly untouched).
 * - All = no status filter. Ownership tabs use this so every assigned lead stays visible.
 * - New = stored `lead_status=new`, including leads older than 24 hours.
 * - Pending = stored `lead_status=contacted` with no follow-up.
 * - EOI uses lead_status=qualified (pipeline stage before negotiation).
 */
export function stageToQueryParams(stage: LeadsStage, scope?: LeadsScope): StageQuerySlice {
  const now = new Date().toISOString();

  switch (stage) {
    case "all":
      return {};
    case "active":
      // Unassigned leads are usually still `new`; excluding them emptied the list
      // while the Unassigned badge still showed a count.
      if (scope === "unassigned") {
        return { activeOnly: "true" };
      }
      return { activeOnly: "true", excludeNew: "true" };
    case "new":
      return { status: "new", exactStatus: "true" };
    case "pending":
      return { status: "contacted", exactStatus: "true" };
    case "scheduled":
      return {
        followUpDueAfter: now,
        activeOnly: "true",
        orderByFollowUp: "true",
      };
    case "overdue":
      return {
        followUpDueBefore: now,
        activeOnly: "true",
        orderByFollowUp: "true",
      };
    case "eoi":
      return { status: "qualified" };
    default:
      return {};
  }
}
