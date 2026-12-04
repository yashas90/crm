"use client";

import type { LeadScopeCounts, LeadsScope } from "@/lib/leads-scope";
import { scopeUsesStageFilters } from "@/lib/leads-scope";
import type { LeadStageCounts, LeadsStage } from "@/lib/leads-stage";
import { cn } from "@propninja/ui/lib/utils";

type LeadWorkspaceMetricsProps = {
  scope: LeadsScope;
  stage: LeadsStage;
  scopeCounts?: LeadScopeCounts;
  stageCounts?: LeadStageCounts;
  isLoading?: boolean;
  onScopeChange: (scope: LeadsScope) => void;
  onStageChange: (stage: LeadsStage) => void;
  reviewSelected?: boolean;
  reviewCount?: number;
  onReviewChange?: (selected: boolean) => void;
};

type Metric = {
  id: string;
  label: string;
  value: number | undefined;
  selected: boolean;
  onSelect: () => void;
};

export function LeadWorkspaceMetrics({
  scope,
  stage,
  scopeCounts,
  stageCounts,
  isLoading = false,
  onScopeChange,
  onStageChange,
  reviewSelected = false,
  reviewCount,
  onReviewChange,
}: LeadWorkspaceMetricsProps) {
  const stageScope = scopeUsesStageFilters(scope) ? scope : "all";

  const metrics: Metric[] = [
    {
      id: "all",
      label: "All leads",
      value: scopeCounts?.all,
      selected: scope === "all" && stage === "active",
      onSelect: () => {
        onScopeChange("all");
        onStageChange("active");
      },
    },
    {
      id: "my",
      label: "My leads",
      value: scopeCounts?.my,
      selected: scope === "my",
      onSelect: () => onScopeChange("my"),
    },
    {
      id: "new",
      label: "New",
      value: stageCounts?.new,
      selected: scopeUsesStageFilters(scope) && stage === "new",
      onSelect: () => {
        if (!scopeUsesStageFilters(scope)) onScopeChange(stageScope);
        onStageChange("new");
      },
    },
    {
      id: "overdue",
      label: "Overdue follow-ups",
      value: stageCounts?.overdue,
      selected: scopeUsesStageFilters(scope) && stage === "overdue",
      onSelect: () => {
        if (!scopeUsesStageFilters(scope)) onScopeChange(stageScope);
        onStageChange("overdue");
      },
    },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Lead summary">
      {metrics.map((metric) => (
        <button
          key={metric.id}
          type="button"
          aria-pressed={metric.selected}
          onClick={metric.onSelect}
          className={cn(
            "rounded-xl border bg-card px-4 py-3 text-left shadow-sm transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            metric.selected ? "border-primary" : "border-border hover:bg-muted/40",
          )}
        >
          <span className="block text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {metric.label}
          </span>
          <span className="mt-1 block text-2xl font-semibold tabular-nums text-foreground">
            {isLoading || metric.value === undefined ? "—" : metric.value.toLocaleString("en-IN")}
          </span>
        </button>
      ))}
      {onReviewChange ? (
        <button
          type="button"
          aria-pressed={reviewSelected}
          onClick={() => onReviewChange(!reviewSelected)}
          className={cn(
            "rounded-xl border bg-card px-4 py-3 text-left shadow-sm transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            reviewSelected ? "border-primary" : "border-border hover:bg-muted/40",
          )}
        >
          <span className="block text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Needs next action
          </span>
          <span className="mt-1 block text-2xl font-semibold tabular-nums text-foreground">
            {isLoading || reviewCount === undefined ? "—" : reviewCount.toLocaleString("en-IN")}
          </span>
        </button>
      ) : null}
    </div>
  );
}
