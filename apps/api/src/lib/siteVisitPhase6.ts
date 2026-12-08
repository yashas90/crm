import type { SiteVisitStatus } from "./siteVisitTime.js";

const OPEN_TO_ANY: SiteVisitStatus[] = [
  "scheduled",
  "reminder_sent",
  "checked_in",
  "in_progress",
  "completed",
  "cancelled",
  "no_show",
  "rescheduled",
];

const ALLOWED: Record<SiteVisitStatus, ReadonlySet<SiteVisitStatus>> = {
  scheduled: new Set(OPEN_TO_ANY),
  reminder_sent: new Set(OPEN_TO_ANY),
  checked_in: new Set(["checked_in", "in_progress", "completed", "no_show", "cancelled"]),
  in_progress: new Set(["in_progress", "completed", "no_show", "cancelled"]),
  completed: new Set(["completed"]),
  cancelled: new Set(["cancelled"]),
  no_show: new Set(["no_show"]),
  rescheduled: new Set(["rescheduled"]),
};

const TERMINAL = new Set<SiteVisitStatus>(["completed", "cancelled", "no_show", "rescheduled"]);

export class VisitChangeError extends Error {
  code: "VISIT_LOCKED" | "VISIT_TRANSITION" | "VISIT_CONFIRM_STATUS";

  constructor(code: VisitChangeError["code"]) {
    super(code);
    this.name = "VisitChangeError";
    this.code = code;
  }
}

export type VisitChangeInput = {
  status?: SiteVisitStatus;
  confirm?: boolean;
  visitDate?: string;
  visitTime?: string;
  duration?: number;
  agentId?: string;
  projectId?: string | null;
  outcome?: string | null;
  outcomeNote?: string | null;
  notes?: string | null;
};

export type VisitChangePlan =
  | { kind: "idempotent" }
  | { kind: "confirm" }
  | { kind: "remarks" }
  | { kind: "apply"; nextStatus: SiteVisitStatus; completing: boolean };

export function planVisitChange(
  existing: { status: SiteVisitStatus; confirmedByClient: boolean },
  input: VisitChangeInput,
): VisitChangePlan {
  const scheduleTouched =
    input.visitDate !== undefined ||
    input.visitTime !== undefined ||
    input.duration !== undefined ||
    input.agentId !== undefined ||
    input.projectId !== undefined;
  const remarksTouched =
    input.outcome !== undefined || input.outcomeNote !== undefined || input.notes !== undefined;

  if (TERMINAL.has(existing.status)) {
    if (input.confirm) throw new VisitChangeError("VISIT_CONFIRM_STATUS");
    if (input.status && input.status !== existing.status)
      throw new VisitChangeError("VISIT_LOCKED");
    if (scheduleTouched) throw new VisitChangeError("VISIT_LOCKED");
    if (remarksTouched) return { kind: "remarks" };
    return { kind: "idempotent" };
  }

  if (input.confirm) {
    if (existing.status !== "scheduled" && existing.status !== "reminder_sent") {
      throw new VisitChangeError("VISIT_CONFIRM_STATUS");
    }
    if (scheduleTouched || (input.status !== undefined && input.status !== existing.status)) {
      throw new VisitChangeError("VISIT_CONFIRM_STATUS");
    }
    if (existing.confirmedByClient) return { kind: "idempotent" };
    return { kind: "confirm" };
  }

  const next = input.status ?? existing.status;
  if (!ALLOWED[existing.status].has(next)) throw new VisitChangeError("VISIT_TRANSITION");
  return {
    kind: "apply",
    nextStatus: next,
    completing: next === "completed" && existing.status !== "completed",
  };
}

export type VisitMetricRow = {
  status: string;
  leadId: string;
  projectId: string | null;
  agentId: string;
};

export function summarizeVisitOperations(rows: VisitMetricRow[]) {
  const total = rows.length;
  const countStatus = (status: string) => rows.filter((row) => row.status === status).length;
  const completed = countStatus("completed");
  const cancelled = countStatus("cancelled");
  const noShow = countStatus("no_show");
  const rescheduled = countStatus("rescheduled");
  const rate = (value: number) => (total === 0 ? null : value / total);
  const grouped = (key: "agentId" | "projectId") => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (row.status !== "completed") continue;
      const id = row[key] ?? "unassigned";
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return [...counts.entries()].map(([id, visits]) => ({ id, visits }));
  };
  const leads = new Map<string, number>();
  for (const row of rows) leads.set(row.leadId, (leads.get(row.leadId) ?? 0) + 1);

  return {
    denominator: "all visits whose visit date is inside the selected period",
    total,
    completed,
    cancelled,
    noShow,
    rescheduled,
    completionRate: rate(completed),
    cancellationRate: rate(cancelled),
    noShowRate: rate(noShow),
    completedByAgent: grouped("agentId"),
    completedByProject: grouped("projectId"),
    repeatCustomerLeads: [...leads.values()].filter((count) => count > 1).length,
    bookingConversion: null,
  };
}

export function visitDayPresentation(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay();
  return {
    weekend: weekday === 0 || weekday === 6,
    weeklyOff: weekday === 1,
    manageable: true,
  };
}

export function istMonthRange(dateKey: string) {
  const [year, month] = dateKey.split("-").map(Number);
  const last = new Date(Date.UTC(year ?? 1970, month ?? 1, 0)).getUTCDate();
  const mm = String(month ?? 1).padStart(2, "0");
  return {
    dateFrom: `${year}-${mm}-01`,
    dateTo: `${year}-${mm}-${String(last).padStart(2, "0")}`,
  };
}

export function resolveVisitAgentScope(input: {
  role: "admin" | "manager" | "agent";
  viewerId: string;
  requestedAgentId?: string;
  teamAgentIds?: string[];
}): { forbidden: true } | { forbidden?: false; agentId?: string; agentIds?: string[] } {
  if (input.role === "agent") return { agentId: input.viewerId };
  if (input.role === "admin") {
    return input.requestedAgentId ? { agentId: input.requestedAgentId } : {};
  }
  const team = input.teamAgentIds ?? [];
  if (input.requestedAgentId) {
    if (!team.includes(input.requestedAgentId)) return { forbidden: true };
    return { agentId: input.requestedAgentId };
  }
  return { agentIds: team };
}
