"use client";

import { apiDelete, apiDownload, apiGet, apiPatch, apiPost } from "@/lib/apiClient";
import type { LeadScopeCounts } from "@/lib/leads-scope";
import { toast } from "@/lib/toast";
import { getIstDayBounds } from "@propninja/types/ist";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

export type LeadsListData = {
  items: LeadRow[];
  page: number;
  pageSize: number;
  total: number;
};

export type LeadRow = {
  id: string;
  leadCode: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  secondaryPhone?: string | null;
  city: string | null;
  leadStatus: string;
  subStatus?: string | null;
  temperature: string | null;
  leadSource: string | null;
  projectName?: string | null;
  projectId?: string | null;
  estimatedValue?: string | null;
  lastContactedAt: string | null;
  lastActivityAt?: string | null;
  slaBreachedAt?: string | null;
  nextFollowupAt?: string | null;
  assignedUser?: { id: string; name: string; email: string } | null;
  tags?: string[] | null;
  score?: number | null;
  customFields?: Record<string, unknown> | null;
  createdAt: string;
  /** Customer submission time. Meta uses the original Graph time; manual leads use creation. */
  enquiryAt?: string | null;
  /** When this enquiry was ingested. Differs from enquiryAt when Meta sync is delayed. */
  crmReceivedAt?: string | null;
  campaignName?: string | null;
};

export type LeadDetail = LeadRow & {
  notes: string | null;
  state: string | null;
  tags?: string[] | null;
  score?: number;
  followUpCount?: number;
  activities: LeadActivity[];
  leadSummary?: {
    firstSeenAt: string;
    firstCallAt: string | null;
    totalCalls: number;
    completedCalls: number;
    missedCalls: number;
    daysToFirstCall?: number;
    currentStage: string;
  };
};

export type LeadActivity = {
  id: string;
  type: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  userName?: string | null;
};

export type LeadAssignment = {
  id: string;
  leadId: string;
  fromAgentId: string | null;
  fromAgentName: string | null;
  toAgentId: string;
  toAgentName: string | null;
  assignedBy: string;
  assignedByName: string | null;
  reason: string | null;
  assignedAt: string;
};

export type CallRecord = {
  id: string;
  phoneNumber: string;
  direction: string;
  status: string;
  /** Shared report classification: answered, missed, or not_connected. */
  metricStatus?: "answered" | "missed" | "not_connected";
  talkSeconds?: number;
  durationSeconds: number;
  startedAt: string;
  disposition: string | null;
  outcome: string | null;
  notes: string | null;
  userName?: string | null;
  lead?: {
    id: string;
    leadCode: string;
    firstName: string;
    lastName: string;
    phone: string | null;
  } | null;
  source?: string | null;
};

export type LeadsQueryParams = {
  search?: string;
  status?: string;
  temperature?: string;
  assignedTo?: string;
  source?: string;
  adLeads?: string;
  tags?: string;
  importBatchId?: string;
  dateFrom?: string;
  dateTo?: string;
  unassigned?: string;
  teamLeads?: string;
  duplicatesOnly?: string;
  excludeDuplicates?: string;
  reEnquiredOnly?: string;
  activeOnly?: string;
  deletedOnly?: string;
  naLeadsOnly?: string;
  slaOnly?: string;
  slaInactiveDays?: string;
  followUpDueBefore?: string;
  followUpDueAfter?: string;
  orderByFollowUp?: string;
  missingNextAction?: string;
  page?: string;
  pageSize?: string;
};

export type CallsQueryParams = {
  lead_id?: string;
  user_id?: string;
  date_from?: string;
  date_to?: string;
  page?: string;
  pageSize?: string;
};

function buildQuery(params: Record<string, string | undefined>) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) searchParams.set(key, value);
  }
  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

/** Stable key covering every API param (including advanced filters). */
function stableLeadsParamsKey(params: Record<string, string | undefined>) {
  return Object.keys(params)
    .sort()
    .filter((key) => Boolean(params[key]))
    .map((key) => `${key}=${params[key]}`)
    .join("&");
}

/** Stable query key — only changes when filter values change. */
export function leadsListQueryKey(params: Record<string, string | undefined>) {
  return ["leads", "list", stableLeadsParamsKey(params)] as const;
}

function sharedCountsQueryKey(
  prefix: "scope-counts" | "stage-counts" | "tab-counts",
  params: Record<string, string | undefined>,
) {
  return ["leads", prefix, stableLeadsParamsKey(params)] as const;
}

export function leadTabCountsQueryKey(params: Record<string, string | undefined>) {
  return sharedCountsQueryKey("tab-counts", params);
}

/** Invalidate and refetch active lead list + tab count queries once. */
export async function refetchAllLeadQueries(queryClient: QueryClient) {
  await queryClient.invalidateQueries({ queryKey: ["leads"], refetchType: "active" });
}

export type LeadStageCounts = {
  active: number;
  new: number;
  pending: number;
  scheduled: number;
  overdue: number;
  eoi: number;
  needsFollowUpReview?: number;
};

export type { LeadScopeCounts } from "@/lib/leads-scope";

function leadsQueryMeta(options?: { suppressErrorToast?: boolean; errorContext?: string }) {
  if (!options?.suppressErrorToast && !options?.errorContext) return undefined;
  return {
    ...(options.suppressErrorToast ? { suppressErrorToast: true } : {}),
    ...(options.errorContext ? { errorContext: options.errorContext } : {}),
  };
}

export function useLeadScopeCounts(
  params: Omit<
    LeadsQueryParams,
    | "status"
    | "activeOnly"
    | "followUpDueBefore"
    | "followUpDueAfter"
    | "orderByFollowUp"
    | "assignedTo"
    | "unassigned"
    | "deletedOnly"
    | "page"
    | "pageSize"
  >,
  options?: { enabled?: boolean; suppressErrorToast?: boolean; errorContext?: string },
) {
  const query = buildQuery(params);

  return useQuery({
    queryKey: sharedCountsQueryKey("scope-counts", params),
    queryFn: () => apiGet<LeadScopeCounts>(`/api/leads/scope-counts${query}`),
    enabled: options?.enabled !== false,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    meta: leadsQueryMeta(options),
  });
}

export function useLeadStageCounts(
  params: Omit<
    LeadsQueryParams,
    | "status"
    | "activeOnly"
    | "followUpDueBefore"
    | "followUpDueAfter"
    | "orderByFollowUp"
    | "page"
    | "pageSize"
  >,
  options?: { enabled?: boolean; suppressErrorToast?: boolean; errorContext?: string },
) {
  const query = buildQuery(params);

  return useQuery({
    queryKey: sharedCountsQueryKey("stage-counts", params),
    queryFn: () => apiGet<LeadStageCounts>(`/api/leads/stage-counts${query}`),
    enabled: options?.enabled !== false,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    meta: leadsQueryMeta(options),
  });
}

export type LeadTabCounts = {
  scope: LeadScopeCounts;
  stage: LeadStageCounts;
};

/** Single round-trip for scope + stage tab badges (replaces parallel scope/stage count queries). */
export function useLeadTabCounts(
  params: Omit<
    LeadsQueryParams,
    | "status"
    | "activeOnly"
    | "followUpDueBefore"
    | "followUpDueAfter"
    | "orderByFollowUp"
    | "page"
    | "pageSize"
  >,
  options?: { enabled?: boolean; suppressErrorToast?: boolean; errorContext?: string },
) {
  const query = buildQuery(params);

  return useQuery({
    queryKey: sharedCountsQueryKey("tab-counts", params),
    queryFn: () => apiGet<LeadTabCounts>(`/api/leads/tab-counts${query}`),
    enabled: options?.enabled !== false,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    retry: 1,
    meta: leadsQueryMeta(options),
  });
}

export function useLeads(
  params: LeadsQueryParams & Record<string, string | undefined>,
  options?: {
    enabled?: boolean;
    suppressErrorToast?: boolean;
    errorContext?: string;
    refetchInterval?: number | false;
  },
) {
  const query = buildQuery(params);

  return useQuery({
    queryKey: leadsListQueryKey(params),
    queryFn: ({ signal }) => apiGet<LeadsListData>(`/api/leads${query}`, { signal }),
    enabled: options?.enabled !== false,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    refetchInterval: options?.refetchInterval,
    meta: leadsQueryMeta(options),
  });
}

export function useLead(id: string) {
  return useQuery({
    queryKey: ["leads", id],
    queryFn: () => apiGet<LeadDetail>(`/api/leads/${id}`),
    enabled: Boolean(id),
  });
}

// Call records for lead detail and reports. Web can log via POST /api/calls/log.
export function useCalls(params: CallsQueryParams) {
  const query = buildQuery(params);
  const hasFilter = Boolean(params.lead_id || params.user_id || params.date_from || params.date_to);

  return useQuery({
    queryKey: ["calls", query],
    queryFn: () =>
      apiGet<{ items: CallRecord[]; page: number; pageSize: number; total: number }>(
        `/api/calls${query}`,
      ),
    enabled: hasFilter,
  });
}

export type CallSummary = {
  total_calls: number;
  completed_calls: number;
  answered_calls?: number;
  missed_calls: number;
  average_duration: number;
  total_talk_time_seconds?: number;
};

export function useCallSummary(params: CallsQueryParams) {
  const query = buildQuery(params);
  const hasRange = Boolean(params.date_from && params.date_to);

  return useQuery({
    queryKey: ["calls", "summary", query],
    queryFn: () => apiGet<CallSummary>(`/api/calls/summary${query}`),
    enabled: hasRange,
    staleTime: 30_000,
  });
}

export function useUpdateLead(leadId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: Record<string, unknown>) => apiPatch(`/api/leads/${leadId}`, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["leads", leadId] });
      await queryClient.invalidateQueries({ queryKey: ["leads"] });
      toast.success("Lead updated");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to update lead"),
  });
}

export type LogCallInput = {
  lead_id: string;
  phone_number: string;
  duration: number;
  outcome: "answered" | "no_answer" | "busy" | "left_voicemail";
  notes?: string;
  source: "web-manual";
};

export function useLogCall() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: LogCallInput) => apiPost("/api/calls/log", payload),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["calls"] }),
        queryClient.invalidateQueries({ queryKey: ["reports"] }),
        queryClient.invalidateQueries({ queryKey: ["leads"] }),
        queryClient.invalidateQueries({ queryKey: ["leads", variables.lead_id] }),
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
      ]);
      toast.success("Call logged");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to log call"),
  });
}

export function useDeleteLead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (leadId: string) => apiDelete(`/api/leads/${leadId}`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["leads"] });
      toast.success("Lead archived");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to archive lead"),
  });
}

export function useAddLeadNote(leadId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (text: string) => apiPost(`/api/leads/${leadId}/notes`, { text }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["leads", leadId] });
      toast.success("Note saved");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save note"),
  });
}

export function useLeadAssignments(leadId: string) {
  return useQuery({
    queryKey: ["leads", leadId, "assignments"],
    queryFn: () => apiGet<{ items: LeadAssignment[] }>(`/api/leads/${leadId}/assignments`),
    enabled: Boolean(leadId),
  });
}

/** Build API query params for follow-up filter chips. */
export function followUpQueryParams(filter: "" | "due_today" | "overdue" | "upcoming") {
  if (!filter) return {};
  const { start, end } = getIstDayBounds(0);

  if (filter === "due_today") {
    return { followUpDueBefore: end.toISOString(), orderByFollowUp: "true" };
  }
  if (filter === "overdue") {
    return {
      followUpDueBefore: new Date(start.getTime() - 1).toISOString(),
      orderByFollowUp: "true",
    };
  }
  // Upcoming: fetch ordered queue for next 30 days; page filters to after today.
  const horizon = new Date(end);
  horizon.setDate(horizon.getDate() + 30);
  return { followUpDueBefore: horizon.toISOString(), orderByFollowUp: "true" };
}

export function filterUpcomingLeads(items: LeadRow[]) {
  const { end } = getIstDayBounds(0);
  return items.filter((lead) => lead.nextFollowupAt && new Date(lead.nextFollowupAt) > end);
}

export async function exportLeadsCsv(query: LeadsQueryParams) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const qs = search.toString();
  const date = new Date().toISOString().slice(0, 10);
  await apiDownload(`/api/leads/export${qs ? `?${qs}` : ""}`, `leads-${date}.csv`);
}
