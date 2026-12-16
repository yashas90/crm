"use client";

import { ProjectSelect } from "@/components/projects/project-select";
import { useUsers } from "@/hooks/use-users";
import {
  AD_LEADS_FILTER_VALUE,
  AD_PLATFORM_SOURCE_OPTIONS,
  LEADS_PRIMARY_SCOPES,
  LEADS_SECONDARY_SCOPES,
  OTHER_LEAD_SOURCE_OPTIONS,
} from "@/lib/lead-sources";
import { LEADS_DATE_PRESETS, type LeadsDatePreset } from "@/lib/leads-date-filters";
import { type LeadScopeCounts, type LeadsScope, scopeUsesStageFilters } from "@/lib/leads-scope";
import { LEAD_STAGES, type LeadStageCounts, type LeadsStage } from "@/lib/leads-stage";
import { LEADS_TABLE_COLUMNS, type LeadsColumnVisibility } from "@/lib/leads-table-columns";
import type { LeadsUrlFilters } from "@/lib/leads-url-filters";
import { LEAD_STATUSES } from "@propninja/types/enums";
import { Button } from "@propninja/ui/button";
import { Input } from "@propninja/ui/input";
import { Label } from "@propninja/ui/label";
import { cn } from "@propninja/ui/lib/utils";
import { Columns3, Filter, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const controlClass =
  "h-8 max-w-[11rem] rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const STATUS_LABELS: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  negotiation: "Negotiation",
  won: "Won",
  lost: "Lost",
  not_interested: "Not Interested",
  dropped: "Dropped",
};

type LeadsWorkspaceToolbarProps = {
  scope: LeadsScope;
  onScopeChange: (scope: LeadsScope) => void;
  scopeCounts?: LeadScopeCounts;
  stage: LeadsStage;
  onStageChange: (stage: LeadsStage) => void;
  stageCounts?: LeadStageCounts;
  searchDraft: string;
  onSearchDraftChange: (value: string) => void;
  onSearchSubmit: () => void;
  filters: LeadsUrlFilters;
  onFiltersChange: (filters: LeadsUrlFilters) => void;
  onStatusChange: (status: string) => void;
  onDatePresetChange: (preset: LeadsDatePreset, range?: { from?: string; to?: string }) => void;
  columns: LeadsColumnVisibility;
  onColumnsChange: (columns: LeadsColumnVisibility) => void;
  onOpenAdvancedFilters: () => void;
  advancedFilterCount: number;
  onClearFilters: () => void;
  isAdmin?: boolean;
};

export function LeadsWorkspaceToolbar({
  scope,
  onScopeChange,
  scopeCounts,
  stage,
  onStageChange,
  stageCounts,
  searchDraft,
  onSearchDraftChange,
  onSearchSubmit,
  filters,
  onFiltersChange,
  onStatusChange,
  onDatePresetChange,
  columns,
  onColumnsChange,
  onOpenAdvancedFilters,
  advancedFilterCount,
  onClearFilters,
  isAdmin = false,
}: LeadsWorkspaceToolbarProps) {
  const searchId = "leads-search";
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [columnsPos, setColumnsPos] = useState<{ top: number; right: number } | null>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  const { data: users } = useUsers(undefined, { enabled: true });
  const stageFiltersApply = scopeUsesStageFilters(scope);
  const secondaryScopes = LEADS_SECONDARY_SCOPES.filter((item) => !item.adminOnly || isAdmin);
  const sourceValue = filters.adLeadsOnly ? AD_LEADS_FILTER_VALUE : filters.source;
  const assigneeValue = filters.filterAssignTo.length === 1 ? filters.filterAssignTo[0]! : "";
  const visibleColumnCount = LEADS_TABLE_COLUMNS.filter((column) => columns[column.id]).length;

  const selections = describeActiveFilters({
    scope,
    stage,
    filters,
    stageFiltersApply,
    isAdmin,
  });

  function clearSelection(id: string) {
    if (id === "bucket") onScopeChange("all");
    else if (id === "stage" || id === "status") onStageChange("all");
    else if (id === "source") {
      onFiltersChange({ ...filters, source: "", adLeadsOnly: false });
    } else if (id === "project") onFiltersChange({ ...filters, filterProjectId: "" });
    else if (id === "assignee") onFiltersChange({ ...filters, filterAssignTo: [] });
    else if (id === "date") {
      onDatePresetChange("all");
    } else if (id === "search") {
      onSearchDraftChange("");
      onFiltersChange({ ...filters, search: "" });
    } else if (id === "review") onFiltersChange({ ...filters, missingNextAction: false });
    else if (id === "import") {
      onFiltersChange({ ...filters, importBatchId: "", importBatchLabel: "" });
    }
  }

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (columnsOpen && columnsRef.current && !columnsRef.current.contains(target)) {
        setColumnsOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [columnsOpen]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "/" && document.activeElement?.tagName !== "INPUT") {
        event.preventDefault();
        document.getElementById(searchId)?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="shrink-0 space-y-2" aria-label="Lead filters">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={searchId}
            className="h-8 rounded-md border-border bg-background pl-8 pr-8 text-xs shadow-sm"
            placeholder="Search name, phone, or Lead ID"
            value={searchDraft}
            onChange={(event) => onSearchDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onSearchSubmit();
              }
            }}
          />
        </div>

        <fieldset
          className="inline-flex shrink-0 rounded-md border border-border bg-muted/40 p-0.5"
          aria-label="All, my, or team leads"
        >
          {LEADS_PRIMARY_SCOPES.map((item) => {
            const selected = scope === item.id;
            const label = item.id === "teams" ? "Team" : item.id === "my" ? "My" : "All";
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onScopeChange(item.id)}
                className={cn(
                  "h-7 rounded px-2.5 text-xs font-semibold",
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-background",
                )}
              >
                {label}
                {scopeCounts?.[item.id] !== undefined ? (
                  <span className="ml-1 tabular-nums opacity-80">{scopeCounts[item.id]}</span>
                ) : null}
              </button>
            );
          })}
        </fieldset>

        <label className="sr-only" htmlFor="leads-status-filter">
          Status
        </label>
        <select
          id="leads-status-filter"
          aria-label="Status"
          className={controlClass}
          value={filters.status}
          onChange={(event) => onStatusChange(event.target.value)}
        >
          <option value="">All statuses</option>
          {LEAD_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status] ?? status}
            </option>
          ))}
        </select>

        <label className="sr-only" htmlFor="leads-source-filter">
          Source
        </label>
        <select
          id="leads-source-filter"
          aria-label="Source"
          className={controlClass}
          value={sourceValue}
          onChange={(event) => {
            const value = event.target.value;
            if (value === AD_LEADS_FILTER_VALUE) {
              onFiltersChange({ ...filters, adLeadsOnly: true, source: "" });
              return;
            }
            onFiltersChange({ ...filters, adLeadsOnly: false, source: value });
          }}
        >
          <option value="">All sources</option>
          <option value={AD_LEADS_FILTER_VALUE}>All Ad Leads</option>
          {AD_PLATFORM_SOURCE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
          {OTHER_LEAD_SOURCE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <div className="w-[11rem] min-w-0">
          <Label htmlFor="leads-project-filter" className="sr-only">
            Project
          </Label>
          <ProjectSelect
            id="leads-project-filter"
            value={filters.filterProjectId}
            emptyLabel="All projects"
            className="h-8 text-xs"
            onChange={(projectId) => onFiltersChange({ ...filters, filterProjectId: projectId })}
          />
        </div>

        <label className="sr-only" htmlFor="leads-assignee-filter">
          Assignee
        </label>
        <select
          id="leads-assignee-filter"
          aria-label="Assignee"
          className={controlClass}
          value={filters.filterAssignTo.length > 1 ? "__multi__" : assigneeValue}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "__multi__") return;
            onFiltersChange({ ...filters, filterAssignTo: value ? [value] : [] });
          }}
        >
          <option value="">All assignees</option>
          {filters.filterAssignTo.length > 1 ? (
            <option value="__multi__">{filters.filterAssignTo.length} assignees</option>
          ) : null}
          {(users ?? []).map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}
            </option>
          ))}
        </select>

        <label className="sr-only" htmlFor="leads-date-filter">
          Date range
        </label>
        <select
          id="leads-date-filter"
          aria-label="Date range"
          className={controlClass}
          value={filters.datePreset}
          onChange={(event) => onDatePresetChange(event.target.value as LeadsDatePreset)}
        >
          {LEADS_DATE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.id === "all" ? "All dates" : preset.label}
            </option>
          ))}
        </select>

        <label className="sr-only" htmlFor="leads-bucket-filter">
          Lead bucket
        </label>
        <select
          id="leads-bucket-filter"
          aria-label="Lead bucket"
          className={controlClass}
          value={secondaryScopes.some((item) => item.id === scope) ? scope : ""}
          onChange={(event) => onScopeChange((event.target.value || "all") as LeadsScope)}
        >
          <option value="">Buckets</option>
          {secondaryScopes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
              {scopeCounts?.[item.id] !== undefined ? ` (${scopeCounts[item.id]})` : ""}
            </option>
          ))}
        </select>

        <label className="sr-only" htmlFor="leads-pipeline-filter">
          Pipeline
        </label>
        <select
          id="leads-pipeline-filter"
          aria-label="Pipeline"
          className={controlClass}
          value={stage}
          disabled={!stageFiltersApply}
          onChange={(event) => onStageChange(event.target.value as LeadsStage)}
        >
          <option value="all">All statuses</option>
          {LEAD_STAGES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
              {stageCounts?.[item.id] !== undefined ? ` (${stageCounts[item.id]})` : ""}
            </option>
          ))}
        </select>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="relative h-8 gap-1.5 px-2 text-xs"
          onClick={onOpenAdvancedFilters}
        >
          <Filter className="h-3.5 w-3.5" />
          Advanced Filters
          {advancedFilterCount > 0 ? (
            <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {advancedFilterCount}
            </span>
          ) : null}
        </Button>

        <div className="relative" ref={columnsRef}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 px-2 text-xs"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setColumnsPos({ top: rect.bottom + 8, right: window.innerWidth - rect.right });
              setColumnsOpen((open) => !open);
            }}
          >
            <Columns3 className="h-3.5 w-3.5" />
            Manage Columns
          </Button>
          {columnsOpen && columnsPos ? (
            <div
              className="fixed z-50 w-56 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lg"
              style={{ top: columnsPos.top, right: columnsPos.right }}
            >
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Visible columns
              </p>
              <ul className="space-y-2">
                {LEADS_TABLE_COLUMNS.map((column) => {
                  const checked = columns[column.id];
                  const isLastVisible = checked && visibleColumnCount <= 1;
                  return (
                    <li key={column.id}>
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-input"
                          checked={checked}
                          disabled={isLastVisible}
                          onChange={(event) =>
                            onColumnsChange({ ...columns, [column.id]: event.target.checked })
                          }
                        />
                        <span>{column.label}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 px-2 text-xs"
          onClick={onClearFilters}
        >
          Clear Filters
          {selections.length > 0 ? ` (${selections.length})` : ""}
        </Button>
      </div>

      {filters.datePreset === "custom" ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="leads-date-from" className="text-xs">
              From
            </Label>
            <Input
              id="leads-date-from"
              type="date"
              className="h-8 text-xs"
              value={filters.dateFrom ?? ""}
              onChange={(event) =>
                onDatePresetChange("custom", { from: event.target.value, to: filters.dateTo })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="leads-date-to" className="text-xs">
              To
            </Label>
            <Input
              id="leads-date-to"
              type="date"
              className="h-8 text-xs"
              value={filters.dateTo ?? ""}
              onChange={(event) =>
                onDatePresetChange("custom", { from: filters.dateFrom, to: event.target.value })
              }
            />
          </div>
        </div>
      ) : null}

      {selections.length > 0 ? (
        <div className="flex flex-wrap gap-1.5" aria-label="Active filters">
          {selections.map((selection) => (
            <button
              key={selection.id}
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-xs text-foreground hover:bg-muted"
              onClick={() => clearSelection(selection.id)}
            >
              {selection.label}
              <X className="h-3 w-3" aria-hidden />
              <span className="sr-only">Remove {selection.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function describeActiveFilters({
  scope,
  stage,
  filters,
  stageFiltersApply,
  isAdmin,
}: {
  scope: LeadsScope;
  stage: LeadsStage;
  filters: LeadsUrlFilters;
  stageFiltersApply: boolean;
  isAdmin: boolean;
}) {
  const selections: { id: string; label: string }[] = [];
  const secondary = LEADS_SECONDARY_SCOPES.find(
    (item) => item.id === scope && (!item.adminOnly || isAdmin),
  );
  if (secondary) selections.push({ id: "bucket", label: secondary.label });

  if (stageFiltersApply && stage !== "all") {
    selections.push({
      id: "stage",
      label: LEAD_STAGES.find((item) => item.id === stage)?.label ?? stage,
    });
  }
  if (filters.status && !["new", "contacted", "qualified"].includes(filters.status)) {
    selections.push({ id: "status", label: STATUS_LABELS[filters.status] ?? filters.status });
  }
  if (filters.adLeadsOnly) selections.push({ id: "source", label: "All Ad Leads" });
  else if (filters.source) selections.push({ id: "source", label: filters.source });
  if (filters.filterProjectId) selections.push({ id: "project", label: "Project" });
  if (filters.filterAssignTo.length > 0) {
    selections.push({
      id: "assignee",
      label:
        filters.filterAssignTo.length === 1
          ? "1 assignee"
          : `${filters.filterAssignTo.length} assignees`,
    });
  }
  if (filters.datePreset !== "all") {
    const label = LEADS_DATE_PRESETS.find((preset) => preset.id === filters.datePreset)?.label;
    selections.push({ id: "date", label: label ?? "Date" });
  }
  if (filters.search.trim()) {
    selections.push({ id: "search", label: `Search “${filters.search.trim()}”` });
  }
  if (filters.missingNextAction) selections.push({ id: "review", label: "Needs next action" });
  if (filters.importBatchId) {
    selections.push({ id: "import", label: filters.importBatchLabel || "CSV upload" });
  }
  return selections;
}
