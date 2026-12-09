"use client";

import { apiGet, apiPatch, apiPost } from "@/lib/apiClient";
import type { BookingListItem } from "@propninja/types";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type BookingsListData = {
  items: BookingListItem[];
  page: number;
  pageSize: number;
  total: number;
};

export type BookingsFilters = {
  page?: number;
  pageSize?: number;
  dateFrom?: string;
  dateTo?: string;
  projectId?: string;
  agentId?: string;
  search?: string;
};

function buildQuery(filters: BookingsFilters) {
  const params = new URLSearchParams();
  if (filters.page) params.set("page", String(filters.page));
  if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  if (filters.projectId) params.set("projectId", filters.projectId);
  if (filters.agentId) params.set("agentId", filters.agentId);
  if (filters.search) params.set("search", filters.search);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function useBookings(filters: BookingsFilters = {}) {
  const query = buildQuery(filters);
  return useQuery({
    queryKey: ["bookings", filters],
    queryFn: () => apiGet<BookingsListData>(`/api/bookings${query}`),
    placeholderData: keepPreviousData,
  });
}

export function currentMonthIsoRange(now = new Date()) {
  const dateFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const dateTo = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999).toISOString();
  return { dateFrom, dateTo };
}

export type SalesBookingRow = {
  id: string;
  leadId: string;
  projectId: string;
  unitReference: string | null;
  configuration: string | null;
  bookingDate: string;
  saleValueRs: number;
  bookingAmountRs: number | null;
  status: "booked" | "sold" | "cancelled";
  salesOwnerName: string;
  remarks: string | null;
  cancellationReason: string | null;
  customerName: string | null;
  projectName: string | null;
  developerName: string | null;
  recognizedRevenueRs: null;
};

export type SalesBookingReport = {
  month: string;
  attribution: "tracked" | "unavailable";
  confirmed: number | null;
  cancelled: number | null;
  propertySaleValueRs: string | null;
  recognizedRevenueRs: null;
  owners: Array<{
    ownerId: string;
    ownerName: string;
    confirmed: number;
    cancelled: number;
    propertySaleValueRs: string;
  }>;
};

export function useSalesBookings(filters: {
  page?: number;
  pageSize?: number;
  scope?: "mine" | "team" | "all";
  search?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}) {
  const params = new URLSearchParams();
  if (filters.page) params.set("page", String(filters.page));
  if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
  if (filters.scope) params.set("scope", filters.scope);
  if (filters.search) params.set("search", filters.search);
  if (filters.status) params.set("status", filters.status);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  const qs = params.toString();
  return useQuery({
    queryKey: ["sales-bookings", filters],
    queryFn: () =>
      apiGet<{ items: SalesBookingRow[]; page: number; pageSize: number; total: number }>(
        `/api/sales-bookings${qs ? `?${qs}` : ""}`,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useSalesBookingReport(month: string, scope: "mine" | "team" | "all") {
  return useQuery({
    queryKey: ["sales-bookings", "report", month, scope],
    queryFn: () =>
      apiGet<SalesBookingReport>(`/api/sales-bookings/report?month=${month}&scope=${scope}`),
  });
}

export function useSalesBookingActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["sales-bookings"] });
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiPost<SalesBookingRow>("/api/sales-bookings", body),
    onSuccess: refresh,
  });
  const progress = useMutation({
    mutationFn: (input: { id: string; status: "sold" | "cancelled"; reason?: string }) =>
      apiPatch<SalesBookingRow>(`/api/sales-bookings/${input.id}`, {
        status: input.status,
        reason: input.reason,
      }),
    onSuccess: refresh,
  });
  return { create, progress };
}

export async function openBookingPdf(projectId: string, unitId: string) {
  const result = await apiGet<{ signedUrl: string }>(
    `/api/projects/${projectId}/units/${unitId}/booking-pdf`,
  );
  if (result?.signedUrl) {
    window.open(result.signedUrl, "_blank", "noopener,noreferrer");
  }
}
