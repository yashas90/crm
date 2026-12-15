"use client";

import { CallsListTable } from "@/components/calls/calls-list-table";
import { AccessDeniedEmptyState } from "@/components/common/access-denied-empty-state";
import { EmptyState } from "@/components/common/empty-state";
import { QuickFilterTabs } from "@/components/common/quick-filter-tabs";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { BarChart } from "@/components/reports/bar-chart";
import { CallLogsReportPanel } from "@/components/reports/call-logs-report-panel";
import { CallingReportFreshness } from "@/components/reports/calling-report-freshness";
import { CallsFilterDrawer } from "@/components/reports/calls-filter-drawer";
import { CallsUserReportTable } from "@/components/reports/calls-user-report-table";
import { LineAreaChart } from "@/components/reports/line-area-chart";
import { PieChart } from "@/components/reports/pie-chart";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCalls } from "@/hooks/use-leads";
import { usePermissions } from "@/hooks/use-permissions";
import {
  CALLS_REPORT_PAGE_SIZES,
  type CallReportBucket,
  type CallsReportPageSize,
  type CallsUserStatusFilter,
  downloadCallsAnalyticsReport,
  downloadCallsUserReport,
  isForbiddenError,
  useCallsReport,
  useCallsUserReport,
} from "@/hooks/use-reports";
import {
  type CallsReportFilterState,
  callsReportFiltersToApiRange,
  callsReportFiltersToQueryParams,
  countActiveCallsReportFilters,
  defaultCallsReportFilters,
  resolveCallsReportDates,
} from "@/lib/calls-report-filters";
import { toApiRange } from "@/lib/report-filters";
import { callMetricStatusLabel } from "@propninja/types/call-metrics";
import { CALL_OUTCOME_LABELS, type CallOutcome } from "@propninja/types/enums";
import { Button } from "@propninja/ui/button";
import { Input } from "@propninja/ui/input";
import { Label } from "@propninja/ui/label";
import { AlertCircle, Download, Filter, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

const selectClass =
  "h-9 rounded-md border border-input bg-background px-2.5 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const USER_STATUS_TABS: { id: CallsUserStatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "inactive", label: "Inactive" },
];

const USER_NAME_SEARCH_DEBOUNCE_MS = 300;

function outcomeChartLabel(disposition: string): string {
  if (disposition === "answered" || disposition === "missed" || disposition === "not_connected") {
    return callMetricStatusLabel(disposition);
  }
  if (disposition in CALL_OUTCOME_LABELS) {
    return CALL_OUTCOME_LABELS[disposition as CallOutcome];
  }
  return disposition;
}

function directionChartLabel(direction: string): string {
  if (direction === "incoming") return "Incoming";
  if (direction === "outgoing") return "Outgoing";
  return direction;
}

export default function CallsReportPage() {
  const { canViewReports, canExportReports, canViewTeamReport, isAgent, ready } = usePermissions();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [userReportPage, setUserReportPage] = useState(1);
  const [userReportPageSize, setUserReportPageSize] = useState<CallsReportPageSize>(50);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingAnalytics, setIsExportingAnalytics] = useState(false);
  const [userStatus, setUserStatus] = useState<CallsUserStatusFilter>("active");
  const [userNameDraft, setUserNameDraft] = useState("");
  const [userNameSearch, setUserNameSearch] = useState("");
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [appliedFilters, setAppliedFilters] =
    useState<CallsReportFilterState>(defaultCallsReportFilters);
  const [callBucket, setCallBucket] = useState<CallReportBucket>("combined");
  const detailsRef = useRef<HTMLDivElement>(null);

  const apiRange = useMemo(() => callsReportFiltersToApiRange(appliedFilters), [appliedFilters]);
  const labelRange = useMemo(() => resolveCallsReportDates(appliedFilters), [appliedFilters]);
  const activeFilterCount = useMemo(
    () => countActiveCallsReportFilters(appliedFilters),
    [appliedFilters],
  );

  const reportQueryParams = useMemo(
    () => ({
      dateFrom: apiRange.dateFrom,
      dateTo: apiRange.dateTo,
      ...callsReportFiltersToQueryParams(appliedFilters),
      callBucket,
      userStatus,
      userName: userNameSearch,
      page: userReportPage,
      pageSize: userReportPageSize,
    }),
    [
      apiRange.dateFrom,
      apiRange.dateTo,
      appliedFilters,
      callBucket,
      userStatus,
      userNameSearch,
      userReportPage,
      userReportPageSize,
    ],
  );

  const userReport = useCallsUserReport(reportQueryParams, { enabled: ready && canViewReports });
  const analyticsReport = useCallsReport(
    {
      dateFrom: apiRange.dateFrom,
      dateTo: apiRange.dateTo,
      ...callsReportFiltersToQueryParams(appliedFilters),
      callBucket,
    },
    { enabled: ready && canViewReports },
  );

  const detailRange = selectedDate
    ? toApiRange(selectedDate, selectedDate)
    : { dateFrom: apiRange.dateFrom, dateTo: apiRange.dateTo };

  const callsList = useCalls({
    user_id: appliedFilters.userIds.length === 1 ? appliedFilters.userIds[0] : undefined,
    date_from: detailRange.dateFrom,
    date_to: detailRange.dateTo,
    page: "1",
    pageSize: "100",
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setUserNameSearch(userNameDraft.trim());
    }, USER_NAME_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [userNameDraft]);

  useEffect(() => {
    setUserReportPage(1);
  }, [
    apiRange.dateFrom,
    apiRange.dateTo,
    userStatus,
    userNameSearch,
    appliedFilters,
    userReportPageSize,
  ]);

  async function handleExport() {
    setIsExporting(true);
    try {
      await downloadCallsUserReport(reportQueryParams);
    } finally {
      setIsExporting(false);
    }
  }

  async function handleExportAnalytics() {
    setIsExportingAnalytics(true);
    try {
      await downloadCallsAnalyticsReport({
        dateFrom: apiRange.dateFrom,
        dateTo: apiRange.dateTo,
        userIds: appliedFilters.userIds.length > 0 ? appliedFilters.userIds : undefined,
        withTeam: appliedFilters.withTeam,
        callBucket,
      });
    } finally {
      setIsExportingAnalytics(false);
    }
  }

  useEffect(() => {
    if (selectedDate && detailsRef.current) {
      detailsRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [selectedDate]);

  const showTeamReport = ready && canViewReports;
  const showUserReport = showTeamReport && userReport.data;
  const showAnalytics = showTeamReport && analyticsReport.data;
  const reportTitle = !ready
    ? "Call report"
    : showTeamReport
      ? canViewTeamReport
        ? "Team call report"
        : "Calling report"
      : "My calls";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={showTeamReport ? "Reports" : undefined}
        title={reportTitle}
        description={`${labelRange.from} → ${labelRange.to}${
          callBucket === "data"
            ? " · Data calling only. One call is not also counted as a lead call."
            : callBucket === "lead"
              ? " · Lead calling only. Data-centre calls stay on the data report."
              : showTeamReport
                ? " · Combined employee report. A matched lead and data call counts once. Personal dialer calls are excluded."
                : ready
                  ? " · Your combined calls. A matched lead and data call counts once. Personal dialer calls are excluded."
                  : ""
        }`}
        actions={
          showTeamReport && canViewTeamReport ? (
            <Button variant="outline" asChild>
              <Link href="/reports">All reports</Link>
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["combined", "Combined"],
            ["data", "Data calling"],
            ["lead", "Lead calling"],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={callBucket === id ? "default" : "outline"}
            onClick={() => setCallBucket(id)}
          >
            {label}
          </Button>
        ))}
      </div>

      <CallsFilterDrawer
        open={filterDrawerOpen}
        onOpenChange={setFilterDrawerOpen}
        applied={appliedFilters}
        onApply={setAppliedFilters}
        showUserFilter={!isAgent}
      />

      {showTeamReport ? (
        <Tabs defaultValue="report">
          <TabsList>
            <TabsTrigger value="report">Call report</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
            <TabsTrigger value="call-logs">Call Logs</TabsTrigger>
          </TabsList>

          <TabsContent value="report" className="mt-4 space-y-4">
            <CallingReportFreshness
              updatedAt={userReport.dataUpdatedAt}
              fetching={userReport.isFetching}
              onRefresh={() => void userReport.refetch()}
            />
            <PagePanel
              title="Filters"
              description={
                isAgent
                  ? "Date, source, and project for your calling report."
                  : "Who is included in the call report."
              }
            >
              {isAgent ? null : (
                <QuickFilterTabs
                  tabs={USER_STATUS_TABS}
                  value={userStatus}
                  onChange={setUserStatus}
                  variant="pill"
                  ariaLabel="User status"
                />
              )}

              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                {isAgent ? null : (
                  <div className="relative w-full sm:max-w-xs">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <Input
                      type="search"
                      value={userNameDraft}
                      onChange={(event) => setUserNameDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          setUserNameSearch(userNameDraft.trim());
                        }
                      }}
                      placeholder="Search by User"
                      className="h-9 pl-9"
                      aria-label="Search by user name"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                  <Button variant="outline" onClick={() => setFilterDrawerOpen(true)}>
                    <Filter className="mr-2 h-4 w-4" />
                    Filter
                    {activeFilterCount > 0 ? (
                      <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                        {activeFilterCount}
                      </span>
                    ) : null}
                  </Button>
                  {canExportReports ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isExporting}
                      onClick={() => void handleExport()}
                    >
                      <Download className="mr-2 h-4 w-4" />
                      {isExporting ? "Exporting..." : "Export (tabular)"}
                    </Button>
                  ) : null}
                  <div className="flex items-center gap-2">
                    <Label htmlFor="calls-page-size" className="text-sm text-muted-foreground">
                      Show Entries
                    </Label>
                    <select
                      id="calls-page-size"
                      className={selectClass}
                      value={userReportPageSize}
                      onChange={(event) =>
                        setUserReportPageSize(Number(event.target.value) as CallsReportPageSize)
                      }
                    >
                      {CALLS_REPORT_PAGE_SIZES.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </PagePanel>

            {userReport.isError && showTeamReport ? (
              <EmptyState
                title="Unable to load call report"
                description="The report could not be loaded. Check your connection and try again."
                actionLabel="Retry"
                onActionClick={() => void userReport.refetch()}
                icon={<AlertCircle className="h-7 w-7" />}
              />
            ) : (
              <PagePanel
                title="Call report"
                description="One row per person in the selected range."
              >
                <CallsUserReportTable
                  showDataCentre={callBucket === "data"}
                  rows={showUserReport ? userReport.data.items : []}
                  totals={
                    showUserReport
                      ? userReport.data.totals
                      : {
                          incomingAnswered: 0,
                          incomingMissed: 0,
                          incomingTotal: 0,
                          outgoingAnswered: 0,
                          outgoingNotConnected: 0,
                          outgoingTotal: 0,
                          totalTalkTimeSeconds: 0,
                          avgTalkTimeSeconds: 0,
                          minTalkTimeSeconds: 0,
                          maxTalkTimeSeconds: 0,
                          totalCalls: 0,
                          siteVisitsBooked: 0,
                          siteVisitsConducted: 0,
                        }
                  }
                  total={showUserReport ? userReport.data.total : 0}
                  page={showUserReport ? userReport.data.page : userReportPage}
                  pageSize={userReportPageSize}
                  onPageChange={setUserReportPage}
                  isLoading={userReport.isLoading}
                />
              </PagePanel>
            )}
          </TabsContent>

          <TabsContent value="analytics" className="mt-4 space-y-6">
            <CallingReportFreshness
              updatedAt={analyticsReport.dataUpdatedAt}
              fetching={analyticsReport.isFetching}
              onRefresh={() => void analyticsReport.refetch()}
            />
            {analyticsReport.isLoading ? (
              <p className="text-muted-foreground">Loading call analytics...</p>
            ) : analyticsReport.isError ? (
              <EmptyState
                title="Unable to load call analytics"
                description="Charts could not be loaded for the selected date range."
                actionLabel="Retry"
                onActionClick={() => void analyticsReport.refetch()}
                icon={<AlertCircle className="h-7 w-7" />}
              />
            ) : showAnalytics ? (
              <>
                {canExportReports ? (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleExportAnalytics()}
                      disabled={isExportingAnalytics}
                    >
                      <Download className="mr-2 h-4 w-4" />
                      {isExportingAnalytics ? "Exporting..." : "Export (analytics)"}
                    </Button>
                  </div>
                ) : null}

                <LineAreaChart
                  title="Calls over time (click a point to drill down)"
                  points={analyticsReport.data.calls_over_time.map((row) => ({
                    label: row.date,
                    value: row.total_calls,
                  }))}
                  selectedLabel={selectedDate ?? undefined}
                  onPointClick={(label) => setSelectedDate(label)}
                />

                <div className="grid gap-6 lg:grid-cols-2">
                  <PieChart
                    title="Outcome breakdown"
                    items={analyticsReport.data.disposition_breakdown.map((row) => ({
                      label: outcomeChartLabel(row.disposition),
                      value: row.count,
                    }))}
                  />
                  <PieChart
                    title="Direction breakdown"
                    items={analyticsReport.data.direction_breakdown.map((row) => ({
                      label: directionChartLabel(row.direction),
                      value: row.count,
                    }))}
                  />
                </div>

                <BarChart
                  title="Direction breakdown (bar)"
                  items={analyticsReport.data.direction_breakdown.map((row) => ({
                    label: directionChartLabel(row.direction),
                    value: row.count,
                  }))}
                />
              </>
            ) : null}
          </TabsContent>

          <TabsContent value="call-logs" className="mt-4 space-y-4">
            <PagePanel title="Call logs" description="Individual call rows for the selected dates.">
              <CallLogsReportPanel dateFrom={apiRange.dateFrom} dateTo={apiRange.dateTo} />
            </PagePanel>
          </TabsContent>
        </Tabs>
      ) : null}

      <div ref={detailsRef}>
        <PagePanel
          title="Call details"
          description={
            selectedDate
              ? `Showing calls on ${selectedDate}`
              : `All calls in ${labelRange.from} → ${labelRange.to}`
          }
          actions={
            selectedDate ? (
              <Button variant="outline" size="sm" onClick={() => setSelectedDate(null)}>
                Clear selection
              </Button>
            ) : null
          }
          className={selectedDate ? "ring-2 ring-primary" : undefined}
        >
          {callsList.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading calls...</p>
          ) : callsList.isError ? (
            isForbiddenError(callsList.error) ? (
              <AccessDeniedEmptyState />
            ) : (
              <p className="text-sm text-muted-foreground">Unable to load call list.</p>
            )
          ) : callsList.data ? (
            <CallsListTable calls={callsList.data.items} showLead showLeadId showPhone />
          ) : (
            <p className="text-sm text-muted-foreground">Unable to load call list.</p>
          )}
        </PagePanel>
      </div>
    </div>
  );
}
