"use client";

import { EmptyState } from "@/components/common/empty-state";
import { QuickFilterTabs } from "@/components/common/quick-filter-tabs";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { ProjectsFilterDrawer } from "@/components/projects/projects-filter-drawer";
import { ProjectsListToolbar } from "@/components/projects/projects-list-toolbar";
import { ProjectsTable } from "@/components/projects/projects-table";
import {
  PROJECTS_PAGE_SIZES,
  type ProjectsPageSize,
  useDevelopers,
  useProjectScopeCounts,
  useProjectsList,
} from "@/hooks/use-projects";
import { useSession } from "@/hooks/use-session";
import {
  type ProjectsListFilters,
  countActiveProjectsFilters,
  defaultProjectsListFilters,
  projectsAvailabilityToQuery,
} from "@/lib/projects-list-filters";
import {
  type ProjectsColumnVisibility,
  defaultProjectsColumnVisibility,
} from "@/lib/projects-table-columns";
import { getQueryClient } from "@/lib/queryClient";
import { Button } from "@propninja/ui/button";
import { AlertCircle, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type ProjectScope = "all" | "deleted";

type ProjectCategory = "all" | "residential" | "commercial" | "agricultural";

const SCOPE_TABS: { id: ProjectScope; label: string }[] = [
  { id: "all", label: "All" },
  { id: "deleted", label: "Deleted" },
];

const CATEGORY_TABS: { id: ProjectCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "residential", label: "Residential" },
  { id: "commercial", label: "Commercial" },
  { id: "agricultural", label: "Agricultural" },
];

const SEARCH_DEBOUNCE_MS = 300;

export default function ProjectsPage() {
  const router = useRouter();
  const { ready, isAdmin, isManager } = useSession();
  const canManage = isAdmin || isManager;

  const [scope, setScope] = useState<ProjectScope>("all");
  const [category, setCategory] = useState<ProjectCategory>("all");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<ProjectsPageSize>(10);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [columns, setColumns] = useState<ProjectsColumnVisibility>(defaultProjectsColumnVisibility);
  const [developer, setDeveloper] = useState("");
  const [groupByDeveloper, setGroupByDeveloper] = useState(false);
  const [appliedFilters, setAppliedFilters] = useState<ProjectsListFilters>(
    defaultProjectsListFilters,
  );
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchDraft.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("developer") ?? "";
    if (value) setDeveloper(value);
  }, []);

  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
  }, [scope, category, search, developer, pageSize, appliedFilters]);

  const listParams = useMemo(
    () => ({
      search: search || undefined,
      developer: developer || undefined,
      category: category === "all" ? undefined : category,
      statuses: appliedFilters.statuses.length > 0 ? appliedFilters.statuses : undefined,
      assignedTo: appliedFilters.assignedTo || undefined,
      availability: projectsAvailabilityToQuery(appliedFilters.availability),
      deletedOnly: scope === "deleted",
      page,
      pageSize,
    }),
    [search, developer, category, scope, page, pageSize, appliedFilters],
  );

  const scopeCountParams = useMemo(
    () => ({
      search: search || undefined,
      category: category === "all" ? undefined : category,
    }),
    [search, category],
  );

  const listQuery = useProjectsList(listParams, { enabled: ready });
  const developers = useDevelopers(ready);
  const scopeCounts = useProjectScopeCounts(scopeCountParams, { enabled: ready });

  const tableLoading = !listQuery.data && (listQuery.isLoading || listQuery.isFetching);
  const projects = listQuery.data?.items ?? [];
  const groupedProjects = useMemo(() => {
    const groups = new Map<string, typeof projects>();
    for (const project of projects) {
      const key = project.builderName?.trim() || "No developer";
      const rows = groups.get(key) ?? [];
      rows.push(project);
      groups.set(key, rows);
    }
    return [...groups.entries()];
  }, [projects]);
  const total = listQuery.data?.total ?? 0;
  const activeFilterCount = countActiveProjectsFilters(appliedFilters);

  const scopeTabCounts = useMemo(
    () => ({
      all: scopeCounts.data?.all ?? 0,
      deleted: scopeCounts.data?.deleted ?? 0,
    }),
    [scopeCounts.data],
  );

  function handleRetry() {
    void getQueryClient().invalidateQueries({ queryKey: ["projects"] });
  }

  function handleSearchSubmit() {
    setSearch(searchDraft.trim());
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Manage Projects"
        description="Browse, filter, and manage your project catalog."
        actions={
          canManage ? (
            <>
              {selectedIds.length >= 2 ? (
                <Button asChild variant="outline">
                  <Link href={`/projects/compare?ids=${selectedIds.join(",")}`}>
                    Compare selected
                  </Link>
                </Button>
              ) : null}
              <Button asChild>
                <Link href="/projects/new">
                  <Plus className="mr-2 h-4 w-4" />
                  Add Project
                </Link>
              </Button>
            </>
          ) : null
        }
      />

      <PagePanel title="Filters">
        <div className="space-y-3">
          <QuickFilterTabs
            tabs={SCOPE_TABS}
            value={scope}
            onChange={setScope}
            counts={scopeTabCounts}
            isLoadingCounts={scopeCounts.isLoading && !scopeCounts.data}
            variant="pill"
            ariaLabel="Project scope"
          />

          <QuickFilterTabs
            tabs={CATEGORY_TABS}
            value={category}
            onChange={setCategory}
            variant="chip"
            ariaLabel="Project category"
          />

          <ProjectsListToolbar
            searchDraft={searchDraft}
            onSearchDraftChange={setSearchDraft}
            onSearchSubmit={handleSearchSubmit}
            columns={columns}
            onColumnsChange={setColumns}
            onOpenFilters={() => setFilterDrawerOpen(true)}
            activeFilterCount={activeFilterCount}
            pageSize={pageSize}
            onPageSizeChange={(size) => setPageSize(size as ProjectsPageSize)}
            pageSizeOptions={PROJECTS_PAGE_SIZES}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm" htmlFor="developer-filter">
            Developer
            <select
              id="developer-filter"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={developer}
              onChange={(event) => setDeveloper(event.target.value)}
            >
              <option value="">All developers</option>
              {(developers.data ?? []).map((row) => (
                <option key={row.name} value={row.name}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={groupByDeveloper}
              onChange={(event) => setGroupByDeveloper(event.target.checked)}
            />
            Group by developer
          </label>
        </div>
      </PagePanel>

      <ProjectsFilterDrawer
        open={filterDrawerOpen}
        onOpenChange={setFilterDrawerOpen}
        applied={appliedFilters}
        onApply={setAppliedFilters}
      />

      <PagePanel title="Project catalog">
        {listQuery.isError ? (
          <EmptyState
            title="Unable to load projects"
            description="The project list could not be loaded. Check your connection and try again."
            actionLabel="Retry"
            onActionClick={handleRetry}
            icon={<AlertCircle className="h-7 w-7 text-destructive" />}
          />
        ) : groupByDeveloper ? (
          <div className="space-y-6">
            {groupedProjects.map(([name, rows]) => (
              <section key={name} className="space-y-2">
                <h2 className="text-sm font-semibold">{name}</h2>
                <ProjectsTable
                  projects={rows}
                  isLoading={tableLoading}
                  readOnly={scope === "deleted"}
                  canManage={canManage}
                  page={1}
                  pageSize={rows.length || pageSize}
                  total={rows.length}
                  onPageChange={setPage}
                  selectedIds={selectedIds}
                  onSelectionChange={setSelectedIds}
                  onAddProject={() => router.push("/projects/new")}
                  columnsToShow={columns}
                />
              </section>
            ))}
          </div>
        ) : (
          <ProjectsTable
            projects={projects}
            isLoading={tableLoading}
            readOnly={scope === "deleted"}
            canManage={canManage}
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onAddProject={() => router.push("/projects/new")}
            columnsToShow={columns}
          />
        )}
      </PagePanel>
    </div>
  );
}
