"use client";

import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/apiClient";
import { toast } from "@/lib/toast";
import { formatVisitTimeIst } from "@propninja/types/ist";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type SiteVisitStatus =
  | "scheduled"
  | "reminder_sent"
  | "checked_in"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show"
  | "rescheduled";

export type SiteVisit = {
  id: string;
  leadId: string;
  projectId: string | null;
  unitId: string | null;
  tower: string | null;
  agentId: string;
  visitDate: string;
  visitTime: string;
  duration: number;
  status: SiteVisitStatus;
  notes: string | null;
  propertyAddress: string | null;
  meetingLocation: string | null;
  mapsLink: string | null;
  customerEmail: string | null;
  publicToken: string;
  propertyName?: string | null;
  propertyLat?: string | null;
  propertyLng?: string | null;
  companions?: string | null;
  checkinAt?: string | null;
  checkinVerified?: boolean;
  checkoutAt?: string | null;
  durationMinutes?: number | null;
  outcome?: string | null;
  nextAction?: string | null;
  agentNotes?: string | null;
  googleCalendarEventId: string | null;
  propertyLabel: string | null;
  confirmedByClient?: boolean;
  reminderSent: boolean;
  remindersSent: Array<{ tierMinutes: number; sentAt: string }>;
  createdAt: string;
  updatedAt: string;
  lead: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    email?: string | null;
    leadCode?: string | null;
  } | null;
  project: { id: string; name: string } | null;
  unit: { id: string; unitNumber: string } | null;
  agent: { id: string; name: string; phone?: string | null } | null;
};

export type SiteVisitDashboardSummary = {
  today: number;
  upcoming: number;
  completed: number;
  cancelled: number;
  missed: number;
  pendingConfirmation?: number;
  confirmed?: number;
  rescheduled?: number;
  upcomingWeekend?: number;
};

export type VisitOperations = {
  denominator: string;
  total: number;
  completed: number;
  cancelled: number;
  noShow: number;
  rescheduled: number;
  completionRate: number | null;
  cancellationRate: number | null;
  noShowRate: number | null;
  completedByAgent: Array<{ id: string; visits: number }>;
  completedByProject: Array<{ id: string; visits: number }>;
  repeatCustomerLeads: number;
  bookingConversion: null;
};

export type SiteVisitsListParams = {
  agentId?: string;
  leadId?: string;
  projectId?: string;
  status?: SiteVisitStatus;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
};

function buildQuery(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

/** Shared by the lead header and the Site Visits tab so both read one authorized list. */
export const LEAD_SITE_VISITS_PAGE_SIZE = 50;

export function leadSiteVisitsParams(leadId: string): SiteVisitsListParams {
  return { leadId, pageSize: LEAD_SITE_VISITS_PAGE_SIZE };
}

export function siteVisitsQueryKey(params?: SiteVisitsListParams) {
  return ["site-visits", params ?? {}] as const;
}

export function useSiteVisits(params: SiteVisitsListParams = {}, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: siteVisitsQueryKey(params),
    queryFn: () =>
      apiGet<{ items: SiteVisit[]; total: number; page: number; pageSize: number }>(
        `/api/site-visits${buildQuery(params)}`,
      ),
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
    meta: { errorContext: "site visits", suppressErrorToast: true },
  });
}

export function useTodaySiteVisits(agentId?: string) {
  const qs = agentId ? `?agentId=${agentId}` : "";
  return useQuery({
    queryKey: ["site-visits", "today", agentId ?? "all"],
    queryFn: () => apiGet<{ items: SiteVisit[]; total: number }>(`/api/site-visits/today${qs}`),
    staleTime: 30_000,
  });
}

export function useSiteVisitsCalendar(
  dateFrom: string,
  dateTo: string,
  agentId?: string,
  filters?: { projectId?: string; status?: string },
) {
  return useQuery({
    queryKey: [
      "site-visits",
      "calendar",
      dateFrom,
      dateTo,
      agentId ?? "all",
      filters?.projectId ?? null,
      filters?.status ?? null,
    ],
    queryFn: () =>
      apiGet<{ dates: Record<string, SiteVisit[]>; total: number }>(
        `/api/site-visits/calendar${buildQuery({ dateFrom, dateTo, agentId, ...filters })}`,
      ),
    enabled: Boolean(dateFrom && dateTo),
    staleTime: 30_000,
    meta: { errorContext: "site visits", suppressErrorToast: true },
  });
}

export function useSiteVisit(id: string) {
  return useQuery({
    queryKey: ["site-visit", id],
    queryFn: () => apiGet<SiteVisit>(`/api/site-visits/${id}`),
    enabled: Boolean(id),
  });
}

export type CreateSiteVisitInput = {
  leadId: string;
  projectId?: string | null;
  unitId?: string | null;
  tower?: string | null;
  agentId?: string;
  visitDate: string;
  visitTime: string;
  duration?: number;
  notes?: string | null;
  propertyAddress?: string | null;
  meetingLocation?: string | null;
  mapsLink?: string | null;
  customerEmail?: string | null;
  propertyName?: string | null;
  propertyLat?: number | null;
  propertyLng?: number | null;
  companions?: "just_customer" | "plus_1" | "plus_2" | "family";
};

export function useSiteVisitSummary(agentId?: string) {
  const qs = agentId ? `?agentId=${agentId}` : "";
  return useQuery({
    queryKey: ["site-visits", "summary", agentId ?? "all"],
    queryFn: () => apiGet<SiteVisitDashboardSummary>(`/api/site-visits/summary${qs}`),
    staleTime: 30_000,
    meta: { errorContext: "site visit summary", suppressErrorToast: true },
  });
}

export function useVisitOperations(params: {
  dateFrom: string;
  dateTo: string;
  agentId?: string;
  projectId?: string;
}) {
  const search = new URLSearchParams({ dateFrom: params.dateFrom, dateTo: params.dateTo });
  if (params.agentId) search.set("agentId", params.agentId);
  if (params.projectId) search.set("projectId", params.projectId);
  const query = search.toString();
  return useQuery({
    queryKey: ["site-visits", "analytics", query],
    queryFn: () => apiGet<VisitOperations>(`/api/site-visits/analytics?${query}`),
    staleTime: 30_000,
    meta: { errorContext: "visit analytics", suppressErrorToast: true },
  });
}

export function useCreateSiteVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSiteVisitInput) => apiPost<SiteVisit>("/api/site-visits", input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["site-visits"] });
      toast.success("Site visit scheduled");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to schedule visit"),
  });
}

export function useUpdateSiteVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiPatch<SiteVisit>(`/api/site-visits/${id}`, payload),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["site-visits"] });
      void queryClient.invalidateQueries({ queryKey: ["site-visit", variables.id] });
      toast.success("Visit updated");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to update visit"),
  });
}

export function useCancelSiteVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiDelete<SiteVisit>(`/api/site-visits/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["site-visits"] });
      toast.success("Visit cancelled");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to cancel visit"),
  });
}

export function visitStatusColor(status: SiteVisitStatus) {
  switch (status) {
    case "scheduled":
      return "#16a34a";
    case "completed":
      return "#204060";
    case "cancelled":
      return "#dc2626";
    case "no_show":
      return "#ea580c";
    default:
      return "#64748b";
  }
}

export function visitLeadName(visit: SiteVisit) {
  if (visit.lead) {
    return `${visit.lead.firstName} ${visit.lead.lastName}`.trim() || "Lead";
  }
  return "Lead";
}

export function formatVisitTime(visitTime: string) {
  return formatVisitTimeIst(visitTime);
}

export type ManagerVisitBoard = {
  mapSdk: false;
  counts: {
    scheduled: number;
    checkedIn: number;
    completed: number;
    upcoming: number;
    noShow: number;
  };
  items: Array<{
    id: string;
    agentName: string;
    time: string;
    property: string;
    leadName: string;
    leadCode: string | null;
    status: string;
    checkinAt: string | null;
    outcome: string | null;
    gpsVerified: boolean;
    color: "green" | "blue" | "yellow" | "red" | "slate";
    mapsUrl: string | null;
    agentMapsUrl: string | null;
  }>;
};

export function useManagerVisitBoard(enabled: boolean) {
  return useQuery({
    queryKey: ["site-visits", "manager-board"],
    queryFn: () => apiGet<ManagerVisitBoard>("/api/site-visits/manager-board"),
    enabled,
    staleTime: 30_000,
  });
}

export type SiteVisitReport = {
  total: number;
  completed: number;
  noShow: number;
  noShowRate: string;
  avgDurationMinutes: string;
  avgStars: string;
  conversionPercent: string;
  outcomes: Record<string, number>;
  concerns: Array<[string, number]>;
  peakHours: Array<{ hour: string; count: number }>;
  propertyReactions: Array<{ property: string; avgStars: string; visits: number }>;
  agents?: Array<{ agentName: string } & Omit<SiteVisitReport, "agents">>;
};

export function useOrgVisitReport(enabled: boolean) {
  return useQuery({
    queryKey: ["site-visits", "org-report"],
    queryFn: () => apiGet<SiteVisitReport>("/api/site-visits/reports/org"),
    enabled,
  });
}

export function useMyVisitReport(enabled = true) {
  return useQuery({
    queryKey: ["site-visits", "my-report"],
    queryFn: () => apiGet<SiteVisitReport>("/api/site-visits/reports/me"),
    enabled,
  });
}
