export const CALLING_REPORT_REFETCH_MS = 60_000;

export function callingReportRefetchInterval(visible: boolean): number | false {
  return visible ? CALLING_REPORT_REFETCH_MS : false;
}

/** Report queries that should refresh after a confirmed handset upload. */
export function isCallingReportQuery(queryKey: readonly unknown[]): boolean {
  const [head, second] = queryKey;
  if (
    head === "calling-report-workspace" ||
    head === "calling-stats" ||
    head === "morning-brief" ||
    head === "sales-workspace" ||
    head === "dashboard"
  ) {
    return true;
  }
  if (head === "reports") return true;
  if (head === "calls" && second === "summary") return true;
  return false;
}
