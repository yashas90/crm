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
      selected: scope === "all",
      onSelect: () => onScopeChange("all"),
    },
    {
      id: "my",
      label: "My leads",
      value: scopeCounts?.my,
      selected: scope === "my",
      onSelect: () => onScopeChange("my"),
    },
    {
      id: "teams",
      label: "Team",
      value: scopeCounts?.teams,
      selected: scope === "teams",
      onSelect: () => onScopeChange("teams"),
    },
    {
      id: "new",
      label: "New",
      value: stageCounts?.new,
      selected: scopeUsesStageFilters(scope) && stage === "new",
      onSelect: () => {
        if (!scopeUsesStageFilters(scope)) onScopeChange(stageScope);
        onStageChange("new");
        onReviewChange?.(false);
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
        onReviewChange?.(false);
      },
    },
  ];

  const reviewMetric: Metric | null = onReviewChange
    ? {
        id: "review",
        label: "Needs next action",
        value: reviewCount,
        selected: reviewSelected,
        onSelect: () => {
          if (!reviewSelected) onStageChange("all");
          onReviewChange(!reviewSelected);
        },
      }
    : null;

  return (
    <div className="flex min-w-0 gap-2 overflow-x-auto" aria-label="Lead summary">
      {[...metrics, ...(reviewMetric ? [reviewMetric] : [])].map((metric) => (
        <button
          key={metric.id}
          type="button"
          aria-pressed={metric.selected}
          onClick={metric.onSelect}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-left transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            metric.selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40",
          )}
        >
          <span className="text-xs font-medium text-muted-foreground">{metric.label}</span>
          <span className="text-sm font-semibold tabular-nums text-foreground">
            {isLoading || metric.value === undefined ? "—" : metric.value.toLocaleString("en-IN")}
          </span>
        </button>
      ))}
    </div>
  );
}
