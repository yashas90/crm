import { keepPreviousData } from "@tanstack/react-query";

/** Visible calling reports refresh on this interval and pause while the tab is hidden. */
export const CALLING_REPORT_REFETCH_MS = 30_000;

export function callingReportLiveOptions(visible = true) {
  return {
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    refetchInterval: visible ? CALLING_REPORT_REFETCH_MS : (false as const),
    refetchIntervalInBackground: false as const,
    refetchOnWindowFocus: true as const,
  };
}
