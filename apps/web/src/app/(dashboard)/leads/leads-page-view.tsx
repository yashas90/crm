"use client";

import { EmptyState } from "@/components/common/empty-state";
import { PagePanel } from "@/components/layout/page-header";
import { LeadDetailDrawer } from "@/components/leads/lead-detail-drawer";
import { LeadEditModal } from "@/components/leads/lead-edit-modal";
import { LeadFilterDialog } from "@/components/leads/lead-filter-dialog";
import { LeadForm } from "@/components/leads/lead-form";
import { LeadWorkspaceMetrics } from "@/components/leads/lead-workspace-metrics";
import {
  type BulkActionIntent,
  LeadsBulkActionsBar,
} from "@/components/leads/leads-bulk-actions-bar";
import { LeadsBulkImportDialog } from "@/components/leads/leads-bulk-import-dialog";
import { LeadsImportTrackerDialog } from "@/components/leads/leads-import-tracker-dialog";
import { LeadsPageHeaderActions } from "@/components/leads/leads-page-header-actions";
import { LeadsTable } from "@/components/leads/leads-table";
import { LeadsWorkspaceToolbar } from "@/components/leads/leads-workspace-toolbar";
import { SlaFlaggedBanner, SlaSummaryCards } from "@/components/sla/sla-summary-cards";
import {
  type LeadRow,
  exportLeadsCsv,
  leadsListQueryKey,
  refetchAllLeadQueries,
  useLeadTabCounts,
  useLeads,
} from "@/hooks/use-leads";
import { usePermissions } from "@/hooks/use-permissions";
import { useSession } from "@/hooks/use-session";
import { useSlaSummary } from "@/hooks/use-sla";
import { apiPost, buildApiRequestUrl } from "@/lib/apiClient";
import { getErrorMessage } from "@/lib/errors";
import { advancedFiltersToFlatApiParams } from "@/lib/leads-advanced-filters";
import { type LeadsDatePreset, resolveLeadsDatePreset } from "@/lib/leads-date-filters";
import type { LeadsScope } from "@/lib/leads-scope";
import type { LeadsStage } from "@/lib/leads-stage";
import {
  type LeadsColumnVisibility,
  defaultLeadsColumnVisibility,
} from "@/lib/leads-table-columns";
import {
  DEFAULT_LEADS_PAGE_SIZE,
  LEADS_PAGE_SIZES,
  type LeadsPageSize,
  type LeadsUrlFilters,
  buildLeadsSearchParams,
  countAdvancedLeadsFilters,
  defaultLeadsUrlFilters,
  filtersForOwnershipScope,
  leadsBaseFiltersToQuery,
  leadsFiltersToQuery,
  leadsSharedFiltersToQuery,
  parseLeadsPageUrl,
  postImportLeadsFilters,
} from "@/lib/leads-url-filters";
import { getQueryClient } from "@/lib/queryClient";
import { toast } from "@/lib/toast";
import { Button } from "@propninja/ui/button";
import { AlertCircle, Download, History, Upload } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export function LeadsPageView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const skipUrlWriteRef = useRef(false);

  const [filters, setFilters] = useState<LeadsUrlFilters>(
    () => parseLeadsPageUrl(searchParams).filters,
  );
  const [searchDraft, setSearchDraft] = useState(
    () => parseLeadsPageUrl(searchParams).filters.search,
  );
  const [scope, setScope] = useState<LeadsScope>(() => parseLeadsPageUrl(searchParams).scope);
  const [stage, setStage] = useState<LeadsStage>(() => parseLeadsPageUrl(searchParams).stage);
  const [columns, setColumns] = useState<LeadsColumnVisibility>(defaultLeadsColumnVisibility);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<LeadsPageSize>(DEFAULT_LEADS_PAGE_SIZE);
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showImportTracker, setShowImportTracker] = useState(false);
  const { canBulkUploadLeads, canExportLeads } = usePermissions();
  const [editingLead, setEditingLead] = useState<LeadRow | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [bulkHint, setBulkHint] = useState(false);
  const [pendingBulkAction, setPendingBulkAction] = useState<BulkActionIntent | null>(null);
  const bulkBarRef = useRef<HTMLDivElement>(null);

  const { session, ready, isAdmin } = useSession();

  useEffect(() => {
    if (ready && !isAdmin && scope === "naleads") {
      setScope("all");
    }
  }, [ready, isAdmin, scope]);

  useEffect(() => {
    skipUrlWriteRef.current = true;
    const parsed = parseLeadsPageUrl(searchParams);
    setFilters(parsed.filters);
    setSearchDraft(parsed.filters.search);
    setScope(parsed.scope);
    setStage(parsed.stage);
  }, [searchParams]);

  useEffect(() => {
    if (skipUrlWriteRef.current) {
      skipUrlWriteRef.current = false;
      return;
    }

    const nextQuery = buildLeadsSearchParams(filters, { scope, stage });
    const currentQuery = searchParams.toString();
    if (nextQuery === currentQuery) return;

    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
  }, [filters, scope, stage, pathname, router, searchParams]);

  const listEnabled = ready && (scope !== "my" || Boolean(session?.id));

  const sharedFiltersQuery = useMemo(() => leadsSharedFiltersToQuery(filters), [filters]);

  const baseQuery = useMemo(
    () =>
      leadsBaseFiltersToQuery(filters, {
        scope,
        userId: ready && session ? session.id : undefined,
      }),
    [filters, scope, ready, session],
  );

  const leadsQuery = useMemo(
    () =>
      leadsFiltersToQuery(filters, {
        scope,
        stage,
        page,
        pageSize,
        userId: ready && session ? session.id : undefined,
      }),
    [filters, scope, stage, page, pageSize, ready, session],
  );

  useEffect(() => {
    setPage(1);
    setSelectedLeadIds([]);
    setBulkHint(false);
  }, [filters, scope, stage, pageSize]);

  useEffect(() => {
    if (selectedLeadIds.length > 0) {
      setBulkHint(false);
    }
  }, [selectedLeadIds.length]);

  function handlePageUpdateClick() {
    bulkBarRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    if (selectedLeadIds.length > 0) {
      setPendingBulkAction("status");
    } else {
      setBulkHint(true);
    }
  }

  const tabCountsParams = useMemo(
    () => ({
      ...sharedFiltersQuery,
      assignedTo: baseQuery.assignedTo,
      unassigned: baseQuery.unassigned,
      deletedOnly: baseQuery.deletedOnly,
      teamLeads: baseQuery.teamLeads,
      duplicatesOnly: baseQuery.duplicatesOnly,
      reEnquiredOnly: baseQuery.reEnquiredOnly,
      naLeadsOnly: baseQuery.naLeadsOnly,
      slaOnly: baseQuery.slaOnly,
      // Advanced filters last so filterAssignTo / team flags match the list query.
      ...advancedFiltersToFlatApiParams(filters),
      excludeDuplicates: baseQuery.excludeDuplicates ?? "true",
    }),
    [sharedFiltersQuery, baseQuery, filters],
  );

  const { data, isLoading, isError, isFetching, error } = useLeads(leadsQuery, {
    enabled: listEnabled,
    suppressErrorToast: true,
    errorContext: "leads",
  });

  const atTopRef = useRef(true);
  const seenHeadRef = useRef<string | null>(null);
  const headKeyRef = useRef("");
  const [newLeadsAvailable, setNewLeadsAvailable] = useState(false);
  const [scrollToTopSignal, setScrollToTopSignal] = useState(0);
  const headQuery = useMemo(() => ({ ...leadsQuery, page: "1", pageSize: "1" }), [leadsQuery]);
  const head = useLeads(headQuery, {
    enabled: listEnabled,
    suppressErrorToast: true,
    refetchInterval: listEnabled ? 60_000 : false,
  });
  const headKey = leadsListQueryKey(headQuery).join("|");

  const revealIncoming = useCallback(() => {
    if (page === 1 && atTopRef.current) {
      setNewLeadsAvailable(false);
      void getQueryClient().invalidateQueries({ queryKey: leadsListQueryKey(leadsQuery) });
      return;
    }
    setNewLeadsAvailable(true);
  }, [leadsQuery, page]);

  useEffect(() => {
    if (headKeyRef.current !== headKey) {
      headKeyRef.current = headKey;
      seenHeadRef.current = null;
      setNewLeadsAvailable(false);
    }
    const top = head.data?.items[0];
    const signature = top ? `${top.id}:${top.enquiryAt ?? top.createdAt ?? ""}` : "";
    if (!signature) return;
    if (seenHeadRef.current === null) {
      seenHeadRef.current = signature;
      return;
    }
    if (seenHeadRef.current === signature) return;
    seenHeadRef.current = signature;
    revealIncoming();
  }, [head.data, headKey, revealIncoming]);

  useEffect(() => {
    if (!listEnabled || typeof EventSource === "undefined") return;
    let source: EventSource;
    try {
      source = new EventSource(buildApiRequestUrl("/api/meta/live-leads/stream"), {
        withCredentials: true,
      });
    } catch {
      return;
    }
    let timer: number | undefined;
    source.onmessage = (event) => {
      let payload: { type?: string };
      try {
        payload = JSON.parse(String(event.data)) as { type?: string };
      } catch {
        return;
      }
      if (payload.type !== "meta_lead_ingested") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void getQueryClient().invalidateQueries({ queryKey: leadsListQueryKey(headQuery) });
      }, 1000);
    };
    source.onerror = () => {
      source.close();
    };
    return () => {
      window.clearTimeout(timer);
      source.close();
    };
  }, [headQuery, listEnabled]);

  const tabCounts = useLeadTabCounts(tabCountsParams, {
    enabled: listEnabled,
    suppressErrorToast: true,
    errorContext: "lead counts",
  });

  const slaSummary = useSlaSummary({ enabled: listEnabled && scope === "sla" });

  const scopeCountsLoading = tabCounts.isLoading && !tabCounts.data;
  const tableLoading = !data && (isLoading || isFetching);

  const handleRetryLeads = useCallback(() => {
    void getQueryClient().invalidateQueries({ queryKey: leadsListQueryKey(leadsQuery) });
  }, [leadsQuery]);

  const handleRetryCounts = useCallback(async () => {
    if (isAdmin) {
      try {
        await apiPost("/api/admin/ip-block/clear", {});
      } catch {
        // Best-effort — still refetch below.
      }
    }
    await refetchAllLeadQueries(getQueryClient());
    await getQueryClient().invalidateQueries({ queryKey: ["users"] });
  }, [isAdmin]);

  const applyPostImportView = useCallback(
    (info: { batchId: string; fileName?: string | null }) => {
      const nextFilters = postImportLeadsFilters(info);
      const nextScope: LeadsScope = isAdmin ? "all" : "my";
      const nextStage: LeadsStage = "active";

      skipUrlWriteRef.current = true;
      setFilters(nextFilters);
      setSearchDraft("");
      setScope(nextScope);
      setStage(nextStage);
      setPage(1);
      setSelectedLeadIds([]);
      setBulkHint(false);

      const query = buildLeadsSearchParams(nextFilters, { scope: nextScope, stage: nextStage });
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });

      void refetchAllLeadQueries(getQueryClient());
    },
    [isAdmin, pathname, router],
  );

  const handleClearSourceFilter = useCallback(() => {
    setFilters((current) => ({
      ...current,
      source: "",
      adLeadsOnly: false,
    }));
    setPage(1);
  }, []);

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      await exportLeadsCsv(leadsQuery);
      toast.success("Leads exported");
    } catch {
      toast.error("Export failed");
    } finally {
      setIsExporting(false);
    }
  };

  const displayLeads = data?.items ?? [];
  const [openLeadId, setOpenLeadId] = useState<string | null>(null);
  const advancedFilterCount = countAdvancedLeadsFilters(filters);

  const handleScopeChange = (nextScope: LeadsScope) => {
    setScope(nextScope);
    if (nextScope === "all" || nextScope === "my" || nextScope === "teams") {
      setStage("all");
      setFilters((current) => filtersForOwnershipScope(current));
    }
  };

  const handleStageChange = (nextStage: LeadsStage) => {
    setStage(nextStage);
    setFilters((current) => ({
      ...current,
      status: "",
      activeOnly: nextStage === "active",
      followUpFilter: "",
      missingNextAction: false,
    }));
  };

  const handleStatusChange = (status: string) => {
    setFilters((current) => ({
      ...current,
      status,
      activeOnly: false,
      followUpFilter: "",
      missingNextAction: false,
    }));
    if (status === "new") setStage("new");
    else if (status === "contacted") setStage("pending");
    else if (status === "qualified") setStage("eoi");
    else if (status) setStage("active");
    else setStage("all");
  };

  const handleClearFilters = () => {
    setFilters(defaultLeadsUrlFilters());
    setSearchDraft("");
    if (scope !== "all" && scope !== "my" && scope !== "teams") setScope("all");
    setStage("all");
    setPage(1);
    setOpenLeadId(null);
  };

  const handleSearchSubmit = () => {
    setFilters((current) => ({ ...current, search: searchDraft.trim() }));
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) => {
        const next = searchDraft.trim();
        if (current.search === next) return current;
        return { ...current, search: next };
      });
    }, 350);

    return () => clearTimeout(timer);
  }, [searchDraft]);

  const handleDatePresetChange = (
    preset: LeadsDatePreset,
    range?: { from?: string; to?: string },
  ) => {
    const resolved = resolveLeadsDatePreset(
      preset,
      range?.from ?? filters.dateFrom,
      range?.to ?? filters.dateTo,
    );

    setFilters((current) => ({
      ...current,
      datePreset: preset,
      dateFrom: resolved.dateFrom,
      dateTo: resolved.dateTo,
    }));
  };

  useEffect(() => {
    function openNewLead() {
      setShowForm(true);
    }
    window.addEventListener("propninja:open-new-lead", openNewLead);
    return () => window.removeEventListener("propninja:open-new-lead", openNewLead);
  }, []);

  return (
    <div
      id="leads-workspace"
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">Leads</h1>
        <div className="flex flex-wrap items-center gap-2">
          <LeadsPageHeaderActions onUpdateClick={handlePageUpdateClick} />
          <Button id="open-create-lead" size="sm" className="h-8" onClick={() => setShowForm(true)}>
            Add Lead
          </Button>
          {canExportLeads ? (
            <Button variant="outline" disabled={isExporting} onClick={() => void handleExportCsv()}>
              <Download className="mr-2 h-4 w-4" />
              {isExporting ? "Exporting…" : "Export CSV"}
            </Button>
          ) : null}
          {canBulkUploadLeads ? (
            <>
              <Button variant="outline" onClick={() => setShowImportTracker(true)}>
                <History className="mr-2 h-4 w-4" />
                Upload tracker
              </Button>
              <Button variant="outline" onClick={() => setShowImportModal(true)}>
                <Upload className="mr-2 h-4 w-4" />
                Import leads
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {showForm ? (
        <div id="create-lead-form" className="max-h-[40%] shrink-0 overflow-auto">
          <PagePanel title="Create lead" description="Add a customer the desk can work.">
            <LeadForm
              onSuccess={() => {
                setShowForm(false);
              }}
            />
          </PagePanel>
        </div>
      ) : null}

      {tabCounts.isError && !tabCounts.data ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              {getErrorMessage(
                tabCounts.error,
                "Could not load lead tab counts. The table below still works.",
              )}
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => void handleRetryCounts()}>
            Retry counts
          </Button>
        </div>
      ) : null}

      <div className="shrink-0">
        <LeadWorkspaceMetrics
          scope={scope}
          stage={stage}
          scopeCounts={tabCounts.data?.scope}
          stageCounts={tabCounts.data?.stage}
          isLoading={scopeCountsLoading}
          onScopeChange={handleScopeChange}
          onStageChange={handleStageChange}
          reviewSelected={filters.missingNextAction}
          reviewCount={tabCounts.data?.stage.needsFollowUpReview}
          onReviewChange={(selected) =>
            setFilters((current) => ({ ...current, missingNextAction: selected }))
          }
        />
      </div>

      <LeadsWorkspaceToolbar
        scope={scope}
        onScopeChange={handleScopeChange}
        scopeCounts={tabCounts.data?.scope}
        stage={stage}
        onStageChange={handleStageChange}
        stageCounts={tabCounts.data?.stage}
        searchDraft={searchDraft}
        onSearchDraftChange={setSearchDraft}
        onSearchSubmit={handleSearchSubmit}
        filters={filters}
        onFiltersChange={setFilters}
        onStatusChange={handleStatusChange}
        onDatePresetChange={handleDatePresetChange}
        columns={columns}
        onColumnsChange={setColumns}
        onOpenAdvancedFilters={() => setAdvancedOpen(true)}
        advancedFilterCount={advancedFilterCount}
        onClearFilters={handleClearFilters}
        isAdmin={isAdmin}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden">
        {scope === "naleads" ? (
          <p className="shrink-0 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
            Not interested and dropped leads stay here for 45 days, then are permanently deleted
            from the database. Anything already older than 45 days is removed when the API deploys
            or runs the daily purge job.
          </p>
        ) : null}

        {scope === "sla" ? (
          <div className="shrink-0 space-y-2">
            <p className="rounded-lg border border-orange-500/30 bg-orange-500/10 px-4 py-3 text-sm text-orange-950 dark:text-orange-100">
              Active pipeline leads with no recent calls, notes, or updates. Select rows and use{" "}
              <span className="font-semibold">Assign</span> to reassign them to another agent.
            </p>
            <SlaFlaggedBanner flagged={slaSummary.data?.flagged} isLoading={slaSummary.isLoading} />
            <SlaSummaryCards
              summary={slaSummary.data}
              isLoading={slaSummary.isLoading}
              selectedDays={filters.slaInactiveDays}
              onSelectDays={(days) =>
                setFilters((current) => ({ ...current, slaInactiveDays: days }))
              }
            />
          </div>
        ) : null}

        {filters.importBatchId ? (
          <button
            type="button"
            className="w-fit shrink-0 rounded-full bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-800 dark:text-indigo-300"
            onClick={() =>
              setFilters((current) => ({
                ...current,
                importBatchId: "",
                importBatchLabel: "",
              }))
            }
            title="Clear upload batch filter"
          >
            CSV upload: {filters.importBatchLabel || "selected batch"} ×
          </button>
        ) : null}

        <LeadsBulkActionsBar
          ref={bulkBarRef}
          selectedIds={selectedLeadIds}
          onClearSelection={() => setSelectedLeadIds([])}
          showHint={bulkHint}
          onDismissHint={() => setBulkHint(false)}
          pendingAction={pendingBulkAction}
          onPendingActionHandled={() => setPendingBulkAction(null)}
        />

        {isError && !data ? (
          <EmptyState
            title="Could not load leads"
            description={getErrorMessage(error, "Check your connection and try again.")}
            actionLabel="Retry"
            onActionClick={handleRetryLeads}
            icon={<AlertCircle className="h-7 w-7" />}
            className="py-10"
          />
        ) : (
          <section
            aria-label="Leads results"
            className="flex min-h-0 min-w-0 flex-1 flex-col gap-1"
          >
            {!tableLoading && data?.total === 0 && (filters.source || filters.adLeadsOnly) ? (
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-sm">
                <span className="text-sky-900 dark:text-sky-100">
                  No leads found for this source filter.
                </span>
                <Button variant="outline" size="sm" onClick={handleClearSourceFilter}>
                  Show all sources
                </Button>
              </div>
            ) : null}
            {newLeadsAvailable ? (
              <button
                type="button"
                className="w-fit shrink-0 rounded-full bg-violet-600 px-3 py-1 text-xs font-semibold text-white"
                onClick={() => {
                  setNewLeadsAvailable(false);
                  atTopRef.current = true;
                  setPage(1);
                  setScrollToTopSignal((value) => value + 1);
                  void getQueryClient().invalidateQueries({
                    queryKey: leadsListQueryKey(leadsQuery),
                  });
                  void getQueryClient().invalidateQueries({
                    queryKey: leadsListQueryKey(headQuery),
                  });
                }}
              >
                New leads available
              </button>
            ) : null}
            <p className="shrink-0 text-xs text-muted-foreground">
              {data ? (
                <>
                  {data.total} leads
                  {isFetching && !tableLoading ? (
                    <span className="ml-2 text-muted-foreground">Updating…</span>
                  ) : null}
                </>
              ) : (
                "Loading leads…"
              )}
            </p>
            <LeadsTable
              leads={displayLeads}
              isLoading={tableLoading}
              columnsToShow={columns}
              page={page}
              pageSize={pageSize}
              total={data?.total ?? 0}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                if ((LEADS_PAGE_SIZES as readonly number[]).includes(size)) {
                  setPageSize(size as LeadsPageSize);
                }
              }}
              pageSizeOptions={LEADS_PAGE_SIZES}
              selectedIds={selectedLeadIds}
              onSelectionChange={setSelectedLeadIds}
              onEdit={setEditingLead}
              onAddLead={() => setShowForm(true)}
              filtersActive={
                stage !== "all" ||
                (scope !== "all" && scope !== "my" && scope !== "teams") ||
                advancedFilterCount > 0 ||
                Boolean(filters.search || filters.dateFrom || filters.missingNextAction)
              }
              onClearFilters={handleClearFilters}
              highlightQuery={filters.search}
              showSlaColumn={scope === "sla"}
              slaInactiveDays={filters.slaInactiveDays}
              focusedId={openLeadId}
              onFocusLead={setOpenLeadId}
              onScrollAtTop={(atTop) => {
                atTopRef.current = atTop;
              }}
              scrollToTopSignal={scrollToTopSignal}
            />
          </section>
        )}
      </div>

      <LeadDetailDrawer leadId={openLeadId} onClose={() => setOpenLeadId(null)} />

      <LeadFilterDialog
        open={advancedOpen}
        onOpenChange={setAdvancedOpen}
        filters={filters}
        scope={scope}
        onScopeChange={handleScopeChange}
        scopeCounts={tabCounts.data?.scope}
        scopeCountsLoading={scopeCountsLoading}
        onStageChange={handleStageChange}
        onApply={(nextFilters, nextScope) => {
          setFilters(nextFilters);
          setScope(nextScope);
        }}
      />

      <LeadEditModal
        lead={editingLead}
        open={Boolean(editingLead)}
        onOpenChange={(open) => {
          if (!open) setEditingLead(null);
        }}
      />

      <LeadsBulkImportDialog
        open={showImportModal}
        onOpenChange={setShowImportModal}
        onImported={applyPostImportView}
      />

      <LeadsImportTrackerDialog
        open={showImportTracker}
        onOpenChange={setShowImportTracker}
        onViewBatch={(batch) => {
          setPage(1);
          setScope("all");
          setStage("all");
          setFilters(
            postImportLeadsFilters({
              batchId: batch.id,
              fileName:
                batch.fileName ??
                `Upload ${new Date(batch.createdAt).toLocaleString("en-IN", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}`,
            }),
          );
        }}
      />
    </div>
  );
}
